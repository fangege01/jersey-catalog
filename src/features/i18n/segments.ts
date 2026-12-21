import { dictionary, signature, type Target } from './lexicon.ts';
const protectedParts =
  /https?:\/\/[^\s<>"']+|\{[^{}]*\}|&(?:#?\w+);|\b(?:FXFSource|WhatsApp|USD|EUR|BRL|MOQ|[A-Z]+-?\d+[A-Z0-9-]*|\d?X{0,4}[SML])\b|[\p{N}$€£¥%]+(?:[.,/:–-][\p{N}]+)*|[|*\[\]`#<>]/gu;
export function mask(text: string) {
  const parts: string[] = [];
  const masked = text.replace(protectedParts, (v) => '⟦' + (parts.push(v) - 1) + '⟧');
  return {
    masked,
    restore(answer: string) {
      if (
        !answer.trim() ||
        answer.length > text.length * 5 + 100 ||
        /[<>]|https?:|www\.|javascript:|\bon\w+\s*=|[\u0000-\u0008]/i.test(answer)
      )
        throw Error('unsafe');
      let index = 0;
      const output = answer.replace(/⟦(\d+)⟧/gu, (_, i) => {
        if (+i !== index || index >= parts.length) throw Error('placeholder');
        return parts[index++];
      });
      if (
        index !== parts.length ||
        JSON.stringify(output.match(protectedParts)) !== JSON.stringify(text.match(protectedParts))
      )
        throw Error('facts');
      return output;
    },
  };
}
export interface Snapshot {
  contexts?: Record<string, string>;
  title: string;
  seo: string;
  meta: string;
  segments: string[];
  message: string;
  missingAlt: boolean;
  links: string[];
}
export function plan(snapshot: Snapshot, code: Target, previous: Record<string, string> = {}) {
  const labels: Record<string, string> = Object.create(null);
  const known = dictionary(code);
  const todo: string[] = [];
  for (const key of new Set([
    snapshot.title,
    snapshot.seo,
    snapshot.meta,
    snapshot.message,
    ...snapshot.segments,
  ])) {
    if (!key) continue;
    if (Object.hasOwn(previous, key)) labels[key] = previous[key];
    else if (Object.hasOwn(known, key)) labels[key] = known[key];
    else if (!/[A-Za-z]/.test(mask(key).masked)) labels[key] = key;
    else todo.push(key);
  }
  return { todo, labels };
}
export function review(s: Snapshot, code: Target, labels: Record<string, string>) {
  const issues = new Set<string>();
  const all = [s.title, s.seo, s.meta, s.message, ...s.segments];
  if (!s.segments.length || all.some((k) => !k || !Object.hasOwn(labels, k) || !labels[k].trim()))
    issues.add('incomplete');
  if (s.missingAlt) issues.add('alt');
  if (!signature[code].test(all.map((k) => labels[k]).join(' '))) issues.add('language');
  const seen = new Map<string, string>();
  for (const src of all) {
    const dest = labels[src] || '';
    if (JSON.stringify(dest.match(protectedParts)) !== JSON.stringify(src.match(protectedParts)))
      issues.add('facts');
    if (
      src === dest &&
      /\b(the|your|order|jerseys?|shirts?|with|shipping|wholesale|available|sizes?)\b/i.test(dest)
    )
      issues.add('english');
    if (/<script|javascript:|\bon\w+\s*=/i.test(dest)) issues.add('unsafe');
    if (src.length > 55 && seen.has(dest) && seen.get(dest) !== src) issues.add('duplicate');
    seen.set(dest, src);
  }
  return [...issues];
}
// Work on rendered text only. Tags, Markdown delimiters and href/src never go to the model.
export async function snapshot(res: Response): Promise<Snapshot> {
  if (res.status !== 200 || !res.headers.get('content-type')?.includes('text/html')) throw Error('source');
  const result: Snapshot = {
    title: '',
    seo: '',
    meta: '',
    segments: [],
    message: 'Please send a wholesale quote for this item.',
    missingAlt: false,
    links: [],
  };
  let avatar = 0,
    labeledThumbnail = 0,
    skip = 0,
    buf = '',
    h1 = false;
  const contexts: Record<string, string> = Object.create(null);
  result.contexts = contexts;
  let scope = '';
  const add = (v: string | null, context = '') => {
    const k = v?.trim();
    if (k) contexts[k] = Object.hasOwn(contexts, k) && contexts[k] !== context ? '' : context;
    if (v?.trim() && /[A-Za-z]/.test(v)) result.segments.push(v.trim());
  };
  await new HTMLRewriter()
    .on('script,style,svg,template,noscript', {
      element(e) {
        skip++;
        e.onEndTag(() => {
          skip--;
        });
      },
    })
    .on('header.sticky,footer,[data-consent-panel],.product-detail-section-copy,.quote-note,table', {
      element(e) {
        const old = scope;
        scope = e.hasAttribute('data-consent-panel')
          ? 'privacy'
          : e.tagName === 'div'
            ? e.getAttribute('class')?.includes('quote-note')
              ? 'quote'
              : 'terms'
            : e.tagName;
        e.onEndTag(() => {
          scope = old;
        });
      },
    })
    .on('title', {
      text(t) {
        result.seo += t.text;
      },
    })
    .on('h1', {
      element(e) {
        h1 = true;
        e.onEndTag(() => {
          h1 = false;
        });
      },
    })
    .on('meta[name="description"]', {
      element(e) {
        result.meta = e.getAttribute('content') || '';
      },
    })
    .on('a[href]', {
      element(e) {
        const href = e.getAttribute('href')!;
        if (href.startsWith('/')) result.links.push(href);
        if (href.startsWith('https://wa.me/')) add(new URL(href).searchParams.get('text'));
      },
    })
    // Repeated thumbnails use their parent control's accessible name.
    .on('a[href^="#pi-"][aria-label],button[data-preview-index][aria-label]', {
      element(e) {
        if (!e.getAttribute('aria-label')?.trim()) return;
        labeledThumbnail++;
        e.onEndTag(() => {
          labeledThumbnail--;
        });
      },
    })
    .on('span.review-avatar', {
      element(e) {
        avatar++;
        e.onEndTag(() => {
          avatar--;
        });
      },
    })
    .on('img', {
      element(e) {
        const alt = e.getAttribute('alt');
        if (
          alt === null ||
          (!avatar && !labeledThumbnail && !alt.trim() && e.getAttribute('src')?.includes('/images/'))
        )
          result.missingAlt = true;
        add(alt);
      },
    })
    .on('[aria-label],[placeholder],[title]', {
      element(e) {
        for (const k of ['aria-label', 'placeholder', 'title'])
          add(e.getAttribute(k), scope ? scope + '-' + k : '');
      },
    })
    .on('body', {
      text(t) {
        if (skip) return;
        buf += t.text;
        if (t.lastInTextNode) {
          if (h1) result.title += buf;
          else add(buf, scope);
          buf = '';
        }
      },
    })
    .transform(res)
    .arrayBuffer();
  result.title = result.title.trim();
  result.seo = result.seo.trim();
  result.segments = [...new Set(result.segments)];
  if (JSON.stringify(result).length > 150000) throw Error('oversize');
  return result;
}
