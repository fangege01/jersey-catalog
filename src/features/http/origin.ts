/**
 * Stable origin for absolute URLs embedded in public, shared responses.
 * A configured value is deployment policy, so fail closed on malformed input
 * instead of silently putting a request-derived hostname into the shared cache.
 */
export function publicOrigin(
  requestOrigin: string,
  configuredOrigin: string | undefined,
): string {
  if (configuredOrigin === undefined) return new URL(requestOrigin).origin;

  const value = configuredOrigin.trim();
  if (!value) throw new Error('CANONICAL_ORIGIN must not be empty');

  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('CANONICAL_ORIGIN must be an HTTPS origin without a path');
  }
  return url.origin;
}

/** Redirect the configured WWW hostname's apex partner and insecure ingress. */
export function canonicalHostRedirect(requestUrl: string, configuredOrigin: string | undefined): string | null {
  if (configuredOrigin === undefined) return null;
  const request = new URL(requestUrl);
  if (request.protocol === 'https:' && request.origin === configuredOrigin) return null;
  const canonical = new URL(publicOrigin(request.origin, configuredOrigin));
  const isInsecureCanonical = request.hostname === canonical.hostname && request.protocol === 'http:';
  const isApexAlias = canonical.hostname.startsWith('www.') && request.hostname === canonical.hostname.slice(4);
  if (!isInsecureCanonical && !isApexAlias) return null;

  // Change the authority directly so a double-slash path remains on this host.
  request.protocol = canonical.protocol;
  request.host = canonical.host;
  return request.href;
}
