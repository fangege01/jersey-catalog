import type { D1Database } from '@cloudflare/workers-types';
import { fxfUrl, pageKind, SearchError, site, validDate } from './domain';
import { readLimited, type Fetch } from './http';
import type { Evidence } from './providers';
import { crawlerVerifier } from './crawlers';

const dateTime = (input: unknown) => {
  if (typeof input !== 'string' || !/^\d{4}-\d\d-\d\dT/.test(input) || !Number.isFinite(Date.parse(input))) {
    throw new SearchError(400, 'invalid_observation_time');
  }
  return new Date(input).toISOString();
};

export function csvRows(csv: string) {
  const data = csv.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [], field = '', inQuotes = false, closed = false;
  for (let index = 0; index < data.length; index++) {
    const ch = data[index];
    if (inQuotes) {
      if (ch === '"' && data[index + 1] === '"') { field += '"'; index++; }
      else if (ch === '"') { inQuotes = false; closed = true; }
      else field += ch;
    } else if (ch === ',' || ch === '\r' || ch === '\n') {
      row.push(field); field = ''; closed = false;
      if (ch !== ',') {
        if (ch === '\r' && data[index + 1] === '\n') index++;
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (ch === '"' && !field && !closed) inQuotes = true;
    else if (closed || ch === '"') throw new SearchError(400, 'invalid_csv');
    else field += ch;
    if (rows.length > 1001 || row.length > 40 || field.length > 8_000) throw new SearchError(413, 'import_too_large');
  }
  if (inQuotes) throw new SearchError(400, 'invalid_csv');
  row.push(field);
  if (row.some(Boolean)) rows.push(row);
  const [headers, ...values] = rows;
  const names = headers?.map(h => h.trim().toLowerCase());
  if (!names?.length || !values.length || new Set(names).size !== names.length || values.some(r => r.length !== names.length)) {
    throw new SearchError(400, 'invalid_csv');
  }
  return values.map(values => Object.fromEntries(names.map((key, index) => [key, values[index]])));
}

const stats = (value: string | undefined) => value?.trim() && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : null;
export function importSearchCsv(source: 'bing' | 'google-index', text: string, label: string, start: string, end: string): Evidence {
  const raw = csvRows(text);
  const rows = raw.map(row => {
    const url = row.url ?? row.page ?? row['网址'] ?? '';
    if (url && !fxfUrl(url)) throw new SearchError(400, 'invalid_fxf_url');
    if (source === 'google-index' && !url) throw new SearchError(400, 'missing_url_column');
    if (source === 'bing' && !url && !row.query && !row.keyword && !row.date) throw new SearchError(400, 'missing_bing_report_columns');
    return { url: url || null, query: row.query ?? row.keyword ?? null, date: row.date ?? null,
      impressions: stats(row.impressions), clicks: stats(row.clicks),
      ctr: row.ctr?.trim() || null, position: stats(row['average position'] ?? row.position),
      reason: row.reason ?? label, lastCrawl: row['last crawled'] ?? row['上次抓取日期'] ?? null };
  });
  return { request: { source, report: label }, status: 200, raw: { csv: text }, result: { rows },
    start: validDate(start) ? start : undefined, end: validDate(end) ? end : undefined };
}

const bots = [
  ['OAI-SearchBot', 'ai-search'], ['ChatGPT-User', 'ai-user'], ['GPTBot', 'ai-training'],
  ['Claude-SearchBot', 'ai-search'], ['Claude-User', 'ai-user'], ['ClaudeBot', 'ai-training'],
  ['Googlebot', 'search-indexing'], ['bingbot', 'search-indexing'],
  ['meta-webindexer', 'ai-search'], ['meta-externalagent', 'ai-training'], ['meta-externalfetcher', 'ai-user'],
] as const;
export function classifyCrawler(agent: string) {
  const match = bots.find(([name]) => new RegExp('(?:^|[\\s(;])' + name + '(?:[/\\s;)]|$)', 'i').test(agent));
  return match ? { agent: match[0], role: match[1] } : { agent: null, role: 'unknown' };
}

export async function importCrawlerCsv(text: string, fetcher: Fetch = fetch): Promise<Evidence> {
  const imported = csvRows(text).map(row => {
    const url = fxfUrl(row.url);
    const status = stats(row.status);
    if (!url || status === null || status < 100 || status > 599 || !Number.isInteger(status) || !row['user-agent']) {
      throw new SearchError(400, 'invalid_log_row');
    }
    // An imported log has separate provenance from a signed, directly queried log.
    // Use IPs transiently and drop them from all retained evidence.
    url.search = ''; url.hash = '';
    const ua = row['user-agent'].slice(0, 400);
    return { ip: row['client-ip'], url: url.href, page: pageKind(url), at: dateTime(row.timestamp), status, durationMs: stats(row['duration-ms']),
      userAgent: ua, ...classifyCrawler(ua), source: 'cloudflare_export_import' };
  });
  const verifier = await crawlerVerifier(imported.flatMap(row => row.agent && row.ip ? [row.agent] : []),fetcher);
  const rows = imported.map(({ip, ...event}) => ({...event, verification:verifier.verify(event.agent,ip)}));
  const times = rows.map(row => row.at).sort();
  return { request: { source: 'cloudflare_export_import' }, status: 200, raw: null,
    start: times[0].slice(0,10), end: times.at(-1)!.slice(0,10),
    result: { rows, verified: null, prefixMatches: verifier.evidence.length ? rows.filter(row => row.verification === 'official_prefix_match_imported').length : null,
      prefixSources: verifier.evidence, errors: rows.filter(r => r.status >= 400).length } };
}

type ProductRow = {
  slug: string; name: string; seo_title: string | null; meta_description: string | null;
  description: string | null; image_key: string | null; gallery: number; missing_alt: number;
};
export function productScore(row: ProductRow) {
  const checks = [
    { label: 'Stored SEO Title', weight: 20, pass: !!row.seo_title?.trim() },
    { label: 'Stored Meta Description', weight: 20, pass: !!row.meta_description?.trim() },
    { label: 'Public slug', weight: 15, pass: !!row.slug },
    { label: 'Description evidence', weight: 20, pass: (row.description?.trim().length ?? 0) >= 120 },
    { label: 'Main or gallery image', weight: 10, pass: !!row.image_key || row.gallery > 0 },
    { label: 'Gallery alt coverage', weight: 15, pass: row.gallery > 0 && row.missing_alt === 0 },
  ];
  return { name: row.name, url: site + '/products/' + encodeURIComponent(row.slug), score: checks.reduce((v, check) => v + (check.pass ? check.weight : 0), 0),
    checks, gallery: row.gallery, missingAlt: row.missing_alt, scope: 'stored_fields_only' };
}

export async function productHealth(db: D1Database): Promise<Evidence> {
  const { results } = await db.prepare(`SELECT p.slug,p.name,p.seo_title,p.meta_description,p.description,p.image_key,
    COUNT(i.id) AS gallery,SUM(CASE WHEN i.id IS NOT NULL AND TRIM(COALESCE(i.alt,''))='' THEN 1 ELSE 0 END) AS missing_alt
    FROM products p LEFT JOIN product_images i ON i.product_id=p.id
    WHERE p.active=1 GROUP BY p.id ORDER BY p.id LIMIT 500`).all<ProductRow>();
  return {request: { scope: 'published_products' }, status: 200, raw: null,
    result: { rows: results.map(productScore), limit: 500 } };
}

const decode = (value: string) => value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&lt;', '<').replaceAll('&gt;', '>');
const attributes = (tag: string) => Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
  .map(match => [match[1].toLowerCase(), decode(match[2] ?? match[3] ?? match[4])]));
const ownSiteUrl = (value: string) => {
  const url = fxfUrl(value);
  return url?.origin === site && !url.search && !url.hash
    && /^\/(?:$|products(?:\/[^/]+)?$|collections\/[^/]+\/?$|pages\/[^/]+$|(?:about|factory|contact)\/?$|zh(?:-cn)?(?:\/products(?:\/[^/]+)?|\/pages\/custom)?\/?$|robots\.txt$|sitemap\.xml$|llms\.txt$)/.test(url.pathname)
    ? url.href : null;
};

export function auditHtml(url: string, html: string, status: number, robotsHeader: string | null, location: string | null) {
  const list = (re: RegExp) => [...html.matchAll(re)].map(match => attributes(match[0]));
  const meta = list(/<meta\s+[^>]+>/gi);
  const link = list(/<link\s+[^>]+>/gi);
  const canonicals = link.filter(t => t.rel?.toLowerCase() === 'canonical').map(t => t.href);
  const og = meta.filter(t => t.property === 'og:url').map(t => t.content);
  const robots = [robotsHeader, ...meta.filter(t => t.name?.toLowerCase() === 'robots').map(t => t.content)].filter(Boolean);
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '';
  const metaDescription = meta.find(t => t.name?.toLowerCase() === 'description')?.content?.trim() ?? '';
  const h1 = [...html.matchAll(/<h1(?=[\s>])/gi)].length;
  const imageAlt = list(/<img\s+[^>]+>/gi).filter(t => t.alt === undefined).length;
  const internal = list(/<a\s+[^>]+>/gi).filter(t => {
    if (!t.href || t.href.startsWith('#') || !URL.canParse(t.href, url)) return false;
    return new URL(t.href, url).origin === new URL(url).origin;
  });
  const schema: string[] = [];
  let brokenJson = 0;
  for (const match of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (attributes(match[1]).type !== 'application/ld+json') continue;
    try {
      const raw = JSON.parse(match[2]);
      const nodes: { '@type'?: string | string[] }[] = Array.isArray(raw) ? raw : Array.isArray(raw?.['@graph']) ? raw['@graph'] : [raw];
      for (const node of nodes) schema.push(...[node?.['@type'] ?? []].flat());
    } catch { brokenJson++; }
  }
  const page = new URL(url);
  const zh = /^\/zh(?:-cn)?(?:\/|$)/.test(page.pathname);
  const issues: {severity: string; code: string; evidence: unknown; advice: string; acceptance: string}[] = [];
  const add = (severity: string, code: string, evidence: unknown, advice: string, acceptance: string) =>
    issues.push({severity, code, evidence, advice, acceptance});
  if (status !== 200) {
    add(status >= 500 ? 'high' : 'medium', 'http_status', {status, location}, 'Verify a redirect or restore the expected public target.', 'Intended URL responds with the expected status.');
  } else if (html) {
    if (!title || !metaDescription || h1 !== 1) add('medium', 'document_metadata', {title, metaDescription, h1}, 'Review the rendered title, description and primary heading.', 'Document has explicit metadata and one H1.');
    if (!zh && (canonicals.length !== 1 || canonicals[0] !== url || og[0] !== canonicals[0])) {
      add('high', 'canonical_signals', {canonicals, og}, 'Verify the declared preferred URL and social URL.', 'Indexable page has one self canonical and matching og:url.');
    }
    if (zh !== robots.some(value => /\bnoindex\b/i.test(value ?? ''))) add('high','index_directive',robots,'Review English and Chinese indexing policies.','Robots matches the intended language policy.');
    const expectedSchemas = pageKind(page) === 'product' ? ['Product', 'BreadcrumbList']
      : (pageKind(page) === 'collection' && !zh) ? ['CollectionPage','BreadcrumbList','ItemList']
      : pageKind(page) === 'home' && !zh ? ['Organization','WebSite'] : [];
    const missing = expectedSchemas.filter(type => !schema.includes(type));
    if (brokenJson || missing.length) {
      add('high','structured_data', {schema,brokenJson,missing},'Review source JSON-LD and existing rendering tests.','All JSON-LD parses and expected entities are present.');
    }
    if (imageAlt) add('low', 'missing_alt_attribute', imageAlt, 'Review decorative and informative image semantics.', 'All images have intentional alt attributes.');
  }
  return { url, status, location, robots, canonicals, og, title, metaDescription, h1, imageAlt, internalCount:internal.length, schema, brokenJson, issues };
}

export async function technicalAudit(input: {url?: string}, fetcher: Fetch = fetch): Promise<Evidence> {
  const url = ownSiteUrl(input.url || site + '/');
  if (!url) throw new SearchError(400, 'audit_scope_restricted');
  const request = { url, redirect: 'manual' };
  let res: Response;
  const start = Date.now();
  try { res = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(12_000) }); }
  catch { throw new SearchError(503, 'audit_target_unreachable', request); }
  const text = await readLimited(res, 500_000);
  const content = res.headers.get('content-type') ?? '';
  const result = auditHtml(url, content.includes('text/html') ? text : '', res.status, res.headers.get('x-robots-tag'), res.headers.get('location'));
  const textEvidence = url.endsWith('/robots.txt') ? {sitemapDirective: /^sitemap:/im.test(text), rules: text.slice(0, 20_000)}
    : url.endsWith('/sitemap.xml') ? {locations: [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => decode(m[1]))}
    : url.endsWith('/llms.txt') ? {lineCount: text.split('\n').length, heading: text.split('\n')[0]} : null;
  return { request, status:res.status, raw: null, result: { ...result, elapsedMs: Date.now()-start, textEvidence } };
}

export function quoteCsv(value: unknown) {
  const s = String(value ?? '');
  return '"' + ( /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
}
