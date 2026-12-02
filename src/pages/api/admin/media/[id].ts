import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getConfig } from '../../../../config';
import { getMediaByPublicId } from '../../../../features/media/db';
import { mediaUsage, describeUsage } from '../../../../features/media/usage';
import { processMediaRemovals, queueMediaRemoval } from '../../../../features/media/removals';
import { parseMediaLibraryId } from '../../../../features/media/libraryId';
import { mediaLibraryReturn } from '../../../../features/media/libraryReturn';
import { replaceLibraryImage } from '../../../../features/media/replacement';
import { readImageDimensions } from '../../../../features/media/dimensions';
import { validateUpload } from '../../../../features/media/upload';
import { getStorage } from '../../../../features/storage';
import { optimizeUpload } from '../../../../features/products/imageOptimize';
import { strictProductWebp } from '../../../../features/products/productImageUpload';
import { ProductImageInputError, productImageFormat } from '../../../../features/products/webp';
import { CACHE_TAG } from '../../../../features/cache/tags';
import { purgeCacheTags } from '../../../../features/cache/purge';

export const prerender = false;

// Library operations resolve current and historical public IDs, never row IDs.
export const POST: APIRoute = async ({ request, params, redirect }) => {
  const publicId = parseMediaLibraryId(params.id);
  if (!publicId) return new Response('无效的记录 ID。', { status: 400 });

  const form = await request.formData();
  const action = form.get('_action');
  if (action !== 'delete' && action !== 'replace') {
    return new Response('无法识别此操作。', { status: 400 });
  }

  const wantsJson = request.headers.get('accept')?.includes('application/json');
  const media = await getMediaByPublicId(env.DB, publicId);
  const fail = (error: string, status: number) => wantsJson
    ? Response.json({ error }, { status, headers: { 'cache-control': 'private, no-store' } })
    : redirect(mediaLibraryReturn(form, { error }), 303);
  if (!media) return fail('图片已移出素材库或不存在。请检查回收记录。', 404);
  const id = media.id;

  if (action === 'replace') {
    if (form.get('expected_key') !== media.image_key) return fail('素材已更新，请刷新后重新选择。', 409);
    const file = form.get('replacement');
    if (!(file instanceof File) || !file.size) return fail('请选择替换图片。', 422);
    const validation = validateUpload(file);
    if (validation) return fail(validation, 422);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const format = productImageFormat(bytes);
    const gif = file.type === 'image/gif' && /^GIF8[79]a$/.test(String.fromCharCode(...bytes.subarray(0, 6)))
      && bytes.at(-1) === 0x3b && readImageDimensions(bytes);
    if (format !== file.type && !gif) return fail('图片内容与文件格式不符。', 422);
    try {
      const catalogImage = await env.DB.prepare(`SELECT 1 FROM product_images WHERE image_key=?
        UNION ALL SELECT 1 FROM products WHERE image_key=? LIMIT 1`).bind(media.image_key, media.image_key).first();
      const image = catalogImage ? await strictProductWebp(file) : await optimizeUpload(file);
      if (!await replaceLibraryImage(env.DB, getStorage(), media, image, file.name, getConfig().images.baseUrl)) {
        return fail('素材已更新，请刷新后重新选择。', 409);
      }
    } catch (cause) {
      if (cause instanceof ProductImageInputError) return fail(cause.message, 422);
      console.error('Could not replace library image', { id, cause });
      return fail('图片替换未完成，请刷新素材库确认状态。', 503);
    }
    try {
      await purgeCacheTags([CACHE_TAG.catalog, CACHE_TAG.shell]);
    } catch {
      const warning = '图片已替换，前台缓存尚未刷新。';
      return wantsJson ? Response.json({ warning }, { status: 202 }) : redirect(mediaLibraryReturn(form, { warning }), 303);
    }
    return wantsJson ? Response.json({ replaced: publicId }, { headers: { 'cache-control': 'private, no-store' } })
      : redirect(mediaLibraryReturn(form, { success: '图片已替换，原有 ALT 已保留。' }), 303);
  }

  if (!wantsJson && form.get('confirm_removal') !== '1') return fail('请在素材库确认后再删除图片。', 400);

  // One guarded statement: it deletes only while nothing references the row, so
  // there is no window between checking and deleting. A null result means it
  // refused — resolve usage afterwards purely to explain why.
  try {
    if (!(await queueMediaRemoval(env.DB,[publicId])).length) {
      const usage = describeUsage(await mediaUsage(env.DB, id));
      return fail(usage ? `该图片仍被引用：${usage.slice(0,350)}。请先解除引用。` : '该图片已移出素材库，请查看回收记录。', 409);
    }
    const [result] = await processMediaRemovals(env.DB,env.BUCKET,env.FILES,[publicId]);
    if (result?.state === 'archived') {
      return wantsJson ? Response.json({ deleted: publicId }, { headers: { 'cache-control': 'private, no-store' } })
        : redirect(mediaLibraryReturn(form, { success: '图片已删除，回收备份已保留。' }), 303);
    }
    const warning = result?.state === 'missing' ? '记录已移除，R2 中原本已没有这张图片。'
      : '图片已移出列表，R2 清理尚未完成。可在回收记录中查看或重试。';
    return wantsJson ? Response.json({ warning }, { status: 202, headers: { 'cache-control': 'private, no-store' } })
      : redirect(mediaLibraryReturn(form, { warning }), 303);
  } catch (cause) {
    console.error('Could not delete media', { id, cause });
    return fail('删除未完成，请刷新后查看素材及回收记录。', 503);
  }
};
