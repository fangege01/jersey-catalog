import type { D1Database } from '@cloudflare/workers-types';
import type { StoreSettings } from '../settings/db';
import { getProductBySlug, listProductImages, type Product } from '../products/db';
import { listVariants, listExtras } from '../products/variants';
import { visibleProductCategories, relatedProducts, ancestors, collectionPath } from '../categories/db';
import { readProductTags } from '../categories/productTaxonomy';
import { getRelatedStored, storeRelatedIds } from '../search';
import { enabledMethods } from '../payments';
import { productMarkdownExcerpt, renderProductDetailText, renderProductMarkdown, renderTitledProductDetailText } from '../products/productMarkdown';
import { hasRichProductFormat, productMarkdownSource } from '../products/richFormat';
import { defaultProductMeta, importedProductSeo } from '../products/seo.ts';
import { imageAliasPath } from '../products/imageSeo.ts';
import { productImageSources, productImageUrl, type ImageDelivery } from '../products/image';
import { stockState } from '../products/stock';
import { catalogPath } from '../settings/home';
import { formatMoney, toMajorUnits, currencyDecimals } from '../../money';
import { requirePublicId } from '../catalog/serialize';
import { managedWhatsAppHref, whatsappInquiryUrl } from './catalogMode';
import { localizedProduct, translations } from '../i18n/db';
import { isIndexableStorefrontLocale, translatedPath, type StoreLocale } from '../i18n/locale';
import { buildProductCard } from './productCard';
import { readSiteCopy } from '../site-content/copy';
import { displayFxfBrand } from '../site-content/brand';
import { validContactEmail } from '../site-content/inquiry';
import { isWholesalePrice, wholesaleBaseQuantity, wholesaleTiers } from '../products/wholesale';
import { withoutWholesaleDescription } from '../ai-products/pricingCopy';
import { readProductDetailSections } from '../products/detailSections';
import { releaseYearFromTitle } from '../products/releaseYear';
import type { ProductTranslationCopy } from '../i18n/productPublication';
import { contextualProductLinks, indexableLinkCategory, loadProductInternalLinks } from './productInternalLinks';
import { loadContextualProductTargets } from './productContextualTargets';
import { productDetailPath } from '../products/slug';
import type {
  ProductDetailModel,
  ProductPurchaseModel,
  ProductSeoModel,
  StorefrontGalleryImage,
  StorefrontImage,
} from './models';

/**
 * The product-detail loader.
 *
 * This route was the densest in the storefront: parallel graph reads, a
 * background backfill, cache tagging, variant and extra availability, gallery
 * derivation, SEO, runtime payment toggles, and two different purchase forms.
 * All of it lives here, so the template receives three finished models and
 * decides only composition.
 *
 * The route keeps what is not presentation: the 404, the metadata tags, the
 * JSON-LD script, and cache tagging.
 */

const RELATED_TARGET = 4;
const HERO_SIZES = '(min-width: 768px) 528px, calc(100vw - 48px)';
const THUMBNAIL_SIZES = '64px';
const RELATED_CARD_SIZES = '(min-width: 1024px) 252px, calc(50vw - 36px)';

export type LoadedProductDetail =
  | { status: 'not_found' }
  | {
      status: 'ok';
      model: ProductDetailModel;
      seo: ProductSeoModel;
      purchase: ProductPurchaseModel;
      /** Cache tags for the response; the route attaches them. */
      cacheTagIds: (string | null)[];
      /** Set when the semantic-neighbour column was empty and should be
       *  backfilled after the response is sent. */
      backfillRelated: (() => Promise<void>) | null;
    };

export interface ProductDetailOptions {
  /** Only the authenticated admin preview route supplies an already-loaded draft. */
  draftPreview?: Product;
  slug: string | undefined;
  searchParams: URLSearchParams;
  settings: StoreSettings | undefined;
  imageBaseUrl: string;
  delivery: ImageDelivery | undefined;
  currency: string;
  /** Absolute origin for SEO URLs. */
  origin: string;
  pathname: string;
  catalogOnly?: boolean;
  separateCatalog?: boolean;
  locale?: StoreLocale;
  canonicalPath?: string;
  sku?: string | null;
  reviewedCopy?: ProductTranslationCopy;
  reviewedImages?: ReadonlyMap<number, { alt_text: string }>;
}

