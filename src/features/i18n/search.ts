import type { D1Database } from '@cloudflare/workers-types';
import type { Product } from '../products/db';
import type { Target } from './lexicon';

export async function searchLocale(
  db: D1Database,
  code: Target,
  query: string,
  limit: number,
  offset: number,
) {
  const words = query.match(/[\p{L}\p{N}]+/gu)?.slice(0, 10) ?? [];
  if (!words.length) return { products: [] as Product[], total: 0, correctedTo: null };
  const match = words.map((w) => '"' + w + '"*').join(' AND ');
  const from = ` FROM locale_search f JOIN products p ON p.public_id=f.public_id AND p.active=1
 JOIN locale_publications l ON l.public_id=f.public_id AND l.entity='product' AND l.locale=f.locale
 JOIN languages g ON g.locale=l.locale AND g.is_enabled=1
 WHERE l.status='published' AND f.locale=? AND locale_search MATCH ?`;
  const [rows, count] = await db.batch<{ n?: number }>([
    db.prepare('SELECT p.*' + from + ' ORDER BY rank,p.id LIMIT ? OFFSET ?').bind(code, match, limit, offset),
    db.prepare('SELECT count(*) n' + from).bind(code, match),
  ]);
  return {
    products: rows.results as unknown as Product[],
    total: Number(count.results[0]?.n ?? 0),
    correctedTo: null,
  };
}
