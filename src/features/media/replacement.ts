import type { D1Database } from '@cloudflare/workers-types';
import type { StorageProvider } from '../storage/provider';
import type { Media } from './db';
import { readImageDimensions } from './dimensions';
import { libraryImageLabel, storedSeoFilename } from './seoName';
import { mediaKeyFor } from './upload';
import { mediaUrl } from './url';

export async function replaceLibraryImage(db: D1Database, storage: StorageProvider, media: Media,
  file: File, originalName: string, baseUrl: string): Promise<boolean> {
  const buffer = await file.arrayBuffer();
  const size = readImageDimensions(new Uint8Array(buffer));
  if (!size) throw new Error('Replacement image dimensions are unavailable');
  const oldKey = media.image_key;
  const label = libraryImageLabel(storedSeoFilename(oldKey) ?? media.original_name, '');
  const newKey = mediaKeyFor(file, label);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
  await storage.put(newKey, buffer, file.type);

  // Keep historical and cached URLs readable. New page renders use the new
  // immutable key. Every reference update is conditional on winning the swap.
  const guard = 'EXISTS (SELECT 1 FROM media WHERE id=? AND image_key=?)';
  const swap = (sql: string) => db.prepare(`${sql} AND ${guard}`).bind(newKey, oldKey, media.id, newKey);
  const oldUrl = mediaUrl(oldKey, baseUrl);
  const newUrl = mediaUrl(newKey, baseUrl);
  const oldLocal = mediaUrl(oldKey);
  const newLocal = mediaUrl(newKey);
  const content = (table: string, columns: string[]) => {
    const updates = columns.map(column => `${column}=replace(replace(${column},?1,?2),?3,?4)`);
    const matches = columns.map(column => `instr(${column},?1)>0 OR instr(${column},?3)>0`);
    return db.prepare(`UPDATE ${table} SET ${updates.join(', ')} WHERE (${matches.join(' OR ')}) AND ${guard}`)
      .bind(oldUrl, newUrl, oldLocal, newLocal, media.id, newKey);
  };
  const [updated] = await db.batch([
    db.prepare(`UPDATE media SET image_key=?,original_name=?,mime_type=?,size_bytes=?,width=?,height=?,gallery_upload_sha256=NULL
      WHERE id=? AND image_key=?`).bind(newKey, originalName, file.type, file.size, size.width, size.height, media.id, oldKey),
    swap('UPDATE products SET image_key=? WHERE image_key=?'),
    db.prepare(`UPDATE product_images SET image_key=?,seo_alias=NULL,content_sha256=? WHERE image_key=? AND ${guard}`)
      .bind(newKey, hash, oldKey, media.id, newKey),
    db.prepare(`UPDATE product_image_translations SET image_key=?,content_sha256=? WHERE image_key=? AND ${guard}`)
      .bind(newKey, hash, oldKey, media.id, newKey),
    swap(`UPDATE ai_product_image_reviews SET image_key=?,analysis_json=NULL,match_level=NULL,
      lease=NULL,lease_until=NULL,error=NULL,retries=0,state=CASE WHEN reviewed_alt IS NOT NULL THEN 'ready' ELSE 'queued' END,
      available_at=unixepoch(),updated_at=CURRENT_TIMESTAMP WHERE image_key=?`),
    swap("UPDATE settings SET value=?,updated_at=datetime('now') WHERE value=? AND (key='logo_image_key' OR key GLOB 'site_image:*')"),
    content('pages', ['body_markdown']),
    content('products', ['description', 'detail_sections']),
    content('storefront_translations', ['body', 'publication_json']),
  ]);
  if (updated.meta.changes === 1) return true;
  await storage.delete(newKey);
  return false;
}
