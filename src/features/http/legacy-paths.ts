// Verified English paths from the old Pages site with current equivalents.
export const archivedPages = new Map([
  ['/index.html', '/'],
  ['/products.html', '/products'],
  ['/about.html', '/about'],
  ['/contact.html', '/contact'],
  ['/factory.html', '/factory'],
  ['/custom.html', '/custom'],
  ['/en', '/'],
  ['/en/', '/'],
  ['/en/index.html', '/'],
  ['/en/products', '/products'],
  ['/en/products.html', '/products'],
  ['/en/about', '/about'],
  ['/en/about.html', '/about'],
  ['/en/contact', '/contact'],
  ['/en/contact.html', '/contact'],
  ['/en/factory', '/factory'],
  ['/en/factory.html', '/factory'],
  ['/en/custom', '/custom'],
  ['/en/custom.html', '/custom'],
]);

// The old Worker retired these locales by forwarding their paths to English.
for (const locale of ['vi', 'th', 'id']) {
  archivedPages.set('/' + locale, '/');
  for (const page of ['/', '/products', '/about', '/contact', '/factory', '/custom']) {
    archivedPages.set('/' + locale + page, page);
  }
}

export function archivedCatalogPath(path: string): string | undefined {
  const current = path.match(/^\/(?:en|vi|th|id)(\/products\/(?:category\/)?[a-z0-9][a-z0-9-]*)\/?$/)?.[1];
  return current?.startsWith('/products/category/') ? current : current?.replace('/products/', '/product/');
}

// The canonical destinations are the existing English sitemap URLs.
export const businessPageSlashAliases = new Map([
  ['/about/', '/about'],
  ['/contact/', '/contact'],
  ['/factory/', '/factory'],
  ['/pages/custom/', '/pages/custom'],
]);

// The Cloudflare expression consistency test uses these path families.
export const legacyRedirectPrefixes = [
  '/product/', '/products/', '/category/', '/categories/', '/collections/',
  '/zh/products/', '/zh-cn/products/',
  '/zh/category/', '/zh/categories/', '/zh/collections/',
  '/en/', '/es/', '/pt/', '/fr/', '/de/', '/it/', '/ru/', '/ar/',
  '/vi/', '/th/', '/id/',
] as const;

export const legacyRedirectExactPaths = [
  '/', '/custom', '/ready-stock', '/ready-stock.html', '/privacy', '/privacy.html',
  ...archivedPages.keys(),
];

export function hasLegacyCatalogQuery(params: URLSearchParams): boolean {
  return ['page', 'sort', 'dir'].some((key) => params.has(key));
}

export function canResolveLegacyRedirect(url: URL): boolean {
  // The storefront home already redirects old catalog paging/sort query URLs.
  if (url.pathname === '/') return hasLegacyCatalogQuery(url.searchParams);
  return legacyRedirectExactPaths.includes(url.pathname) ||
    legacyRedirectPrefixes.some((prefix) => url.pathname.startsWith(prefix));
}
