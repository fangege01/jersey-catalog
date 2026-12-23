import copy from "./catalogCopy.json" with { type: "json" };
import type { Snapshot } from "./segments.ts";
import type { D1Database } from "@cloudflare/workers-types";

// Reserved for the private product-only cron. No approval or public write here.
export const catalogPriority = 500;
export const catalogLanguages = ["es", "pt"] as const;

export async function fillCatalog(db: D1Database) {
  const manifest = await db
    .prepare(
      "SELECT version FROM locale_changes WHERE entity='catalog-drafts' AND public_id='es-pt'",
    )
    .first<string>("version");
  if (!manifest) return "full";
  const ids: unknown = JSON.parse(manifest);
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 50 ||
    ids.some((id) => typeof id !== "string" || !/^prod_[a-z0-9]+$/.test(id)) ||
    new Set(ids).size !== ids.length
  )
    return "full";

  const open = await db
    .prepare(
      `
    SELECT 1 FROM locale_queue q JOIN locale_publications p USING(locale,entity,public_id)
    WHERE q.entity='product' AND q.locale IN ('es','pt') AND q.priority=? AND q.public_id IN (SELECT value FROM json_each(?))
      AND p.status IN ('queued','running') LIMIT 1`,
    )
    .bind(catalogPriority, manifest)
    .first();
  if (open) return "pending";

  // Reserve a slot for every draft, including failed and paused translations.
  // Never edit an existing translation, even a stale or manually written one.
  const next = await db
    .prepare(
      `
    SELECT public_id,slug FROM products p
    WHERE p.public_id IN (SELECT value FROM json_each(?)) AND active=1 AND public_id IS NOT NULL AND slug<>'' AND slug NOT GLOB '*[^a-z0-9-]*'
      AND trim(name)<>'' AND trim(description)<>''
      AND NOT EXISTS (SELECT 1 FROM storefront_translations t WHERE t.locale IN ('es','pt')
        AND t.entity='product' AND t.public_id=p.public_id)
      AND NOT EXISTS (SELECT 1 FROM locale_publications WHERE path='/products/'||p.slug AND locale IN ('es','pt'))
      AND (SELECT count(*) FROM languages WHERE locale IN ('es','pt') AND is_enabled=1)=2
      AND NOT EXISTS (SELECT 1 FROM storefront_translations t
        LEFT JOIN locale_publications l USING(locale,entity,public_id)
        WHERE t.entity='product' AND t.locale IN ('es','pt') GROUP BY t.locale
        HAVING count(*)>=500 OR sum(CASE WHEN l.status='published' THEN 0 ELSE 1 END)>=50)
    ORDER BY p.id DESC LIMIT 1`,
    )
    .bind(manifest)
    .first<{ public_id: string; slug: string }>();
  if (!next) return "full";

  const id = next.public_id;
  // Recheck the lock-dependent invariants inside the atomic batch. Plain INSERT
  // deliberately rolls back both languages if an editor won the race.
  await db.batch([
    db
      .prepare(
        `SELECT CASE WHEN
      EXISTS (SELECT 1 FROM products WHERE public_id=? AND slug=? AND active=1)
      AND EXISTS (SELECT 1 FROM locale_changes WHERE entity='catalog-drafts' AND public_id='es-pt' AND version=?)
      AND EXISTS (SELECT 1 FROM locale_policy WHERE id=1 AND running=1 AND automatic=0 AND allow_reviewed=0)
      AND NOT EXISTS (SELECT 1 FROM storefront_translations WHERE entity='product' AND locale IN ('es','pt')
        GROUP BY locale HAVING count(*)>=500)
      THEN 1 ELSE abs(-9223372036854775808) END`,
      )
      .bind(id, next.slug, manifest),
    ...catalogLanguages.flatMap((locale) => [
      db
        .prepare(
          `INSERT INTO storefront_translations(locale,entity,public_id,title,publication_json,revision,updated_at)
        VALUES(?,'product',?,'','{"owner":"machine"}',1,CURRENT_TIMESTAMP)`,
        )
        .bind(locale, id),
      db
        .prepare(
          `INSERT INTO locale_publications(locale,entity,public_id,path,status)
        VALUES(?,'product',?,?,'queued')`,
        )
        .bind(locale, id, "/products/" + next.slug),
      db
        .prepare(
          `INSERT INTO locale_queue(locale,entity,public_id,revision,token_limit,priority)
        VALUES(?,'product',?,1,64000,?)`,
        )
        .bind(locale, id, catalogPriority),
    ]),
  ]);
  return "added";
}

// Only exact product UI and policy strings from the reviewed ES/PT catalog.
export function productCopy(
  s: Snapshot,
  locale: string,
  labels: Record<string, string>,
  todo: string[],
) {
  const column = catalogLanguages.findIndex((code) => code === locale);
  if (column < 0) throw Error("catalog locale");
  const pending: string[] = [];
  let message = "";
  let url = "";
  for (const key of todo) {
    const link = key.match(
      /Product URL: (https:\/\/www\.fxfsource\.com\/products\/[a-z0-9-]+)/,
    )?.[1];
    if (
      link &&
      key ===
        copy.inquiry[0].replace("{title}", () => s.title).replace("{url}", link)
    ) {
      message = key;
      url = link;
    } else if (
      Object.hasOwn(copy.copy, key) &&
      ![s.title, s.seo, s.meta].includes(key)
    ) {
      labels[key] = copy.copy[key as keyof typeof copy.copy][column];
    } else if (
      key === "FXFSource" ||
      /^[a-z0-9._+-]+@[a-z0-9.-]+$/i.test(key)
    ) {
      labels[key] = key;
    } else pending.push(key);
  }
  return {
    pending,
    finish() {
      if (message && labels[s.title]) {
        labels[message] = copy.inquiry[column + 1]
          .replace("{url}", url)
          .replace("{title}", () => labels[s.title]);
      }
    },
  };
}

// Validate inline links before checkpointing a field, while it can still be retried.
export function catalogField(
  source: string, translated: string, locale: string,
  anchors: number[], labels: Record<string,string>,
) {
  const parts = source.split('⟪inline⟫');
  const target = translated.split('⟪inline⟫');
  if (parts.length !== target.length || target.some(part => !part.trim())) throw Error('placeholder');
  for (const index of anchors) {
    const name = parts[index];
    if (!name || target[index]?.trim() !== (labels[name] || name)) throw Error('placeholder');
  }
  if (locale !== 'pt' || !/\bwindbreaker\b/i.test(source) || /https?:|www\./i.test(source))
    return translated;
  return translated.replace(/\bwindbreaker\b/gi, token => token[0] === 'W' ? 'Corta-vento' : 'corta-vento');
}
