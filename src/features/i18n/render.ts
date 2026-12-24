import { languageMenu, languageStyle } from './switcher';
import { offerText, dictionary, type Target } from './lexicon';
import { boundary, displayText, inlineText, snapshot } from './segments';
import {
  fixed,
  codes,
  href,
  locales,
  languageTag,
  mapSize,
  mapSlice,
  publicPath,
  renderLocales,
  resolve,
  type Code,
} from './international';
import type { D1Database } from '@cloudflare/workers-types';
const xml = (body: string, tag: string) =>
  new Response(
    '<?xml version="1.0" encoding="UTF-8"?><' +
      tag +
      ' xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      body +
      '</' +
      tag +
      '>',
    { headers: { 'content-type': 'application/xml', 'cache-control': 'no-store' } },
  );
const missing = () => new Response('Not found', { status: 404 });
// Cache only the parse plan for byte-identical public HTML in this isolate.
// Translations, prices, availability and linked destinations are read on every request.
type Layout = Pick<Awaited<ReturnType<typeof snapshot>>, 'links' | 'groups' | 'anchors' | 'faq'>;
const layouts = new Map<string, Layout>();
async function layout(request: Request, source: Response, origin: string, base: string): Promise<Layout> {
  const headers = source.headers;
  if (request.method !== 'GET' || base === '/search' || new URL(request.url).search ||
      request.headers.has('authorization') || request.headers.has('cookie') || headers.has('set-cookie') ||
      !/\bpublic\b/i.test(headers.get('cache-control') ?? '') ||
      /private|no-store/i.test(headers.get('cache-control') ?? ''))
    return snapshot(source.clone(), origin);

  const bytes = await source.clone().arrayBuffer();
  const parse = () => snapshot(new Response(bytes, { headers: { 'content-type': 'text/html' } }), origin);
  if (bytes.byteLength > 384 * 1024) return parse();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const key = origin + base + ':' + Array.from(new Uint8Array(digest)).join('.');
  const hit = layouts.get(key);
  if (hit) return hit;
  const { links, groups, anchors, faq } = await parse();
  const plan = { links, groups, anchors, faq };
  if (JSON.stringify(plan).length <= 32000) {
    if (layouts.size >= 32) layouts.delete(layouts.keys().next().value!);
    layouts.set(key, plan);
  }
  return plan;
}
export async function localized(
  request: Request,
  db: D1Database,
  origin: string,
  render: (req: Request) => Promise<Response>,
) {
  const url = new URL(request.url);
  const { code, base } = resolve(url.pathname);
  const file = url.pathname.match(/^\/sitemap-([a-z]{2})-(\d+)\.xml$/);
  const pages = !file && url.pathname !== '/sitemap.xml' && publicPath(base)
    ? await renderLocales(db, base, code) : null;
  const enabled = pages ?? (
    await db.prepare('SELECT locale FROM languages WHERE is_enabled=1').all<{ locale: string }>()
  ).results;
  const active = codes.filter((c) => enabled.some((r) => r.locale === c));
  if (url.pathname === '/sitemap.xml' && active.length === 1) return render(request);
  if (url.pathname === '/sitemap.xml' && active.length > 1) {
    const count = await db.prepare('SELECT count(*) n FROM products WHERE active=1').first<number>('n');
    const maps = Array.from(
      { length: Math.max(1, Math.ceil((count ?? 0) / mapSize)) },
      (_, i) => '/sitemap-en-' + i + '.xml',
    );
    const groups = await db
      .prepare(
        "SELECT locale,count(*) n FROM locale_publications WHERE status='published' AND path<>'/search' GROUP BY locale",
      )
      .all<{ locale: Code; n: number }>();
    for (const r of groups.results)
      if (active.includes(r.locale)) {
        for (let i = 0; i < Math.ceil(r.n / mapSize); i++)
          maps.push('/sitemap-' + r.locale + '-' + i + '.xml');
      }
    return xml(maps.map((p) => '<sitemap><loc>' + origin + p + '</loc></sitemap>').join(''), 'sitemapindex');
  }
  if (file) {
    const lang = active.find((c) => c === file[1]);
    if (!lang || String(Number(file[2])) !== file[2] || Number(file[2]) > 999) return missing();
    if (lang === 'en') return render(new Request(origin + '/sitemap.xml?englishPage=' + file[2], request));
    const rows = await mapSlice(db, lang, Number(file[2]));
    return rows.length
      ? xml(
          rows
            .filter((r) => publicPath(r.path))
            .map((r) => '<url><loc>' + origin + href(lang, r.path) + '</loc></url>')
            .join(''),
          'urlset',
        )
      : missing();
  }
  if (!active.includes(code)) return missing();
  if (!publicPath(base))
    return new Response(dictionary(code as Target)['Page not found'], {
      status: 404,
      headers: {
        'content-language': languageTag(code),
        'cache-control': 'private, no-store',
        'content-type': 'text/plain;charset=utf-8',
      },
    });
  const rows = pages?.filter(r => r.path === base) ?? [];
  const current = rows.find(r => r.locale === code);
  const home = current?.shared ? { publication_json: current.shared } : undefined;
  const row = current?.publication_json && current.title !== null && current.body !== null
    ? { publication_json: current.publication_json, title: current.title, body: current.body } : null;
  const english = origin + base;
  const dir = code === 'ar' ? 'rtl' : 'ltr';
  if (code !== 'en' && !row)
    return new Response(
      '<!doctype html><html lang="' +
        languageTag(code) +
        '" dir="' +
        dir +
        '"><meta charset="utf-8"><meta name="robots" content="noindex"><h1>' +
        locales[code][2] +
        '</h1><a href="' +
        english +
        '">English</a></html>',
      { status: 404, headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' } },
    );
  const internal = new Request(english + url.search, request);
  const response = await render(internal);
  if (
    !rows.length ||
    response.status !== 200 ||
    !response.body ||
    !response.headers.get('content-type')?.includes('text/html')
  )
    return response;
  const available: Code[] = codes.filter((c) => c === 'en' || rows.some((r) => r.locale === c));
  const canonical = origin + href(code, base);
  const links = available
    .map(
      (c) =>
        '<a lang="' +
        languageTag(c) +
        '" ' +
        (c === code ? 'aria-current="page" ' : '') +
        'href="' +
        href(c, base) +
        url.search.replaceAll('&', '&amp;').replaceAll('"', '&quot;') +
        '">' +
        locales[c][0] +
        '</a>',
    )
    .join('');
  const headers = new Headers(response.headers);
  for (const key of ['content-length', 'etag', 'last-modified']) headers.delete(key);
  headers.set('cache-control', 'private, no-store');
  headers.set('content-language', languageTag(code));
  const rw = new HTMLRewriter()
    .on('head', { element(el) { el.append(languageStyle, { html: true }); } })
    .on('header.sticky .mobile-nav', { element(el) { el.setAttribute('name','fxf-header'); } })
    .on('header.sticky .actions', { element(el) { el.append(languageMenu(code, links), { html: true }); } });
  if (code !== 'en' && (base === '/search' || [...url.searchParams.keys()].some(k => !/^(utm_|gclid$|fbclid$)/i.test(k)))) {
    rw.on('link[hreflang]', { element(el) { el.remove(); } });
    headers.set('x-robots-tag', 'noindex, follow');
  }
  if (!url.search && base !== '/search' && !response.headers.get('x-robots-tag')?.includes('noindex')) {
    rw.on('link[hreflang]', {
      element(el) {
        el.remove();
      },
    });
    rw.on('head', {
      element(el) {
        el.append(
          [...available, 'x-default' as const]
            .map(
              (c) =>
                '<link rel="alternate" hreflang="' +
                (c === 'x-default' ? c : languageTag(c)) +
                '" href="' +
                origin +
                href(c === 'x-default' ? 'en' : c, base) +
                '">',
            )
            .join(''),
          { html: true },
        );
      },
    });
  }
  if (row) {
    const copy = JSON.parse(row.publication_json);
    const page = await layout(request, response, origin, base);
    const paths = new Set([base, ...fixed, ...page.links.map((x) => x.split(/[?#]/)[0]).filter(publicPath)]);
    const linked = await db
      .prepare(
        `SELECT p.path,t.title,pr.name
      FROM locale_publications p JOIN storefront_translations t USING(locale,entity,public_id)
      LEFT JOIN products pr ON p.entity='product' AND pr.public_id=p.public_id
      WHERE p.locale=? AND p.status='published' AND p.path IN (SELECT value FROM json_each(?)) LIMIT 100`,
      )
      .bind(code, JSON.stringify([...paths].slice(0, 150)))
      .all<{ path: string; title: string; name: string | null }>();
    copy.labels = {
      ...dictionary(code as Target),
      ...(home ? JSON.parse(home.publication_json).labels : {}),
      ...copy.labels,
    };
    const pieces = new Map<number, [string, string, boolean]>();
    let node = 0;
    for (const { start, key } of page.groups ?? []) {
      if (!Object.hasOwn(copy.labels, key)) continue;
      const translated = String(copy.labels[key]).split(boundary);
      const parts = key.split(boundary);
      if (parts.length !== translated.length || translated.some((t) => !t.trim())) return missing();
      parts.forEach((p, i) => {
        const afterTeam = code === 'nl' && !!page.anchors?.[key]?.includes(i - 1);
        pieces.set(start + i, [p, translated[i].trim(), afterTeam]);
      });
    }
    const destinations = new Set(linked.results.map((x) => x.path));
    for (const item of linked.results) {
      if (item.name && item.path !== base) {
        // JSON-LD supplies plain names, HTMLRewriter text nodes retain entities.
        copy.labels[item.name] = item.title;
        copy.labels[item.name.replaceAll('&', '&amp;')] = item.title;
      }
    }
    const label = (v: string) => {
      if (Object.hasOwn(copy.labels, v)) return copy.labels[v];
      if (code === 'pl') {
        const count = /^(\d+) products?$/.exec(v);
        if (count) {
          const n = Number(count[1]);
          const few = [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100);
          return count[1] + (n === 1 ? ' produkt' : few ? ' produkty' : ' produktów');
        }
        if (v === 'No products match these filters.') return 'Brak produktów spełniających te kryteria.';
        if (v === 'Previous' || v === 'Prev') return 'Wstecz';
        if (v === 'Next') return 'Dalej';
        if (v === 'Pagination') return 'Numeracja stron';
        if (v === 'USD / pc') return 'USD / szt.';
        const tier = /^(\d+(?:[–-]\d+|\+)?) pcs$/.exec(v);
        if (tier) return tier[1] + ' szt.';
        if (base !== '/search') return v;
        const correction = /^No matches for “(.*)” — showing results for$/.exec(v);
        if (correction) return 'Brak wyników dla „' + correction[1] + '”. Wyniki dla';
        const result = /^(\d+) results? for “(.*)”$/.exec(v);
        if (result) return 'Wyniki dla „' + result[2] + '”: ' + result[1];
        const empty = /^No products match “(.*)”\. Try a different word\.$/.exec(v);
        if (empty) return 'Brak produktów dla „' + empty[1] + '”. Spróbuj innego słowa.';
        return v;
      }
      if (code === 'de' || code === 'nl') {
        const de = code === 'de';
        const count = /^(\d+) products?$/.exec(v);
        if (count) return count[1] + (de ? (count[1] === '1' ? ' Produkt' : ' Produkte') : (count[1] === '1' ? ' product' : ' producten'));
        if (v === 'No products match these filters.') return de ? 'Keine Produkte für diese Filter.' : 'Geen producten voor deze filters.';
        if (v === 'Previous' || v === 'Prev') return de ? 'Zurück' : 'Vorige';
        if (v === 'Next') return de ? 'Weiter' : 'Volgende';
        if (v === 'Pagination') return de ? 'Seitennavigation' : 'Paginering';
        if (v === 'USD / pc') return de ? 'USD / Stück' : 'USD / stuk';
        const tier = /^(\d+(?:[–-]\d+|\+)?) pcs$/.exec(v);
        if (tier) return tier[1] + (de ? ' Stück' : ' stuks');
        if (base !== '/search') return v;
        const correction = /^No matches for “(.*)” — showing results for$/.exec(v);
        if (correction) return de ? 'Keine Treffer für „' + correction[1] + '“ — Ergebnisse für' : 'Geen resultaten voor ‘' + correction[1] + '’ — resultaten voor';
        const result = /^(\d+) results? for “(.*)”$/.exec(v);
        if (result) return result[1] + (de ? (result[1] === '1' ? ' Ergebnis für „' : ' Ergebnisse für „') : (result[1] === '1' ? ' resultaat voor ‘' : ' resultaten voor ‘')) + result[2] + (de ? '“' : '’');
        const empty = /^No products match “(.*)”\. Try a different word\.$/.exec(v);
        if (empty) return de ? 'Keine Produkte für „' + empty[1] + '“. Versuchen Sie ein anderes Suchwort.' : 'Geen producten voor ‘' + empty[1] + '’. Probeer een ander zoekwoord.';
        return v;
      }
      if (code === 'fr' || code === 'it') {
        const fr = code === 'fr';
        const count = /^(\d+) products?$/.exec(v);
        if (count) return count[1] + ' ' + (fr ? (count[1] === '1' ? 'produit' : 'produits') : (count[1] === '1' ? 'prodotto' : 'prodotti'));
        if (v === 'No products match these filters.') return fr ? 'Aucun produit ne correspond à ces filtres.' : 'Nessun prodotto corrisponde a questi filtri.';
        if (v === 'Previous' || v === 'Prev') return fr ? 'Précédent' : 'Precedente';
        if (v === 'Next') return fr ? 'Suivant' : 'Successivo';
        if (v === 'Pagination') return fr ? 'Pagination' : 'Paginazione';
        if (v === 'USD / pc') return fr ? 'USD / pièce' : 'USD / pz';
        const tier = /^(\d+(?:[–-]\d+|\+)?) pcs$/.exec(v);
        if (tier) return tier[1] + (fr ? ' pièces' : ' pz');
        if (base !== '/search') return v;
        const correction = /^No matches for “(.*)” — showing results for$/.exec(v);
        if (correction) return fr ? 'Aucun résultat pour « ' + correction[1] + ' » — résultats pour' : 'Nessun risultato per “' + correction[1] + '” — risultati per';
        const result = /^(\d+) results? for “(.*)”$/.exec(v);
        if (result) return result[1] + (fr ? (result[1] === '1' ? ' résultat pour « ' : ' résultats pour « ') : (result[1] === '1' ? ' risultato per “' : ' risultati per “')) + result[2] + (fr ? ' »' : '”');
        const empty = /^No products match “(.*)”\. Try a different word\.$/.exec(v);
        if (empty) return fr ? 'Aucun produit pour « ' + empty[1] + ' ». Essayez un autre mot.' : 'Nessun prodotto per “' + empty[1] + '”. Prova un’altra parola.';
        return v;
      }
      if (code !== 'es' && code !== 'pt') return v;
      const es = code === 'es';
      const count = /^(\d+) products?$/.exec(v);
      if (count) return count[1] + (es ? ' producto' : ' produto') + (count[1] === '1' ? '' : 's');
      if (v === 'No products match these filters.') return es ? 'No hay productos con estos filtros.' : 'Nenhum produto corresponde aos filtros.';
      if (v === 'Previous') return 'Anterior';
      if (base === '/search') {
        if (v === 'USD / pc') return es ? 'USD / ud.' : 'USD / un.';
        const tier = /^(\d+(?:[–-]\d+|\+)?) pcs$/.exec(v);
        if (tier) return tier[1] + (es ? ' uds.' : ' un.');
        if (v === 'Prev') return 'Anterior';
        if (v === 'Pagination') return es ? 'Paginación' : 'Paginação';
        const correction = /^No matches for “(.*)” — showing results for$/.exec(v);
        if (correction) return es ? 'Sin resultados para “' + correction[1] + '”. Resultados para' : 'Nenhum resultado para “' + correction[1] + '”. Resultados para';
        const result = /^(\d+) results? for “(.*)”$/.exec(v);
        if (result) return result[1] + (result[1] === '1' ? ' resultado para “' : ' resultados para “') + result[2] + '”';
        const empty = /^No products match “(.*)”\. Try a different word\.$/.exec(v);
        if (empty) return es ? 'No hay productos para “' + empty[1] + '”. Prueba otra palabra.' : 'Nenhum produto para “' + empty[1] + '”. Tente outra palavra.';
      }
      return v;
    };
    // Never mix an untranslated question or answer into a published locale.
    if (base === '/' && page.faq) {
      const [heading, ...rows] = page.faq;
      const ready = (keys: string[]) => keys.every(k =>
        Object.hasOwn(copy.labels, k) && typeof copy.labels[k] === 'string' && copy.labels[k].trim());
      const visible = rows.map(keys => keys.length === 2 && ready(keys));
      let index = 0;
      if (!heading?.length || !ready(heading) || !visible.some(Boolean))
        rw.on('#faq', { element(el) { el.remove(); } });
      else rw.on('#faq details', { element(el) { if (!visible[index++]) el.remove(); } });
    }
    rw.on('html', {
      element(el) {
        el.setAttribute('dir', dir).setAttribute('lang', languageTag(code));
      },
    })
      .on('.collection-intro', {
        element(el) {
          if (!copy.segments) el.remove();
        },
      })
      .on('title', {
        element(el) {
          el.setInnerContent(displayText(copy.seo));
        },
      })
      .on('h1', {
        element(el) {
          if (base === '/search' && url.searchParams.get('q')?.trim()) return;
          el.setInnerContent(displayText(row.title));
          if (!copy.segments)
            el.after(
              '<p style="white-space:pre-line;overflow-wrap:anywhere">' +
                row.body.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
                '</p>',
              { html: true },
            );
        },
      })
      .on('link[rel=canonical]', {
        element(el) {
          const old = el.getAttribute('href');
          if (old && new URL(old, origin).pathname === base)
            el.setAttribute('href', canonical + new URL(old, origin).search);
        },
      })
      .on('meta', {
        element(el) {
          const k = el.getAttribute('property') || el.getAttribute('name');
          const values: Record<string, string> = {
            'og:title': copy.seo,
            'og:url': canonical,
            'og:description': copy.meta,
            description: copy.meta,
            'twitter:title': copy.seo,
            'twitter:description': copy.meta,
          };
          if (k === 'og:locale') el.remove();
          else if (k && Object.hasOwn(values, k)) el.setAttribute('content', displayText(values[k]));
        },
      })
      .on('head', {
        element(el) {
          el.append('<meta property="og:locale" content="' + locales[code][1] + '">', { html: true });
        },
      })
      .on('img[alt]', {
        element(el) {
          el.setAttribute('alt', label(el.getAttribute('alt') || ''));
        },
      })
      .on('a[href]', {
        element(el) {
          const raw = el.getAttribute('href')!;
          if (raw.startsWith(origin + '/')) {
            const absolute = new URL(raw);
            if (absolute.origin === origin && destinations.has(absolute.pathname))
              el.setAttribute('href', origin + href(code, absolute.pathname) + absolute.search + absolute.hash);
            return;
          }
          if (raw.startsWith('/') && destinations.has(raw.split(/[?#]/)[0])) {
            el.setAttribute('href', href(code, raw));
            return;
          }
          if (raw.startsWith('https://wa.me/') && copy.message) {
            const link = new URL(raw);
            const message = link.searchParams.get('text');
            link.searchParams.set(
              'text',
              message && copy.segments
                ? label(message).replace(english, canonical)
                : copy.message + ' ' + canonical,
            );
            el.setAttribute('href', link.href);
          } else if (destinations.has(raw)) el.setAttribute('href', href(code, raw));
          else if (raw.startsWith('?') || raw.startsWith(base + '?'))
            el.setAttribute('href', href(code, base) + raw.slice(raw.indexOf('?')));
        },
      })
      .on('form[action]', {
        element(el) {
          const path = el.getAttribute('action');
          if (path && destinations.has(path)) el.setAttribute('action', href(code, path));
        },
      })
      .on('[aria-label],[placeholder],[title]', {
        element(el) {
          for (const name of ['aria-label', 'placeholder', 'title']) {
            const value = el.getAttribute(name);
            if (value) el.setAttribute(name, label(value));
          }
        },
      })
      .on('[data-price-display],sku,bdi', {
        element(el) {
          if (code === 'ar') el.setAttribute('dir', 'ltr');
        },
      })
      .on('script,style,svg,template,noscript,h1', {
        element(el) {
          skip++;
          el.onEndTag(() => {
            skip--;
          });
        },
      })
      .on('body', {
        text(t) {
          if (skip) return;
          buffer += t.text;
          t.remove();
          if (!t.lastInTextNode) return;
          const key = buffer.trim();
          const piece = key ? pieces.get(node++) : undefined;
          if (piece && piece[0] === key) t.after(inlineText(buffer, piece[1], piece[2]));
          else if (key && (Object.hasOwn(copy.labels, key) || label(key) !== key)) t.after(buffer.replace(key, () => displayText(label(key))));
          else t.after(buffer, { html: true });
          buffer = '';
        },
      });
    let skip = 0,
      buffer = '';
    let data = '';
    rw.on('script[type="application/ld+json"]', {
      text(t) {
        data += t.text;
        t.remove();
        if (!t.lastInTextNode) return;
        const raw = data;
        data = '';
        try {
          const json = JSON.parse(raw, (key, v) => {
            if (typeof v === 'string') {
              if (v === english && key !== 'logo') return canonical;
              if (v.startsWith(origin + '/') && destinations.has(v.slice(origin.length)))
                return origin + href(code, v.slice(origin.length));
              if (['name', 'description', 'headline', 'caption', 'alternateName'].includes(key))
                return displayText(label(v));
            }
            if (v?.['@type'] === 'Offer' && typeof v.description === 'string')
              v.description = offerText(code, v.description);
            if (v?.['@type'] === 'WebSite') v.inLanguage = languageTag(code);
            if (v?.['@type'] === 'ListItem' && v.item === canonical) v.name = displayText(row.title);
            if (['Product', 'Article', 'WebPage'].includes(v?.['@type'])) {
              if (v['@type'] === 'Article') v.headline = displayText(row.title);
              else v.name = displayText(row.title);
              v.description = displayText(copy.meta);
              if (v['@type'] !== 'Product') v.inLanguage = languageTag(code);
            }
            return v;
          });
          t.after(JSON.stringify(json).replaceAll('<', '\\u003c'), { html: true });
        } catch {
          t.after(raw, { html: true });
        }
      },
    });
  }
  return rw.transform(new Response(response.body, { headers }));
}
