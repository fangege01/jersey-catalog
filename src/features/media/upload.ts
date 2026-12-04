import type { D1Database } from '@cloudflare/workers-types';
import type { StorageProvider } from '../storage';
// Explicit .ts: test/integration/media.mjs loads this module through Node's type
// stripping, which does not resolve extensionless relative imports.
import { createMediaRecord, type Media } from './db.ts';
import { readImageDimensions } from './dimensions.ts';
import { productImageFilename } from './seoName.ts';

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * SVG is deliberately absent: uploaded objects are served from the store's own
 * origin, and an SVG is a script-execution vector there.
 */
const ALLOWED = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);

/** Returns a user-facing error string if the upload is invalid, else null. */
export function validateUpload(file: File): string | null {
  if (!ALLOWED.has(file.type)) {
    return '图片格式必须为 JPEG、PNG、WebP 或 GIF。';
  }
  if (file.size > MAX_BYTES) {
    return '图片大小不得超过 5 MB。';
  }
  return null;
}

/**
 * Immutable per-upload key. Never reuse one: /images/* is served immutable.
 *
 * Twenty hex characters, not a UUID, because Cloudflare's observability pipeline
 * redacts any run of ID characters in a request URL that reads like a
 * credential: 32 or more hex digits, or 21+ characters mixing upper, lower and
 * digits. A UUID is 32 hex digits (the dashes count as separators, not breaks),
 * so every image request logged as `GET /images/media/REDACTED.webp` and there
 * was no way to tell which file a 404 or a slow response belonged to. Twenty
 * characters sits below both thresholds and cannot match either rule.
 *
 * 10 random bytes rather than a truncated UUID: a v4 UUID spends 6 of its bits
 * on the version and variant fields, so its first 20 hex characters carry 74
 * bits. Asking for the bytes directly gives the full 80 and skips unpicking the
 * dashes. Image keys are public and non-secret, but they should still be
 * unguessable enough that an unpublished product's image cannot be enumerated.
 *
 * Keep this at 20 or fewer characters. Anything longer risks tripping the
 * redaction rule again, and objects already written keep their old keys, so the
 * fix is never retroactive.
 */
export function mediaKeyFor(file: File, productLabel?: string, position?: number, uniqueFilename = false): string {
  const ext = ALLOWED.get(file.type) ?? 'bin';
  const id = crypto.getRandomValues(new Uint8Array(10));
  const token = [...id].map((b) => b.toString(16).padStart(2, '0')).join('');
  const base = `media/${token}`;
  if (uniqueFilename && productLabel) {
    const stem = productImageFilename(productLabel, ext).replace(/-photo\.[^.]+$/, '');
    return `${base}/${stem}-${String((position ?? 0) + 1).padStart(2, '0')}-${token}.${ext}`;
  }
  return productLabel ? `${base}/${productImageFilename(productLabel, ext, position)}` : `${base}.${ext}`;
}

/**
 * Store a (pre-validated) file and record it in the library.
 *
 * The object is written before the row so a failure never leaves a row pointing
 * at a missing object — the reverse order would show a broken image everywhere
 * the media was used. If the insert then fails we delete the object we just
 * wrote, so the failure costs an orphan at worst. `originalName` is passed in
 * because the optimizer replaces the File and its name.
 */
export async function uploadMedia(
  db: D1Database,
  storage: StorageProvider,
  file: File,
  originalName: string,
  seoLabel?: string,
  position?: number,
  options?: { uniqueFilename?: boolean; deduplicateGallery?: boolean },
): Promise<Media> {
  const key = mediaKeyFor(file, seoLabel, position, options?.uniqueFilename);
  // One read of the bytes, used for both the upload and the header parse. `file`
  // is already the OPTIMIZED file — every caller passes optimizeUpload(file) —
  // so these dimensions describe the object actually stored, not the original.
  const buffer = await file.arrayBuffer();
  const hash = options?.deduplicateGallery
    ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), byte => byte.toString(16).padStart(2, '0')).join('')
    : undefined;
  const existingUpload = hash
    ? db.prepare('SELECT * FROM media WHERE gallery_upload_sha256=?').bind(hash)
    : undefined;
  const existing = await existingUpload?.first<Media>();
  if (existing) return existing;
  await storage.put(key, buffer, file.type);
  const dimensions = readImageDimensions(new Uint8Array(buffer));
  try {
    return await createMediaRecord(db, {
      image_key: key,
      original_name: originalName,
      mime_type: file.type,
      size_bytes: file.size,
      width: dimensions?.width ?? null,
      height: dimensions?.height ?? null,
      gallery_upload_sha256: hash,
    });
  } catch (err) {
    try {
      await storage.delete(key);
    } catch (cleanupErr) {
      // The row never existed, so nothing references this object; log the key
      // so it can be swept manually rather than failing the request twice.
      console.error(
        JSON.stringify({
          event: 'media_orphan_after_failed_insert',
          key,
          message: cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr),
        }),
      );
    }
    // The unique index also handles uploads that began at the same time.
    const winner = await existingUpload?.first<Media>();
    if (winner) return winner;
    throw err;
  }
}
