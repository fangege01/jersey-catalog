export const site = 'https://www.fxfsource.com';
export const property = 'sc-domain:fxfsource.com';
export const scope = 'https://www.googleapis.com/auth/webmasters.readonly';
export const aiPlatforms = ['openai', 'gemini', 'claude', 'grok'] as const;
export type AiPlatform = typeof aiPlatforms[number];
export const platforms = ['google', 'bing', ...aiPlatforms] as const;
export type Platform = typeof platforms[number];

export const starterPrompts = [
  'Football jersey wholesale suppliers',
  'Bulk soccer jerseys',
  'Custom football jersey manufacturers',
  'Custom team soccer jerseys',
  'Wholesale football kits',
  'Where to buy wholesale football jerseys?',
  'Best soccer jersey suppliers for clubs',
  'Custom soccer kits for football teams',
];

export const googleDimensions = {
  total: [], date: ['date'], page: ['page'], query: ['query'],
  country: ['country'], device: ['device'], 'page-query': ['page', 'query'],
} as const;

export const recordKinds = ['prompt', 'keyword', 'competitor', 'opportunity', 'schedule'] as const;

export function publicUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 2000 || !URL.canParse(value)) return null;
  const url = new URL(value);
  return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password && !url.port ? url : null;
}

export function fxfUrl(value: unknown) {
  const url = publicUrl(value);
  return url && ['fxfsource.com', 'www.fxfsource.com'].includes(url.hostname) ? url : null;
}

export function pageKind(url: URL) {
  const path = url.pathname.replace(/^\/zh(?:-cn)?(?=\/|$)/, '');
  if (path.startsWith('/products/')) return 'product';
  if (path.startsWith('/collections/')) return 'collection';
  if (path === '/pages/custom') return 'custom';
  if (path === '/factory') return 'factory';
  return path === '/' ? 'home' : 'other';
}

export class SearchError extends Error {
  constructor(readonly status: number, readonly code: string, readonly request?: Record<string, unknown>) {
    super(code);
  }
}

export function stringField(value: unknown, max: number, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw new SearchError(400, 'invalid_input');
  return value.trim();
}

export const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && URLDate(value) === value;

export function bingDate(value: unknown) {
  if (typeof value !== 'string') return null;
  const day = value.slice(0,10);
  if (validDate(day) && (value.length === 10 || (value[10] === 'T' && Number.isFinite(Date.parse(value))))) return day;
  const microsoft = /^\/Date\((-?\d+)(?:([+-])(\d{2})(\d{2}))?\)\/$/.exec(value);
  if (!microsoft) return null;
  const offset = microsoft[2] ? (microsoft[2] === '-' ? -1 : 1) * (Number(microsoft[3])*60 + Number(microsoft[4])) * 60_000 : 0;
  const timestamp = Number(microsoft[1]) + offset;
  return Number.isFinite(timestamp) && Math.abs(timestamp) <= 8.64e15 ? new Date(timestamp).toISOString().slice(0,10) : null;
}
function URLDate(value: string) {
  const date = new Date(value + 'T00:00:00Z');
  return Number.isNaN(date.valueOf()) ? '' : date.toISOString().slice(0, 10);
}

export function dateWindow(start: string, end: string) {
  if (!validDate(start) || !validDate(end) || start > end
    || Date.parse(end) - Date.parse(start) > 89 * 86400000) throw new SearchError(400, 'invalid_date_range');
  return { start, end };
}

export function recentWindow(days: number, now = new Date()) {
  const pacific = new Intl.DateTimeFormat('sv-SE', {timeZone: 'America/Los_Angeles'}).format(now);
  const date = (ago: number) => new Date(Date.parse(pacific) - ago * 86400000).toISOString().slice(0, 10);
  return {start: date(days + 2), end: date(3)};
}

export type Citation = { url: string; start?: number; end?: number };
export function summarizeAnswer(answer: string, citations: Citation[], competitors: { name: string; domain: string }[]) {
  const clean = citations.flatMap(citation => {
    const url = publicUrl(citation.url);
    return url ? [{ ...citation, url: url.href }] : [];
  });
  const fxfCitations = clean.flatMap(citation => {
    const url = fxfUrl(citation.url);
    return url ? [{...citation, page: pageKind(url)}] : [];
  });
  const mentions = (name: string) => {
    const quote = name.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&');
    return new RegExp('(?:^|[^\\p{L}\\p{N}])' + quote + '(?=$|[^\\p{L}\\p{N}])', 'iu').test(answer);
  };
  return {
    answer, citations: clean, fxfCitations,
    brandMentioned: mentions('FXF') || mentions('FXFSource'),
    domainMentioned: mentions('fxfsource.com'),
    domainCited: fxfCitations.length > 0,
    productCited: fxfCitations.some(c => c.page === 'product'),
    competitors: competitors.filter(x => mentions(x.name) || clean.some(c => publicUrl(c.url)?.hostname.replace(/^www\./, '') === x.domain)),
    // A qualitative recommendation cannot be inferred from a matching string.
    recommendationReason: null,
  };
}
