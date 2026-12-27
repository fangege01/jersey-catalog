import { requestJson, type Fetch } from './http';

const anthropicPrefixList = 'https://claude.com/crawling/bots.json';
const officialLists = {
  'OAI-SearchBot': 'https://openai.com/searchbot.json',
  'GPTBot': 'https://openai.com/gptbot.json',
  'ChatGPT-User': 'https://openai.com/chatgpt-user.json',
  'Googlebot': 'https://developers.google.com/crawling/ipranges/common-crawlers.json',
  'bingbot': 'https://www.bing.com/toolbox/bingbot.json',
  'Claude-SearchBot': anthropicPrefixList,
  'Claude-User': anthropicPrefixList,
  'ClaudeBot': anthropicPrefixList,
  'PerplexityBot': 'https://www.perplexity.ai/perplexitybot.json',
  'Perplexity-User': 'https://www.perplexity.ai/perplexity-user.json',
} as const;
type Bot = keyof typeof officialLists;
type Range = { family: number; prefix: bigint; shift: bigint };

function address(value: string) {
  if (!value.includes(':')) {
    const parts = value.split('.');
    if (parts.length !== 4 || parts.some(part => !/^(?:0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255)) return null;
    const bits = parts.reduce((total, part) => (total << 8n) + BigInt(part), 0n);
    return { family:4, bits, size:32 };
  }
  if (!/^[0-9a-f:.]+$/i.test(value)) return null;
  const bracketed = 'http://[' + value + ']';
  if (!URL.canParse(bracketed)) return null;
  const ipv6 = new URL(bracketed).hostname.slice(1,-1);
  const [head, tail] = ipv6.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const parts = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  const bits = parts.reduce((total, part) => (total << 16n) + BigInt('0x' + part), 0n);
  return { family:6, bits, size:128 };
}

function range(value: unknown): Range | null {
  if (typeof value !== 'string') return null;
  const [ip, length, extra] = value.split('/');
  const result = address(ip);
  const prefixLength = Number(length);
  if (!result || extra || !length || !/^\d+$/.test(length) || prefixLength < 8 || prefixLength > result.size) return null;
  const shift = BigInt(result.size - prefixLength);
  return { family: result.family, prefix: result.bits >> shift, shift };
}

export async function crawlerVerifier(agents: readonly string[], fetcher: Fetch = fetch) {
  const selected = (Object.keys(officialLists) as Bot[]).filter(bot => agents.includes(bot));
  const checkedAt = selected.length ? new Date().toISOString() : null;
  const urls = [...new Set(selected.map(bot => officialLists[bot]))];
  const lists = new Map(await Promise.all(urls.map(async url => {
    let ranges: Range[] = [];
    let error: string | null = null;
    try {
      const { raw } = await requestJson(url, {}, fetcher);
      ranges = (Array.isArray(raw.prefixes) ? raw.prefixes : []).slice(0, 6000)
        .flatMap((entry: {ipv4Prefix?: string; ipv6Prefix?: string}) => {
          const item = range(entry?.ipv4Prefix ?? entry?.ipv6Prefix);
          return item ? [item] : [];
        });
      if (!ranges.length) error = 'empty_prefix_list';
    } catch {
      error = 'prefix_list_unavailable';
    }
    return [url, { ranges, error }] as const;
  })));
  return {
    evidence: selected.map(bot => {
      const url = officialLists[bot];
      return { bot, url, checkedAt, error: lists.get(url)?.error ?? null,
        scope: url === anthropicPrefixList ? 'provider' : 'agent' };
    }),
    verify(agent: string | null, ip: string | undefined) {
      if (!agent || !ip) return 'user_agent_only';
      const parsed = address(ip);
      if (!parsed) return 'unparseable_ip';
      const url = officialLists[agent as Bot];
      const list = lists.get(url);
      if (!list || list.error) return list ? 'prefix_list_unavailable' : 'user_agent_only';
      if (!list.ranges.some(item => item.family === parsed.family && (parsed.bits >> item.shift) === item.prefix)) {
        return 'official_prefix_no_match';
      }
      return url === anthropicPrefixList ? 'official_provider_prefix_match_imported' : 'official_prefix_match_imported';
    },
  };
}
