export const TRACKING_PATH = '/api/traffic';

export const channels = {
  direct: '直接访问 / 未知',
  organic: '自然搜索',
  ai: 'AI 引荐',
  social: '社交媒体',
  paid: '广告推广',
  referral: '其他引荐',
} as const;

export type Channel = keyof typeof channels;
export type EventKind = 'page_view' | 'product_view' | 'whatsapp_click';

import { isInformationPath } from '../site-content/copy';
import { isProcurementPath } from '../site-content/procurementPaths';

export function isTrafficPath(path: string): boolean {
  return path.length <= 150 && (
    path === '/' || isInformationPath(path) || /^\/(products|search)\/?$/.test(path) ||
    /^\/(products|category|categories|collections|pages)\/[a-z0-9][a-z0-9-]*\/?$/.test(path)
  );
}

export function isProductPath(path: string): boolean {
  return path.startsWith('/products/') && path !== '/products/';
}

export function isAnalyticsPath(path: string): boolean {
  return isTrafficPath(path) || isProcurementPath(path);
}

// Keep campaign labels only. Do not persist full query strings or identifiers in click URLs.
export function trafficLabel(value: unknown): string {
  return typeof value === 'string'
    ? value.trim().slice(0, 80).replace(/[^\p{L}\p{N}_.+ -]/gu, '')
    : '';
}

export const aiSources = {
  ChatGPT: ['chatgpt.com', 'www.chatgpt.com', 'chat.openai.com', 'chatgpt'],
  Claude: ['claude.ai', 'www.claude.ai', 'claude'],
  Gemini: ['gemini.google.com', 'gemini'],
  Grok: ['grok.com', 'www.grok.com', 'grok'],
  Perplexity: ['perplexity.ai', 'www.perplexity.ai', 'perplexity'],
  Copilot: ['copilot.microsoft.com', 'copilot'],
  'Meta AI': ['meta.ai', 'www.meta.ai', 'muse.ai', 'www.muse.ai', 'meta-ai', 'meta_ai', 'meta-muse'],
} as const;

const aiTags = new Map<string, string>(Object.entries(aiSources).flatMap(([platform, sources]) =>
  sources.map(source => [source, platform] as const),
));
const aiHosts = new Set([...aiTags.keys()].filter(source => source.includes('.')));
const searchHosts: ReadonlyMap<string, string> = new Map([
  ['bing.com', 'bing.com'], ['www.bing.com', 'bing.com'],
  ['search.yahoo.com', 'yahoo.com'], ['www.yahoo.com', 'yahoo.com'], ['yahoo.com', 'yahoo.com'],
  ['duckduckgo.com', 'duckduckgo.com'], ['www.duckduckgo.com', 'duckduckgo.com'],
  ['baidu.com', 'baidu.com'], ['www.baidu.com', 'baidu.com'], ['m.baidu.com', 'baidu.com'],
  ['yandex.com', 'yandex.com'], ['www.yandex.com', 'yandex.com'],
  ['yandex.ru', 'yandex.ru'], ['www.yandex.ru', 'yandex.ru'], ['ya.ru', 'yandex.ru'],
]);

function searchSource(host: string): string | undefined {
  return searchHosts.get(host) ??
    host.match(/^(?:www\.)?(google\.(?:com|[a-z]{2}|(?:co|com)\.[a-z]{2}))$/)?.[1];
}

export function attribution(data: Record<string, unknown>): { channel: Channel; source: string } {
  const tag = typeof data.source === 'string' ? data.source.trim().toLowerCase() : '';
  const source = trafficLabel(tag);
  const medium = trafficLabel(data.medium).toLowerCase();
  const referrer = typeof data.referrer === 'string' && /^[a-z0-9.-]{1,120}$/i.test(data.referrer)
    ? data.referrer.toLowerCase()
    : '';
  if (/^(cpc|ppc|paid[-_ ]?(search|social)?|display|cpm)$/.test(medium) || data.adClick === true) {
    return { channel: 'paid', source: source || referrer || 'ad' };
  }
  const taggedPlatform = aiTags.get(tag);
  if (taggedPlatform) {
    const matchedHost = !aiHosts.has(tag) && aiHosts.has(referrer) && aiTags.get(referrer) === taggedPlatform;
    return { channel: 'ai', source: matchedHost ? referrer : tag };
  }
  if (aiHosts.has(referrer)) return { channel: 'ai', source: referrer };
  const search = searchSource(referrer);
  if (medium === 'organic' || search) return { channel: 'organic', source: search || source || referrer };
  if (medium === 'social' || /^(facebook|instagram|tiktok|twitter|x)$/.test(source) ||
      ['facebook.com', 'instagram.com', 'tiktok.com', 't.co', 'x.com']
        .some(host => referrer === host || referrer.endsWith('.' + host))) {
    return { channel: 'social', source: source || referrer || 'social' };
  }
  if (source || referrer) return { channel: 'referral', source: source || referrer };
  return { channel: 'direct', source: '' };
}

export function isAutomatedTraffic(userAgent: string): boolean {
  return /bot\b|spider|crawler|slurp|headlesschrome|chatgpt-user|claude-user|perplexity-user/i.test(userAgent) ||
    /(?:^|[\s;(])meta-(?:webindexer|externalagent|externalfetcher)(?=$|[/\s;)])/i.test(userAgent);
}

export function deviceInfo(userAgent: string) {
  const ua = userAgent.slice(0, 450);
  const device = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? '平板' :
    /Mobile|iPhone|Android/i.test(ua) ? '手机' : ua ? '电脑' : '未知';
  const os = /Windows/i.test(ua) ? 'Windows' : /Android/i.test(ua) ? 'Android' :
    /iPhone|iPad/i.test(ua) ? 'iOS' : /Macintosh/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : '未知';
  const browser = /Edg[eiA]?\//i.test(ua) ? 'Edge' : /Firefox|FxiOS/i.test(ua) ? 'Firefox' :
    /Chrome|CriOS/i.test(ua) ? 'Chrome' : /Safari/i.test(ua) ? 'Safari' : '其他';
  return { device, os, browser };
}
