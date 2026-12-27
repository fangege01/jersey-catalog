import type { D1Database } from '@cloudflare/workers-types';
import { fxfUrl, pageKind, SearchError, site, validDate } from './domain';
import { readLimited, type Fetch } from './http';
import type { Evidence } from './providers';
import { crawlerVerifier } from './crawlers';
import { auditedViewports, ownSiteUrl } from './audit-targets';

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
  ['PerplexityBot', 'ai-search'], ['Perplexity-User', 'ai-user'],
  ['GoogleOther', 'other-google-fetch'], ['DuckAssistBot', 'ai-search'], ['Bytespider', 'purpose-unconfirmed'],
  ['meta-webindexer', 'ai-search'], ['meta-externalagent', 'ai-training'], ['meta-externalfetcher', 'ai-user'],
] as const;
export function classifyCrawler(agent: string) {
  const match = bots.find(([name]) => new RegExp('(?:^|[\\s(;])' + name + '(?:[/\\s;)]|$)', 'i').test(agent));
  return match ? { agent: match[0], role: match[1] } : { agent: null, role: 'unknown' };
}

export function robotsAccess(robots: string, path: string) {
  const groups: { agents: string[]; rules: { path: string; allow: boolean }[] }[] = [];
  let group: typeof groups[number] | undefined;
  for (const line of robots.split(/\r?\n/)) {
    const match = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*?)\s*(?:#.*)?$/i.exec(line);
    if (!match) continue;
    const [, directive, value] = match;
    if (directive.toLowerCase() === 'user-agent') {
      if (!group || group.rules.length) {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(value.toLowerCase());
    } else if (value.startsWith('/') && group) {
      group.rules.push({ path: value, allow: directive.toLowerCase() === 'allow' });
    }
  }
  return [...bots, ['Google-Extended','robots_control_token_only']].map(([agent, role]) => {
    const matching = groups.filter(group => group.agents.includes(agent.toLowerCase()));
    const matches = (matching.length ? matching : groups.filter(group => group.agents.includes('*')))
      .flatMap(group => group.rules).filter(rule => {
        const anchored = rule.path.endsWith('$');
        const value = anchored ? rule.path.slice(0,-1) : rule.path;
        const parts = value.split('*');
        if (!path.startsWith(parts[0])) return false;
        if (parts.length === 1) return !anchored || path === value;
        let position = parts[0].length;
        return parts.slice(1).every((part, index) => {
          const last = anchored && index === parts.length - 2;
          const next = last ? path.length - part.length : path.indexOf(part, position);
          if (next < position || (last && !path.endsWith(part))) return false;
          position = next + part.length;
          return true;
        });
      }).sort((a,b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
    return { agent, role, allowed: matches[0]?.allow ?? true, matched: matches[0]?.path ?? null };
  });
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
      ...classifyCrawler(ua), source: 'cloudflare_export_import' };
  });
  const verifier = await crawlerVerifier(imported.flatMap(row => row.agent && row.ip ? [row.agent] : []),fetcher);
  const rows = imported.map(({ip, ...event}) => ({...event, verification:verifier.verify(event.agent,ip)}));
  const times = rows.map(row => row.at).sort();
  return { request: { source: 'cloudflare_export_import' }, status: 200, raw: null,
    start: times[0].slice(0,10), end: times.at(-1)!.slice(0,10),
    result: { rows, verified: null, prefixMatches: verifier.evidence.length ? rows.filter(row => row.verification === 'official_prefix_match_imported').length : null,
      providerPrefixMatches: verifier.evidence.some(item => item.scope === 'provider')
        ? rows.filter(row => row.verification === 'official_provider_prefix_match_imported').length : null,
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
export function importBrowserAudit(value: unknown): Evidence {
  if (!value || typeof value !== 'object') throw new SearchError(400, 'invalid_browser_audit');
  const input = value as { url?: string; observedAt?: string; rows?: Record<string,unknown>[] };
  const url = ownSiteUrl(input.url ?? '');
  const observedAt = dateTime(input.observedAt);
  if (!url || !Array.isArray(input.rows) || input.rows.length !== auditedViewports.length) throw new SearchError(400, 'invalid_browser_audit');
  const rows = auditedViewports.map(width => {
    const matching = input.rows!.filter(row => row?.width === width);
    if (matching.length !== 1) throw new SearchError(400, 'invalid_browser_audit');
    const { viewportWidth, documentWidth, navigationMs, status } = matching[0];
    if (typeof viewportWidth !== 'number' || !Number.isSafeInteger(viewportWidth) || viewportWidth < width || viewportWidth > 10000
      || typeof documentWidth !== 'number' || !Number.isSafeInteger(documentWidth) || documentWidth < viewportWidth || documentWidth > 1000000
      || typeof navigationMs !== 'number' || !Number.isFinite(navigationMs) || navigationMs < 0 || navigationMs > 120000
      || typeof status !== 'number' || !Number.isInteger(status) || status < 100 || status > 599) {
      throw new SearchError(400, 'invalid_browser_audit');
    }
    return { width, viewportWidth, documentWidth, navigationMs, status, horizontalOverflow: documentWidth > width };
  });
  const day = observedAt.slice(0,10);
  return { request: { url, observedAt, provenance: 'administrator_supplied_browser_lab' }, status: 200,
    raw: null, result: { rows, provenance: 'administrator_supplied_browser_lab' }, start: day, end: day };
}

const strip = (html: string) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

export function contentSignals(html: string, types: string[], internalPaths: string[]) {
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] ?? '';
  const clean = main.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');
  const body = strip(clean);
  const headings = [...clean.matchAll(/<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/gi)].map(match => strip(match[1]).slice(0,160));
  const evidence = {
    theme: headings[0] || null,
    brandEntity: /\bFXF\b/i.test(body) || types.includes('Organization'),
    productEntity: types.includes('Product'),
    contactEvidence: /(?:wa\.me|api\.whatsapp\.com)\//i.test(clean),
    quantity: /\b(?:quantity|quantities|bulk|wholesale)\b|批发|数量/i.test(body),
    sizing: /\b(?:size|sizes|sizing)\b|尺码/i.test(body),
    customization: /\b(?:customi[sz]|personaliz|sponsor logo|names and numbers)|定制/i.test(body),
    faq: types.includes('FAQPage') || /\b(?:FAQ|frequently asked questions)\b|常见问题/i.test(body),
    structure: headings.length,
    mainTextCharacters: body.length,
    internalPaths: internalPaths.slice(0,40),
    indexableContentExcerpt: body.slice(0, 240),
  };
  const rules = [
    { name: 'page_theme', pass: !!evidence.theme, observed: evidence.theme, criterion: 'Main content contains an H1 or H2' },
    { name: 'entity', pass: evidence.brandEntity || evidence.productEntity, observed: { brand: evidence.brandEntity, product: evidence.productEntity }, criterion: 'Brand text, Organization or Product entity' },
    { name: 'contact', pass: evidence.contactEvidence, observed: evidence.contactEvidence, criterion: 'Visible WhatsApp contact link in main content' },
    { name: 'procurement', pass: evidence.quantity && (evidence.sizing || evidence.customization), observed: { quantity: evidence.quantity, sizing: evidence.sizing, customization: evidence.customization }, criterion: 'Quantity plus sizing or customization evidence' },
    { name: 'extractable_structure', pass: evidence.structure >= 2 && evidence.mainTextCharacters >= 180, observed: { headings: evidence.structure, characters: evidence.mainTextCharacters }, criterion: 'At least two H1/H2 and 180 rendered text characters in main' },
    { name: 'discovery', pass: internalPaths.length > 0, observed: evidence.internalPaths, criterion: 'At least one distinct internal destination' },
  ];
  return { rules, evidence, score: rules.filter(rule => rule.pass).length, maximum: rules.length, method: 'local_rules_v1_not_platform_score' };
}

export function competitorSnapshot(url: URL, html: string): Evidence {
  const result = auditHtml(url.href, html, 200, null, null);
  return { request: { url: url.href, provenance: 'administrator_supplied_public_html' }, status: 200, raw: null,
    result: { title: result.title, description: result.metaDescription, headings: result.h2, canonical: result.canonicals, schema: result.schema,
      mainTextCharacters: result.contentAnalysis.evidence.mainTextCharacters, provenance: 'administrator_supplied_public_html' } };
}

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
  const images = list(/<img\s+[^>]+>/gi);
  const imageAlt = images.filter(t => t.alt === undefined).length;
  const imageSources = [...new Set(images.flatMap(image => {
    if (!image.src || !URL.canParse(image.src, url)) return [];
    const target = new URL(image.src, url);
    return target.origin === site && !target.username && !target.password && /^\/(?:media|images|assets)\//.test(target.pathname) ? [target.href] : [];
  }))];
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
  const internalPaths = [...new Set(internal.map(item => new URL(item.href, url).pathname))].filter(path => path !== page.pathname);
  const contentAnalysis = contentSignals(html, schema, internalPaths);
  if (status === 200 && html && contentAnalysis.evidence.mainTextCharacters === 0) {
    add('medium','ssr_main_content',null,'Review server-rendered primary content.','Primary text is present in the HTML main landmark.');
  }
  const h2 = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map(match => strip(match[1]).slice(0,160)).slice(0,30);
  return { url, status, location, robots, canonicals, og, title: strip(title), metaDescription, h1, h2, imageAlt,
    emptyAlt: images.filter(t => t.alt === '').length, imageCount: images.length, imageSources,
    internalCount:internal.length, internalPaths: internalPaths.slice(0,80), schema, brokenJson, issues,
    viewport: meta.find(t => t.name?.toLowerCase() === 'viewport')?.content ?? null,
    contentAnalysis };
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
  const elapsedMs = Date.now() - start;
  const locations = [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => decode(m[1]));
  const textEvidence = url.endsWith('/robots.txt') ? {sitemapDirective: /^sitemap:/im.test(text), rules: text.slice(0, 20_000)}
    : url.endsWith('/sitemap.xml') ? {locations, duplicates: locations.length - new Set(locations).size,
      nonCanonicalHostOrProtocol: locations.filter(location => fxfUrl(location)?.origin !== site)}
    : url.endsWith('/llms.txt') ? {lineCount: text.split('\n').length, heading: text.split('\n')[0],
      links: [...text.matchAll(/\]\((https?:\/\/[^\s)]+)\)/g)].map(match => match[1]).slice(0,100)} : null;
  const imageChecks = await Promise.all(result.imageSources.slice(0,6).map(async target => {
    try {
      const response = await fetcher(target, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
      await response.body?.cancel().catch(() => undefined);
      return { url: target, status: response.status, type: response.headers.get('content-type') };
    } catch { return { url: target, status: null, type: null }; }
  }));
  for (const image of imageChecks) {
    if (image.status === null || image.status >= 400 || (image.status === 200 && !image.type?.startsWith('image/'))) {
      result.issues.push({severity:'medium', code:'image_sample', evidence:image, advice:'Review the image response.',
        acceptance:'The sampled public image returns an image response.'});
    }
  }
  let crawlerAccess = res.ok && url.endsWith('/robots.txt') ? robotsAccess(text, '/') : null;
  if (res.ok && content.includes('text/html')) {
    try {
      const robots = await fetcher(site + '/robots.txt', { redirect: 'manual', signal: AbortSignal.timeout(5000) });
      if (robots.ok && robots.headers.get('content-type')?.includes('text/plain')) crawlerAccess = robotsAccess(await readLimited(robots,100_000),new URL(url).pathname);
      else await robots.body?.cancel();
    } catch { /* unavailable is recorded as null */ }
  }
  return { request, status:res.status, raw: null, result: { ...result, elapsedMs, textEvidence, crawlerAccess,
    imageChecks, mobileLayout: 'browser_check_required', performanceScope: 'single_worker_fetch_not_core_web_vitals' } };
}

export function quoteCsv(value: unknown) {
  const s = String(value ?? '');
  return '"' + ( /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
}
