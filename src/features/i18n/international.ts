import type { D1Database } from '@cloudflare/workers-types';
import { procurementPaths } from '../site-content/procurementPaths.ts';

export const locales = {
  en: ['English', 'en_US', 'Unavailable'],
  es: ['Español', 'es_ES', 'No disponible'],
  pt: ['Português (Brasil)', 'pt_BR', 'Indisponível'],
  fr: ['Français', 'fr_FR', 'Indisponible'],
  ar: ['العربية', 'ar_AR', 'غير متاح'],
  de: ['Deutsch', 'de_DE', 'Nicht verfügbar'],
  it: ['Italiano', 'it_IT', 'Non disponibile'],
  nl: ['Nederlands', 'nl_NL', 'Niet beschikbaar'],
  pl: ['Polski', 'pl_PL', 'Niedostępne'],
} as const;
export type Code = keyof typeof locales;
export function languageTag(code: Code) {
  return code === 'pt' ? 'pt-BR' : code;
}
export const codes = Object.keys(locales) as Code[];
export const states = {
  queued: '待翻译',
  running: '翻译中',
  translated: '翻译完成',
  review: '待审核',
  published: '已发布',
  failed: '翻译失败',
  stale: '需要重新翻译',
};
export const fixed = [
  '/',
  '/products',
  '/about',
  '/factory',
  '/contact',
  '/search',
  ...Object.values(procurementPaths),
];
export function resolve(path: string) {
  const prefix = path.split('/')[1];
  const code = codes.find((c) => c !== 'en' && c === prefix) ?? 'en';
  return { code, base: code === 'en' ? path : path.slice(code.length + 1) };
}
export function href(code: Code, path: string) {
  return (code === 'en' ? '' : '/' + code) + path;
}
export function publicPath(path: string) {
  return (
    fixed.includes(path) ||
    /^\/(?:products|pages)\/[a-z0-9-]+$/.test(path) ||
    /^\/collections\/[a-z0-9-]+\/$/.test(path)
  );
}
export const sourceQueries = {
  product: "SELECT '/products/'||slug path,name title,active live FROM products WHERE public_id=?",
  category:
    "SELECT '/collections/'||slug||'/' path,name title,enabled AND robots_index live FROM categories WHERE public_id=?",
  page: "SELECT '/pages/'||slug path,title,published live FROM pages WHERE public_id=?",
};
export async function source(db: D1Database, entity: string, id: string) {
  if (entity === 'page' && fixed.includes(id)) return { path: id, title: id, live: 1 };
  if (!Object.hasOwn(sourceQueries, entity)) return null;
  return db
    .prepare(sourceQueries[entity as keyof typeof sourceQueries])
    .bind(id)
    .first<{ path: string; title: string; live: number }>();
}
export interface Entry {
  locale: Code;
  status: keyof typeof states;
  title: string;
  body: string;
  publication_json: string;
  revision: number;
  updated_at: string;
  path: string;
}
export async function entries(db: D1Database, entity: string, id: string) {
  return (
    await db
      .prepare(
        `SELECT p.locale,p.status,p.path,t.title,t.body,t.publication_json,t.revision,t.updated_at
    FROM locale_publications p JOIN storefront_translations t USING(locale,entity,public_id)
    WHERE p.entity=? AND p.public_id=?`,
      )
      .bind(entity, id)
      .all<Entry>()
  ).results;
}
// Publication FK guarantees a translation exists. Only materialize the requested
// copy; other languages need just their published path for alternate links.
export async function renderLocales(db: D1Database, path: string, code: Code) {
  return (
    await db
      .prepare(
        `SELECT l.locale,p.path,t.title,t.body,t.publication_json,
      CASE WHEN p.locale=?1 AND ?2 NOT IN ('/','/search') THEN (
        SELECT h.publication_json FROM locale_publications hp
        JOIN storefront_translations h USING(locale,entity,public_id)
        WHERE hp.locale=?1 AND hp.path='/' AND hp.status='published'
      ) END AS shared
    FROM languages l
    LEFT JOIN locale_publications p ON p.locale=l.locale AND p.path=?2 AND p.status='published'
    LEFT JOIN storefront_translations t ON t.locale=CASE WHEN p.locale=?1 THEN p.locale END
      AND t.entity=p.entity AND t.public_id=p.public_id
    WHERE l.is_enabled=1`,
      )
      .bind(code, path)
      .all<{ locale: Code; path: string | null; title: string | null; body: string | null;
        publication_json: string | null; shared: string | null }>()
  ).results.filter((r) => codes.includes(r.locale));
}
export const mapSize = 1000;
export async function mapSlice(db: D1Database, code: Code, page: number) {
  return (
    await db
      .prepare(
        "SELECT path FROM locale_publications WHERE locale=? AND status='published' AND path<>'/search' ORDER BY path LIMIT ? OFFSET ?",
      )
      .bind(code, mapSize, page * mapSize)
      .all<{ path: string }>()
  ).results;
}

// Phase 6.2 producer contract. One outstanding task per source/locale. No request-time model calls.
export interface Translator {
  translate(input: {
    entity: string;
    publicId: string;
    locale: Exclude<Code, 'en'>;
    sourceRevision: number;
    text: Record<string, string>;
    tokenLimit: number;
  }): Promise<{ fields: Record<string, string>; tokens: number }>;
}
export function enqueue(
  db: D1Database,
  locale: Exclude<Code, 'en'>,
  entity: string,
  id: string,
  revision: number,
  budget: number,
) {
  return db
    .prepare(
      `INSERT INTO locale_queue(locale,entity,public_id,revision,token_limit)
    SELECT locale,entity,public_id,revision,? FROM storefront_translations
    WHERE locale=? AND entity=? AND public_id=? AND revision=?
    ON CONFLICT(locale,entity,public_id) DO UPDATE SET revision=excluded.revision,token_limit=excluded.token_limit,
    lease=NULL,attempts=0,available=0,tokens_used=0,checkpoint=NULL,issue=NULL WHERE excluded.revision>locale_queue.revision`,
    )
    .bind(budget, locale, entity, id, revision);
}
export function claim(db: D1Database, now: number, lease: string, targets?: readonly Code[], priority?: number) {
  return db
    .prepare(
      `UPDATE locale_queue SET lease=?,available=?+300,attempts=attempts+1
    WHERE rowid=(SELECT q.rowid FROM locale_queue q JOIN locale_publications p USING(locale,entity,public_id)
    JOIN storefront_translations t USING(locale,entity,public_id)
    WHERE (? IS NULL OR (q.entity='product' AND q.priority=? AND q.public_id IN
      (SELECT value FROM json_each((SELECT version FROM locale_changes WHERE entity='catalog-drafts' AND public_id='es-pt'))))) AND (? IS NULL OR q.locale IN (SELECT value FROM json_each(?))) AND paused=0 AND available<253402300799 AND available<=? AND attempts<4 AND tokens_used<token_limit AND q.revision=t.revision
      AND NOT EXISTS(SELECT 1 FROM locale_queue active WHERE active.locale=q.locale AND active.lease IS NOT NULL AND active.available>?) AND p.status IN ('queued','running') AND NOT EXISTS (SELECT 1 FROM locale_usage u WHERE u.lease=q.lease AND u.result IN ('reserved','returned','unknown')) ORDER BY priority DESC,available,q.rowid LIMIT 1) RETURNING *`,
    )
    .bind(lease, now, priority ?? null, priority ?? null, targets ? JSON.stringify(targets) : null, targets ? JSON.stringify(targets) : null, now, now);
}
