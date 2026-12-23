import type { D1Database } from '@cloudflare/workers-types';
import type { Product } from '../products/db';
import type { SearchResult } from '../search/provider';

// All storefronts share the same vocabulary. Country queries describe the
// team, not the location of a tournament mentioned in another team's copy.
const teams = new Map<string, string>();
for (const group of [
  'france francja francji francia franca frankreich frankrijk',
  'germany alemania alemanha deutschland allemagne germania duitsland niemcy niemiec',
  'brazil brasil bresil brasile brasilien brazilie brazylia brazylii',
  'argentina argentine argentinien argentinie argentyna argentyny',
  'spain espana espanha espagne spagna spanien spanje',
  'italy italia italie italien',
  'portugal',
  'england inglaterra angleterre inghilterra engeland',
  'netherlands holanda niederlande nederland',
  'mexico',
]) {
  const names = group.split(' ');
  for (const word of names)
    teams.set(word, '{team name} : (' + names.map((n) => '"' + n + '"').join(' OR ') + ')');
}

const synonyms = new Map<string, string>();
for (const group of [
  'home local titular domicile casa domowa domowe',
  'away visitante reserva exterieur trasferta wyjazdowa wyjazdowe',
  'goalkeeper portero goleiro gardien portiere torwart keeper bramkarska bramkarskie',
  'training entrenamiento treino entrainement allenamento trainingsanzug trainingspak treningowy treningowa',
  'player jugador jogador joueur giocatore spieler speler',
  'fan aficionado torcedor supporter tifoso',
  'version versao',
  'sleeve manga',
  'long larga longa',
  'shorts pantalon calcoes spodenki',
  'kids infantil ninos criancas enfant bambino kinder kinderen dziecieca dzieciece',
  'set conjunto',
]) {
  const words = group.split(' ');
  for (const word of words) synonyms.set(word, '(' + words.map((w) => '"' + w + '"*').join(' OR ') + ')');
}

// A shorts description can mention that the matching shirt is sold separately.
for (const w of ['jersey', 'jerseys', 'camiseta', 'camisetas', 'camisa', 'camisas', 'maillot', 'maillots', 'maglia', 'maglie', 'trikot', 'trikots', 'voetbalshirt', 'voetbalshirts', 'koszulka', 'koszulki']) {
  synonyms.set(w, '{name attributes} : ("jersey"* OR "camiseta"* OR "camisa"*)');
}

for (const [type, words] of [
  ['home', ['heimtrikot', 'thuisshirt']],
  ['away', ['auswartstrikot', 'uitshirt']],
  ['goalkeeper', ['torwarttrikot', 'keepersshirt']],
] as const) {
  for (const word of words) synonyms.set(word, synonyms.get('jersey')! + ' AND ' + synonyms.get(type)!);
}

export function catalogMatch(query: string) {
  const words =
    query
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const terms = words.filter((w) => !['de', 'del', 'da', 'do', 'la', 'el', 'para', 'dos', 'das', 'du', 'des', 'di', 'della', 'le', 'l', 'd', 'van', 'von', 'het'].includes(w));
  return [...new Set(terms.length ? terms : words)]
    .map((w) => teams.get(w) ?? synonyms.get(w) ?? '"' + w + '"*')
    .join(' AND ');
}

// Only the page of matching rowids needs to read the products table. The
// active-only index supplies the total even for an out-of-range offset.
export async function searchCatalog(
  db: D1Database,
  query: string,
  limit: number,
  offset: number,
): Promise<SearchResult> {
  const match = catalogMatch(query);
  if (!match) return { products: [], total: 0, correctedTo: null };
  const [rows, count] = await db.batch<{ n: number }>([
    db
      .prepare(
        `SELECT p.* FROM (
      SELECT rowid, rank FROM catalog_terms WHERE catalog_terms MATCH ?
      ORDER BY rank, rowid LIMIT ? OFFSET ?
    ) hits CROSS JOIN products p ON p.id=hits.rowid
    WHERE p.active=1 ORDER BY hits.rank,hits.rowid`,
      )
      .bind(match, limit, offset),
    db.prepare('SELECT count(*) n FROM catalog_terms WHERE catalog_terms MATCH ?').bind(match),
  ]);
  return {
    products: rows.results as unknown as Product[],
    total: Number(count.results[0]?.n ?? 0),
    correctedTo: null,
  };
}
