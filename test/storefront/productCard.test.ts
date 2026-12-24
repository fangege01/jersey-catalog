import { describe, expect, it } from 'vitest';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import ProductCard from '#theme/ProductCard.astro';
import AltProductCard from './fixtures/product-card/AltProductCard.astro';
import {
  buildProductCard,
  buildStorefrontImage,
  type ProductCardOptions,
} from '../../src/features/storefront/productCard';
import type { Product } from '../../src/features/products/db';
import covers from '../../src/features/storefront/cardImages.json';

const product = (overrides: Partial<Product> = {}): Product => ({
  id: 42,
  public_id: 'prod_k7m2qx8vn6',
  name: 'Sample Tee',
  slug: 'sample-tee',
  description: null,
  price_cents: 2400,
  currency: 'usd',
  image_key: 'media/sample-tee.jpg',
  file_key: null,
  file_name: null,
  file_mime: null,
  file_size_bytes: null,
  stock: 7,
  active: 1,
  variant_label: null,
  weight_grams: null,
  requires_shipping: 1,
  related_ids: null,
  created_at: '2026-01-01T00:00:00Z',
  ...overrides,
});

/** Currency is a required option: the builder is pure, so it cannot read the
 *  store config to guess one. Tests state it once here. */
const cardFor = (p: Product, options: Partial<ProductCardOptions> = {}) =>
  buildProductCard(p, { currency: 'usd', ...options });

const render = async (component: unknown, model: unknown) => {
  const container = await AstroContainer.create();
  // No request, no locals. If either template or StoreImage ever needs them,
  // this call is where the contract breaks.
  return container.renderToString(component as never, { props: { card: model } });
};

describe('buildProductCard', () => {
  it('keeps original URLs and scopes prepared sizes to the matching catalog cover', () => {
    const key = Object.keys(covers)[0];
    const options = { catalogOnly: true, sizes: '300px' };
    const source = product({ image_key: key });
    const { image } = cardFor(source, options);
    expect(image.src).toBe('/images/' + key);
    expect(image.srcset).toContain('/teal/responsive/cards/');
    expect(image.sizes).toBe('auto, 300px');
    expect(cardFor(source, { ...options, priority: true }).image.sizes).toBe('300px');
    expect(cardFor(product({ image_key: key + '.new' }), options).image.srcset).toBeUndefined();
    expect(buildStorefrontImage(key, source.name, { priority: true }).srcset).toBeUndefined();
    expect(cardFor(source, { ...options, baseUrl: 'https://img.example.com', delivery: 'cloudflare' })
      .image.srcset).toContain('/cdn-cgi/image/');
  });

  it('only pairs a separate retail price with a cheaper volume tier', () => {
    const quote = (price_cents: number, wholesale_prices: string) =>
      cardFor(product({ price_cents, wholesale_prices }), { catalogOnly: true });
    expect(quote(1700, '[1500,1300,1200]')).toMatchObject({
      retailAmount: '17.00', wholesalePrice: { amount: '12.00', range: '200+' },
    });
    expect(quote(1700, '[1700,1800,null]').retailAmount).toBeUndefined();
    expect(quote(0, '[1500,1300,1200]').retailAmount).toBeUndefined();
    expect(quote(0, '[]').wholesalePrice).toBeNull();
    expect(quote(1700, 'invalid').retailAmount).toBeUndefined();
  });

  it('pairs each catalog quote with the quantity band that actually offers it', () => {
    const wholesale = product({ price_cents: 1400, wholesale_prices: '[1200,900,null]' });
    const options = { catalogOnly: true };
    expect(cardFor(wholesale, options).wholesalePrice).toEqual({ amount: '9.00', range: '50–199', currency: 'USD' });
    expect(cardFor(wholesale)).toMatchObject({ formattedPrice: '$14.00' });
    expect(cardFor(wholesale).wholesalePrice).toBeUndefined();
    expect(cardFor(product({ price_cents: 0, wholesale_prices: '[null,1200,900]' }), options))
      .toMatchObject({ wholesalePrice: { amount: '9.00', range: '200+', currency: 'USD' } });
    expect(cardFor(product({ price_cents: 1400, wholesale_prices: 'invalid' }), options))
      .toMatchObject({ wholesalePrice: { amount: '14.00', range: '1–9', currency: 'USD' } });
    expect(cardFor(product({ price_cents: 2700, wholesale_prices: '[2500,2500,2500]' }), options))
      .toMatchObject({ wholesalePrice: { amount: '25.00', range: '10–49', currency: 'USD' } });
    expect(cardFor(product({ price_cents: 0 }), options).wholesalePrice).toBeNull();
  });

  it('exposes the public ID, never the row ID', () => {
    const card = cardFor(product());

    expect(card.id).toBe('prod_k7m2qx8vn6');
    expect(JSON.stringify(card)).not.toContain('42');
  });

  it('refuses a row without a public ID rather than leaking the row ID', () => {
    expect(() => cardFor(product({ public_id: null }))).toThrow(/no public_id/);
  });

  it('reports availability as a boolean, never a count', () => {
    expect(cardFor(product({ stock: 7 })).inStock).toBe(true);
    expect(cardFor(product({ stock: 3 })).inStock).toBe(true); // low, still purchasable
    expect(cardFor(product({ stock: 0 })).inStock).toBe(false);

    // The quantity must not survive into the model in any form. Asserted on the
    // shape rather than the serialized string: public IDs contain digits, so a
    // substring check quietly matches the wrong thing.
    const card = cardFor(product({ stock: 7 }));
    expect(Object.keys(card)).not.toContain('stock');
    expect(Object.values(card)).not.toContain(7);
  });

  it('resolves original delivery to a plain URL with no ladder', () => {
    const { image } = cardFor(product(), { delivery: 'original' });

    expect(image.src).toBe('/images/media/sample-tee.jpg');
    expect(image.srcset).toBeUndefined();
  });

  it('resolves cloudflare delivery into a real srcset', () => {
    const { image } = cardFor(product(), {
      delivery: 'cloudflare',
      baseUrl: 'https://img.example.com',
      sizes: '(min-width: 1024px) 352px, 50vw',
    });

    expect(image.srcset).toContain('/cdn-cgi/image/');
    expect(image.srcset).toContain('384w');
    expect(image.sizes).toBe('(min-width: 1024px) 352px, 50vw');
    // The key itself must not survive into the model.
    expect(image.src).not.toBe('media/sample-tee.jpg');
  });

  it('falls back to the placeholder when a product has no image', () => {
    expect(cardFor(product({ image_key: null })).image.src).toBe('/placeholder.png');
  });

  it('gives the priority image the wider fallback candidate', () => {
    const options = { delivery: 'cloudflare' as const, baseUrl: 'https://img.example.com' };
    const lazy = cardFor(product(), options).image;
    const lcp = cardFor(product(), { ...options, priority: true }).image;

    expect(lazy.src).toContain('width=384');
    expect(lcp.src).toContain('width=768');
    expect(lcp.priority).toBe(true);
  });
});