function heroImage(
  product: Product,
  options: ProductDetailOptions,
): StorefrontImage {
  const sources = productImageSources(product.image_key, {
    baseUrl: options.imageBaseUrl,
    delivery: options.delivery,
    usage: 'detail',
    sizes: HERO_SIZES,
  });
  return {
    src: sources.src,
    ...(sources.srcset ? { srcset: sources.srcset } : {}),
    ...(sources.sizes ? { sizes: sources.sizes } : {}),
    alt: '',
    // The product hero is the page's LCP candidate.
    priority: true,
  };
}

export async function loadProductDetail(
  db: D1Database,
  options: ProductDetailOptions,
): Promise<LoadedProductDetail> {
  let product = options.draftPreview ?? (options.slug ? await getProductBySlug(db, options.slug) : null);
  if (!product||(!product.active&&!options.draftPreview)) return { status: 'not_found' };

  const automaticLinks = options.catalogOnly && options.separateCatalog && !options.draftPreview;
  const indexableLocale = isIndexableStorefrontLocale(options.locale ?? 'en');
  // Independent once the product is known. Run together so an uncached render
  // pays one concurrent wait instead of a serial chain.
  const [categories, storedRelated, variants, extras, gallery, internalLinks, contextualTargets] = await Promise.all([
    visibleProductCategories(db, product.id),
    automaticLinks ? [] : getRelatedStored(product, RELATED_TARGET),
    listVariants(db, product.id),
    listExtras(db, product.id),
    listProductImages(db, product.id),
    automaticLinks ? loadProductInternalLinks(db, product.id, options.origin) : null,
    automaticLinks && indexableLocale && product.description
      ? loadContextualProductTargets(db, product, product.description, options.origin) : {},
  ]);

  const semantic = storedRelated ?? [];
  let related: Product[] = internalLinks ? internalLinks.products.filter(candidate => candidate.position <= RELATED_TARGET) : semantic;
  if (!automaticLinks && related.length < RELATED_TARGET) {
    const seen = new Set(related.map((p) => p.id));
    const byCategory = await relatedProducts(db, product.id, RELATED_TARGET + semantic.length);
    related = [...related, ...byCategory.filter((p) => !seen.has(p.id))].slice(0, RELATED_TARGET);
  }

  const primary = categories.find((category) => category.id === product!.catalog_category_id);
  const categoryAncestors = primary ? await ancestors(db, primary.id) : [];
  const lineage = automaticLinks && indexableLocale ? categoryAncestors.filter(indexableLinkCategory) : categoryAncestors;
  const [productText, categoryText] = await Promise.all([
    translations(db, options.locale, 'product', [product.public_id, ...related.map((p) => p.public_id)]),
    translations(db, options.locale, 'category', [...categories, ...lineage].map((c) => c.public_id)),
  ]);
  const year = product.release_year ?? releaseYearFromTitle(product.name);
  const categoryLink = (category: typeof categories[number]) => {
    const path = collectionPath(category.slug);
    return {
      text: categoryText.get(category.public_id ?? '')?.title || category.name,
      href: automaticLinks && indexableLocale ? new URL(path, options.origin).href : path,
    };
  };
  const linkedCategories = automaticLinks && indexableLocale ? categories.filter(indexableLinkCategory) : categories;
  const parentIds = new Set(linkedCategories.map(category => category.parent_id));
  const badgeCategory = primary && linkedCategories.includes(primary) ? primary
    : linkedCategories.find(category => !parentIds.has(category.id));
  product = localizedProduct(product, productText.get(product.public_id ?? ''));
  const displayBrand = options.catalogOnly ? displayFxfBrand : (text: string) => text;
  const hasVariants = variants.length > 0;
  const state = stockState(product.stock);
  // With variants the inventory unit is the variant, so availability comes from
  // them; otherwise from the product's own stock.
  const soldOut = !options.catalogOnly && (hasVariants ? variants.every((v) => v.stock <= 0) : state === 'out');

  const variantPrices = variants.map((v) => v.price_cents);
  const displayPriceCents = hasVariants ? Math.min(...variantPrices) : product.price_cents;
  const priceVaries = hasVariants && Math.min(...variantPrices) !== Math.max(...variantPrices);

  // A variant's linked image reaches the markup as the gallery anchor — a pimg_
  // public ID, never the row FK and never the storage key. The old image_key
  // fallback published R2 object names into DOM ids and data-image-id, which is
  // the same boundary violation as leaking a row ID: a public page should say
  // nothing about how the store names its objects.
  const galleryAnchor = (imageId: number | null): string => {
    const image = imageId == null ? undefined : gallery.find((g) => g.id === imageId);
    return image ? requirePublicId(image.public_id, image.id, 'product image') : '';
  };
  const firstInStockIndex = variants.findIndex((v) => v.stock > 0);

  const images: StorefrontGalleryImage[] = gallery.map((image, index) => {
    const approved = options.reviewedImages?.get(image.id);
    const hero = productImageSources(image.image_key, {
      baseUrl: options.imageBaseUrl,
      delivery: options.delivery,
      usage: 'detail',
      sizes: HERO_SIZES,
    });
    const thumbnail = productImageSources(image.image_key, {
      baseUrl: options.imageBaseUrl,
      delivery: options.delivery,
      usage: 'thumbnail',
      sizes: THUMBNAIL_SIZES,
    });
    return {
      anchor: requirePublicId(image.public_id, image.id, 'product image'),
      // The first frame is what a shopper sees before scrolling, so it is the
      // page's LCP candidate. Saying so on the model keeps the rendered
      // attributes and the fade decision from drifting apart.
      hero: {
        ...hero,
        ...(image.seo_alias && { src: imageAliasPath(image.seo_alias) }),
        alt: displayBrand((options.reviewedCopy ? approved?.alt_text : undefined) ?? image.alt ?? ''),
        title: options.locale === 'zh-CN' || !image.title ? undefined : displayBrand(image.title),
        caption: options.locale === 'zh-CN' || !image.caption ? undefined : displayBrand(image.caption),
        priority: index === 0,
      },
      thumbnail: { ...thumbnail, alt: '', priority: false },
    };
  });

  const offered = !options.catalogOnly && options.settings ? enabledMethods(options.settings) : [];
  const canCheckout = offered.length > 0;
  const cartEnabled = options.settings?.cartEnabled ?? true;
  const buyNowEnabled = options.settings?.buyNowEnabled ?? true;

  const inquiryProduct = { name: displayBrand(options.reviewedCopy?.name ?? product.name),
    url: new URL(options.canonicalPath ?? translatedPath(options.pathname, options.locale ?? 'en'), options.origin).href };
  const inquiryNumber = options.settings?.whatsappNumber;
  const inquiryHref = options.catalogOnly ? whatsappInquiryUrl(inquiryNumber, inquiryProduct, undefined, options.locale) : null;
  const email = options.catalogOnly ? readSiteCopy(options.settings?.siteContent, 'contact', 'en').contactEmail.trim() : '';
  const zh = options.locale === 'zh-CN';
  const emailHref = validContactEmail(email)
    ? 'mailto:' + encodeURIComponent(email).replace('%40', '@') +
      '?subject=' + encodeURIComponent((zh ? '商品询价：' : 'Quote request: ') + inquiryProduct.name.replace(/\s+/g, ' ').trim()) +
      '&body=' + encodeURIComponent(inquiryProduct.name + '\r\n' + inquiryProduct.url)
    : null;
  const details = readProductDetailSections(product.detail_sections);
  const detailCopy = options.reviewedCopy ?? (zh ? details.source : details.english);
  const markdownOptions = {
    displayText: options.catalogOnly ? displayFxfBrand : undefined,
    baseUrl: options.imageBaseUrl,
    resolveLink: options.catalogOnly ? (href: string) => managedWhatsAppHref(href, inquiryNumber ?? null) : undefined,
  };
  const quoteNote = detailCopy.quoteNote.replace(/^(\*\*[^*\n]+[:：]\*\*)(?=\S)/mu, '$1 ');
  const quoteNoteHtml = renderProductDetailText(quoteNote, markdownOptions)
    .replace(/^(<p><strong>[^<]*[:：]<\/strong>)(?=[^\s<])/u, '$1 ');
  const detailSections = [
    { en: 'Product specifications', zh: '产品规格', copy: options.catalogOnly && !zh
      // Legacy import defaults assigned a fan cut to every SKU. Keep only the material
      // in that exact stock line. The product's own version stays in its attributes.
      ? detailCopy.specifications.replace(/^( *(?:- \[x\]|✅) +)AAA-grade fan replica · Breathable polyester fabric(?= *\r?$)/gm, '$1Breathable polyester fabric')
      : detailCopy.specifications },
    { en: 'Shipping and payment', zh: '运输及付款', copy: detailCopy.shippingPayment },
  ].map(section => ({
    title: zh ? section.zh : section.en,
    html: renderTitledProductDetailText(section.copy, [section.en, section.zh], markdownOptions),
  })).filter(section => section.html.trim());
  const galleryByKey = new Map(gallery.map((image) => [image.image_key, image]));
  const imageKeys = [...new Set([...(product.image_key ? [product.image_key] : []), ...galleryByKey.keys()])];
  const imageUrls = imageKeys.map((key) => {
    const alias = galleryByKey.get(key)?.seo_alias;
    return new URL(alias ? imageAliasPath(alias) : productImageUrl(key, options.imageBaseUrl), options.origin).href;
  });
  const imagePath = imageUrls[0];
  const imageAlt = imageKeys[0] ? images.find((_, index) => gallery[index].image_key === imageKeys[0])?.hero.alt : undefined;
  const importedSeo = zh ? null : importedProductSeo(product);
  const visibleCopy = options.reviewedCopy ?? importedSeo;
  const descriptionSource = !options.reviewedCopy && hasRichProductFormat(product.description)
    ? product.description
    : [visibleCopy?.intro, visibleCopy?.description].filter(Boolean).join('\n\n') || product.description;
  const detailDescription = options.catalogOnly && options.separateCatalog && descriptionSource
    ? withoutWholesaleDescription(descriptionSource) : descriptionSource;
  const descriptionHtml = detailDescription ? renderProductMarkdown(detailDescription, {
    ...markdownOptions,
    ...contextualTargets,
    contextualLinks: internalLinks && indexableLocale
      ? contextualProductLinks(internalLinks, [...linkedCategories, ...lineage], options.origin) : undefined,
  }) : null;
  const visibleName = displayBrand(visibleCopy?.h1 || product.name);
  const manualTitle = zh ? undefined : product.seo_title?.trim();
  const manualDescription = zh ? undefined : product.meta_description?.trim();
  const title = manualTitle || options.reviewedCopy?.name || importedSeo?.title || product.name;
  const description = manualDescription || importedSeo?.metaDescription || defaultProductMeta(detailDescription);
  const wholesale = options.catalogOnly ? wholesaleTiers(product.price_cents, product.wholesale_prices) : null;
  const baseTier = wholesale?.[0];
  const wholesaleCurrency = product.currency.toUpperCase();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: visibleName,
    ...(options.sku && { sku: options.sku }),
    // Structured data wants prose, not Markdown syntax characters.
    ...(detailDescription && productMarkdownSource(detailDescription) ? { description: displayBrand(productMarkdownExcerpt(detailDescription, 5000)) } : {}),
    url: inquiryProduct.url,
    ...(imageUrls.length > 0 && { image: imageUrls }),
    ...(baseTier && isWholesalePrice(baseTier.price) && { offers: {
      '@type': 'Offer',
      price: toMajorUnits(baseTier.price, wholesaleCurrency).toFixed(currencyDecimals(wholesaleCurrency)),
      priceCurrency: wholesaleCurrency,
      eligibleQuantity: {
        '@type': 'QuantitativeValue',
        minValue: wholesaleBaseQuantity.min,
        maxValue: wholesaleBaseQuantity.max,
        unitText: 'piece',
      },
      description: `Unit price for orders of ${baseTier.range} pieces. Wholesale pricing is based on total order quantity.`,
    } }),
    ...(!options.catalogOnly && (!importedSeo || displayPriceCents > 0) && { offers: {
      '@type': 'Offer',
      // The SAME currency the page displays. These previously disagreed: the
      // header formatted in the store currency while JSON-LD and the live-price
      // script announced the product row's, so a legacy row advertised one
      // currency and rendered another, and picking a variant switched between
      // them mid-page.
      price: toMajorUnits(displayPriceCents, options.currency).toFixed(
        currencyDecimals(options.currency),
      ),
      priceCurrency: options.currency.toUpperCase(),
      availability: soldOut ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      url: inquiryProduct.url,
    } }),
  };

  return {
    status: 'ok',
    cacheTagIds: [product.public_id, ...related.map((candidate) => candidate.public_id)],
    backfillRelated:
      storedRelated === null ? () => storeRelatedIds(product.id, RELATED_TARGET) : null,
    seo: {
      ogTitle: manualTitle || importedSeo?.ogTitle,
      ogDescription: manualDescription || importedSeo?.ogDescription,
      title,
      description,
      imagePath,
      imageAlt,
      // Escape "<" so a product name can't break out of the <script> tag.
      jsonLd: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
    },
    model: {
      ...(options.locale === 'zh-CN' && { locale: options.locale }),
      id: requirePublicId(product.public_id, product.id, 'product'),
      name: visibleName,
      description: detailDescription ? productMarkdownSource(detailDescription) || null : null,
      descriptionHtml: descriptionHtml?.trim() ? descriptionHtml : null,
      formattedPrice: formatMoney(displayPriceCents, options.currency),
      priceCents: product.price_cents,
      currency: options.currency,
      priceVaries,
      ...(wholesale && {
        catalogBadges: { category: badgeCategory ? categoryLink(badgeCategory) : null, year },
        quoteNoteHtml: quoteNoteHtml.trim() || undefined,
        detailSections,
        wholesale: {
          currency: wholesaleCurrency,
          tiers: wholesale.map(({ range, price }) =>
            ({ range, price: price !== null ? formatMoney(price, product.currency) : null })),
        },
      }),
      soldOut,
      // Deliberately never shown for a product with variants: the product-level
      // count means nothing when the variant is the inventory unit.
      lowStock: !options.catalogOnly && !hasVariants && state === 'low',
      digitalDelivery: !options.catalogOnly && Boolean(product.file_key),
      categories: linkedCategories.map(categoryLink),
      categoryTrail: lineage.map(categoryLink),
      attributes: [product.team, product.product_type, product.sleeve_type, ...readProductTags(product.product_tags)]
        .filter((value): value is string => !!value),
      images,
      heroImage: images[gallery.findIndex(image => image.image_key === product.image_key)]?.hero ?? heroImage(product, options),
      related: related.map((candidate) => {
        const card = buildProductCard(localizedProduct(candidate, productText.get(candidate.public_id ?? '')), {
          baseUrl: options.imageBaseUrl,
          delivery: options.delivery,
          currency: options.currency,
          catalogOnly: options.catalogOnly,
          sizes: RELATED_CARD_SIZES,
        });
        if (automaticLinks) card.href = new URL(productDetailPath(candidate.slug), options.origin).href;
        return card;
      }),
      backHref: options.separateCatalog ? '/products' : catalogPath(options.settings?.homePage),
      error: options.searchParams.get('error'),
    },
    purchase: {
      ...(options.locale === 'zh-CN' && { locale: options.locale }),
      productId: requirePublicId(product.public_id, product.id, 'product'),
      cartAction: '/api/cart',
      expressAction: '/express',
      hasOptions: hasVariants || extras.length > 0,
      soldOut,
      showAddToCart: !options.catalogOnly && cartEnabled,
      // Buy now is express (it skips the cart), so it survives the cart being
      // switched off — but not the absence of any rail that can take money.
      showBuyNow: buyNowEnabled && canCheckout,
      ...(options.catalogOnly && {
        inquiry: {
          href: inquiryHref,
          ...(emailHref && { emailHref }),
          options: inquiryHref ? variants.flatMap((variant) => {
            const href = whatsappInquiryUrl(inquiryNumber, inquiryProduct, variant, options.locale);
            return href ? [{ label: variant.label, href }] : [];
          }) : [],
        },
      }),
      variantLabel: product.variant_label,
      variants: variants.map((variant, index) => ({
        id: requirePublicId(variant.public_id, variant.id, 'variant'),
        label: variant.label,
        formattedPrice: formatMoney(variant.price_cents, options.currency),
        priceCents: variant.price_cents,
        soldOut: variant.stock <= 0,
        defaultSelected: index === firstInStockIndex,
        imageAnchor: galleryAnchor(variant.image_id),
      })),
      extras: extras.map((extra) => ({
        id: requirePublicId(extra.public_id, extra.id, 'extra'),
        label: extra.label,
        formattedPriceDelta: formatMoney(extra.price_delta_cents, options.currency),
        priceDeltaCents: extra.price_delta_cents,
      })),
    },
  };
}
