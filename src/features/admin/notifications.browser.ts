import { ADMIN_MUTATION_HEADER, supportsAdminMutation } from './notifications';

type Notice = 'success' | 'error' | 'warning' | 'info';
const icons = { success: '✓', error: '!', warning: '!', info: 'i' };
const pendingNotice = 'fxf-admin-next-notice';
const networkError = '网络连接中断，暂无法确认结果。请检查网络后重试。';

export function notifyAdmin(type: Notice, message: string): void {
  const region = document.querySelector<HTMLElement>('[data-admin-notices]');
  if (!region || !message.trim()) return;
  const item = document.createElement('div');
  item.className = 'admin-notice';
  item.dataset.type = type;
  const icon = document.createElement('span');
  icon.className = 'admin-notice-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = icons[type];
  const caption = document.createElement('span');
  caption.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', '关闭通知');
  item.appendChild(icon);
  item.appendChild(caption);
  item.appendChild(close);
  region.appendChild(item);
  caption.textContent = message;
  close.addEventListener('click', () => item.remove());
  if (type !== 'error') {
    let timer: number | undefined;
    const stop = () => window.clearTimeout(timer);
    const start = () => { stop(); timer = window.setTimeout(() => item.remove(), 5500); };
    item.addEventListener('pointerenter', stop);
    item.addEventListener('pointerleave', start);
    item.addEventListener('focusin', stop);
    item.addEventListener('focusout', start);
    start();
  }
}

export function showAdminResult(target: string, message: string, type: 'success' | 'warning' = 'success'): void {
  const url = new URL(target, window.location.href);
  if (url.origin !== location.origin || !url.pathname.startsWith('/admin/')) return;
  try {
    sessionStorage.setItem(pendingNotice, JSON.stringify([url.pathname, message, type]));
  } catch {
    notifyAdmin(type, message);
  }
  if (url.pathname === location.pathname && url.search === location.search) {
    history.replaceState(history.state, '', url);
    location.reload();
  } else {
    location.assign(url);
  }
}

export function confirmAdminDeletion(message: string): Promise<boolean> {
  const dialog = document.querySelector<HTMLDialogElement>('dialog[data-admin-confirm]');
  const text = dialog?.querySelector('[data-admin-confirm-text]');
  if (!dialog || !text || typeof dialog.showModal !== 'function') return Promise.resolve(window.confirm(message));
  if (dialog.open) return Promise.resolve(false);
  text.textContent = message;
  dialog.returnValue = '';
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'delete'), { once: true });
    dialog.showModal();
  });
}

/** Snapshot the buttons so a failure restores their original availability. */
export function startAdminSubmission(form: HTMLFormElement): () => void {
  const buttons = Array.from(form.elements).filter((control): control is HTMLButtonElement =>
    control instanceof HTMLButtonElement && control.type === 'submit' && !control.disabled);
  form.setAttribute('aria-busy', 'true');
  for (const button of buttons) button.disabled = true;
  return () => {
    for (const button of buttons) button.disabled = false;
    form.removeAttribute('aria-busy');
  };
}

export function adminRequestError(error: unknown, fallback: string): string {
  if (error instanceof TypeError) return networkError;
  return error instanceof Error && !(error instanceof SyntaxError) && error.message ? error.message : fallback;
}

export async function adminFailureMessage(response: Response, fallback: string): Promise<string> {
  const type = response.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    const body = await response.json() as { error?: string };
    return body.error || fallback;
  }
  if (response.status < 500 && type.includes('text/plain')) {
    const body = (await response.text()).trim();
    if (body.length <= 400) return body || fallback;
  }
  if (response.status === 401) return '登录状态已过期，请重新登录。';
  return fallback;
}

