import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getConfig } from '../../../../config';
import {
  getProduct,
  getProductByPublicId,
  listProductImages,
  syncPrimaryImage,
  updateProduct,
  deleteProduct,
  setProductFile,
} from '../../../../features/products/db';
import { parseProductForm } from '../../../../features/products/form';
import { parseProductDetailSections, prepareProductDetailSections } from '../../../../features/products/detailSections';
import { zonesRequireWeight } from '../../../../features/shipping/calculator';
import { shippingFor } from '../../../../features/shipping/effective';
import { adminProductSlug } from '../../../../features/products/slug';
import { isProductSlugConflict, productSeoFields } from '../../../../features/products/seo';
import {
  setProductCategories,
  categoriesForProduct,
  getCategoriesByPublicIds,
} from '../../../../features/categories/db';
import {
  applyVariantForm,
  validateVariantWeights,
  listVariants,
  listExtras,
} from '../../../../features/products/variants';
import { storeProductWebp, strictProductWebp } from '../../../../features/products/productImageUpload';
import { ProductImageInputError } from '../../../../features/products/webp';
import {
  attachMediaToProduct,
  replaceProductImageFromMedia,
} from '../../../../features/media/db';
import { getStorage, getFileStorage } from '../../../../features/storage';
import { uploadDigitalFile, validateDigitalFile } from '../../../../features/products/digitalFile.ts';
import { productAttachmentsEnabled } from '../../../../features/digitalDelivery/rollout.ts';
import { indexProduct, unindexProduct } from '../../../../features/search';
import { parsePublicId } from '../../../../features/ids/publicId';
import { CACHE_TAG } from '../../../../features/cache/tags';
import { purgeCacheTags } from '../../../../features/cache/purge';
import { saveCopyInEnglish } from '../../../../features/i18n/adminCopy';
import { parseProductTaxonomy } from '../../../../features/categories/productTaxonomy';
import { productEditorResponse } from '../../../../features/products/editorResponse';
import { publicationIssues } from '../../../../features/ai-products/review';
import { syncWholesaleDescription } from '../../../../features/ai-products/pricingCopy';

export const prerender = false;

/**
 * The variants/extras editor submits public IDs (var_/xtra_ rows, pimg_ photo
 * choices) in its positionally-aligned arrays. applyVariantForm works on the
 * product's integer row ids, so translate IN PLACE here at the boundary —
 * internal writes stay integer. Returns an error for a reference that does not
 * belong to this product (a stale or tampered form), rather than guessing.
 */
async function resolveVariantFormIds(
  form: FormData,
  db: typeof env.DB,
  productId: number,
): Promise<string | null> {
  const variants = new Map(
    (await listVariants(db, productId, true)).map((v) => [v.public_id ?? '', v.id]),
  );
  const extras = new Map(
    (await listExtras(db, productId, true)).map((e) => [e.public_id ?? '', e.id]),
  );
  const images = new Map(
    (await listProductImages(db, productId)).map((i) => [i.public_id ?? '', i.id]),
  );

  const translate = (
    field: string,
    map: Map<string, number>,
    kind: 'variant' | 'extra' | 'productImage',
  ): boolean => {
    const values = form.getAll(field).map((v) => String(v));
    if (values.length === 0) return true;
    const out: string[] = [];
    for (const raw of values) {
      const value = raw.trim();
      if (!value) {
        out.push('');
        continue;
      }
      const parsed = parsePublicId(value, kind);
      const id = parsed ? map.get(parsed) : undefined;
      if (id === undefined) return false;
      out.push(String(id));
    }
    form.delete(field);
    for (const v of out) form.append(field, v);
    return true;
  };

  if (!translate('v_id', variants, 'variant') || !translate('v_remove', variants, 'variant')) {
    return '有商品规格已不存在，请刷新后重试。';
  }
  if (!translate('e_id', extras, 'extra') || !translate('e_remove', extras, 'extra')) {
    return '有附加选项已不存在，请刷新后重试。';
  }
  if (!translate('v_image', images, 'productImage')) {
    return '有规格图片已不存在，请刷新后重试。';
  }
  return null;
}

