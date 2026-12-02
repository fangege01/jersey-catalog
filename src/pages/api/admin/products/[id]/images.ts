import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import {
  getProductByPublicId,
  listProductImages,
  deleteProductImageRow,
  setProductImageAlt,
  moveProductImage,
  reorderProductImages,
  makeImagePrimary,
  syncPrimaryImage,
} from '../../../../../features/products/db';
import { clearVariantImage } from '../../../../../features/products/variants';
import { attachMediaToProduct, getMediaByPublicId, deleteMediaRecord } from '../../../../../features/media/db';
import { getStorage } from '../../../../../features/storage';
import { parsePublicId } from '../../../../../features/ids/publicId';
import { CACHE_TAG } from '../../../../../features/cache/tags';
import { purgeCacheTags } from '../../../../../features/cache/purge';
import { productImageAlt, productImageFilenameFromKey } from '../../../../../features/products/imageSeo';
import { selectedProductWebp, storeProductWebp, strictProductWebp } from '../../../../../features/products/productImageUpload';
import { PRODUCT_IMAGE_BATCH, PRODUCT_IMAGE_BATCH_BYTES, ProductImageInputError } from '../../../../../features/products/webp';
import { confirmImageAlt, imageSuggestions, queueProductImages, validWorkflowImageAlt } from '../../../../../features/ai-products/review';
import { workflowSettings } from '../../../../../features/ai-products/settings';
import { dispatchAiWork, workflowError } from '../../../../../features/ai-products/workflow';
import type { SourceProduct } from '../../../../../features/ai-products/source';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const id=parsePublicId(params.id,'product');
  const product=id?await getProductByPublicId(env.DB,id):null;
  if(!product||product.active||
    !(await env.DB.prepare('SELECT 1 FROM ai_product_jobs WHERE product_id=?').bind(product.id).first())) {
    return new Response(null,{status:404});
  }
  return Response.json(await imageSuggestions(product.id),{headers:{'cache-control':'private, no-store'}});
};

