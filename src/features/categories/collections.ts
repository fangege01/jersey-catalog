import type { D1Database } from '@cloudflare/workers-types';
import { collectionPath, type Category } from './db';
import { parseStoreSortQuery, storefrontOrderByClause, storefrontSeasonYear } from '../products/sort';
import type { Product } from '../products/db';
import { MAX_PUBLIC_PAGE, PUBLIC_PRODUCT_PAGE_SIZE, queryHref, requestedPage } from '../../pagination';
import { translatedPath, type StoreLocale } from '../i18n/locale';
import { productTypeFacetExpression, productTypeId, productTypeIds } from './productTypes';

const columns = { team: 'team', year: 'release_year', type: 'product_type', sleeve: 'sleeve_type', tag: 'product_tags' } as const;
export const collectionFacets = Object.keys(columns) as (keyof typeof columns)[];
export type Facet = typeof collectionFacets[number];
export type Filters = Partial<Record<Facet, string>>;
type VisibleFacet = Exclude<Facet, 'tag'>;
const visibleFacets = ['team', 'year', 'type', 'sleeve'] as const satisfies readonly VisibleFacet[];
const aliases: Partial<Record<VisibleFacet, ReadonlyMap<string, string>>> = {
  sleeve: new Map([
    ['short sleeve', 'Short sleeve'], ['short sleeves', 'Short sleeve'], ['short-sleeve', 'Short sleeve'],
    ['long sleeve', 'Long sleeve'], ['long sleeves', 'Long sleeve'], ['long-sleeve', 'Long sleeve'],
    ['sleeveless', 'Sleeveless'],
  ]),
};

// Match SQLite's NOCASE behavior when resolving a selected legacy option.
const fold = (value: string) => value.replace(/[A-Z]/g, letter => letter.toLowerCase());

function facetExpression(key: VisibleFacet): string {
  if (key === 'type') return productTypeFacetExpression;
  const value = `TRIM(CAST(p.${columns[key]} AS TEXT))`;
  const names = aliases[key];
  if (!names) return value;
  // Only the fixed vocabulary above is interpolated. Shopper values stay bound.
  const cases = [...names].map(([from, to]) => `WHEN '${from}' THEN '${to}'`).join(' ');
  return `CASE LOWER(${value}) ${cases} ELSE ${value} END`;
}

function parseValue(key: Facet, raw: string | null): string | undefined {
  const value = raw?.normalize('NFC').trim();
  if (!value) return;
  if (key === 'year') return /^(?:19|20)\d{2}$/u.test(value) ? value : undefined;
  const limit = key === 'tag' ? 60 : 80;
  if (value.length > limit || !/^[\p{L}\p{N}\p{M}\p{P} +]+$/u.test(value)) return;
  if (key === 'type') return productTypeId(value) ?? value;
  return key === 'tag' ? value : aliases[key]?.get(fold(value)) ?? value;
}

export function collectionQuery(params: URLSearchParams) {
  const sort = parseStoreSortQuery(params.get('sort'), params.get('dir'));
  const filters: Filters = {};
  for (const key of collectionFacets) {
    const value = parseValue(key, params.get(key));
    if (value) filters[key] = value;
  }
  const page = requestedPage(params, MAX_PUBLIC_PAGE);
  const sorted = sort.sort !== 'newest' || sort.dir !== 'desc';
  return {
    ...sort, filters, page,
    facetView: sorted || collectionFacets.some((key) => !!params.get(key)?.trim()),
    href: (path: string) => queryHref(path, {
      ...filters, sort: sort.sort === 'newest' ? undefined : sort.sort,
      dir: sort.dir === 'desc' ? undefined : sort.dir, page: page > 1 ? page : undefined,
    }),
  };
}

export async function collectionTarget(db: D1Database, slug: string) {
  if (!/^[a-z0-9][a-z0-9-]{0,110}$/u.test(slug) || slug.startsWith('category-draft-')) return null;
  return db.prepare(`WITH RECURSIVE match(id) AS (
    SELECT id FROM categories WHERE slug = ?1
    UNION
    SELECT category_id FROM category_slug_redirects WHERE slug = ?1
  ), trail(id, parent_id, enabled) AS (
    SELECT c.id, c.parent_id, c.enabled AND c.name <> '' FROM categories c JOIN match m ON m.id = c.id
    UNION
    SELECT c.id, c.parent_id, c.enabled AND c.name <> '' FROM categories c JOIN trail t ON c.id = t.parent_id
  )
  SELECT c.* FROM categories c JOIN match m ON m.id = c.id
  WHERE EXISTS (SELECT 1 FROM trail WHERE parent_id IS NULL)
    AND NOT EXISTS (SELECT 1 FROM trail WHERE enabled = 0) LIMIT 1`).bind(slug).first<Category>();
}

