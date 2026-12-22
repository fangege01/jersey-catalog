import type { D1Database } from '@cloudflare/workers-types';
import { dictionary, type Target } from './lexicon.ts';
import { plan, type Snapshot } from './segments.ts';

// Exact public UI phrases checked against the published es/pt corpus.
// Avoid ambiguous labels, product facts and cross-context substitutions.
const commonCopy = new Map<string, readonly [string, string]>([
  ['header:Argentina', ['Argentina', 'Argentina']],
  ['header:Football Leagues', ['Ligas de fútbol', 'Ligas de futebol']],
  ['header:Premier League', ['Premier League', 'Premier League']],
  ['header:National Teams', ['Selecciones nacionales', 'Seleções nacionais']],
  ['footer:Guangzhou, Guangdong, China', ['Guangzhou, Guangdong, China', 'Guangzhou, Guangdong, China']],
  ['footer:&copy; FXF', ['&copy; FXF', '&copy; FXF']],
  ['privacy:Choose whether we can measure site use and advertising performance.', [
    'Elige si podemos medir el uso del sitio y el rendimiento publicitario.',
    'Escolha se podemos medir o uso do site e o desempenho da publicidade.',
  ]],
  ['terms:Heat-transfer printing available for player names and numbers', [
    'Impresión por transferencia térmica disponible para nombres y números de jugador',
    'Impressão por transferência térmica disponível para nomes e números de jogadores',
  ]],
]);
const digest = async (s: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
export async function reuse(
  db: D1Database,
  src: Snapshot,
  locale: Target,
  model: string,
  prior: Record<string, string> = {},
) {
  const { labels, todo } = plan(src, locale, prior);
  const keys = new Map<string, string>();

  for (const text of todo) {
    const context = src.contexts?.[text];
    if (
      !context ||
      [src.title, src.seo, src.meta].includes(text) ||
      text.length > 900 ||
      /https?:|@|\d{4}/i.test(text)
    )
      continue;
    if (!/^(header|footer|privacy|terms|quote|table)(-aria-label|-placeholder|-title)?$/.test(context))
      continue;
    const local = commonCopy.get(context + ':' + text);
    if (local && (locale === 'es' || locale === 'pt')) {
      labels[text] = local[locale === 'es' ? 0 : 1];
      continue;
    }
    const terms = Object.entries(dictionary(locale)).filter(([term]) =>
      text.toLowerCase().includes(term.toLowerCase()),
    );
    keys.set(
      text,
      await digest(JSON.stringify(['en', locale, context, model, 'segment-v2', 'glossary-v1', terms, text])),
    );
  }
  let hits = 0;
  if (keys.size) {
    const rows = await db
      .prepare(
        'SELECT digest,translation FROM locale_memory WHERE reviewed=1 AND digest IN (SELECT value FROM json_each(?))',
      )
      .bind(JSON.stringify([...keys.values()]))
      .all<{ digest: string; translation: string }>();
    const cached = new Map(rows.results.map((row) => [row.digest, row.translation]));
    for (const [text, key] of keys) {
      const value = cached.get(key);
      if (value) {
        labels[text] = value;
        hits++;
      }
    }
  }
  return { labels, hits, keys, todo: todo.filter((k) => !Object.hasOwn(labels, k)) };
}
export function chunk(todo: string[]) {
  const batch: string[] = [];
  let length = 0;
  for (const item of todo) {
    if (batch.length >= 24 || length + item.length > 4700) break;
    batch.push(item);
    length += item.length;
  }
  return batch;
}
