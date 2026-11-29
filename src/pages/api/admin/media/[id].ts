import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getMediaByPublicId } from '../../../../features/media/db';
import { mediaUsage, describeUsage } from '../../../../features/media/usage';
import { processMediaRemovals, queueMediaRemoval } from '../../../../features/media/removals';
import { parsePublicId } from '../../../../features/ids/publicId';
import { mediaLibraryReturn } from '../../../../features/media/libraryReturn';

export const prerender = false;

// POST /api/admin/media/:id — `_action=delete` removes a library item.
// :id is the med_ public ID; numeric row ids are not accepted.
export const POST: APIRoute = async ({ request, params, redirect }) => {
  const publicId = parsePublicId(params.id, 'media');
  if (!publicId) return new Response('无效的记录 ID。', { status: 400 });

  const form = await request.formData();
  if (String(form.get('_action')) !== 'delete') {
    return new Response('无法识别此操作。', { status: 400 });
  }

  const wantsJson = request.headers.get('accept')?.includes('application/json');
  const media = await getMediaByPublicId(env.DB, publicId);
  const fail = (error: string, status: number) => wantsJson
    ? Response.json({ error }, { status, headers: { 'cache-control': 'private, no-store' } })
    : redirect(mediaLibraryReturn(form, { error }), 303);
  if (!wantsJson && form.get('confirm_removal') !== '1') return fail('请在素材库确认后再删除图片。', 400);
  if (!media) return fail('图片已移出素材库或不存在。请检查回收记录。', 404);
  const id = media.id;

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