// POST /api/admin/products/:id/images — manage a product's image gallery.
// :id is the prod_ public ID; gallery rows are addressed by their pimg_ public
// IDs and library items by med_ — numeric row ids are not accepted anywhere.
// The PRIMARY image is always the first one (lowest position), so every mutation
// re-syncs products.image_key to the gallery's first image.
//   _action=add      → upload one or more files, append to the gallery
//   _action=attach   → attach library media `media_id` (med_)
//   _action=reorder  → set the full order from drag-and-drop (fetch; 204)
//   _action=primary  → move image `image_id` (pimg_) to the front (→ primary)
//   _action=move     → swap image `image_id` up/down one slot
//   _action=alt      → set image `image_id`'s alt text
//   _action=delete   → remove image `image_id` (association only)
export const POST: APIRoute = async ({ request, params, redirect, locals }) => {
  const json = request.headers.get('accept')?.includes('application/json');
  const reject = (error: string, status: number) => Response.json({ error }, {
    status, headers: { 'cache-control': 'private, no-store' },
  });
  const publicId = parsePublicId(params.id, 'product');
  const product = publicId ? await getProductByPublicId(env.DB, publicId) : null;
  if (!publicId || !product) return json ? reject('商品记录不存在。', 404) : new Response('未找到记录。', { status: 404 });
  const id = product.id;

  const back = (msg?: string) =>
    redirect(
      `/admin/products/${publicId}/edit${msg ? `?error=${encodeURIComponent(msg)}` : ''}#gallery`,
      303,
    );

  const form = await request.formData();
  const action = String(form.get('_action'));
  const storage = getStorage();
  const purgeProduct = () =>
    purgeCacheTags([CACHE_TAG.catalog, CACHE_TAG.product(publicId)]);

  if (action === 'add' || action === 'attach') {
    const job=!product.active?await env.DB.prepare('SELECT id,source_json FROM ai_product_jobs WHERE product_id=?').bind(id)
      .first<{id:string;source_json:string|null}>():null;
    const packageInfo=job?.source_json?(JSON.parse(job.source_json) as SourceProduct|null)?.package:undefined;
    const uploaded: { id: number; image_key: string }[] = [];
    try {
      let files: File[];
      let originalName: string | undefined;
      if (action === 'attach') {
        const mediaPublicId = parsePublicId(form.get('media_id'), 'media');
        const media = mediaPublicId ? await getMediaByPublicId(env.DB, mediaPublicId) : null;
        if (!media) return back('素材已不存在，请重新选择。');
        const prepared = form.get('media_source');
        originalName = media.original_name;
        files = [await selectedProductWebp(storage, media, prepared instanceof File && prepared.size ? prepared : null)];
      } else {
        const selected = form.getAll('images').filter((file): file is File => file instanceof File && file.size > 0);
        if (!selected.length || selected.length > PRODUCT_IMAGE_BATCH ||
            selected.reduce((total, file) => total + file.size, 0) > PRODUCT_IMAGE_BATCH_BYTES) {
          return back('请选择 1 至 30 张图片，每批合计不得超过 60 MB。');
        }
        files = [];
        for (const file of selected) files.push(await strictProductWebp(file));
      }
      const gallery = await listProductImages(env.DB, id);
      const { banned } = packageInfo ? await workflowSettings() : { banned: [] };
      const savedAlts = new Set(gallery.map(image => (image.alt ?? '').trim().toLowerCase().replace(/\s+/gu, ' ')));
      const savedReferences = new Set(packageInfo ? (await imageSuggestions(id)).map(image => image.reference) : []);
      const uploadOrder = files.map(file => ({
        file,
        number: packageInfo && action === 'add' ? Number(/^(\d{1,2})\.webp$/i.exec(file.name)?.[1]) : NaN,
      }));
      const numbered = uploadOrder.every(entry => Number.isInteger(entry.number) && entry.number > 0);
      if (numbered) uploadOrder.sort((a, b) => a.number - b.number);
      for (const [index, { file, number }] of uploadOrder.entries()) {
        const media = await storeProductWebp(env.DB, storage, file, product.slug || product.name, gallery.length + index, originalName);
        uploaded.push(media);
        const previousImageCount = gallery.length + index;
        const packagePosition = numbered ? number : previousImageCount + 1;
        const referenceIndex = packageInfo?.alts.findIndex(entry => entry.position === packagePosition) ?? -1;
        const candidate = packageInfo?.alts[referenceIndex]?.alt ?? '';
        const normalized = candidate.trim().toLowerCase().replace(/\s+/gu, ' ');
        const autoSave = referenceIndex >= 0 && !savedReferences.has(referenceIndex) &&
          !savedAlts.has(normalized) && validWorkflowImageAlt(candidate, banned);
        const attached = await attachMediaToProduct(env.DB, id, media.id, autoSave ? candidate : '',
          autoSave ? { referenceIndex, previousImageCount } : undefined);
        if (!attached.ok) throw new ProductImageInputError(attached.error);
        if (autoSave) {
          savedAlts.add(normalized);
          savedReferences.add(referenceIndex);
        }
      }
      await syncPrimaryImage(env.DB, id);
    } catch (error) {
      if (uploaded.length) {
        try {
          await env.DB.batch(uploaded.map((item) =>
            env.DB.prepare('DELETE FROM product_images WHERE product_id = ? AND image_key = ?').bind(id, item.image_key)));
          await syncPrimaryImage(env.DB, id);
          for (const item of uploaded) {
            const key = await deleteMediaRecord(env.DB, item.id);
            if (key) await storage.delete(key);
          }
        } catch (cleanup) {
          console.error('Product image batch cleanup failed', id, cleanup);
        }
      }
      if (error instanceof ProductImageInputError) return back(error.message);
      console.error('Product image batch failed', id, error);
      return back('图片上传未完成，请重试。');
    }
    await purgeProduct();
    if (job&&!packageInfo) {
        const identify = queueProductImages(id, undefined, true).then(()=>dispatchAiWork())
          .catch(() => console.error('AI product image dispatch failed'));
        locals.cfContext?.waitUntil(identify);
    }
    return back();
  }

  // The remaining actions address this product's own gallery rows by pimg_
  // public ID; resolve them to row ids here — the writes stay integer.
  const gallery = await listProductImages(env.DB, id);
  const byPublicId = new Map(gallery.map((img) => [img.public_id ?? '', img]));

  // Bulk reorder from drag-and-drop (fetch). No single image_id; returns 204.
  if (action === 'reorder') {
    const ids = form
      .getAll('order')
      .map((v) => parsePublicId(v, 'productImage'))
      .map((pid) => (pid ? byPublicId.get(pid)?.id : undefined))
      .filter((n): n is number => n !== undefined);
    await reorderProductImages(env.DB, id, ids);
    await syncPrimaryImage(env.DB, id); // new first image becomes primary
    await purgeProduct();
    return new Response(null, { status: 204 });
  }

  const imagePublicId = parsePublicId(form.get('image_id'), 'productImage');
  const img = imagePublicId ? byPublicId.get(imagePublicId) : undefined;
  if (!img) return json ? reject('这张图片不存在或不属于当前商品。', 404) : back('未找到图片。');
  const imageId = img.id;

  if (action === 'seo' || action === 'alt') {
    const fail = (message: string, status: number) => json ? reject(message, status) : back(message);
    const filename = productImageFilenameFromKey(img.seo_alias ?? img.image_key);
    if (form.has('image_filename') && form.get('image_filename') !== filename) {
      return fail('图片文件已变更。请刷新后确认当前文件名。', 409);
    }
    const value = productImageAlt(form.get('alt'));
    if (!form.has('alt') || 'error' in value) return fail('error' in value ? value.error : '缺少 ALT 字段。', 422);
    let saved: { alt: string } | null;
    const confirmation=form.get('confirm_ai_alt')==='1';
    if(confirmation){
      const job=await env.DB.prepare(`SELECT COALESCE(json_array_length(source_json,'$.package.alts'),json_array_length(reference_json)) AS refs
        FROM ai_product_jobs WHERE product_id=?`)
        .bind(id).first<{refs:number}>();
      if(!job || product.active) return fail('此图片不属于待审核的 AI 草稿。',409);
      form.set('image',img.public_id??'');
      try {
        await confirmImageAlt(product,form,job.refs);
        saved={alt:value.alt};
      } catch(error) {
        return fail(workflowError(error),422);
      }
    } else {
      try {
        saved = await setProductImageAlt(env.DB, id, imageId, img.image_key, value.alt);
      } catch (error) {
        console.error('Product image ALT write failed', id, imageId, error);
        return fail('数据库未能保存图片 ALT，请重试。', 500);
      }
    }
    if (!saved) return fail('图片记录已移除，请刷新后重试。', 404);
    try {
      await purgeProduct();
    } catch {
      return fail('ALT 已写入，前台缓存更新失败。请重试。', 503);
    }
    return json ? Response.json({ imageId: imagePublicId, filename, alt: saved.alt }, {
      headers: { 'cache-control': 'private, no-store' },
    }) : back();
  }

  if (action === 'primary') {
    await makeImagePrimary(env.DB, id, imageId);
    await purgeProduct();
    return back();
  }

  if (action === 'move') {
    const dir = form.get('direction') === 'up' ? 'up' : 'down';
    await moveProductImage(env.DB, imageId, dir);
    await syncPrimaryImage(env.DB, id);
    await purgeProduct();
    return back();
  }

  if (action === 'delete') {
    // Drops the ASSOCIATION only. The file stays in the media library, where it
    // may still be used by another product, a page, or the logo — and where it
    // is deleted explicitly. Removing an image from one product must never
    // break it somewhere else.
    await deleteProductImageRow(env.DB, imageId);
    await clearVariantImage(env.DB, imageId); // drop dangling variant references
    await syncPrimaryImage(env.DB, id); // promotes the new first image (or null)
    await purgeProduct();
    return back();
  }

  return back('无法识别此操作。');
};
