import { markdownRenderOptions } from '../pages/markdown';
import type { MarkdownIt as MarkdownItInstance, Token } from 'markdown-it';

export interface ContextualProductLink {
  href: string;
  phrases: string[];
  titles?: string[];
}

export interface ProductComparison {
  href: string;
  when: string;
  prefix: string;
  anchor: string;
  suffix?: string;
}

export const productReferenceCue = /\b(?:compare|see also|also consider|alternative to|alongside|instead of)\b/iu;
const commercial = /\b(?:wholesale pricing|bulk pricing|pricing tiers|customi[sz]ation|shipping|delivery|payment|contact|inquiry|enquiries)\b/iu;
const htmlHeading = /<h([1-6])\b(?:[^>"']|"[^"]*"|'[^']*')*>([\s\S]*?)<\/h\1\s*>/giu;
const qualifier = String.raw`(?:youth|junior|kids?|children(?:['’]s)?|(?:wo)?men(?:['’]s)?|adult|(?:long|short)[\s‐‑–—-]+sleeves?|sleeveless|goalkeeper|pre[\s‐‑–—-]+match|(?:fan|player)[\s‐‑–—-]+version|(?:special|anniversary|third)[\s‐‑–—-]+edition|replica)`;
const leadingQualifier = new RegExp(String.raw`\b` + qualifier + String.raw`\s*(?:[,(:‐‑–—-]\s*)?$`, 'iu');
const trailingQualifier = new RegExp(String.raw`^\s*(?:[,(:‐‑–—-]\s*)?` + qualifier + String.raw`\b`, 'iu');

function destination(href: string, origin: string): string | null {
  if (!href.trim() || href.startsWith('#')) return null;
  try {
    const url = new URL(href, origin);
    const siteHost = new URL(origin).hostname;
    const sameSite = url.hostname === siteHost || (siteHost.startsWith('www.') && url.hostname === siteHost.slice(4));
    return sameSite ? url.pathname.replace(/\/$/u, '') : null;
  } catch { return null; }
}

const literal = (phrase: string) => phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/gu, '\\s+');
const matcher = (phrase: string) => new RegExp('(?<![\\p{L}\\p{N}])' + literal(phrase) + '(?![\\p{L}\\p{N}])', 'giu');

function referenceMatcher(links: ContextualProductLink[], blocked: string[]) {
  const patterns = [
    ...links.flatMap(link => link.phrases.filter(Boolean)
      .map(phrase => ({ expression: matcher(phrase), href: link.href, full: link.titles?.includes(phrase) ?? false }))),
    ...blocked.filter(Boolean).map(phrase => ({ expression: matcher(phrase), href: undefined, full: true })),
  ];
  return (text: string) => {
    const matches = patterns.flatMap(({ expression, href, full }) =>
      [...text.matchAll(expression)].map(match => ({ index: match.index, text: match[0], href, full })))
      .sort((a, b) => a.index - b.index || b.text.length - a.text.length || Number(b.full) - Number(a.full));
    const accepted: Array<{ index: number; text: string; href: string }> = [];
    let end = 0;
    for (const match of matches) {
      if (match.index < end) continue;
      end = match.index + match.text.length;
      const owners = new Set(matches.filter(other =>
        other.index === match.index && other.text.length === match.text.length && other.full === match.full).map(other => other.href));
      if (!match.href || owners.size !== 1 || leadingQualifier.test(text.slice(0, match.index)) ||
        trailingQualifier.test(text.slice(end))) continue;
      accepted.push({ index: match.index, text: match.text, href: match.href });
    }
    return accepted;
  };
}

function proseReferences(paragraph: Token, match: ReturnType<typeof referenceMatcher>) {
  let text = '';
  let linked = false;
  const segments: Array<{ token: Token; start: number }> = [];
  for (const token of paragraph.children ?? []) {
    if (token.type === 'link_open') linked = true;
    if (token.type === 'link_close') {
      linked = false;
      text += '. ';
    }
    if (linked) continue;
    if (token.type === 'text') {
      segments.push({ token, start: text.length });
      text += token.content;
    } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
      text += ' ';
    } else if (token.type === 'code_inline' || token.type === 'image') text += '. ';
  }
  return match(text).flatMap(result => {
    const segment = segments.find(item => result.index >= item.start &&
      result.index + result.text.length <= item.start + item.token.content.length);
    if (!segment) return [];
    const left = text.slice(0, result.index).split(/[.!?]/u).at(-1)?.slice(-90) ?? '';
    return [{ ...result, token: segment.token, offset: result.index - segment.start, explicit: productReferenceCue.test(left) }];
  });
}

export interface ProductContextOptions {
  contextualLinks?: ContextualProductLink[];
  productReferences?: ContextualProductLink[];
  productComparison?: ProductComparison;
  blockedProductReferences?: string[];
}

