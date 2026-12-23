import { expect, it } from 'vitest';
import { catalogMatch } from './search';
import pins from './reviewDeNl.json';
import previous from './review625.json';
it('keeps the reviewed German and Dutch pilot scope and shared team search', () => {
  for (const l of ['de', 'nl']) {
    const keys = Object.keys(pins).filter(k => k.startsWith(l + ':'));
    expect(keys).toHaveLength(10);
    for (const k of keys) expect(Object.hasOwn(previous, k)).toBe(true);
  }
  for (const [en,de,nl] of [['France','Frankreich','Frankrijk'],['Germany','Deutschland','Duitsland'],['Argentina','Argentinien','Argentinië'],['Brazil','Brasilien','Brazilië']]) {
    expect(catalogMatch('Trikot ' + de)).toEqual(catalogMatch('jersey ' + en));
    expect(catalogMatch('voetbalshirt van ' + nl)).toEqual(catalogMatch('jersey ' + en));
    expect(catalogMatch('Heimtrikot ' + de)).toEqual(catalogMatch('jersey home ' + en));
    expect(catalogMatch('uitshirt ' + nl)).toEqual(catalogMatch('jersey away ' + en));
  }
});
