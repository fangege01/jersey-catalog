import type { D1Database } from '@cloudflare/workers-types';
import { sourceCopyStatement, type SourceCopy } from '../i18n/db.ts';
import type { Product } from '../products/db';
import { withPublicId } from '../ids/publicId.ts';
import type { TranslationStatus } from './translationCopy';

export type ChineseCategoryCopy = SourceCopy & { seoTitle: string | null; metaDescription: string | null };
export type CategoryTranslationChange = { status: TranslationStatus; manual: boolean };

function translationChangeStatement(db: D1Database, publicId: string, change: CategoryTranslationChange) {
  return db.prepare(`INSERT INTO category_translation_jobs (category_id, revision, status, manual)
    SELECT id, ?, ?, ? FROM categories WHERE public_id = ?
    ON CONFLICT(category_id) DO UPDATE SET revision=excluded.revision, status=excluded.status,
    manual=excluded.manual, attempts=0, available_at=unixepoch(), error=NULL`)
    .bind(crypto.randomUUID(), change.status, Number(change.manual), publicId);
}

export async function categoryTranslationStates(db: D1Database) {
  const { results } = await db.prepare('SELECT category_id, status, manual, error FROM category_translation_jobs')
    .all<{category_id: number; status: TranslationStatus; manual: number; error: string | null}>();
  return new Map(results.map(row => [row.category_id, row]));
}

function categoryCopyStatement(db: D1Database, publicId: string, copy: SourceCopy | ChineseCategoryCopy) {
  if (!('seoTitle' in copy)) return sourceCopyStatement(db, 'category', publicId, copy);
  const seo = JSON.stringify({ categorySeo: { title: copy.seoTitle, description: copy.metaDescription } });
  return db.prepare(`
    INSERT INTO storefront_translations (locale, entity, public_id, title, body, publication_json, revision, updated_at)
    VALUES ('zh-CN', 'category', ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
    ON CONFLICT(locale, entity, public_id) DO UPDATE SET title=excluded.title, body=excluded.body,
      publication_json=json_patch(CASE WHEN json_valid(storefront_translations.publication_json)
        THEN storefront_translations.publication_json ELSE '{}' END, excluded.publication_json),
      revision=storefront_translations.revision + 1, updated_at=CURRENT_TIMESTAMP
  `).bind(publicId, copy.title, copy.body, seo);
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  public_id: string | null;
  created_at: string;
  description?: string | null;
  seo_title?: string | null;
  meta_description?: string | null;
  cover_media_id?: number | null;
  enabled?: number;
  sort_order?: number;
  robots_index?: number;
  robots_follow?: number;
}

export interface CategoryNode extends Category {
  depth: number;
  children: CategoryNode[];
}

/** A depth-tagged flat row, for indented <select> options / checkboxes. */
export interface CategoryOption {
  id: number;
  public_id: string | null;
  name: string;
  slug: string;
  depth: number;
  parent_id?: number | null;
}

export interface CategoryFields {
  name: string;
  slug: string;
  parent_id: number | null;
  description?: string | null;
  seo_title?: string | null;
  meta_description?: string | null;
  cover_media_id?: number | null;
  enabled?: number;
  sort_order?: number;
  robots_index?: number;
  robots_follow?: number;
  standard_key?: string | null;
}

export async function listCategories(db: D1Database): Promise<Category[]> {
  const { results } = await db
    .prepare('SELECT * FROM categories ORDER BY sort_order, name')
    .all<Category>();
  return results ?? [];
}

/** A disabled ancestor also removes its descendants from storefront navigation and indexing. */
export const VISIBLE_CATEGORIES = `visible(id) AS (
    SELECT id FROM categories WHERE parent_id IS NULL AND enabled = 1 AND name <> ''
    UNION
    SELECT c.id FROM categories c JOIN visible v ON c.parent_id = v.id WHERE c.enabled = 1 AND c.name <> ''
  )`;

export async function listPublicCategories(db: D1Database): Promise<Category[]> {
  const { results } = await db.prepare(`WITH RECURSIVE ${VISIBLE_CATEGORIES}
    SELECT * FROM categories WHERE id IN (SELECT id FROM visible) ORDER BY sort_order, name`).all<Category>();
  return results;
}

