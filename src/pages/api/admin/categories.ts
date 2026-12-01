import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { createCategory, getCategoryByPublicId } from '../../../features/categories/db';
import { categoryCover, parseCategoryForm, validateStandardCategory } from '../../../features/categories/form';
import { categorySlugTaken, uniqueCategorySlug } from '../../../features/categories/slug';
import { categoryDraftPrefix, categoryEnglishName, validManualCategorySlug } from '../../../features/categories/translationCopy';
import { standardCategoryIdentity } from '../../../features/categories/taxonomy';
import { invalidateCategoryContent, queueMissingCategoryTranslations, scheduleCategoryTranslations } from '../../../features/categories/translation';
import { saveCopyInEnglish } from '../../../features/i18n/adminCopy';

export const prerender = false;

const fail = (msg: string) => `/admin/categories/new?error=${encodeURIComponent(msg)}`;

// POST /api/admin/categories — create a category, then redirect to the list.
export const POST: APIRoute = async ({ request, redirect, locals }) => {
  const form = await request.formData();
  if (form.get('_action') === 'translate-missing') {
    const count = await queueMissingCategoryTranslations();
    if (count) scheduleCategoryTranslations(locals.cfContext);
    return redirect(`/admin/categories?translationQueued=${count}`, 303);
  }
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
  const invalidParent = parsed.data.chineseOnly ? await validateStandardCategory(env.DB, parsed.data.name, parentId) : null;
  if (invalidParent) return redirect(fail(invalidParent), 303);

  const cover = await categoryCover(env.DB, form);
  if ('error' in cover) return redirect(fail(cover.error!), 303);
  const legacy = parsed.data.chinese ? undefined :
    await saveCopyInEnglish(env.DB, env.AI, 'category', { title: parsed.data.name, body: parsed.data.description });
  const source = parsed.data.chinese;
  const title = parsed.data.chineseOnly ? categoryEnglishName(parsed.data.name) : legacy?.title ?? parsed.data.name;
  const requested = parsed.data.slugInput;
  if (requested && (!validManualCategorySlug(requested) || await categorySlugTaken(env.DB, requested))) {
    return redirect(fail('此网址别名无效、已使用或已保留，请填写其他英文别名。'), 303);
  }
  const slug = requested || (title ? await uniqueCategorySlug(env.DB, title) : categoryDraftPrefix + crypto.randomUUID());
  const needsTranslation = !!source && parsed.data.chineseOnly && (!title || !!source.body || !!source.seoTitle || !!source.metaDescription);
  let id: number;
  try {
    id = await createCategory(env.DB, {
      ...parsed.data, name: title,
      description: parsed.data.chineseOnly ? null : legacy ? legacy.body : parsed.data.description,
      cover_media_id: cover.id,
      slug,
      parent_id: parentId,
      standard_key: parsed.data.chineseOnly ? standardCategoryIdentity(parsed.data.name) || null : null,
    }, source ?? legacy?.source, source && parsed.data.chineseOnly ? { status: needsTranslation ? 'pending' : 'done', manual: false } : undefined);
  } catch (error) {
    if (error instanceof Error && /categories\.standard_key/i.test(error.message)) return redirect(fail('此标准分类已存在，请编辑已有分类。'), 303);
    if (error instanceof Error && /categories\.slug|category slug is reserved/i.test(error.message)) return redirect(fail('此网址别名已使用或已保留，请重试。'), 303);
    throw error;
  }
  legacy?.sync(locals.cfContext, id);
  if (needsTranslation) scheduleCategoryTranslations(locals.cfContext, id);
  await invalidateCategoryContent();
  return redirect('/admin/categories', 303);
};
