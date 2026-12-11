import { SearchError } from './domain';
export type Fetch = typeof fetch;

export async function readLimited(response: Response, limit = 500_000) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let size = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > limit) throw new SearchError(413, 'response_too_large');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function requestJson(url: string, init: RequestInit, fetcher: Fetch = fetch, evidence?: Record<string, unknown>,
  safeErrorCodes?: ReadonlySet<string>) {
  let res: Response;
  try {
    // Workers supports manual/follow, and credentials must stay on the original host.
    res = await fetcher(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(12_000) });
  } catch {
    throw new SearchError(503, 'provider_unreachable', evidence);
  }
  if (!res.ok) {
    if (safeErrorCodes) {
      const payload = await readLimited(res, 8192).then(text => JSON.parse(text)).catch(() => null);
      if (typeof payload?.error === 'string' && safeErrorCodes.has(payload.error)) {
        throw new SearchError(res.status, 'google_' + payload.error, evidence);
      }
    } else await res.body?.cancel();
    throw new SearchError(res.status, 'provider_http_' + res.status, evidence);
  }
  try {
    return { status: res.status, raw: JSON.parse(await readLimited(res)) };
  } catch (error) {
    if (error instanceof SearchError) throw error;
    throw new SearchError(502, 'invalid_provider_response', evidence);
  }
}
