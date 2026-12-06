import MarkdownIt from 'markdown-it';
import type { Token } from 'markdown-it';
import sanitize from 'sanitize-html';
import { renderMarkdown, type RenderOptions } from '../pages/markdown.ts';
import { checklistPrefixLength, hasRichProductFormat, productMarkdownSource, richProductValue, safeProductLink } from './richFormat.ts';
import { configureProductMarkdown, productChecklist } from './productMarkdownRules.ts';
import { addProductContextualLinks, type ContextualProductLink, type ProductComparison } from './contextualLinks';

const h2 = () => ({ tagName: 'h2', attribs: {} });
const h3 = () => ({ tagName: 'h3', attribs: {} });
const safeHtml: sanitize.IOptions = {
  allowedTags: ['p', 'h2', 'h3', 'strong', 'em', 'b', 'i', 'u', 's', 'ins', 'ul', 'ol', 'li', 'a', 'br', 'img',
    'blockquote', 'code', 'pre', 'hr', 'table', 'thead', 'tbody', 'tr', 'td', 'th'],
  allowedAttributes: {
    a: ['href', 'title'], img: ['src', 'alt', 'title', 'width', 'height', 'loading', 'decoding'],
    ul: ['class'], ol: ['start'], td: ['rowspan', 'colspan'], th: ['rowspan', 'colspan'],
  },
  allowedClasses: { ul: [productChecklist] },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['http', 'https'] },
  allowProtocolRelative: false,
  transformTags: {
    h1: h2, h4: h3, h5: h3, h6: h3,
    ins: 'u', b: 'strong', i: 'em',
    td: safeCellSpan, th: safeCellSpan,
    a: (_tag, attrs) => ({ tagName: 'a', attribs: safeProductLink(attrs.href ?? '') ? attrs : {} }),
    img: (_tag, attrs): sanitize.Tag => ({
      tagName: 'img',
      attribs: /^(?:https?:\/\/|\/(?!\/))/iu.test(attrs.src ?? '') && safeProductLink(attrs.src ?? '')
        ? { ...attrs, loading: 'lazy', decoding: 'async' } : { alt: attrs.alt ?? '' },
    }),
  },
};

function safeCellSpan(tagName: string, attrs: Record<string, string>) {
  const attribs: Record<string, string> = {};
  for (const key of ['rowspan', 'colspan']) {
    if (/^(?:[1-9]|[1-9][0-9])$/u.test(attrs[key] ?? '')) attribs[key] = attrs[key];
  }
  return { tagName, attribs };
}

export function renderProductMarkdown(
  value: string,
  options: RenderOptions & {
    breaks?: boolean; contextualLinks?: ContextualProductLink[];
    productReferences?: ContextualProductLink[]; productComparison?: ProductComparison; blockedProductReferences?: string[];
  } = {},
): string {
  return sanitize(renderMarkdown(productMarkdownSource(value), options, md => {
    configureProductMarkdown(md, { html: true, breaks: !!options.breaks });
    addProductContextualLinks(md, options.contextualLinks ?? [], options.productReferences, options.productComparison, options.blockedProductReferences);
  }), safeHtml);
}

export function renderProductDetailText(value: string, options: RenderOptions & { checklist?: boolean } = {}) {
  if (hasRichProductFormat(value) || !options.checklist || /^(?: {0,3}(?:#{1,6}\s|[-+*]\s|\d+[.)]\s)|\s*<(?:ul|ol|p|h[1-6])\b)/im.test(value)) {
    return renderProductMarkdown(value, { ...options, breaks: !hasRichProductFormat(value) });
  }
  const items = value.split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  return items.length ? '<ul class="fxf-checklist">' +
    items.map(line => '<li>' + renderProductMarkdown(line.slice(checklistPrefixLength(line)), options) + '</li>').join('') + '</ul>' : '';
}

/** Spec and shipping sections already have a semantic title in the template. */
export function renderTitledProductDetailText(value: string, titles: readonly string[], options: RenderOptions = {}) {
  const html = renderProductDetailText(value, { ...options, checklist: true })
    .replace(/(?:<p>[\t \u00a0]*[✅✓✔√][^]*?<\/p>\s*)+/gu, group => {
      const items = Array.from(group.matchAll(/<p>([^]*?)<\/p>/gu), ([, content]) =>
        '<li>' + content.slice(checklistPrefixLength(content)) + '</li>');
      return '<ul class="fxf-checklist">' + items.join('') + '</ul>\n';
    });
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase()
    .replace(/&(?:amp;)?/gu, 'and').replace(/[\s\p{P}]+/gu, '');
  const heading = /^(<ul class="fxf-checklist"><li>)?<(h[23]|p)>([^]*?)<\/\2>\s*/u.exec(html);
  if (!heading) return html;
  const text = normalize(sanitize(heading[3], { allowedTags: [] }));
  if (!titles.some(title => normalize(title) === text)) return html;
  const rest = html.slice(heading[0].length);
  if (!heading[1]) return rest;
  return rest.startsWith('</li></ul>') ? '' : '<ul class="fxf-checklist">' + rest.slice('</li>'.length);
}

export function productMarkdownExcerpt(value: string, maxLength = 160): string {
  const html = renderProductMarkdown(value);
  const text = sanitize(html.replace(/<\/(?:p|h[23]|li|td|th|blockquote)>|<br\s*\/?>/giu, ' '), { allowedTags: [], allowedAttributes: {} })
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos));/giu, (match, number, hex, named) => {
      if (named) return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[named] ?? match;
      const code = number ? Number(number) : parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }).replace(/\s+/gu, ' ').trim();
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
}

export function restoreProductTranslation(source: string, translated: string): string | null {
  if (!hasRichProductFormat(source)) return translated;
  const md = new MarkdownIt();
  configureProductMarkdown(md, { html: true, breaks: false });
  const structure = (value: string) => md.parse(productMarkdownSource(value), {}).flatMap(token => {
    const shape = (item: Token) => item.type === 'text' ? '' : [
      item.type, item.tag, item.attrs,
      item.type === 'html_block' ? sanitize(item.content, safeHtml).match(/<\/?[a-z][^>]*>/giu) : null,
    ];
    return token.type === 'inline' ? [token.type, ...((token.children ?? []).map(shape).filter(Boolean))] : [shape(token)];
  });
  return JSON.stringify(structure(source)) === JSON.stringify(structure(translated)) ? richProductValue(translated) : null;
}
