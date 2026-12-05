import { describe, expect, it } from 'vitest';
import { canonicalHostRedirect, publicOrigin } from './origin';

describe('publicOrigin', () => {
  it('uses the request origin when a fresh deployment has no canonical origin', () => {
    expect(publicOrigin('https://new-store.example.workers.dev', undefined)).toBe(
      'https://new-store.example.workers.dev',
    );
  });

  it('uses and normalizes the configured HTTPS origin', () => {
    expect(publicOrigin('https://alternate.example', ' https://demo.minshop.dev/ ')).toBe(
      'https://demo.minshop.dev',
    );
  });

  it.each([
    '',
    'http://demo.minshop.dev',
    'https://demo.minshop.dev/store',
    'https://demo.minshop.dev/?preview=1',
    'https://demo.minshop.dev/#top',
    'https://user:pass@demo.minshop.dev',
  ])('rejects an unsafe configured value: %j', (configured) => {
    expect(() => publicOrigin('https://fallback.example', configured)).toThrow(
      /CANONICAL_ORIGIN/,
    );
  });
});

describe('canonicalHostRedirect', () => {
  const canonical = 'https://www.fxfsource.com';

  it.each(['http://fxfsource.com', 'https://fxfsource.com', 'http://www.fxfsource.com'])(
    'upgrades %s while preserving the path and query',
    (alias) => expect(canonicalHostRedirect(alias + '/products/example?q=one%2Btwo&tag=x&tag=y', canonical))
      .toBe(canonical + '/products/example?q=one%2Btwo&tag=x&tag=y'),
  );

  it('retains a leading double slash as part of the path', () => {
    expect(canonicalHostRedirect('https://fxfsource.com//other.example/item', canonical))
      .toBe(canonical + '//other.example/item');
  });

  it('leaves the HTTPS canonical, other hosts and an unconfigured shop alone', () => {
    expect(canonicalHostRedirect(canonical + '/admin', canonical)).toBeNull();
    expect(canonicalHostRedirect('https://preview.example.workers.dev/', canonical)).toBeNull();
    expect(canonicalHostRedirect('https://fxfsource.com.attacker.example/', canonical)).toBeNull();
    expect(canonicalHostRedirect('http://localhost:4321/', undefined)).toBeNull();
  });
});
