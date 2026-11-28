const pending = new WeakSet<HTMLFormElement>();
const notices = new WeakMap<HTMLFormElement, ReturnType<typeof setTimeout>>();

export async function saveImageSeoFromEditor(form: HTMLFormElement) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const status = form.querySelector<HTMLElement>('[data-image-seo-status]');
  const altInput = form.querySelector<HTMLTextAreaElement>('textarea[name="alt"]');
  if (!button || !status || !altInput || pending.has(form)) return;

  clearTimeout(notices.get(form));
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
  data.set('alt', altInput.value);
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
    status.className = 'min-h-5 text-sm font-medium text-green-700';
    status.dataset.state = 'success';
    status.textContent = altInput.value === saved.alt ? '✓ 图片 SEO 保存成功' : '✓ 图片 SEO 已保存。还有新改动，请再次保存。';
    notices.set(form, setTimeout(() => {
      status.textContent = '';
      status.classList.add('empty:hidden');
      delete status.dataset.state;
    }, 3000));
  } catch (error) {
    failed = true;
    status.className = 'min-h-5 text-sm font-medium text-red-700';
    status.dataset.state = 'error';
    status.textContent = error instanceof Error && error.name === 'Error'
      ? error.message : '网络连接失败，ALT 已保留，请重试。';
  } finally {
    pending.delete(form);
    form.removeAttribute('aria-busy');
    button.disabled = false;
    button.textContent = failed ? '重新保存' : '保存图片 SEO';
  }
}
