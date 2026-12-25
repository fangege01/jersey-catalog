import type { D1Database } from '@cloudflare/workers-types';

import { imageSections, siteImageKey, siteImageEditor, siteImageLabel, type ImageSection } from '../site-content/copy.ts';
import { audienceCardField, audienceMediaRows } from '../site-content/factoryAudienceMediaSql.ts';
import { isHomeSlideKey } from '../site-content/homeSlides.ts';

/** Everywhere one media item is currently used. Empty everywhere = deletable. */
export interface MediaUsage {
  products: Array<{ id: number; public_id: string | null; name: string; places: string[] }>;
  pages: Array<{ id: number; public_id: string | null; title: string }>;
  factoryAudience?: Array<{ id: string; title: string }>;
  factoryGallery?: Array<{ id: number; title: string }>;
  showcases?: Array<{ section: 'cases' | 'factory'; title: string }>;
  testimonials?: Array<{ id: string; name: string }>;
  logo: boolean;
  siteImages?: ImageSection[];
  homeSlide?: boolean;
  categories?: Array<{ public_id: string; name: string }>;
  otherSiteImageKeys?: string[];
  aliases?: string[];
  alts?: string[];
}

export function emptyUsage(): MediaUsage {
  return { products: [], pages: [], logo: false };
}

export function isUnused(usage: MediaUsage): boolean {
  return usage.products.length === 0 && usage.pages.length === 0 && !usage.testimonials?.length
    && !usage.factoryAudience?.length && !usage.factoryGallery?.length && !usage.showcases?.length && !usage.logo && !usage.siteImages?.length && !usage.homeSlide
    && !usage.categories?.length && !usage.otherSiteImageKeys?.length && !usage.aliases?.length;
}

// Drive the join from translations once, never from (48 keys × every product).
// The prefix test runs before the key loop. A legacy key on the requested
// page disables the shortcut, preserving literal substring matching for it.
function translatedUsage(entity: 'product' | 'page') {
  const product = entity === 'product';
  return `SELECT m.id, p.id, p.public_id, ${product ? "p.name, '商品文案'" : 'p.title'}
    FROM storefront_translations t
    CROSS JOIN media m
    JOIN ${product ? 'products' : 'pages'} p ON p.public_id = t.public_id
   WHERE t.entity = '${entity}'
     AND (instr(t.body, 'media/') > 0 OR instr(t.publication_json, 'media/') > 0
          OR EXISTS (SELECT 1 FROM media legacy WHERE legacy.id IN (%IDS%)
                     AND substr(legacy.image_key, 1, 6) <> 'media/'))
     AND m.id IN (%IDS%)
     AND (instr(t.body, m.image_key) > 0 OR instr(t.publication_json, m.image_key) > 0)`;
}

/**
 * Product usage reads BOTH sources the delete guard checks: the gallery and the
 * denormalized `products.image_key`. Reading only `product_images` would report
 * a primary-only image as unused, so the grid would offer a Delete button that
 * the guarded statement then refuses with 409.
 *
 * UNION (not UNION ALL) plus DISTINCT collapses duplicate gallery rows, which
 * existing databases are explicitly allowed to contain, so one product appears
 * once per media item rather than once per row.
 */
const PRODUCT_USAGE_SQL = `
  SELECT DISTINCT m.id AS media_id, p.id AS product_id, p.public_id AS product_public_id, p.name AS product_name, refs.place
    FROM media m
    JOIN (
      SELECT product_id, image_key, '相册' AS place FROM product_images
      UNION
      SELECT id AS product_id, image_key, '主图' AS place FROM products WHERE image_key IS NOT NULL
    ) refs ON refs.image_key = m.image_key
    JOIN products p ON p.id = refs.product_id
   WHERE m.id IN (%IDS%)
   UNION
   SELECT m.id, p.id, p.public_id, p.name, '商品文案'
    FROM media m CROSS JOIN products p
   WHERE m.id IN (%IDS%) AND (
     instr(p.description, m.image_key) > 0 OR instr(p.detail_sections, m.image_key) > 0
   )
   UNION
   ${translatedUsage('product')}
   ORDER BY product_name`;

