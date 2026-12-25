import type { D1Database } from '@cloudflare/workers-types';
import { audienceCardField, audienceMediaRows } from '../site-content/factoryAudienceMediaSql.ts';
import { withPublicId } from '../ids/publicId.ts';

export interface Media {
  id: number;
  public_id: string | null;
  image_key: string;
  original_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  /** Pixel dimensions, so <img> can reserve its space. NULL for rows created
   *  before migration 0029, and for anything whose header could not be read. */
  width: number | null;
  height: number | null;
  created_at: string;
  category_id?: string | null;
  origin?: 'unknown' | 'new_upload' | 'legacy_import' | 'catalog_import';
}

export interface MediaFilters {
  usage?: 'used' | 'unused';
  origin?: 'legacy_import' | 'catalog_import' | 'new_upload' | 'unknown';
  mime?: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'unknown';
  recent?: boolean;
}

export function readMediaFilters(params: Pick<URLSearchParams, 'get'>): MediaFilters {
  const usage = params.get('usage');
  const origin = params.get('origin');
  const mime = params.get('mime');
  return {
    usage: usage === 'used' || usage === 'unused' ? usage : undefined,
    origin: origin === 'legacy_import' || origin === 'catalog_import' || origin === 'new_upload' || origin === 'unknown' ? origin : undefined,
    mime: mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp' || mime === 'image/gif' || mime === 'unknown' ? mime : undefined,
    recent: params.get('recent') === '1',
  };
}

function mediaFilter(category: string | null | undefined, filters: MediaFilters = {}) {
  const conditions: string[] = [];
  const values: (string | null)[] = [];
  if (category !== undefined) { conditions.push('category_id IS ?'); values.push(category); }
  if (filters.origin) { conditions.push('origin=?'); values.push(filters.origin); }
  if (filters.mime === 'unknown') conditions.push("COALESCE(mime_type,'')=''");
  else if (filters.mime) { conditions.push('mime_type=?'); values.push(filters.mime); }
  if (filters.recent) conditions.push("created_at >= datetime('now','-30 days')");
  if (filters.usage) {
    const unused = unreferencedMedia(true);
    conditions.push(filters.usage === 'unused' ? unused : `NOT (${unused})`);
  }
  return { where: conditions.length ? 'WHERE ' + conditions.join(' AND ') : '', values };
}

/** Grid/picker page size. Bounds both the admin page and the JSON API. */
export const MEDIA_PAGE_SIZE = 48;

export async function getMedia(db: D1Database, id: number): Promise<Media | null> {
  return db.prepare('SELECT * FROM media WHERE id = ?').bind(id).first<Media>();
}

export async function getMediaByKey(db: D1Database, key: string): Promise<Media | null> {
  return db.prepare('SELECT * FROM media WHERE image_key = ?').bind(key).first<Media>();
}

/** Media by its prefixed public ID (boundary resolution; null if missing). */
export async function getMediaByPublicId(db: D1Database, publicId: string): Promise<Media | null> {
  return db.prepare('SELECT * FROM media WHERE public_id = ?').bind(publicId).first<Media>();
}

