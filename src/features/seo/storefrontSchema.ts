import { FXF_BRAND, FXF_FORMER_NAME } from '../site-content/brand';

export interface PublicContact {
  telephone?: string;
  email?: string;
}

const pageTypes = {
  '/about': 'AboutPage',
  '/factory': 'WebPage',
  '/pages/custom': 'WebPage',
  '/contact': 'ContactPage',
} as const;

type GraphNode = { '@type': string; '@id': string; [key: string]: unknown };

function graph(nodes: GraphNode[]) {
  return { '@context': 'https://schema.org', '@graph': nodes };
}

function entityIds(url: URL) {
  const home = new URL('/', url);
  return {
    home: home.href,
    organization: new URL('#organization', home).href,
    website: new URL('#website', home).href,
    contact: new URL('#wholesale-contact', home).href,
  };
}

export function informationSchema(url: URL, storeName: string, title?: string, contact?: PublicContact) {
  const ids = entityIds(url);
  const organizationRef = { '@id': ids.organization };
  const organization = {
    '@type': 'Organization', ...organizationRef, name: storeName, url: ids.home,
    ...(storeName === FXF_BRAND && {
      alternateName: FXF_FORMER_NAME,
      description: 'FXF supplies football jerseys for wholesale and offers teamwear customization through WhatsApp inquiries.',
    }),
  };
  if (url.pathname === '/') {
    return graph([organization, {
      '@type': 'WebSite', '@id': ids.website, url: ids.home, name: storeName, publisher: organizationRef,
    }]);
  }

  if (!Object.hasOwn(pageTypes, url.pathname)) return null;
  const nodes: GraphNode[] = [{
    '@type': pageTypes[url.pathname as keyof typeof pageTypes],
    '@id': new URL('#webpage', url).href,
    url: url.href,
    name: title || storeName,
    about: organizationRef,
    isPartOf: { '@id': ids.website },
  }];
  if (url.pathname === '/contact' && (contact?.email || contact?.telephone)) {
    nodes.push({ ...organization, contactPoint: { '@id': ids.contact } }, {
      '@type': 'ContactPoint', '@id': ids.contact,
      ...(contact.email && { email: contact.email }),
      ...(contact.telephone && { telephone: contact.telephone }),
    });
  }
  return graph(nodes);
}

export function collectionSchema(url: URL, name: string, itemList: { '@type': string; numberOfItems: number; itemListElement: object[] } | null) {
  const itemsId = new URL('#items', url).href;
  const nodes: GraphNode[] = [{
    '@type': 'CollectionPage',
    '@id': new URL('#webpage', url).href,
    url: url.href,
    name,
    isPartOf: { '@id': entityIds(url).website },
    ...(itemList && { mainEntity: { '@id': itemsId } }),
  }];
  if (itemList) nodes.push({ ...itemList, '@id': itemsId });
  return graph(nodes);
}

export function serializeJsonLd(schema: object) {
  // Keep JSON data inside its HTML script element while preserving JSON round-trips.
  return JSON.stringify(schema).replace(/[<>&\u2028\u2029]/gu, (character) =>
    '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0'));
}