const PAGE_USAGE_SQL = `
  SELECT pm.media_id AS media_id, pg.id AS page_id, pg.public_id AS page_public_id, pg.title AS page_title
    FROM page_media pm
    JOIN pages pg ON pg.id = pm.page_id
   WHERE pm.media_id IN (%IDS%)
   UNION
  SELECT m.id, pg.id, pg.public_id, pg.title
    FROM media m CROSS JOIN pages pg
   WHERE m.id IN (%IDS%) AND instr(pg.body_markdown,m.image_key)>0
  UNION
   ${translatedUsage('page')}
   ORDER BY page_title`;

/**
 * Usage for a whole grid page in a bounded number of statements — never one
 * query per row. Ids are bound once per statement (48 parameters for a full
 * page) by joining through `media` rather than also binding a derived key list.
 */
export async function mediaUsageForIds(
  db: D1Database,
  ids: number[],
): Promise<Map<number, MediaUsage>> {
  const usage = new Map<number, MediaUsage>();
  for (const id of ids) usage.set(id, emptyUsage());
  if (ids.length === 0) return usage;

  const placeholders = ids.map((_, index) => '?' + (index + 1)).join(', ');
  const [products, pages, logo, testimonials, showcases, categories, aliases, alts, factoryGallery, factoryAudience] = await db.batch<Record<string, unknown>>([
    db.prepare(PRODUCT_USAGE_SQL.replaceAll('%IDS%', placeholders)).bind(...ids),
    db.prepare(PAGE_USAGE_SQL.replaceAll('%IDS%', placeholders)).bind(...ids),
    db.prepare(`SELECT s.key, m.id FROM settings s JOIN media m ON m.image_key = s.value
      WHERE (s.key = 'logo_image_key' OR s.key GLOB 'site_image:*')
        AND m.id IN (${placeholders})`).bind(...ids),
    db.prepare(`SELECT avatar_media_id AS media_id, id, name FROM customer_testimonials WHERE avatar_media_id IN (${placeholders}) ORDER BY name`).bind(...ids),
    db.prepare(`SELECT image_id, section, title_zh, alt_en, alt_zh FROM storefront_showcase_items WHERE image_id IN (${placeholders}) ORDER BY id`).bind(...ids),
    db.prepare(`SELECT cover_media_id, public_id, name FROM categories WHERE cover_media_id IN (${placeholders}) ORDER BY name`).bind(...ids),
    db.prepare(`SELECT m.id,a.alias_key FROM media m JOIN product_image_url_aliases a ON a.image_key=m.image_key WHERE m.id IN (${placeholders})`).bind(...ids),
    db.prepare(`SELECT m.id,i.alt FROM media m JOIN product_images i ON i.image_key=m.image_key
      WHERE m.id IN (${placeholders}) AND i.alt IS NOT NULL
      UNION SELECT m.id,t.alt_text FROM media m JOIN product_images i ON i.image_key=m.image_key
        JOIN product_image_translations t ON t.image_id=i.id AND t.image_key=i.image_key WHERE m.id IN (${placeholders})`).bind(...ids),
    db.prepare(`SELECT id, image_id, title_en, alt_en FROM factory_gallery_items WHERE image_id IN (${placeholders}) ORDER BY position, id`).bind(...ids),
    db.prepare(`SELECT m.id AS image_id, ${audienceCardField('id')} AS id, ${audienceCardField('title')} AS title, ${audienceCardField('alt')} AS alt
      ${audienceMediaRows} JOIN media m ON m.public_id=${audienceCardField('mediaId')}
      WHERE m.id IN (${placeholders})`).bind(...ids),
  ]);
  const addAlt = (entry: MediaUsage, alt: string) => {
    if (alt?.trim() && !entry.alts?.includes(alt)) (entry.alts ??= []).push(alt);
  };
  for (const row of aliases.results as Array<{ id: number; alias_key: string }>) {
    const entry = usage.get(row.id);
    if (entry) (entry.aliases ??= []).push(row.alias_key);
  }
  for (const row of alts.results as Array<{ id: number; alt: string }>) {
    const entry = usage.get(row.id);
    if (entry) addAlt(entry, row.alt);
  }
  for (const row of categories.results as Array<{ cover_media_id: number; public_id: string; name: string }>) {
    const entry = usage.get(row.cover_media_id);
    if (entry) (entry.categories ??= []).push({ public_id: row.public_id, name: row.name });
  }

  for (const row of showcases.results as Array<{ image_id: number; section: 'cases' | 'factory'; title_zh: string; alt_en: string; alt_zh: string }>) {
    const entry = usage.get(row.image_id);
    if (entry) {
      (entry.showcases ??= []).push({ section: row.section, title: row.title_zh });
      addAlt(entry, row.alt_en);
      addAlt(entry, row.alt_zh);
    }
  }

  for (const row of factoryGallery.results as Array<{ id: number; image_id: number; title_en: string; alt_en: string }>) {
    const entry = usage.get(row.image_id);
    if (entry) {
      (entry.factoryGallery ??= []).push({ id: row.id, title: row.title_en });
      addAlt(entry, row.alt_en);
    }
  }

  for (const row of factoryAudience.results as Array<{ id: string; image_id: number; title: string; alt: string }>) {
    const entry = usage.get(row.image_id);
    if (entry) {
      (entry.factoryAudience ??= []).push({ id: row.id, title: row.title });
      addAlt(entry, row.alt);
    }
  }

  for (const row of (products.results ?? []) as Array<{
    media_id: number;
    product_id: number;
    product_public_id: string | null;
    product_name: string;
    place: string;
  }>) {
    const entry = usage.get(row.media_id);
    const existing = entry?.products.find(product => product.id === row.product_id);
    if (existing) existing.places.push(row.place);
    else entry?.products.push({ id: row.product_id, public_id: row.product_public_id, name: row.product_name, places: [row.place] });
  }
  for (const row of (pages.results ?? []) as Array<{
    media_id: number;
    page_id: number;
    page_public_id: string | null;
    page_title: string;
  }>) {
    usage
      .get(row.media_id)
      ?.pages.push({ id: row.page_id, public_id: row.page_public_id, title: row.page_title });
  }

  for (const row of testimonials.results as Array<{ media_id: number; id: string; name: string }>) {
    const entry = usage.get(row.media_id);
    if (entry) (entry.testimonials ??= []).push({ id: row.id, name: row.name });
  }

  for (const row of logo.results as Array<{ id: number; key: string }>) {
    const entry = usage.get(row.id);
    if (!entry) continue;
    if (row.key === 'logo_image_key') entry.logo = true;
    if (isHomeSlideKey(row.key)) entry.homeSlide = true;
    const section = imageSections.find(section => siteImageKey(section) === row.key);
    if (section) (entry.siteImages ??= []).push(section);
    else if (row.key !== 'logo_image_key' && !isHomeSlideKey(row.key)) (entry.otherSiteImageKeys ??= []).push(row.key);
  }

  return usage;
}