/** Newest first, matching the media_created index so pagination is stable. */
export async function listMedia(
  db: D1Database,
  limit: number,
  offset: number,
  category?: string | null,
  filters?: MediaFilters,
): Promise<Media[]> {
  const { where, values } = mediaFilter(category, filters);
  const { results } = await db
    .prepare(`SELECT * FROM media ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .bind(...values, limit, offset)
    .all<Media>();
  return results ?? [];
}

export async function countMedia(db: D1Database, category?: string | null, filters?: MediaFilters): Promise<number> {
  const {where, values} = mediaFilter(category, filters);
  const query = db.prepare(`SELECT COUNT(*) AS c FROM media ${where}`).bind(...values);
  const row = await query.first<{ c: number }>();
  return row?.c ?? 0;
}

/**
 * D1 rejects a statement with more than 100 bound parameters ("too many SQL
 * variables"), so anything driven by user content — a page body can reference
 * any number of images — has to be chunked rather than trusted to be small.
 */
const MAX_BOUND_PARAMS = 90; // headroom under D1's hard limit of 100

/** Resolve media rows for a set of keys (used when parsing Markdown bodies). */
export async function findMediaByKeys(db: D1Database, keys: string[]): Promise<Media[]> {
  if (keys.length === 0) return [];
  const found: Media[] = [];
  for (let i = 0; i < keys.length; i += MAX_BOUND_PARAMS) {
    const chunk = keys.slice(i, i + MAX_BOUND_PARAMS);
    const placeholders = chunk.map(() => '?').join(', ');
    const { results } = await db
      .prepare(`SELECT * FROM media WHERE image_key IN (${placeholders})`)
      .bind(...chunk)
      .all<Media>();
    if (results) found.push(...results);
  }
  return found;
}

export async function createMediaRecord(
  db: D1Database,
  fields: {
    image_key: string;
    original_name: string;
    mime_type: string | null;
    size_bytes: number | null;
    width?: number | null;
    height?: number | null;
    gallery_upload_sha256?: string;
  },
): Promise<Media> {
  return withPublicId('media', async (publicId) => {
    const row = await db
      .prepare(
        `INSERT INTO media (image_key, original_name, mime_type, size_bytes, width, height, public_id, origin, gallery_upload_sha256)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'new_upload', ?)
         RETURNING *`,
      )
      .bind(
        fields.image_key,
        fields.original_name,
        fields.mime_type,
        fields.size_bytes,
        fields.width ?? null,
        fields.height ?? null,
        publicId,
        fields.gallery_upload_sha256 ?? null,
      )
      .first<Media>();
    if (!row) throw new Error('media insert returned no row');
    return row;
  });
}

/**
 * Delete a media row ONLY while nothing references it, in one statement.
 *
 * Every usage condition is repeated inside the DELETE rather than checked first,
 * because a check-then-delete leaves a window where an association is created
 * between the two. Single statements are atomic, so an association write racing
 * this either commits first (and NOT EXISTS sees it, refusing) or loses (and its
 * own guard finds no media row). Neither order can produce a dangling reference.
 *
 * Returns the deleted key, or null when the row was referenced or already gone —
 * the caller resolves which for the error message.
 */
export const UNREFERENCED_MEDIA = unreferencedMedia(false);

// Only list/count may preselect text containing the library prefix. Materialize
// once per statement; legacy keys and all destructive operations use full text.
function unreferencedMedia(filter: boolean) {
  const check = (table: string, fields: string[], predicate: string) => {
    const full = `NOT EXISTS (SELECT 1 FROM ${table} t WHERE ${predicate})`;
    if (!filter) return full;
    const prefix = fields.map(field => `instr(${field}, 'media/') > 0`).join(' OR ');
    return `CASE WHEN substr(media.image_key,1,6) = 'media/' THEN NOT EXISTS (
      WITH candidates AS MATERIALIZED (
        SELECT ${table === 'storefront_translations' ? 'entity, public_id, ' : ''}${fields.join(', ')}
        FROM ${table} WHERE ${prefix}
      )
      SELECT 1 FROM candidates t WHERE ${predicate}
    ) ELSE ${full} END`;
  };
  const unlinked = (table: 'products' | 'product_images') => filter
    ? `media.image_key NOT IN (SELECT image_key FROM ${table} WHERE image_key IS NOT NULL)`
    : `NOT EXISTS (SELECT 1 FROM ${table} WHERE ${table}.image_key = media.image_key)`;
  return `${unlinked('product_images')}
          AND ${unlinked('products')}
          AND NOT EXISTS (
            SELECT 1 FROM page_media WHERE page_media.media_id = media.id
          )
          AND ${check('storefront_translations', ['body','publication_json'],
            `(instr(t.body, media.image_key) > 0 OR instr(t.publication_json, media.image_key) > 0)
              AND (
                (t.entity = 'page' AND EXISTS (SELECT 1 FROM pages p WHERE p.public_id = t.public_id))
                OR (t.entity = 'product' AND EXISTS (SELECT 1 FROM products p WHERE p.public_id = t.public_id))
              )`)}
          AND ${check('products', ['description','detail_sections'],
            'instr(t.description, media.image_key) > 0 OR instr(t.detail_sections, media.image_key) > 0')}
          AND ${check('pages', ['body_markdown'], 'instr(t.body_markdown, media.image_key) > 0')}
          AND NOT EXISTS (SELECT 1 FROM product_image_url_aliases a WHERE a.image_key=media.image_key)
          AND NOT EXISTS (SELECT 1 FROM storefront_showcase_items WHERE image_id = media.id)
          AND NOT EXISTS (SELECT 1 FROM factory_gallery_items WHERE image_id = media.id)
          AND NOT EXISTS (SELECT 1 ${audienceMediaRows} WHERE ${audienceCardField('mediaId')} = media.public_id)
          AND NOT EXISTS (SELECT 1 FROM categories WHERE cover_media_id = media.id)
          AND NOT EXISTS (
            SELECT 1 FROM customer_testimonials WHERE customer_testimonials.avatar_media_id = media.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM settings
             WHERE (settings.key = 'logo_image_key' OR settings.key GLOB 'site_image:*')
               AND settings.value = media.image_key
          )`;
}

export async function deleteMediaRecord(
  db: D1Database,
  id: number,
): Promise<string | null> {
  const row = await db.prepare(`DELETE FROM media WHERE id=? AND ${UNREFERENCED_MEDIA} RETURNING image_key`)
    .bind(id)
    .first<{ image_key: string }>();
  return row?.image_key ?? null;
}

export async function deleteMediaRecords(db: D1Database, publicIds: string[]): Promise<string[]> {
  if (!publicIds.length) return [];
  const placeholders = publicIds.map(() => '?').join(',');
  const { results } = await db.prepare(`DELETE FROM media WHERE public_id IN (${placeholders})
    AND ${UNREFERENCED_MEDIA} RETURNING image_key`).bind(...publicIds).all<{ image_key: string }>();
  return results.map(row => row.image_key);
}

export type AttachResult =
  | { ok: true; imageKey: string }
  | { ok: false; error: string };

/**
 * Append a media item to a product's gallery, guarded on the media row still
 * existing and on the product not already holding that key.
 *
 * Both conditions live inside the INSERT for the same reason the delete is
 * guarded: a media row is deletable right up until an association exists, so a
 * separate existence check could pass and then be invalidated. This is used by
 * the upload paths too — a just-created row is unreferenced, and therefore
 * deletable, until this lands.
 */
export async function attachMediaToProduct(
  db: D1Database,
  productId: number,
  mediaId: number,
  defaultAlt?: string,
  packageMatch?: { referenceIndex: number; previousImageCount: number },
): Promise<AttachResult> {
  const row = await withPublicId('productImage', async (publicId) => {
    const insert = db
      .prepare(
        `INSERT INTO product_images (product_id, image_key, position, public_id, alt)
         SELECT ?1,
                m.image_key,
                (SELECT COALESCE(MAX(position), -1) + 1
                   FROM product_images WHERE product_id = ?1),
                ?3,
                ?4
           FROM media m
          WHERE m.id = ?2
            AND NOT EXISTS (
              SELECT 1 FROM product_images pi
               WHERE pi.product_id = ?1 AND pi.image_key = m.image_key
            )
            AND (?5 IS NULL OR (
              (SELECT COUNT(*) FROM product_images WHERE product_id = ?1) = ?5
              AND EXISTS (SELECT 1 FROM products WHERE id = ?1 AND active = 0)
            ))
         RETURNING image_key`,
      )
      .bind(productId, mediaId, publicId, defaultAlt ?? null, packageMatch?.previousImageCount ?? null);
    if (!packageMatch) return insert.first<{ image_key: string }>();
    // A ZIP ALT and its approval belong to the newly inserted image identity.
    const [attached] = await db.batch<{ image_key: string }>([
      insert,
      db.prepare(`INSERT INTO ai_product_image_reviews (image_id, image_key, state, reviewed_alt, reference_index)
        SELECT id, image_key, 'ready', alt, ? FROM product_images WHERE public_id = ? AND product_id = ? AND changes() = 1`)
        .bind(packageMatch.referenceIndex, publicId, productId),
    ]);
    return attached.results[0] ?? null;
  });

  if (row) return { ok: true, imageKey: row.image_key };

  // Nothing inserted — say which of the two guards refused.
  const media = await getMedia(db, mediaId);
  if (media && packageMatch) return { ok: false, error: '商品状态或图片顺序已变化，请刷新后按资料包顺序重新上传。' };
  return media
    ? { ok: false, error: '该图片已在商品相册中。' }
    : { ok: false, error: '该图片已不在素材库中。' };
}

/**
 * Statements that replace a page's media associations. Returned rather than
 * executed so the caller can put them in the SAME batch as the page update:
 * D1 batches are atomic, so the claims and the publish decision either both
 * land or neither does. Executing them separately leaves a window where media
 * is deleted after the claim check but before the page is published.
 */
/**
 * Dimensions for the media a page embeds, keyed by image_key.
 *
 * Joined through page_media rather than parsing the body again: the claim rows
 * already record exactly which media a page uses, and one indexed read is
 * cheaper than re-walking the Markdown. Bounded by the page's own claims.
 */
export async function pageImageDimensions(
  db: D1Database,
  pageId: number,
): Promise<Map<string, { width: number; height: number }>> {
  const { results } = await db
    .prepare(
      `SELECT m.image_key, m.width, m.height
         FROM page_media pm JOIN media m ON m.id = pm.media_id
        WHERE pm.page_id = ? AND m.width IS NOT NULL AND m.height IS NOT NULL`,
    )
    .bind(pageId)
    .all<{ image_key: string; width: number; height: number }>();
  return new Map((results ?? []).map((r) => [r.image_key, { width: r.width, height: r.height }]));
}

export function pageMediaClaimStatements(
  db: D1Database,
  pageId: number,
  mediaIds: number[],
): D1PreparedStatement[] {
  const statements = [db.prepare('DELETE FROM page_media WHERE page_id = ?').bind(pageId)];

  // One statement per CHUNK, not per image. D1 allows only 50 queries per
  // Worker invocation on the Free plan, and a save already spends several on
  // auth, settings, the page load, the slug check, the media lookup, and the
  // readback — so a statement per image would break saving an image-heavy page
  // on exactly the plan this project targets.
  for (let i = 0; i < mediaIds.length; i += MAX_BOUND_PARAMS - 1) {
    const chunk = mediaIds.slice(i, i + MAX_BOUND_PARAMS - 1); // -1 for pageId
    const placeholders = chunk.map(() => '?').join(', ');
    statements.push(
      // INSERT ... SELECT FROM media so a concurrently deleted row is skipped
      // rather than written as a dangling association.
      db
        .prepare(
          `INSERT OR IGNORE INTO page_media (page_id, media_id)
           SELECT ?1, m.id FROM media m WHERE m.id IN (${placeholders})`,
        )
        .bind(pageId, ...chunk),
    );
  }

  return statements;
}

/** Replace a page's media associations with exactly `mediaIds`. */
export async function syncPageMedia(
  db: D1Database,
  pageId: number,
  mediaIds: number[],
): Promise<void> {
  await db.batch(pageMediaClaimStatements(db, pageId, mediaIds));
}

/**
 * Point a product's gallery row at a different media item, guarded on that
 * media still existing. Returns false when the media vanished (or the gallery
 * row is gone), so the caller can refuse rather than write a dangling key.
 */
export async function replaceProductImageFromMedia(
  db: D1Database,
  productId: number,
  oldKey: string,
  mediaId: number,
  defaultAlt?: string,
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE product_images
          SET image_key = (SELECT image_key FROM media WHERE id = ?3),
              alt = COALESCE(alt, ?4),
              seo_alias = NULL
        WHERE product_id = ?1
          AND image_key = ?2
          AND EXISTS (SELECT 1 FROM media WHERE id = ?3)`,
    )
    .bind(productId, oldKey, mediaId, defaultAlt ?? null)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

/**
 * Store the header logo, sourced from `media` in the same statement that writes
 * it. A check-then-write leaves a window where the file is deleted between the
 * two, persisting a key that renders a broken logo site-wide. Returns false if
 * the media row is gone.
 */
export function setLogoFromMedia(db: D1Database, imageKey: string): Promise<boolean> {
  return setStoreImageFromMedia(db, 'logo_image_key', imageKey);
}

export async function setStoreImageFromMedia(
  db: D1Database, key: 'logo_image_key' | import('../site-content/copy').SiteImageKey, imageKey: string,
): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT INTO settings (key, value)
       SELECT ?1, m.image_key FROM media m WHERE m.image_key = ?2
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    )
    .bind(key, imageKey)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}
