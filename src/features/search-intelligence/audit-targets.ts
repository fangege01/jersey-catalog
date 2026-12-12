export const auditedViewports = [320, 360, 375, 390, 414, 430, 768, 1440] as const;

export function ownSiteUrl(value: string) {
  if (typeof value !== 'string' || value.length > 2000 || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.origin === 'https://www.fxfsource.com' && !url.username && !url.password && !url.search && !url.hash
    && /^\/(?:$|products(?:\/[^/]+)?$|collections\/[^/]+\/?$|pages\/[^/]+$|(?:about|factory|contact)\/?$|zh(?:-cn)?(?:\/products(?:\/[^/]+)?|\/pages\/custom)?\/?$|robots\.txt$|sitemap\.xml$|llms\.txt$)/.test(url.pathname)
    ? url.href : null;
}