// POST /api/admin/products/:id — update (with optional image replace), or delete
// when `_action=delete`. :id is the prod_ public ID; numeric ids are not accepted.
export const POST: APIRoute = async ({ request, params, redirect, locals }) => {
  const publicId = parsePublicId(params.id, 'product');
  const existing = publicId ? await getProductByPublicId(env.DB, publicId) : null;
  if (!publicId || !existing) return new Response('未找到记录。', { status: 404 });
  const id = existing.id;

  const form = await request.formData();
  const storage = getStorage();

  if (String(form.get('_action')) === 'delete') {
    // Removes the product and its image ASSOCIATIONS. The files stay in the
    // media library — they may be used by other products or pages, and the
    // library is the only place an object is deleted.
    await deleteProduct(env.DB, id);
    try {
      await unindexProduct(id); // no-op unless vector search is on
    } catch (err) {
      console.error('Search unindex (delete) failed:', err);
    }
    await purgeCacheTags([CACHE_TAG.catalog, CACHE_TAG.product(publicId)]);
    return redirect('/admin/products', 303);
  }

  const fail = (msg: string) =>
    productEditorResponse(request, `/admin/products/${publicId}/edit?error=${encodeURIComponent(msg)}`, msg);

  // The store's display unit, plus whether a blank weight would make this product
  // unsellable (every enabled zone prices by weight). Both come from settings the
  // request already loaded.
  const weightUnit = locals.settings?.weightUnit ?? 'g';
  const catalogOnly = getConfig().features.catalogOnly;
  const parsed = parseProductForm(form, {
    catalogOnly,
    existingStock: existing.stock,
    existingDelivery: existing,
    unit: weightUnit,
    requireWeight: zonesRequireWeight(shippingFor(locals.settings).config),
  });
  if ('error' in parsed) return fail(parsed.error);
  const taxonomy = await parseProductTaxonomy(env.DB, form, existing.catalog_category_id);
  if ('error' in taxonomy) return fail(taxonomy.error);
  const sections = parseProductDetailSections(form);
  if ('error' in sections) return fail(sections.error);

  // Weights are checked before ANY write. applyVariantForm runs last, after the
  // image, product, and category mutations — reporting the error from there left
  // a half-saved edit behind the failure page.
  const badWeight = validateVariantWeights(form, weightUnit);
  if (badWeight) return fail(badWeight);

  // Public-ID → row-id translation for the variants editor, before any write.
  const badReference = await resolveVariantFormIds(form, env.DB, id);
  if (badReference) return fail(badReference);
  const aiJob = catalogOnly && await env.DB.prepare('SELECT 1 FROM ai_product_jobs WHERE product_id=?').bind(id).first();
  const pricing = { price_cents: parsed.data.price_cents,
    wholesale_prices: parsed.data.wholesale_prices ?? existing.wholesale_prices, currency: existing.currency };
  const sourceBody = aiJob ? syncWholesaleDescription(parsed.data.description, pricing,
    /\p{Script=Han}/u.test(parsed.data.description ?? '')) : parsed.data.description;
  const copy = await saveCopyInEnglish(env.DB, env.AI, 'product', { title: parsed.data.name, body: sourceBody },
      { title: existing.name, body: existing.description, publicId },
      aiJob ? body => syncWholesaleDescription(body, pricing) : undefined);
  const url = await adminProductSlug(env.DB, String(form.get('slug') ?? ''), copy.title, existing);
  if ('error' in url) return fail(url.error);
  const seo = productSeoFields(form);
  const description = copy.body;
  if (aiJob && !existing.active && parsed.data.active) {
    if (form.get('approve_ai_publish') !== '1') return fail('请人工确认商品事实、图片及报价，再上架 AI 草稿。');
    if (form.get('image') instanceof File && (form.get('image') as File).size) {
      return fail('请先保存新图片并确认对应 ALT，再上架。');
    }
    const issues = await publicationIssues({
      ...existing, ...parsed.data, ...taxonomy.data, ...seo,
      name: copy.title, description, slug: url.slug,
    }, id);
    if (issues.length) return fail(issues.join(' '));
  }
  const details = prepareProductDetailSections(env.DB, env.AI, sections.source, existing.detail_sections);

  // The uploaded key is NOT written to products.image_key here: that reference
  // would be unguarded, and the media row is deletable until something claims
  // it. The gallery claim below is guarded, and syncPrimaryImage then derives
  // products.image_key from it.
  const image_key = existing.image_key ?? null;
  let uploadedMediaId: number | null = null;
  const file = form.get('image');
  if (file instanceof File && file.size > 0) {
    try {
      const media = await storeProductWebp(env.DB, storage, await strictProductWebp(file), url.slug, 0);
      uploadedMediaId = media.id;
    } catch (error) {
      if (error instanceof ProductImageInputError) return fail(error.message);
      throw error;
    }
  }
  const attachmentsEnabled = productAttachmentsEnabled(catalogOnly);
  const deliverable = attachmentsEnabled ? form.get('deliverable') : null;
  if (deliverable instanceof File && deliverable.size > 0) {
    const fileError = validateDigitalFile(deliverable);
    if (fileError) return fail(fileError);
  }

  // Claim the image BEFORE committing anything else. A failed claim then aborts
  // with nothing written; doing it afterwards reported an image error while the
  // name, price, and stock edits had already been saved.
  if (uploadedMediaId !== null) {
    // Repoint the gallery row at the new media, guarded on that row still
    // existing. The replaced object is NOT deleted: it stays in the library,
    // where it may be reused or removed deliberately once nothing uses it.
    const claimed = image_key
      ? await replaceProductImageFromMedia(env.DB, id, image_key, uploadedMediaId, '')
      : false;
    if (!claimed) {
      // Either the product had no gallery row to repoint, or it did and the
      // media vanished. Attaching distinguishes the two and reports properly.
      const attached = await attachMediaToProduct(env.DB, id, uploadedMediaId, '');
      if (!attached.ok) return fail(attached.error);
    }
  }

  try {
    await updateProduct(env.DB, id, { ...parsed.data, ...taxonomy.data, ...seo, name: copy.title,
      description, image_key, slug: url.slug, detail_sections: details?.value },
      copy.source && { publicId, source: copy.source });
  } catch (error) {
    if (isProductSlugConflict(error)) return fail('此商品网址已使用，请换一个网址。');
    throw error;
  }
  if (deliverable instanceof File && deliverable.size > 0) {
    await setProductFile(env.DB, id, await uploadDigitalFile(getFileStorage(), deliverable));
  } else if (attachmentsEnabled && form.get('remove_deliverable') != null) {
    await setProductFile(env.DB, id, null);
  }
  // products.image_key follows the gallery, so this runs after both.
  if (uploadedMediaId !== null) await syncPrimaryImage(env.DB, id);

  // Replace category links (empty set clears them). Membership arrives as cat_
  // public IDs and is resolved to row ids here at the boundary.
  const categoryPublicIds = form
    .getAll('category')
    .map((v) => parsePublicId(v, 'category'))
    .filter((v): v is string => v !== null);
  const replacingCategories = form.has('category_links_present') || form.has('category');
  const categoryIds = replacingCategories
    ? (await getCategoriesByPublicIds(env.DB, categoryPublicIds)).map((c) => c.id)
    : (await categoriesForProduct(env.DB, id)).map((c) => c.id).filter((cid) => cid !== existing.catalog_category_id);
  const primary = taxonomy.data.catalog_category_id === undefined
    ? existing.catalog_category_id : taxonomy.data.catalog_category_id;
  if (primary) categoryIds.push(primary);
  await setProductCategories(env.DB, id, [...new Set(categoryIds)]);

  // Variants + extras edited inline on the same form (no-op if none submitted).
  // A bad variant weight is reported rather than dropped: applyVariantForm
  // validates every weight before it writes anything.
  const variantResult = await applyVariantForm(env.DB, id, form, parsed.data.currency, weightUnit, catalogOnly);
  if (variantResult.error) return fail(variantResult.error);
  copy.sync(locals.cfContext, id);
  details?.sync(locals.cfContext, id, publicId);

  // Re-embed for semantic search (no-op unless vector search is on).
  try {
    const updated = await getProduct(env.DB, id);
    if (updated) await indexProduct(updated);
  } catch (err) {
    console.error('Search index (update) failed:', err);
  }

  await purgeCacheTags([CACHE_TAG.catalog, CACHE_TAG.product(publicId)]);
  const changes: string[] = [];
  if (parsed.data.active !== existing.active) changes.push(parsed.data.active ? '已上架' : '已下架');
  if (url.slug !== existing.slug) changes.push('商品网址已更新');
  if ((seo.seo_title !== undefined && seo.seo_title !== existing.seo_title) ||
      (seo.meta_description !== undefined && seo.meta_description !== existing.meta_description)) changes.push('SEO 已更新');
  return productEditorResponse(request, request.headers.get('accept')?.includes('application/json')
    ? `/admin/products/${publicId}/edit?saved=1` : '/admin/products', undefined,
    changes.length ? `商品已保存，${changes.join('，')}。` : '商品已保存。');
};
