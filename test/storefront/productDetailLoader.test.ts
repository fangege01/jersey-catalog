import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { D1Database } from '@cloudflare/workers-types';

/**
 * Exercises loadProductDetail itself, not the helper it calls.
 *
 * The earlier version of this file asserted on requirePublicId directly, which
 * would have kept passing if the loader reverted to `public_id ?? ''` — the very
 * defect it was written to prevent. A row reaching a public surface without its
 * public ID is a deploy-order bug, and the page must fail rather than render 200
 * with an empty product_id whose Add to cart breaks later.
 */

const rows = {
  product: {
    id: 42,
    public_id: 'prod_k7m2qx8vn6' as string | null,
    name: 'Sample Tee',
    slug: 'sample-tee',
    description: 'A shirt.',
    price_cents: 2400,
    currency: 'usd',
    image_key: 'media/tee.jpg',
    stock: 7,
    active: 1,
    variant_label: 'Size',
    weight_grams: null,
    requires_shipping: 1,
    related_ids: null,
    created_at: '2026-01-01T00:00:00Z',
  } as Record<string, unknown>,
  variants: [] as Array<Record<string, unknown>>,
  extras: [] as Array<Record<string, unknown>>,
  images: [] as Array<Record<string, unknown>>,
};

vi.mock('../../src/features/products/db', () => ({
  getProductBySlug: vi.fn(async () => rows.product),
  listProductImages: vi.fn(async () => rows.images),
}));
vi.mock('../../src/features/products/variants', () => ({
  listVariants: vi.fn(async () => rows.variants),
  listExtras: vi.fn(async () => rows.extras),
}));
vi.mock('../../src/features/categories/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/features/categories/db')>()),
  visibleProductCategories: vi.fn(async () => []),
  ancestors: vi.fn(async () => []),
  collectionPath: (slug: string) => `/collections/${slug}/`,
  relatedProducts: vi.fn(async () => []),
}));
vi.mock('../../src/features/search', () => ({
  getRelatedStored: vi.fn(async () => []),
  storeRelatedIds: vi.fn(async () => undefined),
}));
vi.mock('../../src/features/payments', () => ({
  enabledMethods: vi.fn(() => []),
}));

const { loadProductDetail } = await import('../../src/features/storefront/productDetail');

const load = (catalogOnly = false) =>
  loadProductDetail({} as D1Database, {
    slug: 'sample-tee',
    searchParams: new URLSearchParams(),
    settings: undefined,
    imageBaseUrl: '',
    delivery: undefined,
    currency: 'usd',
    catalogOnly,
    origin: 'https://shop.example.com',
    pathname: '/products/sample-tee',
  });

const variant = (overrides: Record<string, unknown> = {}) => ({
  id: 7,
  public_id: 'var_aaaaaaaaaa',
  label: 'Small',
  price_cents: 2400,
  stock: 5,
  sku: null,
  position: 0,
  active: 1,
  image_id: null,
  ...overrides,
});

const extra = (overrides: Record<string, unknown> = {}) => ({
  id: 9,
  public_id: 'xtra_cccccccccc',
  label: 'Gift wrap',
  price_delta_cents: 500,
  position: 0,
  active: 1,
  ...overrides,
});

const galleryRow = (overrides: Record<string, unknown> = {}) => ({
  id: 11,
  public_id: 'pimg_dddddddddd',
  image_key: 'media/tee-front.jpg',
  position: 0,
  alt: null,
  ...overrides,
});

beforeEach(() => {
  rows.product = { ...rows.product, public_id: 'prod_k7m2qx8vn6' };
  rows.variants = [];
  rows.extras = [];
  rows.images = [];
});

