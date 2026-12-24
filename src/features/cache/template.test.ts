import { describe, expect, it, vi } from 'vitest';
import { storefrontTemplate } from './template';
import { PUBLIC_CACHE_CONTROL } from './public';

const html = (extra = {}, status = 200) => new Response('english', { status, headers: {
  'cache-control': PUBLIC_CACHE_CONTROL, 'content-type': 'text/html', 'cache-tag': 'catalog,shell,product:1', ...extra,
}});
function fixture(render = vi.fn(async () => html())) {
  const data = new Map<string, Response>();
  const store = {
    match: vi.fn(async (key: string) => data.get(key)?.clone()),
    put: vi.fn(async (key: string, value: Response) => { data.set(key, value); }),
  };
  const call = (path = '/', headers = {}, version = 'v1', method = 'GET') =>
    storefrontTemplate(new Request('https://example.com' + path, { headers, method }), version, render, () => {}, store);
  return { data, store, render, call };
}

describe('anonymous template cache', () => {
  it('shares only within one deployment, retains tags, expires quickly and tolerates purge', async () => {
    const { call, render, data } = fixture();
    expect((await call()).headers.get('x-fxf-cache')).toBe('MISS');
    const saved = [...data.values()][0];
    expect(saved.headers.get('cache-tag')).toContain('product:1');
    expect(saved.headers.get('cache-control')).toBe('public, max-age=30');
    const hit = await call();
    expect(hit.headers.get('x-fxf-cache')).toBe('HIT');
    expect(hit.headers.get('cache-control')).toBe(PUBLIC_CACHE_CONTROL);
    expect(await hit.text()).toBe('english');
    await call('/products');
    await call('/', {}, 'v2');
    data.clear();
    await call();
    expect(render).toHaveBeenCalledTimes(4);
  });
  it('never reads or populates private, conditional or dynamic keys', async () => {
    const { store, call } = fixture();
    for (const p of ['/search','/products?page=2','/admin','/api/products','/cart','/es/']) await call(p);
    for (const key of ['cookie','authorization','range','if-none-match','cache-control']) await call('/', { [key]: 'no-cache' });
    await call('/', {}, '', 'GET');
    await call('/', {}, 'v1', 'HEAD');
    expect(store.match).not.toHaveBeenCalled();
    expect(store.put).not.toHaveBeenCalled();
  });
  it('rejects errors, redirects and non-public variants', async () => {
    for (const res of [html({}, 500), html({}, 301), html({'set-cookie':'a=b'}), html({vary:'cookie'}),
      html({'cache-control':'private, no-store'}), html({'cache-tag':'shell'})]) {
      const { call, store } = fixture(vi.fn(async () => res));
      expect(await call()).toBe(res);
      expect(store.put).not.toHaveBeenCalled();
    }
  });
  it('falls back to SSR if edge operations fail', async () => {
    const { store, call } = fixture();
    store.match.mockRejectedValue(new Error('offline'));
    store.put.mockRejectedValue(new Error('offline'));
    expect(await (await call('/products/one')).text()).toBe('english');
  });
});
