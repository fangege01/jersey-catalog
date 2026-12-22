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