describe('the store-owned product card', () => {
  it('renders from props alone', async () => {
    const html = await render(ProductCard, cardFor(product()));

    expect(html).toContain('href="/products/sample-tee"');
    expect(html).toContain('Sample Tee');
    expect(html).toContain('$24.00');
  });

  it('never publishes a stock count, in or out of stock', async () => {
    // Deliberately NOT asserting the words "Sold out" or an opacity class: this
    // suite has to pass for a redesign that rewords and restyles everything.
    // The default template's exact copy is pinned by the extraction baselines.
    const soldOut = await render(ProductCard, cardFor(product({ stock: 0 })));
    const inStock = await render(ProductCard, cardFor(product({ stock: 7 })));

    for (const html of [soldOut, inStock]) {
      expect(html).not.toMatch(/\b7 (left|remaining|in stock)\b/i);
      expect(html).not.toMatch(/data-stock=/);
    }
    // Availability must still be *expressible* — the two states cannot render
    // identically, or a shopper cannot tell them apart.
    expect(soldOut).not.toBe(inStock);
  });

  it('emits eager/high only for the LCP card', async () => {
    const lazy = await render(ProductCard, cardFor(product()));
    const lcp = await render(ProductCard, cardFor(product(), { priority: true }));

    expect(lazy).toContain('loading="lazy"');
    expect(lazy).toContain('fetchpriority="auto"');
    expect(lcp).toContain('loading="eager"');
    expect(lcp).toContain('fetchpriority="high"');
  });

  it('never fades the LCP image', async () => {
    // An opacity:0 element is not a valid LCP candidate, so fading a priority
    // image would undo the head start `priority` just bought.
    const lcp = await render(ProductCard, cardFor(product(), { priority: true }));

    expect(lcp).not.toContain('data-image-fade');
  });
});

describe('an independently authored card', () => {
  it('satisfies the same contract with different anatomy', async () => {
    const html = await render(AltProductCard, cardFor(product({ stock: 0 })));

    expect(html).toContain('<figure>');
    expect(html).toContain('Sold out');
    expect(html).toContain('href="/products/sample-tee"');
    // Structurally different from the default, which is the point.
    expect(html).not.toContain('reveal group');
  });
});
