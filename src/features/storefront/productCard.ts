import type { Product } from '../products/db';
import { productImageSources, type ImageDelivery } from '../products/image';
import { requirePublicId } from '../catalog/serialize';
import { stockState } from '../products/stock';
import { formatMoney, formatMoneyAmount } from '../../money';
import { lowestWholesaleTier, wholesaleTiers } from '../products/wholesale';
import type { ProductCardModel, StorefrontImage } from './models';
import { displayFxfBrand } from '../site-content/brand';
import cardVariants from './cardImages.json';

// Static, content-addressed derivatives for known catalog covers only. Never
// replace the canonical src, detail gallery, metadata or an existing CDN ladder.
const covers = cardVariants as unknown as Record<string, [number, [number, string][]]>;

function catalogCover(product: Product, name: string, options: ProductCardOptions): StorefrontImage {
  const image = buildStorefrontImage(product.image_key, name, options);
  const key = product.image_key;
  if (!options.catalogOnly || !key || options.baseUrl || image.srcset || !Object.hasOwn(covers, key)) return image;
  const [width, variants] = covers[key];
  const candidates = variants.map(([w, hash]) => `/teal/responsive/cards/${hash}.webp ${w}w`);
  if (variants.length === 1) candidates.push(`${image.src} ${width}w`);
  const fallback = options.sizes || '(max-width: 48rem) 50vw, 320px';
  return {
    ...image,
    srcset: candidates.join(', '),
    sizes: image.priority ? fallback : 'auto, ' + fallback,
  };
}

/**
 * Builders that turn authoritative product data into the presentation models
 * store-owned templates receive. Pure: no D1, no R2, no request context. Every
 * decision a template must not make — which delivery mode, which width ladder,
 * how money reads, whether the row is purchasable — is made here.
 */

export interface StorefrontImageOptions {
  /** config.images.baseUrl. Empty string keeps original `/images/...` delivery. */
  baseUrl?: string;
  /** The store's runtime image-delivery setting, already read from settings. */
  delivery?: ImageDelivery;
  /** Browser sizing hint for the slot this image occupies. */
  sizes?: string;
  /**
   * Marks the page's likely LCP image. Upstream owns this, not the template:
   * it selects the wider fallback candidate AND the eager/high-priority
   * attributes, and those two must never disagree. Carrying it on the resolved
   * image is what makes desync impossible.
   */
  priority?: boolean;
}

/**
 * Resolve an image key into final URLs. `usage` follows `priority` exactly as
 * ProductImage did — a priority image is the large one on the page, so it takes
 * the detail-sized fallback candidate.
 */
export function buildStorefrontImage(
  imageKey: string | null,
  alt: string,
  options: StorefrontImageOptions = {},
): StorefrontImage {
  const priority = options.priority ?? false;
  const sources = productImageSources(imageKey, {
    baseUrl: options.baseUrl,
    delivery: options.delivery,
    usage: priority ? 'detail' : 'card',
    sizes: options.sizes,
  });

  return {
    src: sources.src,
    ...(sources.srcset ? { srcset: sources.srcset } : {}),
    ...(sources.sizes ? { sizes: sources.sizes } : {}),
    alt,
    priority,
  };
}

export interface ProductCardOptions extends StorefrontImageOptions {
  catalogOnly?: boolean;
  /**
   * Currency to format the price in. Required, not defaulted: a default would
   * either read the store config — making this builder binding-aware, which is
   * what it must not be — or silently format in the wrong currency. Loaders
   * pass the store's configured currency.
   */
  currency: string;
}

/**
 * A product row as a card. Throws on a row without a public ID, matching the
 * catalog serializers: that is a deploy-order bug, and failing loudly beats
 * rendering a numeric row ID into a public page.
 */
export function buildProductCard(
  product: Product,
  options: ProductCardOptions,
): ProductCardModel {
  const tiers = options.catalogOnly ? wholesaleTiers(product.price_cents, product.wholesale_prices) : [];
  const lowest = lowestWholesaleTier(tiers);
  const name = options.catalogOnly ? displayFxfBrand(product.name) : product.name;
  return {
    id: requirePublicId(product.public_id, product.id, 'product'),
    name,
    href: `/products/${product.slug}`,
    image: catalogCover(product, name, options),
    // The store's currency, not the row's: a product row can carry a legacy
    // currency, and the catalog has always displayed one consistent currency.
    formattedPrice: formatMoney(product.price_cents, options.currency),
    ...(lowest && { isVolumeOffer: lowest.range !== tiers[0].range }),
    ...(lowest && tiers[0]?.price && lowest.price < tiers[0].price
      ? { retailAmount: formatMoneyAmount(tiers[0].price, product.currency) } : {}),
    ...(options.catalogOnly && { wholesalePrice: lowest
      ? { range: lowest.range, amount: formatMoneyAmount(lowest.price, product.currency), currency: product.currency.toUpperCase() }
      : null }),
    // Availability only — never the count. `stockState` is the authoritative
    // classification; re-deriving `stock > 0` here would fork that rule.
    inStock: Boolean(options.catalogOnly) || stockState(product.stock) !== 'out',
  };
}
