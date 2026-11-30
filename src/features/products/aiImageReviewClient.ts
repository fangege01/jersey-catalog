import type { ImageSuggestion } from '../ai-products/review';

const busyStates = new Set(['waiting', 'queued', 'running']);
const labels = {
  waiting: '等待识别', queued: '等待识别', running: '正在分析这张图片…',
  ready: '已分析实际图片', failed: '识别失败',
} satisfies Record<ImageSuggestion['state'], string>;

export function followAiImageReviews(list: HTMLElement, endpoint: string) {
  let timer: number | undefined;
  let tries = 0;

  function schedule() {
    if (timer !== undefined || tries >= 70) return;
    const pending = [...list.querySelectorAll<HTMLElement>('[data-ai-image-review]')]
      .some(review => busyStates.has(review.dataset.aiImageState ?? ''));
    if (pending) timer = window.setTimeout(refresh, 3000);
  }

  async function refresh() {
    tries++;
    try {
      const response = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (response.status === 401 || response.status === 403 || response.status === 404) {
        tries = 70;
        return;
      }
      if (!response.ok) return;
      const rows = await response.json() as ImageSuggestion[];
      const byId = new Map(rows.map(row => [row.imageId, row]));
      for (const image of list.querySelectorAll<HTMLElement>('[data-image-id]')) {
        const row = byId.get(image.dataset.imageId ?? '');
        const panel = image.querySelector<HTMLElement>('[data-ai-image-review]');
        if (!row || !panel) continue;
        panel.dataset.aiImageState = row.state;
        const status = panel.querySelector('[data-ai-review-status]');
        if (status) status.textContent = row.state === 'ready' && !row.suggestion ? '可人工确认' : labels[row.state];
        const proposal = panel.querySelector('[data-ai-alt-proposal]');
        if (proposal) proposal.textContent = row.suggestion ?? '';
        const match = panel.querySelector('[data-ai-alt-match]');
        if (match) match.textContent = row.match === 'low' ? '与来源图差异较大。请按这张实际图片确认描述。' : '';
        const error = panel.querySelector('[data-ai-alt-error]');
        if (error) error.textContent = row.error ?? '';
        const button = panel.querySelector<HTMLButtonElement>('[data-use-ai-alt]');
        if (button) button.hidden = !row.suggestion;
        const reference = panel.querySelector<HTMLInputElement>('[data-ai-reference]');
        if (reference) reference.value = row.reference?.toString() ?? '';
      }
    } catch {
      // Transient failures leave the existing form and typed ALT untouched.
    } finally {
      timer = undefined;
      schedule();
    }
  }

  list.addEventListener('click', event => {
    const button = event.target instanceof Element ? event.target.closest('[data-use-ai-alt]') : null;
    if (!button) return;
    const suggestion = button.closest('[data-ai-image-review]')?.querySelector('[data-ai-alt-proposal]')?.textContent?.trim();
    const input = button.closest('form')?.querySelector<HTMLTextAreaElement>('textarea[name="alt"]');
    if (!suggestion || !input) return;
    input.value = suggestion;
    input.focus();
  });
  new MutationObserver(() => { tries = 0; schedule(); }).observe(list, { childList: true });
  schedule();
}
