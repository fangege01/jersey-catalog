import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { MEDIA_PAGE_SIZE } from '../../../../features/media/db';
import { assignMediaCategory, mediaCategoryId, removeMediaCategory, saveMediaCategory } from '../../../../features/media/categories';
import { mediaLibraryReturn } from '../../../../features/media/libraryReturn';
import { parsePublicId } from '../../../../features/ids/publicId';
import { processMediaRemovals, queueMediaRemoval, restoreMedia } from '../../../../features/media/removals';

export const POST: APIRoute = async ({ request, redirect }) => {
  const form = await request.formData();
  const success = (text: string) => redirect(mediaLibraryReturn(form, { success: text }), 303);
  const error = (text: string) => redirect(mediaLibraryReturn(form, { error: text }), 303);
  const warning = (text: string) => redirect(mediaLibraryReturn(form, { warning: text }), 303);
  const action = form.get('action');
  try {
    if (action === 'create-category' || action === 'rename-category' || action === 'remove-category') {
      const id = mediaCategoryId(form.get('category_id'));
      if (action !== 'create-category' && !id) return error('分类无效。');
      if (action === 'remove-category') {
        if (!id || !(await removeMediaCategory(env.DB, id))) return error('分类已不存在。');
        return success('分类已删除，原分类内的图片已转为未分类。');
      }
      const name = String(form.get('name') ?? '');
      if (!name.trim() || name.trim().length > 60) return error('请输入分类名称，最多 60 字。');
      const saved = await saveMediaCategory(env.DB, name, id ?? undefined);
      return saved ? success(action === 'create-category' ? '分类已创建。' : '分类名称已更新。') : error('分类已不存在。');
    }

    if (action === 'restore' || action === 'retry-removal') {
      const id = parsePublicId(form.get('removal_id'), 'media');
      if (!id) return error('回收记录无效。');
      if (action === 'restore') return await restoreMedia(env.DB,env.BUCKET,env.FILES,id)
        ? success('图片已恢复，继续使用原地址。') : error('无法恢复图片，请检查回收记录。');
      const [result] = await processMediaRemovals(env.DB,env.BUCKET,env.FILES,[id]);
      return result?.state === 'archived' ? success('已完成 R2 清理并保留回收备份。')
        : warning('该记录未完成清理，请查看回收状态。');
    }
    if (action !== 'delete' && action !== 'assign' && action !== 'mark-legacy') return error('无法识别此操作。');
    if (action !== 'assign' && form.get('confirm_removal') !== '1') return error('请先核对所选素材并确认。');
    const selected = form.getAll('selected');
    if (!selected.length || selected.length > MEDIA_PAGE_SIZE) return error(`请选择 1 至 ${MEDIA_PAGE_SIZE} 张图片。`);
    const ids = selected.map(value => parsePublicId(value, 'media'));
    if (ids.some(id => id === null)) return error('选中的图片包含无效记录。');
    const mediaIds = [...new Set(ids.filter(id => id !== null))];
    if (action === 'assign') {
      const target = form.get('target_category');
      const category = mediaCategoryId(target);
      if (!category && target !== 'uncategorized') return error('请选择要移入的分类。');
      const moved = await assignMediaCategory(env.DB, mediaIds, category);
      return moved ? success(`已更新 ${moved} 张图片的分类。`) : error('图片或目标分类已不存在。');
    }
    if (action === 'mark-legacy') {
      const placeholders=mediaIds.map(()=>'?').join(',');
      const result=await env.DB.prepare(`UPDATE media SET origin='legacy_import' WHERE public_id IN (${placeholders})
        AND origin IN ('unknown','catalog_import')`).bind(...mediaIds).run();
      return result.meta.changes ? success(`已标记 ${result.meta.changes} 张已确认的旧站迁移图片。`)
        : error('选择的素材没有可标记的来源记录。');
    }
    const queued = await queueMediaRemoval(env.DB,mediaIds);
    const skipped = mediaIds.length - queued.length;
    if (!queued.length) return error('所选图片仍被引用或已不存在。请查看图片详情和回收记录。');
    const results = await processMediaRemovals(env.DB,env.BUCKET,env.FILES,queued);
    const archived = results.filter(row=>row.state==='archived').length;
    const missing = results.filter(row=>row.state==='missing').length;
    const unfinished = queued.length - archived - missing;
    const summary = `已删除 ${archived} 张并保留备份。${skipped ? `跳过 ${skipped} 张仍被引用或已不存在的图片。` : ''}`
      + (unfinished ? `${unfinished} 张仍待清理，可在回收记录中查看。` : '')
      + (missing ? `${missing} 张在 R2 中已不存在。` : '');
    return unfinished || missing || skipped ? warning(summary) : success(summary);
  } catch (cause) {
    if (cause instanceof Error && /UNIQUE constraint failed.*media_categories\.name/i.test(cause.message)) {
      return error('已存在同名分类。');
    }
    console.error('Could not manage media library', cause);
    return error('素材库操作未完成，请刷新后重试。');
  }
};
