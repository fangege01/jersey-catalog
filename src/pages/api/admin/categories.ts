import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { createCategory, getCategoryByPublicId } from '../../../features/categories/db';
import { categoryCover, parseCategoryForm } from '../../../features/categories/form';
import { uniqueCategorySlug } from '../../../features/categories/slug';
import { CACHE_TAG } from '../../../features/cache/tags';
import { purgeCacheTags } from '../../../features/cache/purge';
import { saveCopyInEnglish } from '../../../features/i18n/adminCopy';

export const prerender = false;

const fail = (msg: string) => `/admin/categories/new?error=${encodeURIComponent(msg)}`;

// POST /api/admin/categories — create a category, then redirect to the list.
export const POST: APIRoute = async ({ request, redirect, locals }) => {
  const form = await request.formData();
  const parsed = parseCategoryForm(form);
  if ('error' in parsed) return redirect(fail(parsed.error), 303);

  // The parent selector submits a cat_ public ID; resolve it to the row id here
  // at the boundary — relationship writes stay integer internally.
  let parentId: number | null = null;
  if (parsed.data.parentPublicId) {
    const parent = await getCategoryByPublicId(env.DB, parsed.data.parentPublicId);
    if (!parent || parent.parent_id !== null) return redirect(fail('请选择一级分类作为上级。'), 303);
    parentId = parent.id;
  }

  const cover = await categoryCover(env.DB, form);
  if ('error' in cover) return redirect(fail(cover.error!), 303);
  const legacy = parsed.data.chinese ? undefined :
    await saveCopyInEnglish(env.DB, env.AI, 'category', { title: parsed.data.name, body: parsed.data.description });
  const title = legacy?.title ?? parsed.data.name;
  const slug = await uniqueCategorySlug(env.DB, parsed.data.slugInput || title);
  const id = await createCategory(env.DB, {
    ...parsed.data, name: title,
    description: parsed.data.chineseOnly ? parsed.data.chinese?.body : legacy ? legacy.body : parsed.data.description,
    cover_media_id: cover.id,
    slug,
    parent_id: parentId,
  }, parsed.data.chinese ?? legacy?.source);
  legacy?.sync(locals.cfContext, id);
  await purgeCacheTags([CACHE_TAG.catalog]);
  return redirect('/admin/categories', 303);
};
