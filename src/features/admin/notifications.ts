export const ADMIN_MUTATION_HEADER = 'x-fxf-admin-mutation';

export function supportsAdminMutation(path: string): boolean {
  return path === '/api/admin/factory-gallery' ||
    /^\/api\/admin\/(?:categories|pages)(?:\/[a-z0-9_]+)?$/.test(path) ||
    /^\/api\/admin\/media(?:\/[A-Za-z0-9][A-Za-z0-9_.-]{0,119})?$/.test(path) ||
    /^\/api\/admin\/products\/prod_[a-z0-9]+$/.test(path) ||
    path === '/api/admin/navigation' ||
    /^\/admin\/(?:testimonials|showcase|seo|navigation|site-content|home-slides|ad-tracking|whatsapp)$/.test(path);
}

/** Adapt the registered HTML form endpoints at their server response boundary. */
export function adminMutationResponse(request: Request, response: Response): Response {
  const source = new URL(request.url);
  if (request.method !== 'POST' || request.headers.get(ADMIN_MUTATION_HEADER) !== '1' ||
    !supportsAdminMutation(source.pathname) || response.status !== 303) return response;
  const location = response.headers.get('location');
  if (!location) return response;
  const target = new URL(location, source);
  if (target.origin !== source.origin || !target.pathname.startsWith('/admin/')) return response;
  const error = target.searchParams.get('error');
  const headers = { 'cache-control': 'private, no-store' };
  if (target.pathname === '/admin/login') {
    return Response.json({ error: '登录状态已过期，请重新登录。' }, { status: 401, headers });
  }
  if (target.searchParams.has('error')) {
    return Response.json({ error: error || '操作未完成，请重试。' }, { status: 422, headers });
  }
  target.searchParams.delete('saved');
  const warning = target.searchParams.get('warning');
  target.searchParams.delete('warning');
  const message = target.searchParams.get('success');
  target.searchParams.delete('success');
  return Response.json({
    location: target.pathname + target.search + target.hash,
    ...(warning ? { warning } : {}),
    ...(message ? { message } : {}),
  }, { headers });
}
