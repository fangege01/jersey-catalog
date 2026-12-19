// Admin product list filters.
//
// Same contract as sort.ts: fixed SQL fragments chosen from a whitelist, every
// value bound. The clause is shared by the list and the count query, so the
// pager can't advertise pages the filter has already excluded.

import { LOW_STOCK, type StockState } from './stock';

export interface ProductFilters {
  status: 'active' | 'inactive' | null;
  stock: StockState | null;
  /** Case-insensitive substring of the name. */
  q: string | null;
  categoryReview?: boolean;
  linkedCategory?: string;
}

export const PRODUCT_STATUS_OPTIONS: { value: 'active' | 'inactive'; label: string }[] = [
  { value: 'active', label: '已上架' },
  { value: 'inactive', label: '待上架' },
];

export const PRODUCT_STOCK_OPTIONS: { value: StockState; label: string }[] = [
  { value: 'in', label: '有库存' },
  { value: 'low', label: `库存较少（≤ ${LOW_STOCK})` },
  { value: 'out', label: '无库存' },
];

// The same boundaries stockState() uses for display, so a product badged "Low"
// is exactly one the Low filter returns.
const STOCK: Record<StockState, string> = {
  out: 'p.stock <= 0',
  low: `p.stock > 0 AND p.stock <= ${LOW_STOCK}`,
  in: `p.stock > ${LOW_STOCK}`,
};

/** Escape LIKE wildcards so a name containing % or _ is searched literally. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function parseProductFilters(params: URLSearchParams): ProductFilters {
  const status = params.get('status');
  const stock = params.get('stock');
  const q = (params.get('q') ?? '').trim();
  return {
    status: status === 'active' || status === 'inactive' ? status : null,
    stock: stock === 'in' || stock === 'low' || stock === 'out' ? stock : null,
    // Cap the term so a pathological query can't build a huge LIKE pattern.
    q: q ? q.slice(0, 100) : null,
    ...(params.get('linkedCategory') && { linkedCategory: params.get('linkedCategory')!.slice(0,64) }),
    ...(params.get('categoryReview') === '1' && { categoryReview: true }),
  };
}

export function hasProductFilters(f: ProductFilters): boolean {
  return f.status !== null || f.stock !== null || f.q !== null || !!f.categoryReview || !!f.linkedCategory;
}

export function productFilterParams(f: ProductFilters): Record<string, string | undefined> {
  return {
    status: f.status ?? undefined,
    stock: f.stock ?? undefined,
    q: f.q ?? undefined,
    ...(f.linkedCategory && {linkedCategory: f.linkedCategory}),
    ...(f.categoryReview && { categoryReview: '1' }),
  };
}

export function productFilterClause(f: ProductFilters): { where: string; params: string[] } {
  const parts: string[] = [];
  const params: string[] = [];

  if (f.status) parts.push(f.status === 'active' ? 'p.active = 1' : 'p.active = 0');
  if (f.stock) parts.push(`(${STOCK[f.stock]})`);
  if (f.linkedCategory) {
    parts.push(`p.id IN (SELECT pc.product_id FROM product_categories pc JOIN categories c ON c.id=pc.category_id WHERE c.public_id=?
      UNION SELECT prod.id FROM products prod JOIN categories c ON c.id=prod.catalog_category_id WHERE c.public_id=?)`);
    params.push(f.linkedCategory, f.linkedCategory);
  }
  if (f.categoryReview) parts.push('p.catalog_category_id IS NULL');
  if (f.q) {
    // NOCASE matches the case-insensitive name sort, so search and sort agree.
    parts.push("p.name LIKE ? ESCAPE '\\' COLLATE NOCASE");
    params.push(`%${escapeLike(f.q)}%`);
  }

  return {
    where: parts.length ? `WHERE ${parts.join(' AND ')}` : '',
    params,
  };
}
