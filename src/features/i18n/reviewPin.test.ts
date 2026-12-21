import { it, expect } from 'vitest';
import { publicFailure } from '../http/publicFailure';
import { matchesReview } from './reviewPin';
import pins from './review625.json';
import { fieldWarnings } from './segments';

it('reports a returned status separately from a thrown D1 error and omits private values', () => {
  const req = new Request('https://example.org/es/products/private?text=private', {
    headers: { 'cf-ray': 'a6d7b9c9197f8ad4-LAX', authorization: 'private' },
  });
  expect(publicFailure(req, 404)).toBeNull();
  expect(publicFailure(new Request('https://example.org/admin/products'), 500)).toBeNull();
  expect(publicFailure(req, 500)?.kind).toBe('http-response');
  const r = publicFailure(req, 500, 'build', new Error('D1_ERROR: private SQL', { cause: new Error('SQLITE_BUSY') }));
  expect(r).toMatchObject({ route: 'locale', ray: 'a6d7b9c9197f8ad4-LAX', version: 'build',
    status: 500, kind: 'database', d1: ['D1_ERROR', 'SQLITE_BUSY'] });
  expect(JSON.stringify(r)).not.toContain('private');
  expect(publicFailure(new Request('https://example.org/products', { headers: { 'cf-ray': 'unsafe' } }), 503)?.ray).toBeNull();
});

it('rejects a stale payload for every pinned translation without affecting other products', async () => {
  expect(Object.keys(pins)).toHaveLength(70);
  for (const key of Object.keys(pins)) {
    const [locale, path] = key.split(':');
    expect(await matchesReview(locale, path, '{}')).toBe(false);
  }
  expect(await matchesReview('es', '/products/unrelated', '{}')).toBe(true);
});

it('preserves carrier names and qualified delivery coverage', () => {
  expect(fieldWarnings('nl', 'Most destinations support DDP via FedEx.', 'Overal DDP via FedEx')).toContain('delivery-scope');
  expect(fieldWarnings('de', 'Jumpman', 'Logo')).toContain('brand');
  expect(fieldWarnings('fr', 'Most orders via DHL use DDP', 'La plupart des commandes via DHL sont en DDP')).toEqual([]);
});