export function addProductContextualLinks(markdown: MarkdownItInstance) {
  markdown.core.ruler.push('product-contextual-links', state => {
    const {
      contextualLinks: links = [], productReferences: references = [],
      productComparison: comparison, blockedProductReferences: blockedReferences = [],
    } = markdownRenderOptions<ProductContextOptions>(state.env) ?? {};
    const first = links[0] ?? references[0] ?? comparison;
    if (!first) return;
    const origin = new URL(first.href).origin;
    const existing = new Set<string>();
    for (const token of state.tokens) {
      for (const child of [token, ...(token.children ?? [])]) {
        const hrefs = child.type === 'link_open' ? [String(child.attrGet('href') ?? '')] :
          child.type.startsWith('html_') ? [...child.content.matchAll(/<a\b[^>]*\s+href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/giu)]
            .map(match => match[1] ?? match[2] ?? match[3]) : [];
        for (const href of hrefs) {
          const path = destination(href, origin);
          if (path !== null) existing.add(path);
        }
      }
    }
    const commercialHeading = (heading: string) => commercial.test(markdown.utils.unescapeAll(heading).replace(/\s+/gu, ' '));
    const cutoff = state.tokens.findIndex((token, index) =>
      (state.tokens[index - 1]?.type === 'heading_open' &&
        commercialHeading(token.children?.map(child => child.content).join('') ?? token.content)) ||
      (token.type === 'html_block' && [...token.content.replace(/<!--[\s\S]*?-->/gu, '').matchAll(htmlHeading)]
        .some(([, , heading]) => commercialHeading(heading.replace(/<[^>]*>/gu, '')))));
    const paragraphs = state.tokens.filter((token, index) => (cutoff === -1 || index < cutoff) && token.type === 'inline'
      && state.tokens[index - 1]?.type === 'paragraph_open' && state.tokens[index - 1].level === 0
      && !token.children?.some(child => child.type === 'html_inline'));
    const productLinks = links.filter(link => destination(link.href, origin)?.startsWith('/products/'));
    const matchReference = referenceMatcher([...productLinks, ...references], blockedReferences);
    const cachedMatches = new Map<Token, ReturnType<typeof proseReferences>>();
    const matchesFor = (paragraph: Token) => {
      const cached = cachedMatches.get(paragraph);
      if (cached) return cached;
      const computed = proseReferences(paragraph, matchReference);
      cachedMatches.set(paragraph, computed);
      return computed;
    };
    const usedParagraphs = new Set<Token>();
    for (const link of links) {
      if (existing.size >= 2) break;
      const path = destination(link.href, origin);
      if (path === null || existing.has(path)) continue;
      const phrases = [...link.phrases].sort((a, b) => b.length - a.length).map(literal);
      const pattern = new RegExp('(?<![\\p{L}\\p{N}])(?:' + phrases.join('|') + ')(?![\\p{L}\\p{N}])', 'iu');
      for (const paragraph of paragraphs) {
        if (usedParagraphs.has(paragraph) || !paragraph.children) continue;
        const productMatches = path.startsWith('/products/') ? matchesFor(paragraph) : null;
        const matchLink = (token: Token) => {
          if (productMatches) {
            const match = productMatches.find(match =>
              match.token === token && match.href === link.href && pattern.exec(match.text)?.[0] === match.text);
            return match && { index: match.offset, text: match.text };
          }
          const match = pattern.exec(token.content);
          return match && { index: match.index, text: match[0] };
        };
        let insideLink = false;
        const index = paragraph.children.findIndex(child => {
          if (child.type === 'link_open') insideLink = true;
          if (child.type === 'link_close') insideLink = false;
          return !insideLink && child.type === 'text' && !!matchLink(child);
        });
        if (index < 0) continue;
        const source = paragraph.children[index].content;
        const match = matchLink(paragraph.children[index])!;
        const open = new state.Token('link_open', 'a', 1);
        open.attrSet('href', link.href);
        const close = new state.Token('link_close', 'a', -1);
        const before = new state.Token('text', '', 0);
        const anchor = new state.Token('text', '', 0);
        const after = new state.Token('text', '', 0);
        before.content = source.slice(0, match.index);
        anchor.content = match.text;
        after.content = source.slice(match.index + match.text.length);
        paragraph.children.splice(index, 1, before, open, anchor, close, after);
        existing.add(path);
        usedParagraphs.add(paragraph);
        break;
      }
    }
    // An existing product URL may be a historical alias. Keep the original link
    // and skip a second product target rather than duplicating it through a canonical URL.
    if (existing.size >= 2 || [...existing].some(path => path.startsWith('/products/')) ||
      (!references.length && !comparison)) return;
    const descriptions = paragraphs.filter(token => !usedParagraphs.has(token));
    const add = (children: Token[], position: number, end: number, href: string, beforeText: string, label: string, afterText: string) => {
      const open = new state.Token('link_open', 'a', 1);
      open.attrSet('href', href);
      const close = new state.Token('link_close', 'a', -1);
      const before = new state.Token('text', '', 0);
      const anchor = new state.Token('text', '', 0);
      const after = new state.Token('text', '', 0);
      before.content = beforeText;
      anchor.content = label;
      after.content = afterText;
      children.splice(position, end, before, open, anchor, close, after);
    };
    for (const reference of references) {
      const path = destination(reference.href, origin);
      if (!path || existing.has(path) || !reference.phrases.length) continue;
      for (const paragraph of descriptions) {
        const children = paragraph.children ?? [];
        const match = matchesFor(paragraph).find(match => match.explicit && match.href === reference.href);
        if (!match) continue;
        const source = match.token.content;
        add(children, children.indexOf(match.token), 1, reference.href,
          source.slice(0, match.offset), match.text, source.slice(match.offset + match.text.length));
        return;
      }
    }
    if (!comparison) return;
    const path = destination(comparison.href, origin);
    if (!path || existing.has(path)) return;
    const paragraph = descriptions.find(token => {
      const text = token.children?.map(child => child.content).join('').trim() ?? '';
      return text.toLowerCase().includes(comparison.when.toLowerCase()) && /[.!?]$/u.test(text);
    });
    if (paragraph?.children) add(paragraph.children, paragraph.children.length, 0, comparison.href,
      ' ' + comparison.prefix, comparison.anchor, (comparison.suffix ?? '').trimEnd().replace(/[.!?]+$/u, '') + '.');
  });
}
