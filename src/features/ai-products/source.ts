import { productImageFormat } from '../products/webp';
import { readImageDimensions } from '../media/dimensions';
import { readSourcePrices, readVisibleSourcePrices, type PriceReference } from './sourcePricing';
import { readSourceDetails, type SourceDetails } from './sourceDetails';
import type { EditorialState } from './editorial';
export type { PriceReference } from './sourcePricing';

const MAX_HTML = 2 * 1024 * 1024;
const MAX_SOURCE_IMAGES = 30;
const hostPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/u;
const ignoredParameters = /^(?:utm_.+|fbclid|gclid|msclkid)$/i;

export class RetryableSourceError extends Error {}

export function isPublicAddress(value: string) {
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/u.test(value)) {
    const octets=value.split('.').map(Number);
    const [a,b,c] = octets;
    return octets.every(octet=>octet<=255) && a>0 && a<224 && a!==10 && a!==127 &&
      !(a===100 && b>=64 && b<=127) && !(a===169 && b===254) &&
      !(a===172 && b>=16 && b<=31) && !(a===192 && [0,168].includes(b)) &&
      !(a===192 && b===88 && c===99) && !(a===192 && b===0 && c===2) &&
      !(a===198 && [18,19].includes(b)) && !(a===198 && b===51 && c===100) &&
      !(a===203 && b===0 && c===113);
  }
  if (!/^[0-9a-f:]+$/iu.test(value) || !value.includes(':')) return false;
  let canonical: string;
  try { canonical=new URL(`https://[${value}]/`).hostname.slice(1,-1); }
  catch { return false; }
  const [first,second] = canonical.split(':');
  const block = Number.parseInt(first,16);
  // Permit globally assigned unicast only. Embedded private IPv4, NAT64 and
  // IPv6 transition addresses are outside this rule or explicitly excluded.
  return block>=0x2000 && block<=0x3fff && block!==0x2002 &&
    !(block===0x2001 && (Number.parseInt(second || '0',16)<0x0200 || second==='db8')) &&
    !(block===0x3fff && Number.parseInt(second || '0',16)<0x1000);
}

async function checkDns(hostname: string) {
  const answers=await Promise.all([['A',4],['AAAA',6]].map(async ([type,family])=>{
    const endpoint=new URL('https://cloudflare-dns.com/dns-query');
    endpoint.search=new URLSearchParams({name:hostname,type:String(type)}).toString();
    try {
      const response=await fetch(endpoint,{redirect:'manual',headers:{accept:'application/dns-json'},signal:AbortSignal.timeout(3500)});
      if(response.status!==200){await response.body?.cancel();throw new Error('DNS resolver returned a non-success status');}
      const dns=JSON.parse(new TextDecoder().decode(await boundedBytes(response,32768))) as {Status?:number;Answer?:{data?:string;type?:number}[]};
      if(dns.Status!==0 && dns.Status!==3) throw new Error();
      return (dns.Answer??[]).filter(answer=>answer.type===(family===4?1:28)).map(answer=>String(answer.data??''));
    } catch (error) {
      console.warn('AI source DNS verification failed', error instanceof Error ? error.name : 'unknown');
      throw new RetryableSourceError('无法验证来源主机的公网 DNS 地址。');
    }
  }));
  const addresses=answers.flat();
  if(!addresses.length || addresses.some(address=>!isPublicAddress(address))) {
    throw new Error('来源主机解析到非公网地址，已阻止读取。');
  }
}

export function sourceHosts(value: string): string[] {
  const hosts = [...new Set(value.toLowerCase().split(/[\s,，]+/u).filter(Boolean))];
  if (hosts.length > 30 || hosts.some(host => !hostPattern.test(host) ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion)$/u.test(host))) {
    throw new Error('请填写明确的公网主机名，如 www.example.com；每个来源和图片 CDN 分别填写。');
  }
  return hosts;
}

export function publicSourceUrl(value: string, hosts: readonly string[], base?: string): URL {
  const url = new URL(value, base);
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !hostPattern.test(url.hostname) || !hosts.includes(url.hostname) || url.href.length > 2048) {
    throw new Error('链接必须使用已批准的公网 HTTPS 主机。');
  }
  url.hash = '';
  return url;
}

export function classifyLinks(value: string, hosts: readonly string[]) {
  const links = new Set<string>();
  let invalid = 0;
  let duplicate = 0;
  for (const line of value.split(/\r?\n/u).map(text => text.trim()).filter(Boolean)) {
    try {
      const url = publicSourceUrl(line, hosts);
      for (const key of [...url.searchParams.keys()]) if (ignoredParameters.test(key)) url.searchParams.delete(key);
      url.searchParams.sort();
      if (links.has(url.href)) duplicate++;
      else links.add(url.href);
    } catch { invalid++; }
  }
  return { links: [...links], invalid, duplicate };
}