export async function legacyCollection(db: D1Database, slug: string, search: string, locale: StoreLocale = 'en', resolved?: Category) {
  const category = resolved ?? await collectionTarget(db, slug);
  if (!category) return new Response('Not found', { status: 404 });
  const query = collectionQuery(new URLSearchParams(search));
  if (query.page > 1) {
    const count = await collectionCount(db, scope(category.id, query.filters)).first<{ total: number }>();
    if (query.page > collectionTotalPages(count?.total ?? 0)) {
      return new Response('Not found', { status: 404 });
    }
  }
  return new Response(null, { status: 301, headers: {
    location: translatedPath(collectionPath(category.slug), locale) + search,
  } });
}

const memberScope = `WITH RECURSIVE sub(id) AS (
  SELECT id FROM categories WHERE id = ? AND enabled = 1
  UNION
  SELECT c.id FROM categories c JOIN sub ON c.parent_id = sub.id WHERE c.enabled = 1
), members(id) AS (
  SELECT id FROM products WHERE catalog_category_id IN (SELECT id FROM sub)
  UNION
  SELECT product_id FROM product_categories WHERE category_id IN (SELECT id FROM sub)
)`;
const tags = "json_each(CASE WHEN json_valid(p.product_tags) THEN p.product_tags ELSE '[]' END)";

function scope(categoryId: number | null, filters: Filters = {}) {
  const values: Array<number | string> = categoryId === null ? [] : [categoryId];
  const prefix = categoryId === null ? '' : memberScope;
  const clauses: string[] = ['p.active = 1'];
  if (categoryId !== null) clauses.push('p.id IN (SELECT id FROM members)');
  for (const key of collectionFacets) {
    const value = filters[key];
    if (!value) continue;
    clauses.push(key === 'tag' ? `EXISTS(SELECT 1 FROM ${tags} j WHERE j.type = 'text' AND j.value = ? COLLATE NOCASE)`
      : key === 'year' ? 'p.release_year = ?' : `${facetExpression(key)} = ? COLLATE NOCASE`);
    values.push(key === 'year' ? Number(value) : value);
  }
  return { prefix, where: clauses.join(' AND '), values };
}

function collectionCount(db: D1Database, { prefix, where, values }: ReturnType<typeof scope>) {
  return db.prepare(`${prefix} SELECT COUNT(*) AS total FROM products p WHERE ${where}`).bind(...values);
}

function collectionTotalPages(total: number) {
  return Math.max(1, Math.ceil(total / PUBLIC_PRODUCT_PAGE_SIZE));
}

export async function loadCollectionProducts(
  db: D1Database, categoryId: number | null, query: ReturnType<typeof collectionQuery>,
) {
  const limit = PUBLIC_PRODUCT_PAGE_SIZE;
  const selected = scope(categoryId, query.filters);
  const { prefix, where, values } = selected;
  const choices = scope(categoryId);
  const countStmt = collectionCount(db, selected);
  const optionStatements = visibleFacets.map((key) => {
    const value = facetExpression(key);
    const order = key === 'year' ? 'CAST(value AS INTEGER) DESC' : 'value COLLATE NOCASE';
    const supported = key === 'type' ? ` AND ${value} IN (${productTypeIds.map(() => '?').join(',')})` : '';
    return db.prepare(`${choices.prefix} SELECT MIN(${value}) AS value
      FROM products p WHERE ${choices.where} AND ${value} IS NOT NULL AND ${value} <> ''${supported}
      GROUP BY ${value} COLLATE NOCASE ORDER BY ${order} LIMIT 120`).bind(...choices.values, ...(key === 'type' ? productTypeIds : []));
  });
  const [counts, ...options] = await db.batch<{ total?: number; value?: string }>([countStmt, ...optionStatements]);
  const total = counts.results[0]?.total ?? 0;
  const totalPages = collectionTotalPages(total);
  const offset = (query.page - 1) * limit;
  const order = storefrontOrderByClause(query);
  const products = query.page > totalPages ? [] :
    (await db.prepare(`${prefix} SELECT p.* FROM products p WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .bind(...values, limit, offset).all<Product>()).results;
  return { products, total, totalPages,
    facets: visibleFacets.map((key, index) => {
      const choices = options[index].results.flatMap((row) => parseValue(key, row.value ?? null) ?? []);
      const selected = query.filters[key];
      const value = selected ? choices.find(choice => fold(choice) === fold(selected)) ?? selected : undefined;
      return { key, value, choices };
    }),
  };
}

export async function listCollectionBuyingLinks(db: D1Database, categoryId: number, slugs: ReadonlySet<string>) {
  const { prefix, where, values } = scope(categoryId);
  const targets = JSON.stringify([...slugs]);
  return (await db.prepare(`${prefix}
    SELECT p.slug, p.name, p.release_year, p.public_id FROM products p
    WHERE ${where} AND p.id IN (
      SELECT id FROM products WHERE slug IN (SELECT value FROM json_each(?))
      UNION
      SELECT product_id FROM product_slug_redirects WHERE old_slug IN (SELECT value FROM json_each(?))
    )
    ORDER BY ${storefrontSeasonYear} DESC NULLS LAST, p.name COLLATE NOCASE, p.id`)
    .bind(...values, targets, targets)
    .all<Pick<Product, 'slug' | 'name' | 'release_year' | 'public_id'>>()).results;
}
