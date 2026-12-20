import { mapSize } from '../features/i18n/international';
import type { APIRoute } from 'astro';
import { PUBLIC_CACHE_CONTROL } from '../features/cache/public';
import { env } from 'cloudflare:workers';
import { collectionPath, listPublicCategories } from '../features/categories/db';
import { listPublishedPages } from '../features/pages/db';
import { catalogPath } from '../features/settings/home';
import { informationPages, siteSections } from '../features/site-content/copy';
import { getConfig } from '../config';
import { productImageUrl } from '../features/products/image';
import { categoryOrigin } from '../features/categories/origin';
import { englishCategoryText } from '../features/categories/translationCopy';
import { imageAliasPath } from '../features/products/imageSeo';
import { procurementArticles, procurementArticlesEnabled } from '../features/site-content/procurementArticles';

export const prerender = false;

/**
 * Every URL the sitemap should list, in order.
 *
 * The catalog is included at whichever address it actually lives at. When the
 * home page has been pointed at a page or product, `/` renders that target and
 * canonicals to it — so listing `/` would put a non-canonical duplicate in the
 * sitemap (the target is already listed on its own URL), while the real catalog
 * at `/products` would be missing entirely.
 *
 * Pure and exported so the rule is testable without standing up a request.
 */
export function sitemapLocs(
  origin: string,
  homePage: string | null | undefined,
  data: {
    categories: { slug: string }[];
    products: { slug: string }[];
    pages: { slug: string }[];
  },
  separateCatalog = false,
): string[] {
  return [
    ...(separateCatalog && !homePage ? [origin + '/'] : []),
    `${origin}${separateCatalog ? '/products' : catalogPath(homePage)}`,
    ...data.categories.map((c) => origin + collectionPath(c.slug)),
    ...data.products.filter((p) => p.slug).map((p) => `${origin}/products/${encodeURIComponent(p.slug)}`),
    // Published pages only — drafts must not be discoverable.
    ...data.pages.map((p) => `${origin}/pages/${p.slug}`),
  ];
}

function xmlUrl(url: string): string {
  return url.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

// Gallery entries come only from active products, in one query for the sitemap.
export const GET: APIRoute = async ({ url, locals }) => {
  const origin = categoryOrigin(url.origin, env.CANONICAL_ORIGIN);
  const part = (env as {FXF_INTERNATIONAL?:string}).FXF_INTERNATIONAL === '1' ? url.searchParams.get('englishPage') : null;
  const offset = part && /^\d{1,3}$/.test(part) ? Number(part)*mapSize : 0;
  const slice = part === null ? '' : ' LIMIT ' + mapSize + ' OFFSET ' + offset;
  const [{ results: products }, categories, pages, { results: gallery }] = await Promise.all([
    env.DB.prepare('SELECT slug, image_key FROM products WHERE active = 1 ORDER BY created_at DESC' + (slice ? ', id DESC' + slice : ''))
      .all<{ slug: string; image_key: string | null }>(),
    listPublicCategories(env.DB),
    listPublishedPages(env.DB),
    env.DB.prepare(`
      SELECT p.slug, i.image_key, i.seo_alias FROM product_images i JOIN products p ON p.id = i.product_id
      WHERE p.active = 1 ${slice ? "AND p.id IN (SELECT id FROM products WHERE active=1 ORDER BY created_at DESC,id DESC"+slice+")" : ""} ORDER BY p.id, i.position, i.id
    `).all<{ slug: string; image_key: string; seo_alias: string | null }>(),
  ]);
  if (offset && !products.length) return new Response(null,{status:404});
  const images = new Map<string, Map<string, string | null>>(products.map((product) => [
    product.slug, new Map(product.image_key ? [[product.image_key, null]] : []),
  ]));
  for (const image of gallery) images.get(image.slug)?.set(image.image_key, image.seo_alias);

  const home = locals.settings?.homePage;
  const separateCatalog = import.meta.env.MINSHOP_THEME === 'teal';
  const informationPaths = informationPages.map(section => siteSections[section].url);
  const locs = offset ? products.filter(p=>p.slug).map(p=>origin+'/products/'+encodeURIComponent(p.slug)) : sitemapLocs(origin, home, { categories: categories.filter((c) => c.robots_index !== 0 && englishCategoryText(c.name)), products, pages }, separateCatalog);
  if (!offset) locs.push(...informationPaths.map(path => origin + path));
  if (!offset && procurementArticlesEnabled()) locs.push(...Object.values(procurementArticles).map(article => origin + article.path));
  const imageBase = getConfig().images.baseUrl;
  const entries = locs.map((loc) => {
    const slug = new URL(loc).pathname.match(/^\/products\/([^/]+)$/)?.[1];
    const keys = slug ? images.get(decodeURIComponent(slug)) : undefined;
    const imageTags = [...(keys ?? [])].slice(0, 1000).map(([key, alias]) => {
      const image = new URL(alias ? imageAliasPath(alias) : productImageUrl(key, imageBase), origin).href;
      return `<image:image><image:loc>${xmlUrl(image)}</image:loc></image:image>`;
    });
    return `  <url><loc>${xmlUrl(loc)}</loc>${imageTags.join('')}</url>`;
  });
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${entries.join('\n')}
</urlset>
`;

  return new Response(body, {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': PUBLIC_CACHE_CONTROL,
    },
  });
};
