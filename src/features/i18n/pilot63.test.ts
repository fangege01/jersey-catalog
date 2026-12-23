import { expect, it } from 'vitest';
import { languageTag, href } from './international';
import { review } from './segments';
import punctuation from './pilotPunctuation.json';
import pilot from './review63.json';
import previous from './review625.json';

it('keeps /pt for Brazilian Portuguese and restricts the pilot to ten known pairs', () => {
  expect(languageTag('pt')).toBe('pt-BR');
  expect(href('pt', '/products')).toBe('/pt/products');
  expect(languageTag('es')).toBe('es');
  expect(Object.keys(pilot)).toHaveLength(20);
  for (const [key, digest] of Object.entries(pilot)) {
    expect(key).toMatch(/^(es|pt):\/products\//);
    expect(Object.hasOwn(previous, key)).toBe(true);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  }
});

it('permits only the reviewed punctuation pair, never an altered price', () => {
  for (const code of ['es', 'pt'] as const) {
    const [key, value] = Object.entries(punctuation[code])[0];
    const s = {title:key, meta:key, seo:key, message:key, segments:[key], links:[], missingAlt:false};
    expect(review(s, code, {[key]:value})).not.toContain('facts');
    expect(review(s, code, {[key]:value + ' $99'})).toContain('facts');
    expect(review(s, code, {[key]:value + '!'})).toContain('facts');
  }
});

it('checks apostrophe twins once without dropping standalone entities or protected facts', () => {
  const name = "2026 France Women's Blue Diagonal White Collar Home Jersey";
  const encoded = name.replace("'", '&#39;');
  const value = '2026 Camiseta femenina local de Francia azul con diagonales y cuello blanco';
  const s = {title:name, meta:name, seo:name, message:name, segments:[encoded,name], links:[], missingAlt:false};
  const labels = {[name]:value, [encoded]:value};
  expect(review(s, 'es', labels)).toEqual([]);
  expect(review(s, 'es', {...labels, [encoded]:value+'!'})).toContain('facts');
  expect(review(s, 'es', {[name]:value+' $7', [encoded]:value+' $7'})).toContain('facts');
  expect(review({...s,segments:[encoded,name,'Other '+name]}, 'es', {...labels,['Other '+name]:value})).toContain('duplicate');
  const lone = {...s,title:encoded, meta:encoded, seo:encoded, message:encoded, segments:[encoded]};
  expect(review(lone, 'es', labels)).toContain('facts');
});
