import { expect, it } from 'vitest';
import { catalogMatch } from './search';
import { matchesReview } from './reviewPin';
import pins from './reviewFrIt.json';
import previous from './review625.json';
import punctuation from './pilotPunctuation.json';
import { review } from './segments';

it('uses the same catalog match for French, Italian and English team queries', () => {
  for (const [en, fr, it] of [
    ['France', 'France', 'Francia'],
    ['Argentina', 'Argentine', 'Argentina'],
    ['Brazil', 'Brésil', 'Brasile'],
    ['Germany', 'Allemagne', 'Germania'],
  ]) {
    expect(catalogMatch('maillot de ' + fr)).toBe(catalogMatch('jersey ' + en));
    expect(catalogMatch('maglia della ' + it)).toBe(catalogMatch('jersey ' + en));
  }
});

it('pins only the ten existing French and Italian pilot products', async () => {
  for (const locale of ['fr', 'it'] as const) {
    const entries = Object.entries(pins).filter(([key]) => key.startsWith(locale + ':'));
    expect(entries).toHaveLength(10);
    for (const [key, digest] of entries) {
      expect(Object.hasOwn(previous, key)).toBe(true);
      expect(digest).toMatch(/^[0-9a-f]{64}$/);
      expect(await matchesReview(locale, key.split(':')[1], '{}')).toBe(false);
    }
    for (const [key, value] of Object.entries(punctuation[locale])) {
      const s = { title: key, meta: key, seo: key, message: key, segments: [key], links: [], missingAlt: false };
      expect(review(s, locale, { [key]: value })).not.toContain('facts');
      expect(review(s, locale, { [key]: value + ' $99' })).toContain('facts');
    }
  }
});
