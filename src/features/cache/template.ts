import { PUBLIC_CACHE_CONTROL } from './public';

type EdgeStore = {
  match(key: string): Promise<Response | undefined>;
  put(key: string, value: Response): Promise<void>;
};

// Only share anonymous English SSR input. Locale publication, navigation
// alternates and translated content are still resolved per request.
export async function storefrontTemplate(
  req: Request, version: string | undefined, render: () => Promise<Response>,
  wait: (task: Promise<void>) => void, store?: EdgeStore,
): Promise<Response> {
  const url = new URL(req.url);
  const h = req.headers;
  if (!store || !version || req.method !== 'GET' || url.protocol !== 'https:' || url.search ||
      !/^\/(?:products(?:\/[a-z0-9-]+)?|collections\/[a-z0-9-]+\/)?$/.test(url.pathname) ||
      ['cookie','authorization','cf-access-jwt-assertion','range','if-match','if-none-match',
       'if-modified-since','if-unmodified-since','pragma','upgrade'].some(key => h.has(key)) ||
      /no-store|no-cache|max-age=0/i.test(h.get('cache-control') ?? '')) return render();

  const key = url.origin + '/__fxf-ssr/' + encodeURIComponent(version) + url.pathname;
  const hit = await store.match(key).catch(() => undefined);
  if (hit?.status === 200 && hit.headers.get('x-fxf-template') === version) {
    const headers = new Headers(hit.headers);
    for (const name of ['age','date','cf-cache-status','x-fxf-template']) headers.delete(name);
    headers.set('cache-control', PUBLIC_CACHE_CONTROL);
    headers.set('x-fxf-cache', 'HIT');
    return new Response(hit.body, { headers });
  }
  const response = await render();
  const headers = new Headers(response.headers);
  const tags = headers.get('cache-tag')?.split(',').map(tag => tag.trim());
  if (response.status !== 200 || !response.body || headers.has('set-cookie') ||
      headers.get('cache-control') !== PUBLIC_CACHE_CONTROL ||
      !tags?.includes('catalog') || !tags.includes('shell') ||
      !/^text\/html\b/i.test(headers.get('content-type') ?? '') ||
      /nonce-/i.test(headers.get('content-security-policy') ?? '') ||
      (headers.has('vary') && headers.get('vary')?.toLowerCase() !== 'accept-encoding')) return response;

  const copy = response.clone();
  const policy = new Headers(headers);
  policy.set('cache-control', 'public, max-age=30');
  policy.set('x-fxf-template', version);
  // Keep the normal catalog, shell and product purge tags on the stored copy.
  wait(store.put(key, new Response(copy.body, { headers: policy })).catch(() => undefined));
  headers.set('x-fxf-cache', 'MISS');
  return new Response(response.body, { headers });
}
