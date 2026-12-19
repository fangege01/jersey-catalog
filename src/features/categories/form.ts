import { containsChinese, englishCategoryText } from './translationCopy';
import { parsePublicId } from '../ids/publicId';
import type { D1Database } from '@cloudflare/workers-types';
import { getMediaByPublicId } from '../media/db';
import { listCategories, type Category, type ChineseCategoryCopy } from './db';
import { translations } from '../i18n/db';
import { categoryParentError, standardCategoryIdentity } from './taxonomy';

// Keep the existing bilingual API. The single editor only overrides explicitly changed
// English fields so saving a legacy record cannot erase its confirmed translation.
export function applyCategoryInput(form: FormData, saved?: Category, manual = false, prior?: ChineseCategoryCopy) {
  if (form.get('single_copy') !== '1' || form.has('name')) return;
  const fields = ['name', 'description', 'seo_title', 'meta_description'] as const;
  const original = [prior?.title, prior?.body, prior?.seoTitle, prior?.metaDescription];
  const input = fields.map(key => String(form.get(key + '_zh') ?? '').trim());
  if (!input[0]) return;
  const mixed = input.some(containsChinese);
  if (mixed && (!manual || !saved || !englishCategoryText(saved.name))) return;
  let updated = !saved;
  const values = fields.map((key, i) => {
    const value = input[i];
    if (saved && (!form.has(key + '_zh') || containsChinese(value) ||
        value === (original[i] ?? '').trim() || (!value && !original[i]))) {
      return saved[key] ?? '';
    }
    updated = true;
    return value;
  });
  if (updated) fields.forEach((key, i) => form.set(key, values[i]));
}

/** Parsed category form fields (slug + parent resolved by the endpoint). */
export interface ParsedCategoryForm {
  name: string;
  chineseOnly: boolean;
  slugInput: string;
  /** cat_ public ID from the parent selector; resolved to a row id at the boundary. */
  parentPublicId: string | null;
  description: string | null;
  seo_title: string | null;
  meta_description: string | null;
  chinese?: ChineseCategoryCopy;
  enabled?: number;
  sort_order?: number;
  robots_index?: number;
  robots_follow?: number;
}

export function parseCategoryForm(
  form: FormData,
): { data: ParsedCategoryForm } | { error: string } {
  const chineseOnly = !form.has('name') && form.has('name_zh');
  const name = String(form.get(chineseOnly ? 'name_zh' : 'name') ?? '').trim();
  if (!name) return { error: '请填写分类名称。' };

  if (form.has('name_zh') && !String(form.get('name_zh') ?? '').trim()) return {error:'请填写中文名称。'};
  if (form.has('name_zh') && !chineseOnly && ['name','description','seo_title','meta_description'].some(key => /[一-鿿]/.test(String(form.get(key) ?? '')))) return {error:'英文内容请使用英文填写。'};
  const slugInput = String(form.get('slug') ?? '').trim();

  // The selector submits cat_ public IDs; numeric ids are not accepted.
  const parentRaw = String(form.get('parent_id') ?? '').trim();
  let parentPublicId: string | null = null;
  if (parentRaw) {
    parentPublicId = parsePublicId(parentRaw, 'category');
    if (!parentPublicId) return { error: '所选上级分类无效。' };
  }

  const description = String(form.get('description') ?? '').trim() || null;
  const seo_title = String(form.get('seo_title') ?? '').trim() || null;
  const meta_description = String(form.get('meta_description') ?? '').trim() || null;
  const chinese = form.has('name_zh') ? {
    title: String(form.get('name_zh') ?? '').trim(),
    body: String(form.get('description_zh') ?? '').trim() || null,
    seoTitle: String(form.get('seo_title_zh') ?? '').trim() || null,
    metaDescription: String(form.get('meta_description_zh') ?? '').trim() || null,
  } : undefined;
  const enabled = !form.has('enabled') ? undefined : form.get('enabled') === '1' ? 1 : 0;
  const sort_order = form.has('sort_order') ? Number(form.get('sort_order')) : undefined;
  const robots_index = !form.has('robots_index') ? undefined : form.get('robots_index') === '1' ? 1 : 0;
  const robots_follow = !form.has('robots_follow') ? undefined : form.get('robots_follow') === '1' ? 1 : 0;
  if (sort_order !== undefined && (!Number.isInteger(sort_order) || sort_order < 0 || sort_order > 999999)) {
    return { error: '排序须为 0 至 999999 的整数。' };
  }
  if (name.length > 150 || (description?.length ?? 0) > 4000 ||
      (seo_title?.length ?? 0) > 200 || (meta_description?.length ?? 0) > 500 ||
      (chinese && (chinese.title.length > 150 || (chinese.body?.length ?? 0) > 4000 ||
        (chinese.seoTitle?.length ?? 0) > 200 || (chinese.metaDescription?.length ?? 0) > 500))) {
    return { error: '分类名称、介绍或 SEO 文案超出长度限制。' };
  }
  return { data: { name, chineseOnly, slugInput, parentPublicId, description, seo_title, meta_description, chinese, enabled, sort_order, robots_index, robots_follow } };
}

export async function categoryCover(db: D1Database, form: FormData) {
  const value = String(form.get('cover_media_id') ?? '').trim();
  if (!value) return { id: form.has('cover_media_id') ? null : undefined };
  const publicId = parsePublicId(value, 'media');
  const media = publicId ? await getMediaByPublicId(db, publicId) : null;
  return media ? { id: media.id } : { error: '所选封面图片已不存在。' };
}

export async function validateStandardCategory(db: D1Database, name: string, parentId: number | null, existing?: Category, priorName?: string) {
  const cats = await listCategories(db);
  const copy = await translations(db, 'zh-CN', 'category', cats.map(row => row.public_id));
  const identity = standardCategoryIdentity(name);
  const label = (row: Category) => copy.get(row.public_id ?? '')?.title || row.name;
  const parentRow = cats.find(row => row.id === parentId);
  const root = cats.find(row => row.id === parentRow?.parent_id);
  if (parentId !== null && (!parentRow || parentRow.id === existing?.id ||
    (parentRow.parent_id !== null && (!root || root.parent_id !== null || root.id === existing?.id)))) return '请选择有效上级，最多支持三级分类。';
  // Historical relationships stay editable until an administrator changes the name or parent.
  if (existing?.parent_id === parentId && (name === priorName || (parentId === null && !identity && !standardCategoryIdentity(priorName ?? '')))) return null;
  if (identity && cats.some(row => row.id !== existing?.id &&
      [row.name, label(row)].some(candidate => standardCategoryIdentity(candidate) === identity))) {
    return '此标准分类已存在，请编辑已有分类。';
  }
  const parent = parentRow;
  const parentName = parent && (standardCategoryIdentity(label(parent)) ? label(parent) : parent.name);
  const resolvedParent = parent?.slug === 'national-teams' ? '国家队' : parentName;
  return categoryParentError(name, resolvedParent, root && (root.name || label(root)));
}