/** Detailed usage for one media item — deletion errors and single inspection. */
export async function mediaUsage(db: D1Database, id: number): Promise<MediaUsage> {
  const map = await mediaUsageForIds(db, [id]);
  return map.get(id) ?? emptyUsage();
}

export interface UsageLink {
  href: string;
  label: string;
  kind: 'product' | 'page' | 'logo' | 'testimonial' | 'site-image' | 'category' | 'alias';
  /** Tooltip. Per-kind rather than templated: "the logo that uses this image"
   *  reads wrong, because the logo IS the use rather than a thing having one. */
  title: string;
}

/**
 * Where a media item is used, as admin links. Deleting is refused while any of
 * these exist, so the answer to "why can't I remove this?" should be one click
 * away rather than a name the admin has to go hunting for.
 */
export function usageLinks(usage: MediaUsage): UsageLink[] {
  return [
    ...(usage.categories ?? []).map((category) => ({
      href: `/admin/categories/${category.public_id}/edit`, label: category.name, kind: 'category' as const, title: '编辑分类封面',
    })),
    ...usage.products.map((p) => ({
      href: `/admin/products/${p.public_id}/edit`,
      label: `${p.name} · ${p.places.join('、')}`,
      kind: 'product' as const,
      title: `编辑商品：${p.name}`,
    })),
    ...usage.pages.map((p) => ({
      href: `/admin/pages/${p.public_id}/edit`,
      label: p.title,
      kind: 'page' as const,
      title: `编辑页面：${p.title}`,
    })),
    ...(usage.testimonials ?? []).map((review) => ({
      href: '/admin/testimonials?edit=' + review.id + '#review-editor',
      label: review.name,
      kind: 'testimonial' as const,
      title: '编辑客户好评',
    })),
    ...(usage.showcases ?? []).map(item => ({
      href: '/admin/showcase?section=' + item.section, label: (item.section === 'cases' ? '客户案例 · ' : '工厂与定制展示 · ') + item.title,
      kind: 'site-image' as const, title: '编辑展示项',
    })),
    ...(usage.factoryAudience ?? []).map(item => ({
      href: '/admin/site-content?section=factory&audience-edit=' + encodeURIComponent(item.id) + '#factory-audience-editor',
      label: '客户群体 · ' + item.title, kind: 'site-image' as const, title: '编辑客户卡片',
    })),
    ...(usage.factoryGallery ?? []).map(item => ({
      href: '/admin/factory-gallery?edit=' + item.id + '#gallery-editor', label: '供应流程图库 · ' + item.title,
      kind: 'site-image' as const, title: '编辑图库项目',
    })),
    ...(usage.siteImages ?? []).map(section => ({
      href: section === 'home' && import.meta.env?.MINSHOP_THEME === 'teal'
        ? '/admin/home-slides#fallback-image' : '/admin/site-content?section=' + siteImageEditor(section),
      label: siteImageLabel(section),
      kind: 'site-image' as const,
      title: '在网站内容中更换图片',
    })),
    ...(usage.homeSlide ? [{ href: '/admin/home-slides', label: '首页首屏图',
      kind: 'site-image' as const, title: '管理首页首屏图' }] : []),
    ...(usage.otherSiteImageKeys ?? []).map(key => ({
      href: '/admin/site-content', label: '站点图片 · ' + key, kind: 'site-image' as const, title: '查看网站内容设置',
    })),
    ...(usage.aliases ?? []).map(alias => ({
      href: '/images/' + alias, label: '历史 SEO 图片链接 · ' + alias.split('/').at(-1),
      kind: 'alias' as const, title: '查看保留的图片链接',
    })),
    // The logo is a setting, not a row, so it links to where it is chosen.
    ...(usage.logo
      ? [
          {
            href: '/admin/settings',
            label: '网站标志',
            kind: 'logo' as const,
            title: '前往设置更换网站标志',
          },
        ]
      : []),
  ];
}

