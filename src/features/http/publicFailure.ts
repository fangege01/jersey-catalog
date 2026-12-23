// Workers Logs adds the platform request ID and executing script version.
// Do not emit raw URLs, request headers, exception messages, SQL or arguments.
export function publicFailure(request: Request, status: number, version?: string, error?: unknown) {
  const path = new URL(request.url).pathname;
  const route = /^\/(es|pt|fr|ar|de|it|nl|pl)(?:\/|$)/.test(path) ? 'locale'
    : /^\/products\/?$/.test(path) ? 'catalog'
    : /^\/products\/[^/]+\/?$/.test(path) ? 'product' : null;
  if (!route || status < 500) return null;
  const ray = request.headers.get('cf-ray') ?? '';
  const detail = error instanceof Error ? error.message +
    (error.cause instanceof Error ? ' ' + error.cause.message : '') : '';
  const d1 = detail.match(/\b(?:D1_(?:ERROR|EXEC_ERROR|TYPE_ERROR)|SQLITE_(?:BUSY|ERROR|CONSTRAINT|FULL|TOOBIG|IOERR|INTERRUPT))\b/g);
  return {
    event: 'storefront.failure',
    requestId: crypto.randomUUID(),
    ray: /^[a-f\d]{16}(?:-[A-Z]{3})?$/i.test(ray) ? ray : null,
    version: version ?? null,
    route, status,
    kind: d1 ? 'database' : error === undefined ? 'http-response' : 'exception',
    d1: d1 ? [...new Set(d1)] : [],
  };
}
