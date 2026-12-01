export type DetailBlock = { kind: 'heading' | 'paragraph' | 'item'; text: string };
export type SourceDetails = { blocks: DetailBlock[]; incomplete: boolean };

const containers = '.pd-desc, .product-description, [data-product-description], [itemprop="description"], #product-description, #tab-description, .woocommerce-product-details__short-description';
const tags = 'h2,h3,h4,h5,h6,p,li,dt,dd,blockquote,tr';
const namedEntities: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '—', middot: '·', rsquo: '’', lsquo: '‘' };

function normalizedText(text: string) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (match, token: string) => {
    if (!token.startsWith('#')) return namedEntities[token.toLowerCase()] ?? match;
    const hex = token[1]?.toLowerCase() === 'x';
    const value = Number.parseInt(token.slice(hex ? 2 : 1), hex ? 16 : 10);
    return value > 0 && value <= 0x10ffff && (value < 0xd800 || value > 0xdfff) ? String.fromCodePoint(value) : match;
  }).replace(/\s+/gu, ' ').trim();
}

export async function readSourceDetails(bytes: Uint8Array<ArrayBuffer>): Promise<SourceDetails | undefined> {
  const candidates: SourceDetails[] = [];
  let current: SourceDetails | undefined;
  let context: DetailBlock[] = [];
  let hidden = 0;
  let loose = '';
  let count = 0;
  const add = (kind: DetailBlock['kind']): DetailBlock | undefined => {
    if (!current) return;
    if (current.blocks.length >= 80 || count >= 16000) {
      current.incomplete = true;
      return;
    }
    const block = { kind, text: '' };
    current.blocks.push(block);
    return block;
  };
  const flushLoose = () => {
    if (loose.trim()) {
      const block = add('paragraph');
      if (block) block.text = loose;
    }
    loose = '';
  };
  await new HTMLRewriter()
    .on(containers, { element(el) {
      if (current || candidates.length >= 12) return;
      current = { blocks: [], incomplete: false };
      candidates.push(current);
      count = 0;
      el.onEndTag(() => { flushLoose(); current = undefined; context = []; });
    } })
    .on('script,style,template,nav,aside,footer,form,button,div[hidden],section[hidden],p[hidden],span[hidden],[aria-hidden="true"]', { element(el) {
      if (/^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/u.test(el.tagName)) return;
      hidden++;
      el.onEndTag(() => { hidden--; });
    } })
    .on(tags, { element(el) {
      if (!current || hidden) return;
      const parent = context.at(-1);
      if (parent?.kind === 'item' && el.tagName !== 'li') return;
      flushLoose();
      const kind = /^h[2-6]$/u.test(el.tagName) ? 'heading' : el.tagName === 'li' ? 'item' : 'paragraph';
      const block = add(kind);
      if (!block) return;
      context.push(block);
      el.onEndTag(() => { const index = context.indexOf(block); if (index >= 0) context.splice(index); });
    } })
    .on('br,td,th', { element() { const block = context.at(-1); if (block && !hidden) block.text += ' '; } })
    .onDocument({ text(chunk) {
      if (!current || hidden) return;
      const part = chunk.text;
      const available = 16000 - count;
      if (part.length > available && part.slice(available).trim()) current.incomplete = true;
      const text = part.slice(0, available);
      count += text.length;
      const block = context.at(-1);
      if (block) block.text += text;
      else loose += text;
    } })
    .transform(new Response(bytes)).text();
  flushLoose();
  const sections = candidates.filter(candidate => candidate.blocks.length);
  const seen = new Set<string>();
  const blocks: DetailBlock[] = [];
  let length = 0;
  let incomplete = sections.some(section => section.incomplete);
  for (const section of sections) {
    for (const block of section.blocks) {
      const text = normalizedText(block.text);
      const key = `${block.kind}:${text}`;
      if (!text || seen.has(key)) continue;
      if (blocks.length >= 100 || length + text.length > 22000) { incomplete = true; continue; }
      seen.add(key);
      length += text.length;
      blocks.push({ kind: block.kind, text });
    }
  }
  return blocks.some(block => block.kind !== 'heading') ? { blocks, incomplete } : undefined;
}
