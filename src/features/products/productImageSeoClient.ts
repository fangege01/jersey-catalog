import { adminRequestError, notifyAdmin } from '../admin/notifications.browser';

const pending = new WeakSet<HTMLFormElement>();

export async function saveImageSeoFromEditor(form: HTMLFormElement) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const status = form.querySelector<HTMLElement>('[data-image-seo-status]');
  const altInput = form.querySelector<HTMLTextAreaElement>('textarea[name="alt"]');
  if (!button || !status || !altInput || pending.has(form)) return;

  pending.add(form);
  button.disabled = true;
  button.textContent = '保存中...';
  form.setAttribute('aria-busy', 'true');
  status.className = 'min-h-5 text-sm text-sky-800';
  status.dataset.state = 'saving';
  status.textContent = '正在保存图片 ALT…';
  const data = new URLSearchParams();
  for (const [field, value] of new FormData(form)) {
    if (typeof value === 'string') data.set(field, value);
  }
  data.set('alt', altInput.value.trim());
  let failed = false;
  try {
    const response = await fetch(form.action, {
      method: 'POST',
      body: data,
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
    });
    if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) {
      throw new Error('登录已过期或没有保存权限，请重新登录后重试。');
    }
    const saved = await response.json().catch(() => null) as
      { error?: string; imageId?: string; filename?: string; alt?: string } | null;
    if (!response.ok || saved?.imageId !== data.get('image_id') ||
        saved.filename !== data.get('image_filename') || saved.alt !== data.get('alt')) {
      throw new Error(saved?.error || '服务器未确认保存，请重试。');
    }
    const previouslySaved = form.querySelector<HTMLInputElement>('[name="current_alt"]');
    if (previouslySaved) previouslySaved.value = saved.alt ?? '';
    notifyAdmin('success', altInput.value === saved.alt ? '图片 SEO 已保存。' : '图片 SEO 已保存。还有新改动，请再次保存。');
  } catch (error) {
    failed = true;
    notifyAdmin('error', adminRequestError(error, '图片 SEO 未保存，ALT 已保留，请重试。'));
  } finally {
    status.textContent = '';
    status.classList.add('empty:hidden');
    delete status.dataset.state;
    pending.delete(form);
    form.removeAttribute('aria-busy');
    button.disabled = false;
    button.textContent = failed ? '重新保存' : form.elements.namedItem('confirm_ai_alt') ? '确认并保存 ALT' : '保存图片 SEO';
  }
}