describe('loadProductDetail public-ID policy', () => {
  it('builds a page when every row has its public ID', async () => {
    rows.variants = [variant()];
    rows.extras = [extra()];
    rows.images = [galleryRow(), galleryRow({ id: 12, public_id: 'pimg_eeeeeeeeee' })];

    const loaded = await load();

    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') return;
    expect(loaded.model.id).toBe('prod_k7m2qx8vn6');
    expect(loaded.purchase.productId).toBe('prod_k7m2qx8vn6');
    expect(loaded.purchase.variants[0].id).toBe('var_aaaaaaaaaa');
    expect(loaded.purchase.extras[0].id).toBe('xtra_cccccccccc');
    expect(loaded.model.images[0].anchor).toBe('pimg_dddddddddd');
  });

  it('refuses a product without a public ID', async () => {
    rows.product = { ...rows.product, public_id: null };

    await expect(load()).rejects.toThrow(/product row 42 has no public_id/);
  });

  it('refuses a variant without a public ID', async () => {
    rows.variants = [variant({ public_id: null })];

    await expect(load()).rejects.toThrow(/variant row 7 has no public_id/);
  });

  it('refuses an extra without a public ID', async () => {
    rows.extras = [extra({ public_id: null })];

    await expect(load()).rejects.toThrow(/extra row 9 has no public_id/);
  });

  it('refuses a gallery image without a public ID', async () => {
    // The old fallback published the R2 object key as a DOM anchor instead.
    rows.images = [galleryRow({ public_id: null })];

    await expect(load()).rejects.toThrow(/product image row 11 has no public_id/);
  });

  it('refuses the image a variant points at when that image has no public ID', async () => {
    rows.images = [galleryRow({ public_id: null })];
    rows.variants = [variant({ image_id: 11 })];

    await expect(load()).rejects.toThrow(/product image row 11 has no public_id/);
  });

  it('reports not_found rather than throwing for a missing slug', async () => {
    const db = await import('../../src/features/products/db');
    vi.mocked(db.getProductBySlug).mockResolvedValueOnce(null);

    await expect(load()).resolves.toEqual({ status: 'not_found' });
  });
});

describe('loadProductDetail structured pricing', () => {
  it.each([
    [1400, 'usd', '14.00'],
    [2700, 'usd', '27.00'],
    [2000, 'usd', '20.00'],
    [1800, 'jpy', '1800'],
    [1450, 'bhd', '1.450'],
  ])('matches the first wholesale tier for %i minor units in %s', async (price_cents, currency, price) => {
    const { getProductBySlug } = await import('../../src/features/products/db');
    vi.mocked(getProductBySlug).mockImplementationOnce(async () => ({
      ...rows.product, price_cents, currency, wholesale_prices: '[null,900,800]', stock: 0,
    }) as Awaited<ReturnType<typeof getProductBySlug>>);
    rows.variants = [variant({ price_cents: 100, stock: 0 })];

    const loaded = await load(true);
    if (loaded.status !== 'ok') throw new Error('Expected a product');
    expect(JSON.parse(loaded.seo.jsonLd).offers).toEqual({
      '@type': 'Offer',
      price,
      priceCurrency: currency.toUpperCase(),
      eligibleQuantity: { '@type': 'QuantitativeValue', minValue: 1, maxValue: 9, unitText: 'piece' },
      description: 'Unit price for orders of 1–9 pieces. Wholesale pricing is based on total order quantity.',
    });
    expect(loaded.model.wholesale?.currency).toBe(currency.toUpperCase());
    expect(loaded.model.wholesale?.tiers[0]?.range).toBe('1–9');
    expect(loaded.model.wholesale?.tiers[0]?.price).toBe(
      new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(price)),
    );
    expect(loaded.model.wholesale?.tiers[1]?.price).toBeNull();
    expect(loaded.purchase.showAddToCart).toBe(false);
  });

  it.each([0, -1, 1.5])('omits Offer when the first wholesale tier is invalid (%s)', async (price_cents) => {
    const { getProductBySlug } = await import('../../src/features/products/db');
    vi.mocked(getProductBySlug).mockImplementationOnce(async () => ({
      ...rows.product, price_cents, wholesale_prices: '[1200,1000,900]',
    }) as Awaited<ReturnType<typeof getProductBySlug>>);

    const loaded = await load(true);
    if (loaded.status !== 'ok') throw new Error('Expected a product');
    expect(JSON.parse(loaded.seo.jsonLd)).not.toHaveProperty('offers');
    expect(loaded.model.wholesale?.tiers.at(-1)?.price).toBe('$9.00');
  });

  it('retains the transactional Offer for a store with checkout', async () => {
    rows.variants = [variant({ price_cents: 1700 })];
    const loaded = await load();
    if (loaded.status !== 'ok') throw new Error('Expected a product');
    expect(JSON.parse(loaded.seo.jsonLd).offers).toEqual({
      '@type': 'Offer',
      price: '17.00',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      url: 'https://shop.example.com/products/sample-tee',
    });
  });
});
