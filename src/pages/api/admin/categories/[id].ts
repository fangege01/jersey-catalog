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
import { applyCategoryInput, categoryCover, parseCategoryForm, validateStandardCategory } from '../../../../features/categories/form';
import { categorySlugTaken } from '../../../../features/categories/slug';
import { englishCategoryText, validManualCategorySlug } from '../../../../features/categories/translationCopy';
import { isSystemRoot, standardCategoryIdentity } from '../../../../features/categories/taxonomy';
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

  const protectedRoot = isSystemRoot(category);
  if (action === 'delete') {
    if (protectedRoot) return fail('系统根分类不能删除。');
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
  if (action === 'retry-translation') {
    const queued = await env.DB.prepare(`UPDATE category_translation_jobs SET revision=?, status='pending', attempts=0,
      available_at=unixepoch(), error=NULL WHERE category_id=? AND status='failed' AND manual=0 RETURNING category_id`)
      .bind(crypto.randomUUID(), id).first();
    if (!queued) return fail('仅失败且没有已确认译文的自动翻译可以重试。');
    scheduleCategoryTranslations(locals.cfContext, id);
    return redirect(`/admin/categories/${publicId}/edit`, 303);
  }

  applyCategoryInput(form, category, !!state?.manual || (!state && !!englishCategoryText(category.name)), originalCategoryCopy(category, prior));
  const parsed = parseCategoryForm(form);
  if ('error' in parsed) return fail(parsed.error);

  // The parent selector submits a cat_ public ID; resolve it once, here.
  let parentId: number | null = null;
  if (parsed.data.parentPublicId) {
    const parent = await getCategoryByPublicId(env.DB, parsed.data.parentPublicId);
    if (!parent) {
      return fail('请选择有效的上级分类。');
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
  const label = parsed.data.chinese?.title || parsed.data.name;
  if (protectedRoot && (parentId !== null || (standardCategoryIdentity(category.name) && ['national-teams','club-teams','football-leagues'].includes(category.slug) && parsed.data.slugInput && parsed.data.slugInput !== category.slug)
    || (!parsed.data.chineseOnly && standardCategoryIdentity(parsed.data.name) !== standardCategoryIdentity(category.name))
    || standardCategoryIdentity(label) !== standardCategoryIdentity(category.name))) return fail('请保留系统根分类的名称、层级和网址。');
  const invalidParent = await validateStandardCategory(env.DB, label, parentId, category, prior?.title ?? category.name);
  if (invalidParent) return fail(invalidParent);
  const body = form.has('description') ? parsed.data.description : category.description ?? null;
  const legacy = parsed.data.chinese ? undefined : await saveCopyInEnglish(env.DB, env.AI, 'category',
      { title: parsed.data.name, body },
      { title: category.name, body: category.description ?? null, publicId });
  const source = parsed.data.chinese ?? legacy?.source;
  const title = parsed.data.chineseOnly ? category.name : legacy?.title ?? parsed.data.name;
  const description = parsed.data.chineseOnly ? category.description : legacy ? legacy.body : body;
  const requestedSlug = parsed.data.slugInput;
  if (requestedSlug && requestedSlug !== category.slug && (!validManualCategorySlug(requestedSlug) || await categorySlugTaken(env.DB, requestedSlug, id))) {
    return fail('此网址别名无效、已使用或已保留，请填写其他英文别名。');
  }
  const slug = requestedSlug || category.slug;
  const oldSource = originalCategoryCopy(category, prior);
  const changed = parsed.data.chinese && (!prior || (!state && !englishCategoryText(category.name)) || JSON.stringify(parsed.data.chinese) !== JSON.stringify(oldSource));
  const protectedCopy = !!state?.manual || (!state && !!englishCategoryText(category.name));
  const change: CategoryTranslationChange | undefined = parsed.data.chinese && !parsed.data.chineseOnly ? {status:'done',manual:true} : changed ? { status: protectedCopy ? 'stale' : 'pending', manual: protectedCopy } : undefined;
  try {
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
      standard_key: label !== oldSource.title ? standardCategoryIdentity(label) || null : undefined,
    }, source && { publicId, source }, change, {
      english: parsed.data.chineseOnly,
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