/** Human-readable "why can't I delete this" message. */
export function describeUsage(usage: MediaUsage): string {
  const parts: string[] = [];
  if (usage.products.length > 0) {
    parts.push(
      `${usage.products.length} 件商品（${usage.products
        .map((p) => p.name)
        .join(', ')})`,
    );
  }
  if (usage.pages.length > 0) {
    parts.push(
      `${usage.pages.length} 个页面（${usage.pages
        .map((p) => p.title)
        .join(', ')})`,
    );
  }
  if (usage.testimonials?.length) parts.push('客户好评：' + usage.testimonials.map((review) => review.name).join(', '));
  if (usage.categories?.length) parts.push('分类封面：' + usage.categories.map((category) => category.name).join(', '));
  for (const item of usage.showcases ?? []) parts.push(item.title);
  for (const item of usage.factoryAudience ?? []) parts.push('客户群体 · ' + item.title);
  for (const item of usage.factoryGallery ?? []) parts.push('供应流程图库 · ' + item.title);
  for (const section of usage.siteImages ?? []) parts.push(siteImageLabel(section));
  if (usage.logo) parts.push('网站标志');
  if (usage.homeSlide) parts.push('首页首屏图');
  if (usage.otherSiteImageKeys?.length) parts.push(...usage.otherSiteImageKeys);
  if (usage.aliases?.length) parts.push('历史 SEO 图片链接');
  return parts.join('、');
}
