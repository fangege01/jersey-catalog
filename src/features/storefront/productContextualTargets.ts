import type { D1Database } from '@cloudflare/workers-types';
import { productTypeId } from '../categories/productTypes';
import type { Product } from '../products/db';
import { productReferenceCue, type ContextualProductLink, type ProductComparison } from '../products/contextualLinks';
import { productDetailPath } from '../products/slug';
import { reviewedProductComparisons } from './productComparisons';

type Candidate = Pick<Product, 'name' | 'public_id' | 'release_year' | 'product_type' | 'slug'>;
const shortlistLimit = 128;

const key = (value: string) => value.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ') ?? '';

function garment(record: Candidate) {
  const raw = record.product_type ?? '';
  const type = productTypeId(raw, record.public_id) ?? key(raw);
  if (type.includes('training')) return type;
  if (/\b(?:jersey|football shirt)\b/u.test(type.replaceAll('-', ' '))) return 'football jersey';
  return type;
}

function identifyingPhrases(title: string, team: string, year: number) {
  const natural = title.replace(/\b(?:player version|fan version|replica)\b/giu, '')
    .replace(/\bfootball jersey\b/giu, 'jersey').replace(/\s+/gu, ' ').trim();
  return [...new Set([title.trim(), natural])].filter(phrase => {
    const normalized = key(phrase);
    return phrase.length <= 180 && (' ' + normalized + ' ').includes(' ' + team + ' ') &&
      normalized.split(' ').includes(String(year)) && normalized.split(' ').length >= 4;
  });
}

export async function loadContextualProductTargets(db: D1Database, source: Product, description: string, origin: string):
  Promise<{ productReferences?: ContextualProductLink[]; productComparison?: ProductComparison; blockedProductReferences?: string[] }> {
  if (!source.team?.trim() || !source.release_year) return {};
  const reviewed = source.public_id ? reviewedProductComparisons[source.public_id] : undefined;
  const editorial = reviewed && description.toLowerCase().includes(reviewed.when.toLowerCase()) ? reviewed : undefined;
  const scan = productReferenceCue.test(description);
  if (!scan && !editorial) return {};

  // For ordinary pages a reviewed comparison needs only one indexed public ID.
  // Free-text lookup is bounded and runs only where the source has a reference cue.
  const yearFilter = 'AND release_year BETWEEN ?2 - 2 AND ?2 + 2';
  const common = 'WHERE active = 1 AND public_id IS NOT NULL AND id <> ?3 AND lower(trim(team)) = ?1 ' + yearFilter;
  const columns = 'SELECT name, public_id, release_year, product_type, slug FROM products ';
  const team = source.team.trim().toLowerCase();
  const query = scan
    ? db.prepare(columns + common + ' ORDER BY public_id = ?4 DESC, abs(release_year - ?2), public_id LIMIT ?5')
      .bind(team, source.release_year, source.id, editorial?.target ?? '', shortlistLimit + 1)
    : db.prepare(columns + common + ' AND public_id = ?4').bind(team, source.release_year, source.id, editorial!.target);
  const { results } = await query.all<Candidate>();
  const candidates = results.filter(item => /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(item.slug));
  const target = editorial && candidates.find(item => item.public_id === editorial.target &&
    key(item.name).includes(key(editorial.titleIncludes)));
  const productComparison = target && editorial ? {
    href: new URL(productDetailPath(target.slug), origin).href,
    when: editorial.when, prefix: editorial.prefix, anchor: editorial.anchor, suffix: editorial.suffix,
  } : undefined;
  if (!scan || results.length > shortlistLimit) return { productComparison };

  const ownNames = identifyingPhrases(source.name, key(team), source.release_year);
  const sourcePhrases = new Set(ownNames.map(key));
  const named = candidates.map(item => ({ item, phrases: identifyingPhrases(item.name, key(team), item.release_year!) }));
  const ownership = new Map<string, Array<{ item: Candidate; full: boolean }>>();
  for (const { item, phrases } of named) for (const phrase of phrases) {
    const normalized = key(phrase);
    const owners = ownership.get(normalized) ?? [];
    owners.push({ item, full: phrase === item.name.trim() });
    ownership.set(normalized, owners);
  }
  const sourceKind = garment(source);
  const blocked = new Set(ownNames);
  const eligibleOwners = new Map<string, Candidate>();
  for (const [phrase, owners] of ownership) {
    const full = owners.filter(owner => owner.full);
    const preferred = new Set((full.length ? full : owners).map(owner => owner.item));
    const [item] = preferred;
    if (preferred.size === 1 && sourceKind && garment(item) === sourceKind && !sourcePhrases.has(phrase)) {
      eligibleOwners.set(phrase, item);
    }
  }
  const productReferences = named
    .sort((a, b) => Math.abs(a.item.release_year! - source.release_year!) - Math.abs(b.item.release_year! - source.release_year!) ||
      Number(b.item.product_type === source.product_type) - Number(a.item.product_type === source.product_type))
    .flatMap(({ item, phrases }) => {
      const unique = phrases.filter(phrase => {
        const owner = eligibleOwners.get(key(phrase));
        if (!owner) blocked.add(phrase);
        return owner === item;
      });
      return unique.length ? [{ href: new URL(productDetailPath(item.slug), origin).href,
        phrases: unique, titles: [item.name.trim()] }] : [];
    });
  return { productComparison, productReferences, blockedProductReferences: [...blocked] };
}