function formNotice(path: string, data: FormData): string {
  const action = data.get('_action');
  if (path.includes('/categories')) {
    if (action === 'delete') return '分类已删除。';
    if (action === 'visibility') return data.get('value') === '1' ? '分类已启用。' : '分类已停用。';
    if (action === 'position') return '分类排序已保存。';
    return path.endsWith('/categories') ? '分类已创建。' : '分类已保存。';
  }
  if (path.includes('/pages')) {
    if (action === 'delete') return '文案页面已删除。';
    return path.endsWith('/pages') ? '文案页面已创建。' : '文案页面已保存。';
  }
  if (path === '/api/admin/navigation') return action === 'remove' ? '导航链接已移除。' : '导航设置已保存。';
  if (path === '/admin/navigation') return '页脚设置已保存。';
  if (path === '/admin/testimonials') return action === 'delete' ? '评价已删除。' : '评价已保存。';
  if (path === '/admin/showcase') return data.get('action') === 'remove' ? '展示文案已移除。' : '展示内容已保存。';
  if (path.includes('/media')) return '素材库已更新。';
  if (path === '/admin/seo') return 'SEO 设置已保存。';
  if (path === '/admin/home-slides') return data.get('action') === 'remove' ? '轮播图已移出。' : '首页图片已更新。';
  if (path.startsWith('/admin/')) return '设置已保存。';
  return '商品已删除。';
}

function confirmationFor(form: HTMLFormElement, data: FormData): string {
  if (form.dataset.adminConfirm) return form.dataset.adminConfirm;
  if (form.hasAttribute('data-media-confirm')) {
    if (form.hasAttribute('data-single-delete')) return '永久删除这张图片？';
    if (data.get('action') === 'delete') return '永久删除所选的未引用图片？引用中的图片会跳过。';
    if (data.get('action') === 'remove-category') return '删除这个分类并将其中的图片转为未分类？';
  }
  if (form.hasAttribute('data-review-actions') && data.get('_action') === 'delete') return '确定删除这条评价？';
  if (form.hasAttribute('data-showcase-editor') && data.get('action') === 'remove') return '从展示模块移除此项？素材库图片仍可使用。';
  if (new URL(form.action).pathname === '/admin/home-slides' && data.get('action') === 'remove') return '确定把这张图片移出首页轮播？';
  return '';
}

function bindAdminNotifications(): void {
  try {
    const pending = sessionStorage.getItem(pendingNotice);
    sessionStorage.removeItem(pendingNotice);
    if (pending) {
      const [path, message, type] = JSON.parse(pending) as [string, string, Notice];
      if (path === location.pathname && typeof message === 'string') notifyAdmin(type === 'warning' ? type : 'success', message);
    }
  } catch { /* Optional cross-page feedback when browser storage is restricted. */ }
  const submitting = new WeakSet<HTMLFormElement>();
  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (event.defaultPrevented || !(form instanceof HTMLFormElement) || form.method !== 'post' || form.target ||
      !form.matches('[data-admin-mutation]')) return;
    const submitter = event.submitter;
    if (submitter?.hasAttribute('formaction') || submitter?.hasAttribute('formmethod')) return;
    const url = new URL(form.action);
    if (url.origin !== location.origin || !supportsAdminMutation(url.pathname)) return;
    event.preventDefault();
    if (submitting.has(form)) return;
    submitting.add(form);
    const data = new FormData(form, event.submitter);
    let finish: (() => void) | undefined;
    let navigating = false;
    try {
      const confirmation = confirmationFor(form, data);
      if (confirmation && !await confirmAdminDeletion(confirmation)) return;
      finish = startAdminSubmission(form);
      const response = await fetch(url, {
        method: 'POST', body: data, headers: { [ADMIN_MUTATION_HEADER]: '1' },
      });
      if (!response.ok) throw new Error(await adminFailureMessage(response, '操作未完成，请重试。'));
      if (response.headers.get('content-type')?.includes('text/html')) {
        const page = new DOMParser().parseFromString(await response.text(), 'text/html');
        const detail = page.querySelector('[data-admin-mutation-error]')?.textContent?.trim();
        throw new Error(detail || '操作未完成，请刷新后重试。');
      }
      const result = await response.json() as { location?: string; error?: string; warning?: string; message?: string };
      if (typeof result.location !== 'string') throw new Error(result.error || '操作未完成，请重试。');
      navigating = true;
      showAdminResult(result.location, result.warning || result.message || formNotice(url.pathname, data),
        result.warning ? 'warning' : 'success');
      return;
    } catch (failure) {
      notifyAdmin('error', adminRequestError(failure, '操作未完成，请重试。'));
    } finally {
      if (!navigating) {
        submitting.delete(form);
        finish?.();
      }
    }
  });
}

bindAdminNotifications();
