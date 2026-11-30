import type { D1Database, R2Bucket, R2ObjectBody } from '@cloudflare/workers-types';
import { UNREFERENCED_MEDIA, type Media } from './db';

export interface MediaRemoval {
  public_id: string;
  image_key: string;
  snapshot: string;
  backup_key: string;
  state: 'queued' | 'running' | 'archived' | 'failed' | 'missing' | 'restoring' | 'restore_failed';
  last_error: string | null;
  created_at: string;
}

export async function queueMediaRemoval(db: D1Database, ids: string[]) {
  if (!ids.length) return [];
  const batch = crypto.randomUUID();
  const placeholders = ids.map(() => '?').join(',');
  // The snapshot and the guarded removal commit together. Every normal media
  // association acquires its reference from the live media row.
  const [, removed] = await db.batch<{public_id: string}>([
    db.prepare(`INSERT INTO media_removals(public_id,image_key,snapshot,batch_id,backup_key)
      SELECT public_id,image_key,json_object('id',id,'original_name',original_name,'mime_type',mime_type,
        'size_bytes',size_bytes,'width',width,'height',height,'category_id',category_id,
        'created_at',created_at,'origin',origin),?,'media-recycle/' || ? || '/' || public_id
      FROM media WHERE public_id IN (${placeholders}) AND ${UNREFERENCED_MEDIA}
      ON CONFLICT DO NOTHING`).bind(batch,batch,...ids),
    db.prepare(`DELETE FROM media WHERE EXISTS (
      SELECT 1 FROM media_removals r WHERE r.public_id=media.public_id AND r.batch_id=?
    ) RETURNING public_id`).bind(batch),
  ]);
  return removed.results.map(row => row.public_id);
}

async function copy(source: R2ObjectBody, target: R2Bucket, key: string) {
  const stream = new FixedLengthStream(source.size);
  const [, result] = await Promise.all([
    source.body.pipeTo(stream.writable),
    target.put(key, stream.readable as unknown as Parameters<R2Bucket['put']>[1], {
      httpMetadata: source.httpMetadata,
      customMetadata: source.customMetadata,
    }),
  ]);
  if (!result || result.size !== source.size) throw new Error('Object size mismatch');
}

export async function processMediaRemovals(db: D1Database, images: R2Bucket, backups: R2Bucket, ids?: string[]) {
  if (ids?.length === 0) return [];
  const lease = crypto.randomUUID();
  const select = ids ? `AND public_id IN (${ids.map(() => '?').join(',')})` : 'AND attempts<4';
  const claimed = await db.prepare(`UPDATE media_removals SET state='running',lease=?,lease_until=unixepoch()+900,attempts=attempts+1
    WHERE public_id IN (SELECT public_id FROM media_removals WHERE
      (state IN ('queued','failed') OR (state='running' AND lease_until<=unixepoch())) ${select}
      ORDER BY created_at,public_id LIMIT ${ids ? 8 : 4}) RETURNING *`).bind(lease,...(ids ?? [])).all<MediaRemoval>();
  const results: Array<{ id: string; state: 'archived' | 'missing' | 'failed' }> = [];
  for (const row of claimed.results) {
    let state: 'archived' | 'missing' | 'failed' = 'archived';
    let reason = '读取存储中的原图或备份失败。';
    try {
      const [original, backup] = await Promise.all([images.get(row.image_key), backups.head(row.backup_key)]);
      if (!backup && original) {
        reason = '写入私有回收区失败，原图仍保留。';
        await copy(original, backups, row.backup_key);
      } else if (original) {
        await original.body.cancel();
        if (backup?.size !== original.size) throw new Error('Backup mismatch');
      } else if (!backup) {
        state = 'missing';
      }
      if (original) {
        reason = '回收备份已保留，R2 原图删除失败。';
        await images.delete(row.image_key);
      }
    } catch (cause) {
      state = 'failed';
      console.error('Media removal storage failed', { id: row.public_id, cause });
    }
    await db.prepare(`UPDATE media_removals SET state=?,last_error=?,lease=NULL,lease_until=NULL
      WHERE public_id=? AND lease=?`).bind(state,state==='failed' ? reason : null,row.public_id,lease).run();
    results.push({id:row.public_id,state});
  }
  return results;
}

export async function restoreMedia(db: D1Database, images: R2Bucket, backups: R2Bucket, publicId: string) {
  const lease = crypto.randomUUID();
  const row = await db.prepare(`UPDATE media_removals SET state='restoring',lease=?,lease_until=unixepoch()+900
    WHERE public_id=? AND (state IN ('archived','failed','queued','restore_failed') OR (state='restoring' AND lease_until<=unixepoch()))
    RETURNING *`).bind(lease,publicId).first<MediaRemoval>();
  if (!row) return false;
  try {
    if (!await images.head(row.image_key)) {
      const backup = await backups.get(row.backup_key);
      if (!backup) throw new Error('No retained object');
      await copy(backup, images, row.image_key);
    }
    const media = JSON.parse(row.snapshot) as Media;
    await db.batch([
      db.prepare(`INSERT INTO media(id,public_id,image_key,original_name,mime_type,size_bytes,width,height,created_at,category_id,origin)
        SELECT ?,public_id,image_key,?,?,?,?,?,?,(SELECT id FROM media_categories WHERE id=?),?
        FROM media_removals WHERE public_id=? AND lease=?`).bind(media.id, media.original_name, media.mime_type,
        media.size_bytes, media.width, media.height, media.created_at, media.category_id ?? null, media.origin ?? 'unknown', publicId, lease),
      db.prepare('DELETE FROM media_removals WHERE public_id=? AND lease=?').bind(publicId,lease),
    ]);
    await backups?.delete(row.backup_key).catch(cause => console.error('Could not clear restored image backup', { publicId, cause }));
    return true;
  } catch (cause) {
    console.error('Media recovery failed', { publicId, cause });
    await db.prepare(`UPDATE media_removals SET state='restore_failed',last_error='恢复未完成，已保留回收记录。',lease=NULL,lease_until=NULL
      WHERE public_id=? AND lease=?`).bind(publicId,lease).run();
    return false;
  }
}
