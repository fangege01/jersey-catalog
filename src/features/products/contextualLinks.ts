import type { MarkdownIt as MarkdownItInstance, Token } from 'markdown-it';

export interface ContextualProductLink {
  href: string;
  phrases: string[];
}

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

export function addProductContextualLinks(markdown: MarkdownItInstance, links: ContextualProductLink[]) {
  if (!links.length) return;
  const origin = new URL(links[0].href).origin;
  markdown.core.ruler.push('product-contextual-links', state => {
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
    const paragraphs = state.tokens.filter((token, index) => token.type === 'inline'
      && state.tokens[index - 1]?.type === 'paragraph_open' && state.tokens[index - 1].level === 0
      && !token.children?.some(child => child.type === 'html_inline'));
    const usedParagraphs = new Set<Token>();
    for (const link of links) {
      if (existing.size >= 2) break;
      const path = destination(link.href, origin);
      if (path === null || existing.has(path)) continue;
      const phrases = [...link.phrases].sort((a, b) => b.length - a.length).map(literal);
      const pattern = new RegExp('(?<![\\p{L}\\p{N}])(?:' + phrases.join('|') + ')(?![\\p{L}\\p{N}])', 'iu');
      for (const paragraph of paragraphs) {
        if (usedParagraphs.has(paragraph) || !paragraph.children) continue;
        let insideLink = false;
        const index = paragraph.children.findIndex(child => {
          if (child.type === 'link_open') insideLink = true;
          if (child.type === 'link_close') insideLink = false;
          return !insideLink && child.type === 'text' && pattern.test(child.content);
        });
        if (index < 0) continue;
        const source = paragraph.children[index].content;
        const match = pattern.exec(source)!;
        const open = new state.Token('link_open', 'a', 1);
        open.attrSet('href', link.href);
        const close = new state.Token('link_close', 'a', -1);
        const before = new state.Token('text', '', 0);
        const anchor = new state.Token('text', '', 0);
        const after = new state.Token('text', '', 0);
        before.content = source.slice(0, match.index);
        anchor.content = match[0];
        after.content = source.slice(match.index + match[0].length);
        paragraph.children.splice(index, 1, before, open, anchor, close, after);
        existing.add(path);
        usedParagraphs.add(paragraph);
        break;
      }
    }
  });
}
