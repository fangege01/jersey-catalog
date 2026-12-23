import { expect, it } from 'vitest';
import { catalogMatch } from './search';
import { languageTag, href, resolve } from './international';
import { fieldWarnings } from './segments';
import { dictionary } from './lexicon';

it('resolves Polish product URLs and searches the shared catalog', () => {
  const base = '/products/retro';
  expect(resolve(href('pl', base))).toEqual({ code: 'pl', base });
  expect(languageTag('pl')).toBe('pl');
  expect(dictionary('pl')['Home Jersey']).toBe('Koszulka domowa');
  for (const [team, name] of [['france','Francji'],['germany','Niemiec'],['argentina','Argentyny'],['brazil','Brazylii']]) {
    expect(catalogMatch('koszulka domowa ' + name)).toEqual(catalogMatch('jersey home ' + team));
  }
});

it('preserves Polish delivery scope and team names', () => {
  const source = 'DDP for most destinations';
  expect(fieldWarnings('pl', source, 'DDP dla większości krajów')).toEqual([]);
  expect(fieldWarnings('pl', source, 'DDP dla wszystkich krajów')).toContain('delivery-scope');
  expect(fieldWarnings('pl', 'France', 'France')).toContain('team-language');
});