async function fetchPublic(url: URL, hosts: readonly string[], accept: string) {
  for (let hops = 0; hops < 4; hops++) {
    await checkDns(url.hostname);
    let response: Response;
    try { response = await fetch(url, { redirect: 'manual', headers: { accept }, signal: AbortSignal.timeout(8000) }); }
    catch { throw new RetryableSourceError('来源连接超时或不可用。'); }
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = publicSourceUrl(location, hosts, url.href);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      if(response.status===429 || response.status>=500) throw new RetryableSourceError('来源服务器返回 HTTP '+response.status+'。');
      throw new Error('来源服务器返回 HTTP ' + response.status + '。');
    }
    return { response, url };
  }
  throw new Error('来源页面重定向次数过多。');
}

export async function boundedBytes(response: Response, limit: number) {
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw new Error('来源文件超过大小限制。');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('来源没有返回文件内容。');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) throw new Error('来源文件超过大小限制。');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return bytes;
}

type JsonRecord = Record<string, unknown>;
const object = (value: unknown): JsonRecord | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : null;
const many = (value: unknown): unknown[] => Array.isArray(value) ? value : value == null ? [] : [value];
const trim = (value: unknown, size: number) => typeof value === 'string' ? value.trim().slice(0, size) : '';

function productsInJson(value: unknown): JsonRecord[] {
  const pending = [value];
  const products: JsonRecord[] = [];
  for (let inspected = 0; pending.length && inspected < 400; inspected++) {
    const candidate = pending.pop();
    if (Array.isArray(candidate)) { pending.push(...candidate.slice(0, 100).reverse()); continue; }
    const row = object(candidate);
    if (!row) continue;
    if (many(row['@type']).some(type => typeof type === 'string' && /(?:^|\/)Product$/i.test(type))) products.push(row);
    else pending.push(row.mainEntity, row['@graph']);
  }
  return products;
}

export interface SourceProduct {
  package?: { id:string; checksum:string; fileName:string; alts:{index:number;position:number;filename:string;alt:string;detail:string}[];
    quality:{total_score:number;recommendations:string[]}; primaryKeyword:string; secondaryKeywords:string[];
    tiers:{min:number;max:number|null;original:string;cents:number}[]; amounts:(number|null)[];
    keywords:string[][]; links:{href:string;category:string;anchor:string;type:string}[]; analysis:string };
  title: string;
  description: string;
  details?: SourceDetails;
  detailReview?: { markdown: string; skipped: number; wholesaleUsd?: readonly [number,number,number,number] };
  editorial?: EditorialState;
  seoSuggestion?: {
    name: string; seoTitle: string; metaDescription: string;
    baseline: { name: string; description: string | null; seo_title: string | null; meta_description: string | null };
  };
  facts: Record<string, string>;
  images: string[];
  offers: PriceReference[];
  collectionGaps?: string[];
}

