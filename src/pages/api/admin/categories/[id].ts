import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import {
  updateCategory,
  deleteCategory,
  descendantIds,
  getCategoryByPublicId,
  categoryTranslationStates,
  type CategoryTranslationChange,
} from '../../../../features/categories/db';
import { categoryCover, parseCategoryForm, validateStandardCategory } from '../../../../features/categories/form';
import { categorySlugTaken, uniqueCategorySlug } from '../../../../features/categories/slug';
import { categoryDraftPrefix, englishCategoryText, validManualCategorySlug } from '../../../../features/categories/translationCopy';
import { standardCategoryIdentity } from '../../../../features/categories/taxonomy';
import { invalidateCategoryContent, originalCategoryCopy, scheduleCategoryTranslations } from '../../../../features/categories/translation';
import { parsePublicId } from '../../../../features/ids/publicId';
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
    if (!await deleteCategory(env.DB, id)) return fail('此分类仍关联商品或有子分类，请先解除关联。');
    await invalidateCategoryContent();
    return redirect('/admin/categories', 303);
  }
  if (action === 'visibility' || action === 'position') {
    const raw = String(form.get('value') ?? '');
    if (action === 'visibility' ? !/^[01]$/.test(raw) : !/^\d{1,6}$/.test(raw)) return fail('请填写有效的分类状态或排序。');
    const statement = action === 'visibility' ? 'UPDATE categories SET enabled = ? WHERE id = ?'
      : 'UPDATE categories SET sort_order = ? WHERE id = ?';
    await env.DB.prepare(statement).bind(Number(raw), id).run();
    await invalidateCategoryContent();
    return redirect('/admin/categories', 303);
  }

  const [sourceRows, states] = await Promise.all([
    translations(env.DB, 'zh-CN', 'category', [publicId]), categoryTranslationStates(env.DB),
  ]);
  const prior = sourceRows.get(publicId);
  const state = states.get(id);
  if (action === 'translate') {
    if (state?.status === 'running' || state?.status === 'pending') return fail('翻译已经在处理，请稍后刷新。');
    if (state?.manual && form.get('confirm_retranslation') !== '1') return fail('请确认用自动译文替换人工译文。');
    const original = originalCategoryCopy(category, prior);
    if (!original.title) return fail('请先保存中文分类名称。');
    // Touch the job and source only. A translation request must not rewrite the editable fields.
    await env.DB.batch([
      ...(!prior ? [env.DB.prepare(`INSERT OR IGNORE INTO storefront_translations (locale, entity, public_id, title, body)
        VALUES ('zh-CN', 'category', ?, ?, ?)`).bind(publicId, original.title, original.body)] : []),
      env.DB.prepare(`INSERT INTO category_translation_jobs(category_id,revision,status) VALUES (?,?,'pending')
        ON CONFLICT(category_id) DO UPDATE SET revision=excluded.revision,status='pending',attempts=0,
        available_at=unixepoch(),error=NULL WHERE status NOT IN ('pending','running')`).bind(id, crypto.randomUUID()),
    ]);
    scheduleCategoryTranslations(locals.cfContext, id);
    return redirect(`/admin/categories/${publicId}/edit`, 303);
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
  const invalidParent = parsed.data.chineseOnly ? await validateStandardCategory(env.DB, parsed.data.name, parentId, category, prior?.title ?? category.name) : null;
  if (invalidParent) return fail(invalidParent);
  const body = form.has('description') ? parsed.data.description : category.description ?? null;
  const legacy = parsed.data.chinese ? undefined : await saveCopyInEnglish(env.DB, env.AI, 'category',
      { title: parsed.data.name, body },
      { title: category.name, body: category.description ?? null, publicId });
  const source = parsed.data.chinese ?? legacy?.source;
  const manual = form.get('save_english') === '1';
  const english = manual ? ['english_name', 'english_description', 'english_seo_title', 'english_meta_description']
    .map(key => String(form.get(key) ?? '').trim()) : [];
  if (manual && (!english[0] || english.some((value, i) => !!value && (!englishCategoryText(value) || value.length > [150,4000,200,500][i])))) {
    return fail('请填写有效的英文译文和分类名称，并检查长度限制。');
  }
  const title = manual ? english[0] : parsed.data.chineseOnly ? category.name : legacy?.title ?? parsed.data.name;
  const description = manual ? english[1] || null : parsed.data.chineseOnly ? category.description : legacy ? legacy.body : body;
  const requestedSlug = parsed.data.slugInput;
  if (requestedSlug && requestedSlug !== category.slug && (!validManualCategorySlug(requestedSlug) || await categorySlugTaken(env.DB, requestedSlug, id))) {
    return fail('此网址别名无效、已使用或已保留，请填写其他英文别名。');
  }
  const slug = requestedSlug || (manual && category.slug.startsWith(categoryDraftPrefix)
    ? await uniqueCategorySlug(env.DB, title, id) : category.slug);
  const oldSource = originalCategoryCopy(category, prior);
  const changed = parsed.data.chinese && (!prior || JSON.stringify(parsed.data.chinese) !== JSON.stringify(oldSource));
  const protectedCopy = !!state?.manual || (!state && !!englishCategoryText(category.name));
  const change: CategoryTranslationChange | undefined = manual ? { status: 'done', manual: true }
    : changed ? { status: protectedCopy ? 'stale' : 'pending', manual: protectedCopy } : undefined;
  try {
    await updateCategory(env.DB, id, {
      ...parsed.data, name: title, description,
      cover_media_id: cover.id === undefined ? category.cover_media_id : cover.id,
      seo_title: manual ? english[2] || null : form.has('seo_title') ? parsed.data.seo_title : category.seo_title,
      meta_description: manual ? english[3] || null : form.has('meta_description') ? parsed.data.meta_description : category.meta_description,
      enabled: parsed.data.enabled ?? category.enabled,
      sort_order: parsed.data.sort_order ?? category.sort_order,
      robots_index: parsed.data.robots_index ?? category.robots_index,
      robots_follow: parsed.data.robots_follow ?? category.robots_follow,
      slug,
      parent_id: parentId,
      standard_key: parsed.data.chineseOnly && parsed.data.name !== oldSource.title ? standardCategoryIdentity(parsed.data.name) || null : undefined,
    }, source && { publicId, source }, change, {
      english: parsed.data.chineseOnly && !manual,
      slug: slug === category.slug,
    });
  } catch (error) {
    if (error instanceof Error && /categories\.standard_key/i.test(error.message)) return fail('此标准分类已存在，请编辑已有分类。');
    if (error instanceof Error && /categories\.slug|category slug is reserved/i.test(error.message)) return fail('此网址别名已使用或已保留，请重试。');
    throw error;
  }
  legacy?.sync(locals.cfContext, id);
  if (change?.status === 'pending') scheduleCategoryTranslations(locals.cfContext, id);
  await invalidateCategoryContent();
  return redirect('/admin/categories', 303);
};
