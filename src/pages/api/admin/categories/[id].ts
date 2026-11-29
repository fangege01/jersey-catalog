import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import {
  updateCategory,
  deleteCategory,
  descendantIds,
  getCategoryByPublicId,
} from '../../../../features/categories/db';
import { categoryCover, parseCategoryForm } from '../../../../features/categories/form';
import { uniqueCategorySlug } from '../../../../features/categories/slug';
import { parsePublicId } from '../../../../features/ids/publicId';
import { CACHE_TAG } from '../../../../features/cache/tags';
import { purgeCacheTags } from '../../../../features/cache/purge';
import { saveCopyInEnglish } from '../../../../features/i18n/adminCopy';
import { translations } from '../../../../features/i18n/db';

export const prerender = false;

// POST /api/admin/categories/:id — update, or delete when `_action=delete`.
// :id is the cat_ public ID; numeric row ids are not accepted.
export const POST: APIRoute = async ({ request, params, redirect, locals }) => {
  const publicId = parsePublicId(params.id, 'category');
  const category = publicId ? await getCategoryByPublicId(env.DB, publicId) : null;
  if (!category || !publicId) return new Response('未找到记录。', { status: 404 });
  const id = category.id;

  const form = await request.formData();
  const fail = (msg: string) =>
    redirect(`/admin/categories/${publicId}/edit?error=${encodeURIComponent(msg)}`, 303);
  const action = String(form.get('_action') ?? '');

  if (action === 'delete') {
    if (!await deleteCategory(env.DB, id)) return fail('此分类仍关联商品，请先调整商品分类。');
    await purgeCacheTags([CACHE_TAG.catalog]);
    return redirect('/admin/categories', 303);
  }
  if (action === 'visibility' || action === 'position') {
    const raw = String(form.get('value') ?? '');
    if (action === 'visibility' ? !/^[01]$/.test(raw) : !/^\d{1,6}$/.test(raw)) return fail('请填写有效的分类状态或排序。');
    const statement = action === 'visibility' ? 'UPDATE categories SET enabled = ? WHERE id = ?'
      : 'UPDATE categories SET sort_order = ? WHERE id = ?';
    await env.DB.prepare(statement).bind(Number(raw), id).run();
    await purgeCacheTags([CACHE_TAG.catalog]);
    return redirect('/admin/categories', 303);
  }

  const parsed = parseCategoryForm(form);
  if ('error' in parsed) return fail(parsed.error);

  // The parent selector submits a cat_ public ID; resolve it once, here.
  let parentId: number | null = null;
  if (parsed.data.parentPublicId) {
    const parent = await getCategoryByPublicId(env.DB, parsed.data.parentPublicId);
    if (!parent || (parent.parent_id !== null && parent.id !== category.parent_id)) {
      return fail('请选择一级分类作为上级。');
    }
    parentId = parent.id;
  }

  // Cycle guard: a category can't be its own ancestor.
  if (parentId != null) {
    const blocked = new Set(await descendantIds(env.DB, id));
    if (blocked.has(parentId)) {
      return fail('不能将分类移到自身或其子分类下。');
    }
    if (parentId !== category.parent_id && blocked.size > 1) return fail('请先调整下属分类，再移动该分类。');
  }

  const cover = await categoryCover(env.DB, form);
  if ('error' in cover) return fail(cover.error!);
  const body = form.has('description') ? parsed.data.description : category.description ?? null;
  const legacy = parsed.data.chinese ? undefined : await saveCopyInEnglish(env.DB, env.AI, 'category',
      { title: parsed.data.name, body },
      { title: category.name, body: category.description ?? null, publicId });
  const prior = parsed.data.chineseOnly
    ? (await translations(env.DB, 'zh-CN', 'category', [publicId])).get(publicId)
    : undefined;
  // Keep existing storefront text if it was authored separately from the Chinese copy.
  const title = parsed.data.chineseOnly && category.name !== prior?.title
    ? category.name : legacy?.title ?? parsed.data.name;
  const description = parsed.data.chineseOnly && prior && (category.description ?? null) === prior.body
    ? parsed.data.chinese?.body : legacy ? legacy.body : body;
  const requestedSlug = parsed.data.slugInput;
  const slug = category.slug && (!requestedSlug || requestedSlug === category.slug)
    ? category.slug : await uniqueCategorySlug(env.DB, requestedSlug || title, id);
  const source = parsed.data.chinese ?? legacy?.source;
  await updateCategory(env.DB, id, {
    ...parsed.data, name: title, description,
    cover_media_id: cover.id === undefined ? category.cover_media_id : cover.id,
    seo_title: form.has('seo_title') ? parsed.data.seo_title : category.seo_title,
    meta_description: form.has('meta_description') ? parsed.data.meta_description : category.meta_description,
    enabled: parsed.data.enabled ?? category.enabled,
    sort_order: parsed.data.sort_order ?? category.sort_order,
    robots_index: parsed.data.robots_index ?? category.robots_index,
    robots_follow: parsed.data.robots_follow ?? category.robots_follow,
    slug,
    parent_id: parentId,
  }, source && { publicId, source });
  legacy?.sync(locals.cfContext, id);
  await purgeCacheTags([CACHE_TAG.catalog]);
  return redirect('/admin/categories', 303);
};