export async function getCategory(db: D1Database, id: number): Promise<Category | null> {
  return db.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first<Category>();
}

export async function getCategoryBySlug(db: D1Database, slug: string): Promise<Category | null> {
  return db.prepare('SELECT * FROM categories WHERE slug = ?').bind(slug).first<Category>();
}

/** Category by its prefixed public ID (boundary resolution; null if missing). */
export async function getCategoryByPublicId(
  db: D1Database,
  publicId: string,
): Promise<Category | null> {
  return db.prepare('SELECT * FROM categories WHERE public_id = ?').bind(publicId).first<Category>();
}

/** Categories for many public IDs in one boundary-resolution read. */
export async function getCategoriesByPublicIds(
  db: D1Database,
  publicIds: string[],
): Promise<Category[]> {
  if (publicIds.length === 0) return [];
  const placeholders = publicIds.map(() => '?').join(',');
  const { results } = await db
    .prepare(`SELECT * FROM categories WHERE public_id IN (${placeholders})`)
    .bind(...publicIds)
    .all<Category>();
  return results ?? [];
}

export async function createCategory(db: D1Database, c: CategoryFields, source?: SourceCopy | ChineseCategoryCopy, change?: CategoryTranslationChange): Promise<number> {
  return withPublicId('category', async (publicId) => {
    const insert = db
      .prepare(`INSERT INTO categories (name, slug, parent_id, public_id, description, seo_title, meta_description, cover_media_id, enabled, sort_order, robots_index, robots_follow, standard_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
      .bind(c.name, c.slug, c.parent_id, publicId, c.description ?? null, c.seo_title ?? null, c.meta_description ?? null,
        c.cover_media_id ?? null, c.enabled ?? 1, c.sort_order ?? 0, c.robots_index ?? 1, c.robots_follow ?? 1, c.standard_key ?? null);
    const row = source ? (await db.batch<{ id: number }>([insert, categoryCopyStatement(db, publicId, source),
      ...(change ? [translationChangeStatement(db, publicId, change)] : [])]))[0].results[0]
      : await insert.first<{ id: number }>();
    return row!.id;
  });
}

export async function updateCategory(db: D1Database, id: number, c: CategoryFields, copy?: { publicId: string; source: SourceCopy | ChineseCategoryCopy }, change?: CategoryTranslationChange, preserve: { english?: boolean; slug?: boolean } = {}): Promise<void> {
  const update = db
    .prepare(`UPDATE categories SET ${preserve.english ? '' : 'name = ?, description = ?, seo_title = ?, meta_description = ?,'}
      ${preserve.slug ? '' : 'slug = ?,'} ${c.standard_key === undefined ? '' : 'standard_key = ?,'} parent_id = ?,
      cover_media_id = ?, enabled = ?, sort_order = ?, robots_index = ?, robots_follow = ? WHERE id = ?`)
    .bind(...(preserve.english ? [] : [c.name, c.description ?? null, c.seo_title ?? null, c.meta_description ?? null]),
      ...(preserve.slug ? [] : [c.slug]), ...(c.standard_key === undefined ? [] : [c.standard_key]), c.parent_id,
      c.cover_media_id ?? null, c.enabled ?? 1, c.sort_order ?? 0, c.robots_index ?? 1, c.robots_follow ?? 1, id);
  if (copy) await db.batch([update, categoryCopyStatement(db, copy.publicId, copy.source),
    ...(change ? [translationChangeStatement(db, copy.publicId, change)] : [])]);
  else await update.run();
}

/**
 * Categories must be unassigned and have no children. A cover is a library reference.
 */
export async function deleteCategory(db: D1Database, id: number): Promise<boolean> {
  const cat = await getCategory(db, id);
  if (!cat) return false;
  const unassigned = `NOT EXISTS(SELECT 1 FROM product_categories WHERE category_id = ?1)
    AND NOT EXISTS(SELECT 1 FROM products WHERE catalog_category_id = ?1)
    AND NOT EXISTS(SELECT 1 FROM categories WHERE parent_id = ?1)`;
  const results = await db.batch<{ id: number }>([
    db.prepare(`DELETE FROM categories WHERE id = ?1 AND ${unassigned} RETURNING id`).bind(id),
    db.prepare(`DELETE FROM storefront_translations WHERE entity = 'category' AND public_id = ?1
      AND NOT EXISTS(SELECT 1 FROM categories WHERE id = ?2)`).bind(cat.public_id, id),
  ]);
  return results[0].results[0]?.id === id;
}

/** All descendant ids of a category, including itself (recursive CTE). */
export async function descendantIds(db: D1Database, id: number): Promise<number[]> {
  const { results } = await db
    .prepare(
      `WITH RECURSIVE sub(id) AS (
         SELECT id FROM categories WHERE id = ?1
         UNION
         SELECT c.id FROM categories c JOIN sub ON c.parent_id = sub.id
       )
       SELECT id FROM sub`,
    )
    .bind(id)
    .all<{ id: number }>();
  return (results ?? []).map((r) => r.id);
}

/** Ancestor chain from root down to the category itself (for breadcrumbs). */
export async function ancestors(db: D1Database, id: number): Promise<Category[]> {
  const { results } = await db
    .prepare(
      `WITH RECURSIVE up(id, parent_id, depth) AS (
         SELECT id, parent_id, 0 FROM categories WHERE id = ?1
         UNION ALL
         SELECT c.id, c.parent_id, up.depth + 1
         FROM categories c JOIN up ON c.id = up.parent_id WHERE up.depth < 30
       )
       SELECT c.* FROM up JOIN categories c ON c.id=up.id ORDER BY up.depth DESC`,
    )
    .bind(id)
    .all<Category>();
  return results ?? [];
}

/** Direct product count per category id (products tagged with that category). */
export async function productCounts(db: D1Database) {
  const { results } = await db
    .prepare(`SELECT linked.category_id, COUNT(*) AS total, SUM(CASE WHEN p.active=1 THEN 1 ELSE 0 END) AS active FROM (
        SELECT category_id, product_id FROM product_categories
        UNION SELECT catalog_category_id, id FROM products WHERE catalog_category_id IS NOT NULL
      ) linked JOIN products p ON p.id=linked.product_id GROUP BY linked.category_id`)
    .all<{ category_id: number; total: number; active: number }>();
  return new Map(results.map(({ category_id, total, active }) => [category_id, { total, active }]));
}

/** Visible explicit and legacy categories for one product. */
export async function visibleProductCategories(db: D1Database, productId: number): Promise<Category[]> {
  const { results } = await db.prepare(`WITH RECURSIVE ${VISIBLE_CATEGORIES}
    SELECT * FROM categories c WHERE c.id IN (SELECT id FROM visible)
      AND (c.id = (SELECT catalog_category_id FROM products WHERE id = ?1)
        OR c.id IN (SELECT category_id FROM product_categories WHERE product_id = ?1))
    ORDER BY c.sort_order, c.name`).bind(productId).all<Category>();
  return results;
}

/** Categories assigned to a product. */
export async function categoriesForProduct(db: D1Database, productId: number): Promise<Category[]> {
  const { results } = await db
    .prepare(
      `SELECT c.* FROM categories c
       JOIN product_categories pc ON pc.category_id = c.id
       WHERE pc.product_id = ? ORDER BY c.name`,
    )
    .bind(productId)
    .all<Category>();
  return results ?? [];
}

/** Categories for many products in one D1 query, keyed by product id. */
export async function categoriesForProducts(
  db: D1Database,
  productIds: number[],
): Promise<Map<number, Category[]>> {
  const ids = [...new Set(productIds.filter(Number.isInteger))];
  const byProduct = new Map<number, Category[]>(ids.map((id) => [id, []]));
  if (ids.length === 0) return byProduct;

  const placeholders = ids.map((_, index) => '?' + (index + 1)).join(',');
  const { results } = await db
    .prepare(
      `WITH RECURSIVE ${VISIBLE_CATEGORIES}, memberships(product_id, category_id) AS (
           SELECT product_id, category_id FROM product_categories WHERE product_id IN (${placeholders})
           UNION
           SELECT id, catalog_category_id FROM products WHERE id IN (${placeholders}) AND catalog_category_id IS NOT NULL
         )
         SELECT pc.product_id,
              c.id, c.name, c.slug, c.parent_id, c.created_at
         FROM memberships pc
         JOIN categories c ON c.id = pc.category_id
        WHERE c.id IN (SELECT id FROM visible)
        ORDER BY pc.product_id, c.name`,
    )
    .bind(...ids)
    .all<Category & { product_id: number }>();

  for (const { product_id, ...category } of results ?? []) {
    byProduct.get(product_id)?.push(category);
  }
  return byProduct;
}

/** Active products sharing a category with the given product (excludes itself). */
export async function relatedProducts(
  db: D1Database,
  productId: number,
  limit = 4,
): Promise<Product[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT p.* FROM products p
         JOIN product_categories pc ON pc.product_id = p.id
        WHERE pc.category_id IN (
                SELECT category_id FROM product_categories WHERE product_id = ?1
              )
          AND p.id != ?1 AND p.active = 1
        ORDER BY p.created_at DESC
        LIMIT ?2`,
    )
    .bind(productId, limit)
    .all<Product>();
  return results ?? [];
}

/**
 * Active products sharing ≥1 category with any of `productIds`, excluding those
 * ids themselves — used to top up a sparse search-results grid with on-topic
 * items. Newest first. Returns [] when there are no source ids or the limit ≤ 0.
 */
export async function productsInSharedCategories(
  db: D1Database,
  productIds: number[],
  limit: number,
): Promise<Product[]> {
  if (productIds.length === 0 || limit <= 0) return [];
  const ph = productIds.map(() => '?').join(',');
  const { results } = await db
    .prepare(
      `SELECT DISTINCT p.* FROM products p
         JOIN product_categories pc ON pc.product_id = p.id
        WHERE pc.category_id IN (
                SELECT category_id FROM product_categories WHERE product_id IN (${ph})
              )
          AND p.id NOT IN (${ph})
          AND p.active = 1
        ORDER BY p.created_at DESC
        LIMIT ?`,
    )
    .bind(...productIds, ...productIds, limit)
    .all<Product>();
  return results ?? [];
}

/** Replace a product's category links with the given set. */
export async function setProductCategories(
  db: D1Database,
  productId: number,
  categoryIds: number[],
): Promise<void> {
  const stmts = [
    // Re-inserting unchanged links fires the locale invalidation triggers.
    db.prepare(
      'DELETE FROM product_categories WHERE product_id = ? AND category_id NOT IN (SELECT value FROM json_each(?))',
    ).bind(productId, JSON.stringify(categoryIds)),
    ...categoryIds.map((cid) =>
      db
        .prepare(
          'INSERT OR IGNORE INTO product_categories (product_id, category_id) VALUES (?, ?)',
        )
        .bind(productId, cid),
    ),
  ];
  await db.batch(stmts);
}

export const collectionPath = (slug: string) => `/collections/${slug}/`;

/** Direct children of a category (or top-level when parentId is null). */
export function childrenOf(cats: Category[], parentId: number | null): Category[] {
  return cats
    .filter((c) => c.parent_id === parentId)
    .sort(categoryOrder);
}

const categoryOrder = (a: Category, b: Category) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name);

/** Build a nested tree from the flat list. */
export function buildTree(cats: Category[]): CategoryNode[] {
  const byId = new Map<number, CategoryNode>();
  cats.forEach((c) => byId.set(c.id, { ...c, depth: 0, children: [] }));
  const roots: CategoryNode[] = [];
  for (const node of byId.values()) {
    if (node.parent_id != null && byId.has(node.parent_id)) {
      byId.get(node.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortRec = (nodes: CategoryNode[], depth: number) => {
    nodes.sort(categoryOrder);
    for (const n of nodes) {
      n.depth = depth;
      sortRec(n.children, depth + 1);
    }
  };
  sortRec(roots, 0);
  return roots;
}

/** Flatten a tree to depth-tagged options (pre-order) for selects/checkboxes. */
export function flattenTree(nodes: CategoryNode[]): CategoryOption[] {
  const out: CategoryOption[] = [];
  const walk = (ns: CategoryNode[]) => {
    for (const n of ns) {
      out.push({ id: n.id, public_id: n.public_id, name: n.name, slug: n.slug, depth: n.depth, parent_id: n.parent_id });
      walk(n.children);
    }
  };
  walk(nodes);
  return out;
}
