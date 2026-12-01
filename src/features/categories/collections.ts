import type { D1Database } from '@cloudflare/workers-types';
import { collectionPath, type Category } from './db';
import { orderByClause, parseStoreSortQuery } from '../products/sort';
import type { Product } from '../products/db';
import { MAX_PUBLIC_PAGE, PUBLIC_PRODUCT_PAGE_SIZE, queryHref, requestedPage } from '../../pagination';
import { translatedPath, type StoreLocale } from '../i18n/locale';

const columns = { team: 'team', year: 'release_year', type: 'product_type', sleeve: 'sleeve_type', tag: 'product_tags' } as const;
export const collectionFacets = Object.keys(columns) as (keyof typeof columns)[];
export type Facet = typeof collectionFacets[number];
export type Filters = Partial<Record<Facet, string>>;

function parseValue(key: Facet, raw: string | null): string | undefined {
  const value = raw?.normalize('NFC').trim();
  if (!value) return;
  if (key === 'year') return /^(?:19|20)\d{2}$/u.test(value) ? value : undefined;
  const limit = key === 'tag' ? 60 : 80;
  return value.length <= limit && /^[\p{L}\p{N}\p{M}\p{P} +]+$/u.test(value) ? value : undefined;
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

export async function legacyCollection(db: D1Database, slug: string, params: URLSearchParams, locale: StoreLocale = 'en', resolved?: Category) {
  const category = resolved ?? await collectionTarget(db, slug);
  if (!category) return new Response('Not found', { status: 404 });
  return new Response(null, { status: 301, headers: {
    location: collectionQuery(params).href(translatedPath(collectionPath(category.slug), locale)),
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
      : `p.${columns[key]} = ? COLLATE NOCASE`);
    values.push(key === 'year' ? Number(value) : value);
  }
  return { prefix, where: clauses.join(' AND '), values };
}

export async function loadCollectionProducts(
  db: D1Database, categoryId: number | null, query: ReturnType<typeof collectionQuery>,
) {
  const limit = PUBLIC_PRODUCT_PAGE_SIZE;
  const { prefix, where, values } = scope(categoryId, query.filters);
  const choices = scope(categoryId);
  const countStmt = db.prepare(`${prefix} SELECT COUNT(*) AS total FROM products p WHERE ${where}`).bind(...values);
  const optionStatements = collectionFacets.map((key) => {
    const value = key === 'tag' ? 'j.value' : `p.${columns[key]}`;
    const join = key === 'tag' ? ` JOIN ${tags} j` : '';
    const order = key === 'year' ? `${value} DESC` : 'value COLLATE NOCASE';
    return db.prepare(`${choices.prefix} SELECT DISTINCT CAST(${value} AS TEXT) AS value
      FROM products p${join} WHERE ${choices.where} AND ${value} IS NOT NULL AND ${value} <> ''
      ORDER BY ${order} LIMIT 120`).bind(...choices.values);
  });
  const [counts, ...options] = await db.batch<{ total?: number; value?: string }>([countStmt, ...optionStatements]);
  const total = counts.results[0]?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const offset = (query.page - 1) * limit;
  const order = orderByClause(query.sort, query.dir);
  const products = query.page > totalPages ? [] :
    (await db.prepare(`${prefix} SELECT p.* FROM products p WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .bind(...values, limit, offset).all<Product>()).results;
  return { products, total, totalPages,
    facets: collectionFacets.map((key, index) => ({
      key, value: query.filters[key],
      choices: options[index].results.flatMap((row) => parseValue(key, row.value ?? null) ?? []),
    })),
  };
}
