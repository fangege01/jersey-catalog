import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { refreshStorefront } from '../../../features/i18n/englishSettings';
import { setSetting } from '../../../features/settings/db';
import {
  factoryGalleryAdminPath, factoryGalleryContentPath, galleryConfigFromForm, galleryItemId, saveFactoryGalleryItem,
} from '../../../features/site-content/factoryGallery';

export const POST: APIRoute = async ({ request, redirect, locals }) => {
  const form = await request.formData();
  const action = form.get('action');
  const id = galleryItemId(form.get('id'));
  const embedded = form.get('returnToFactory') === '1';
  const edit = (value: number | 'new') => (embedded ? '&gallery-edit=' : '?edit=') + value + '#gallery-editor';
  const result = (kind: 'error' | 'success', message: string, target: string) => {
    const url = new URL((embedded ? factoryGalleryContentPath : factoryGalleryAdminPath) + target, request.url);
    url.searchParams.set(kind, message);
    return redirect(url.pathname + url.search + url.hash, 303);
  };
  const failureTarget = action === 'settings' ? '#gallery-settings' : edit(id ?? 'new');
  try {
    let message: string;
    let target: string;
    if (action === 'settings') {
      const config = galleryConfigFromForm(form);
      if (!config) return result('error', '请检查模块标题、简介、背景、布局和顺序。', failureTarget);
      await setSetting(env.DB, 'factory_gallery', JSON.stringify(config));
      message = '图库模块设置已保存。';
      target = '#gallery-settings';
    } else if (action === 'delete' && id) {
      const deleted = await env.DB.prepare('DELETE FROM factory_gallery_items WHERE id=?').bind(id).run();
      if (!deleted.meta.changes) return result('error', '项目已不存在，请刷新后重试。', '#gallery-items');
      message = '展示项目已删除，公共素材已保留。';
      target = '#gallery-items';
    } else if (action === 'create' || (action === 'update' && id)) {
      const saved = await saveFactoryGalleryItem(env.DB, form, action === 'create' ? null : id);
      if ('error' in saved) return result('error', saved.error, failureTarget);
      message = action === 'create' ? '展示项目已新增。' : '展示项目已保存。';
      target = edit(saved.id);
    } else {
      return result('error', '无效的图库操作，请刷新后重试。', failureTarget);
    }
    refreshStorefront(locals.cfContext);
    return result('success', message, target);
  } catch (cause) {
    console.error('Factory gallery save failed', cause);
    return result('error', '图库保存失败，请重试。', failureTarget);
  }
};
