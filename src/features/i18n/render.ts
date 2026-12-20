import {
  fixed,
  codes,
  href,
  locales,
  mapSize,
  mapSlice,
  publicPath,
  published,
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
export async function localized(
  request: Request,
  db: D1Database,
  origin: string,
  render: (req: Request) => Promise<Response>,
) {
  const url = new URL(request.url);
  const { code, base } = resolve(url.pathname);
  const file = url.pathname.match(/^\/sitemap-([a-z]{2})-(\d+)\.xml$/);
  const enabled = (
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
  if (!publicPath(base) || !active.includes(code)) return missing();
  const rows = await published(db, base);
  // Shared UI dictionary belongs to the reviewed home translation.
  const home =
    code !== 'en' && base !== '/' ? (await published(db, '/')).find((r) => r.locale === code) : null;
  const row = rows.find((r) => r.locale === code);
  const english = origin + base;
  const dir = code === 'ar' ? 'rtl' : 'ltr';
  if (code !== 'en' && !row)
    return new Response(
      '<!doctype html><html lang="' +
        code +
        '" dir="' +
        dir +
        '"><meta charset="utf-8"><meta name="robots" content="noindex"><h1>' +
        locales[code][2] +
        '</h1><a href="' +
        english +
        '">English</a></html>',
      { status: 404, headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' } },
    );
  const response = await render(new Request(english + url.search, request));
  if (
    !rows.length ||
    response.status !== 200 ||
    !response.body ||
    !response.headers.get('content-type')?.includes('text/html')
  )
    return response;
  const available: Code[] = ['en', ...rows.map((r) => r.locale)];
  const canonical = origin + href(code, base);
  const links = available
    .map(
      (c) =>
        '<a lang="' +
        c +
        '" ' +
        (c === code ? 'aria-current="page" ' : '') +
        'href="' +
        href(c, base) +
        url.search.replaceAll('&', '&amp;').replaceAll('"', '&quot;') +
        '">' +
        locales[c][0] +
        '</a>',
    )
    .join(' · ');
  const headers = new Headers(response.headers);
  for (const key of ['content-length', 'etag', 'last-modified']) headers.delete(key);
  headers.set('cache-control', 'private, no-store');
  headers.set('content-language', code);
  const rw = new HTMLRewriter().on('header.sticky', {
    element(el) {
      el.append(
        '<nav aria-label="Language" style="display:flex;flex-wrap:wrap;gap:.5rem" dir="ltr">' +
          links +
          '</nav>',
        { html: true },
      );
    },
  });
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
                c +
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
    copy.labels = { ...(home ? JSON.parse(home.publication_json).labels : {}), ...copy.labels };
    const destinations = new Set(
      (
        await db
          .prepare(
            "SELECT path FROM locale_publications WHERE locale=? AND status='published' AND path IN (SELECT value FROM json_each(?))",
          )
          .bind(code, JSON.stringify([base, ...fixed]))
          .all<{ path: string }>()
      ).results.map((r) => r.path),
    );
    const label = (v: string) => (Object.hasOwn(copy.labels, v) ? copy.labels[v] : v);
    rw.on('html', {
      element(el) {
        el.setAttribute('dir', dir).setAttribute('lang', code);
      },
    })
      .on('.collection-intro', {
        element(el) {
          el.remove();
        },
      })
      .on('title', {
        element(el) {
          el.setInnerContent(copy.seo);
        },
      })
      .on('h1', {
        element(el) {
          el.setInnerContent(row.title);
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
          else if (k && Object.hasOwn(values, k)) el.setAttribute('content', values[k]);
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
          if (raw.startsWith('https://wa.me/') && copy.message) {
            const link = new URL(raw);
            link.searchParams.set('text', copy.message + ' ' + canonical);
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
      .on('p,span,li,a,button,label,option,h2,h3,th,td', {
        text(t) {
          const key = t.text.trim();
          if (key && Object.hasOwn(copy.labels, key)) t.replace(t.text.replace(key, () => label(key)));
        },
      });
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
              if (['name', 'description', 'headline'].includes(key)) return label(v);
            }
            if (v?.['@type'] === 'ListItem' && v.item === canonical) v.name = row.title;
            if (['Product', 'Article', 'WebPage'].includes(v?.['@type'])) {
              if (v['@type'] === 'Article') v.headline = row.title;
              else v.name = row.title;
              v.description = copy.meta;
              if (v['@type'] !== 'Product') v.inLanguage = code;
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
