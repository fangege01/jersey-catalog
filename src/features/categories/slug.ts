import type { D1Database } from '@cloudflare/workers-types';
import { slugify } from '../products/slug';

export function categorySlugBase(input: string): string {
  return slugify(input, 'category');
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
  let candidate = slug;
  let n = 1;
  while (true) {
    const row = await db
      .prepare(
        `SELECT id FROM categories WHERE slug = ?1${excludeId ? ' AND id != ?2' : ''}
         UNION ALL SELECT category_id FROM category_slug_redirects WHERE slug = ?1${excludeId ? ' AND category_id != ?2' : ''} LIMIT 1`,
      )
      .bind(...(excludeId ? [candidate, excludeId] : [candidate]))
      .first<{ id: number }>();
    if (!row) return candidate;
    n += 1;
    candidate = `${slug}-${n}`;
  }
}
