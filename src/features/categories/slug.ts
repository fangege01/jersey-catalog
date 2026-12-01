import type { D1Database } from '@cloudflare/workers-types';
import { categorySlugCandidate } from './translationCopy';

export function categorySlugBase(input: string): string {
  return categorySlugCandidate(input);
}

export async function categorySlugTaken(db: D1Database, slug: string, excludeId?: number) {
  return !!await db.prepare(`SELECT id FROM categories WHERE slug = ?1 AND id IS NOT ?2
    UNION ALL SELECT category_id FROM category_slug_redirects WHERE slug = ?1 AND category_id IS NOT ?2 LIMIT 1`)
    .bind(slug, excludeId ?? null).first();
}

/**
 * Return a slug unique across categories, appending -2, -3, … on collision.
 * Pass excludeId when updating so a category doesn't collide with itself.
 */
export async function uniqueCategorySlug(
  db: D1Database,
  base: string,
  excludeId?: number,
): Promise<string> {
  const slug = categorySlugBase(base);
  if (!slug) throw new Error('请填写有效的英文网址别名。');
  let candidate = slug;
  let n = 1;
  while (true) {
    if (!await categorySlugTaken(db, candidate, excludeId)) return candidate;
    n += 1;
    candidate = `${slug.slice(0, 109 - String(n).length).replace(/-+$/u, '')}-${n}`;
  }
}
