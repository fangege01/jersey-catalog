import { describe, expect, it } from 'vitest';
import { adminMutationResponse, ADMIN_MUTATION_HEADER } from './notifications';

const origin = 'https://shop.example';
const request = (path: string, enhanced = true) => new Request(origin + path, {
  method: 'POST', headers: enhanced ? { [ADMIN_MUTATION_HEADER]: '1' } : {},
});
const redirect = (location: string) => new Response(null, { status: 303, headers: { location } });

describe('admin operation responses', () => {
  it('converts server-confirmed saves and leaves navigation filters intact', async () => {
    const result = adminMutationResponse(request('/api/admin/navigation'),
      redirect('/admin/navigation?location=footer&saved=1#footer'));
    expect(result.status).toBe(200);
    expect(result.headers.get('cache-control')).toBe('private, no-store');
    expect(await result.json()).toEqual({ location: '/admin/navigation?location=footer#footer' });
  });
  it('reports a real business error without redirecting or losing input', async () => {
    const result = adminMutationResponse(request('/api/admin/categories/cat_test'),
      redirect('/admin/categories/cat_test/edit?error=' + encodeURIComponent('仍有关联商品。')));
    expect(result.status).toBe(422);
    expect(await result.json()).toEqual({ error: '仍有关联商品。' });
  });
  it('reports authenticated redirects, warnings, and actual errors separately', async () => {
    const path = request('/api/admin/pages/page_test');
    expect(adminMutationResponse(path, redirect('/admin/login?next=x')).status).toBe(401);
    expect(await adminMutationResponse(path, redirect('/admin/pages/page_test/edit?warning=review')).json())
      .toEqual({ location: '/admin/pages/page_test/edit', warning: 'review' });
    const serverError = new Response('No', { status: 500 });
    expect(adminMutationResponse(path, serverError)).toBe(serverError);
  });
  it('preserves legacy redirects and leaves unregistered or cross-origin routes alone', () => {
    const same = redirect('/admin/categories');
    const external = redirect('https://other.example/admin/categories');
    expect(adminMutationResponse(request('/api/admin/categories', false), same)).toBe(same);
    expect(adminMutationResponse(request('/api/admin/export'), same)).toBe(same);
    expect(adminMutationResponse(request('/api/admin/categories'), external)).toBe(external);
  });
});