export async function collectProduct(raw: string, hosts: readonly string[], imageHosts: readonly string[]): Promise<SourceProduct> {
  const { response, url } = await fetchPublic(publicSourceUrl(raw, hosts), hosts, 'text/html,application/xhtml+xml');
  if (!/^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
    await response.body?.cancel();
    throw new Error('来源未返回可读取的商品网页。');
  }
  const bytes = await boundedBytes(response, MAX_HTML);
  const meta = new Map<string,string>();
  const ogImages: string[] = [];
  const gallery: string[] = [];
  const structured: JsonRecord[] = [];
  const priceTables: string[][] = [];
  let priceTable: string[] | undefined;
  let priceRow: string | undefined;
  let buffer = '';
  let title = '';
  let description = '';
  const append = (values: string[], value: string | null) => {
    if (value && values.length < MAX_SOURCE_IMAGES * 2) values.push(value);
  };
  await new HTMLRewriter()
    .on('meta', { element(el) {
      const name = (el.getAttribute('property') ?? el.getAttribute('name') ?? '').toLowerCase();
      const value = el.getAttribute('content');
      if (name && value && !meta.has(name)) meta.set(name, value);
      if (name === 'og:image' || name === 'og:image:secure_url') append(ogImages, value);
    } })
    .on('script[type="application/ld+json"]', { text(chunk) {
      if (buffer.length < 100_000) buffer += chunk.text;
      if (!chunk.lastInTextNode) return;
      try { structured.push(...productsInJson(JSON.parse(buffer))); } catch { /* other metadata can still be valid */ }
      buffer = '';
    } })
    .on('h1', { text(chunk) { if (title.length < 400) title += chunk.text; } })
    .on('[itemprop="description"]', { text(chunk) { if (description.length < 8000) description += chunk.text; } })
    .on('table, [role="table"], .wholesale-table, .pricing-table, .price-table', { element(el) {
      if (priceTable || priceTables.length >= 20) return;
      priceTable = [];
      priceTables.push(priceTable);
      el.onEndTag(() => { priceTable = undefined; priceRow = undefined; });
    } })
    .on('tr, [role="row"], .wholesale-row, .pricing-row, .price-row, .tier-row, .pricing-header, .price-header', {
      element(el) {
        const table = priceTable;
        if (!table || priceRow !== undefined || table.length >= 31) return;
        priceRow = '';
        el.onEndTag(() => {
          if (priceRow) table.push(priceRow);
          priceRow = undefined;
        });
      },
      text(chunk) {
        if (priceRow !== undefined && priceRow.length < 400) {
          priceRow += chunk.text.slice(0, 400 - priceRow.length) + (chunk.lastInTextNode ? ' ' : '');
        }
      },
    })
    .on('img[itemprop="image"], [data-product-gallery] img, .product-gallery img, .woocommerce-product-gallery img',
      { element(el) { append(gallery, el.getAttribute('data-large_image') ?? el.getAttribute('data-src') ?? el.getAttribute('src')); } })
    .transform(new Response(bytes)).text();

  const item = structured.find(row => trim(row.name, 1));
  const foundTitle = trim(item?.name ?? meta.get('og:title') ?? title, 300);
  const details = await readSourceDetails(bytes);
  const foundDescription = details?.blocks.map(block => block.kind === 'item' ? '• ' + block.text : block.text).join('\n') ||
    (trim(item?.description,8000) || trim(description,8000) ||
      trim(meta.get('og:description') ?? meta.get('description'), 8000)).replace(/<[^>]*>/g,' ').trim();
  if (!foundTitle || (!item && meta.get('og:type') !== 'product' && !gallery.length) ||
      (!foundDescription && !item)) {
    throw new Error('商品页面读取失败，请检查链接或手动补充商品资料。');
  }
  const possible = [...gallery, ...many(item?.image).flatMap(v => {
    const image = object(v);
    return typeof v === 'string' ? [v] : [trim(image?.contentUrl ?? image?.url, 2048)];
  }), ...ogImages];
  const usable = possible.filter(Boolean).flatMap(value => {
    try {
      if(value) return [publicSourceUrl(value,imageHosts,url.href).href];
    } catch { /* discard malformed image links */ }
    return [];
  });
  const unique = [...new Set(usable)];
  const images = unique.slice(0, MAX_SOURCE_IMAGES);
  const facts: Record<string,string> = {};
  for (const property of many(item?.additionalProperty).slice(0,30)) {
    const attribute = object(property);
    const key = trim(attribute?.name,80);
    const value = trim(attribute?.value,160);
    if (key && value) facts[key] = value;
  }
  for (const key of ['color','pattern','category','sku','model','material','size']) {
    const value = trim(item?.[key],160);
    if (value) facts[key] = value;
  }
  const prices = [...readSourcePrices(item?.offers), ...priceTables.flatMap(readVisibleSourcePrices)];
  const offers = [...new Map(prices.map(price => [JSON.stringify(price), price])).values()];
  const collectionGaps = [
    ...(!foundDescription ? ['来源商品介绍缺失'] : []), ...(details?.incomplete ? ['来源正文达到读取上限，请核对未收录段落'] : []),
    ...(unique.length > images.length ? ['来源图片数量超过分析上限'] : []),
    ...(usable.length < possible.filter(Boolean).length ? ['部分来源图片链接不可用或主机未获批准'] : []),
  ];
  return { title: foundTitle, description: foundDescription, details, facts, images, offers, collectionGaps };
}

export async function readSourceImage(raw: string, hosts: readonly string[]) {
  const { response } = await fetchPublic(publicSourceUrl(raw, hosts), hosts, 'image/webp,image/jpeg,image/png');
  const bytes = await boundedBytes(response, 5 * 1024 * 1024);
  const type = productImageFormat(bytes);
  const dimensions=type && readImageDimensions(bytes);
  if (!type || !dimensions || dimensions.width*dimensions.height>30_000_000 ||
      response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==type) {
    throw new Error('来源图片格式、尺寸或内容声明无效。');
  }
  return { bytes, type };
}
