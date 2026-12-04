import type { D1Database } from '@cloudflare/workers-types';
import { parseMediaLibraryId } from '../media/libraryId.ts';

import { factoryAudienceKey } from './factoryAudienceMediaSql.ts';

export { factoryAudienceKey };
export const factoryAudienceAdmin = '/admin/site-content?section=factory';
export const factoryAudienceActions = ['audience-settings', 'audience-create', 'audience-update', 'audience-delete'] as const;
export const audienceLimits = { type: 80, title: 120, subtitle: 300, description: 600, alt: 250, position: 999999 } as const;

export const audienceSeed = [
  { id: 'wholesale-distributors', type: '球衣批发商', title: 'Wholesale Distributors', description: 'Football jersey sourcing for wholesalers and distributors looking to expand their product ranges and serve regional markets.', alt: 'A wholesale buyer and supplier discussing football jerseys in a showroom' },
  { id: 'football-clubs-teams', type: '足球俱乐部与球队', title: 'Football Clubs & Teams', description: 'Football jersey solutions for clubs and teams, with flexible sizing, player names, numbers and customization options.', alt: 'A football team posing together in matching jerseys on a pitch' },
  { id: 'retailers-online-stores', type: '零售商与线上商店', title: 'Retailers & Online Stores', description: 'Football jersey sourcing for retail shops and online sellers looking to grow their collections and reach more customers.', alt: 'A sports shopkeeper arranging football jerseys on a retail display rack' },
  { id: 'group-bulk-buyers', type: '团购与批量采购客户', title: 'Group & Event Buyers', description: 'Flexible jersey ordering for fan communities, sporting events, organized groups and promotional projects.', alt: 'A volunteer handing a jersey to a participant at a community football event' },
] as const;
const legacyCopy: Record<string, { title?: string; description: string; alt: string }> = {
  'wholesale-distributors': {
    description: 'Bulk jersey supply solutions for wholesalers and distributors looking for flexible quantities and consistent product selection.',
    alt: 'Football jerseys and cartons arranged for wholesale distribution',
  },
  'football-clubs-teams': {
    description: 'Jersey supply for football clubs, local teams and organized groups with flexible sizing and customization options.',
    alt: 'Football teammates in matching jerseys at a training field',
  },
  'retailers-online-stores': {
    description: 'Product sourcing solutions for retailers and online sellers looking to expand their football jersey collections.',
    alt: 'Football jerseys displayed on a rack in an apparel shop',
  },
  'group-bulk-buyers': {
    title: 'Group & Bulk Buyers',
    description: 'Flexible ordering options for group purchases, fan communities, events and bulk buying projects.',
    alt: 'Matching football jerseys arranged in stacks for a group order',
  },
};
const audienceCopyVersion = 1;

export const audienceDefaults = {
  enabled: true,
  title: 'Who We Supply',
  subtitle: 'Flexible Jersey Supply Solutions for Different Business Needs',
  cards: audienceSeed.map((card, index) => ({ ...card, enabled: true, position: (index + 1) * 10 })),
};
export type AudienceCard = {
  id: string;
  type: string;
  title: string;
  description: string;
  mediaId?: string | null;
  alt: string;
  enabled: boolean;
  position: number;
};
export type FactoryAudience = { enabled: boolean; title: string; subtitle: string; cards: AudienceCard[] };

function text(value: unknown, limit: number): string | null {
  return typeof value === 'string' && value.trim().length <= limit ? value.trim() : null;
}

function readCard(value: unknown): AudienceCard | null {
  if (!value || typeof value !== 'object') return null;
  const { id, type, title, description, mediaId, alt, enabled, position } = value as Partial<AudienceCard>;
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/.test(id) ||
      typeof enabled !== 'boolean' || typeof position !== 'number' || !Number.isInteger(position) ||
      position < 0 || position > audienceLimits.position) return null;
  const values = {
    type: text(type, audienceLimits.type),
    title: text(title, audienceLimits.title),
    description: text(description, audienceLimits.description),
    alt: text(alt, audienceLimits.alt),
  };
  if (!values.type || !values.title || !values.description || values.alt === null ||
      (mediaId !== undefined && mediaId !== null && !parseMediaLibraryId(mediaId)) ||
      (mediaId !== null && !values.alt && (mediaId || audienceSeed.some(card => card.id === id)))) return null;
  return {id, type: values.type, title: values.title, description: values.description, alt: values.alt, enabled, position, mediaId};
}

function refreshLegacyCopy(card: AudienceCard): AudienceCard {
  const seed = audienceSeed.find(item => item.id === card.id);
  if (!seed) return card;
  const prior = legacyCopy[seed.id];
  return {
    ...card,
    title: card.title === prior.title ? seed.title : card.title,
    description: card.description === prior.description ? seed.description : card.description,
    alt: card.mediaId === undefined && card.alt === prior.alt ? seed.alt : card.alt,
  };
}

export function readFactoryAudience(raw?: string | null): FactoryAudience {
  let value: Partial<FactoryAudience> & { copyVersion?: number } = {};
  try { value = JSON.parse(raw ?? '{}') ?? {}; } catch { /* Use defaults. */ }
  const cards = Array.isArray(value.cards) ? value.cards.map(readCard).filter(card => card !== null) : [];
  const validCards = Array.isArray(value.cards) && cards.length === value.cards.length &&
    new Set(cards.map(card => card.id)).size === cards.length;
  const sorted = cards.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  return {
    enabled: value.enabled !== false,
    title: text(value.title, audienceLimits.title) || audienceDefaults.title,
    subtitle: text(value.subtitle, audienceLimits.subtitle) || audienceDefaults.subtitle,
    cards: validCards
      ? (value.copyVersion ?? 0) < audienceCopyVersion ? sorted.map(refreshLegacyCopy) : sorted
      : audienceDefaults.cards,
  };
}

export type AudienceMedia = { public_id: string; image_key: string; original_name: string };

export async function factoryAudienceMedia(db: D1Database, cards: AudienceCard[]): Promise<Map<string, AudienceMedia>> {
  const ids = [...new Set(cards.flatMap(card => card.mediaId ? [card.mediaId] : []))];
  if (!ids.length) return new Map();
  const { results } = await db.prepare(`SELECT public_id,image_key,original_name FROM media
    WHERE public_id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify(ids)).all<AudienceMedia>();
  return new Map(results.map(image => [image.public_id, image]));
}

export async function saveFactoryAudience(db: D1Database, raw: string | null, action: string, form: FormData):
  Promise<{ error: string } | { anchor: string; search: string }> {
  const current = readFactoryAudience(raw);
  const id = form.get('cardId');
  const existing = current.cards.find(card => card.id === id);
  let anchor = '#factory-audience';
  let search = '';
  let mediaId: string | null = null;
  // Mark the first regular save so a later intentional edit can reuse old wording.
  const next = { ...current, copyVersion: audienceCopyVersion };
  if (action === 'audience-settings') {
    const title = text(form.get('title'), audienceLimits.title);
    const subtitle = text(form.get('subtitle'), audienceLimits.subtitle);
    if (!title || !subtitle) return { error: '请填写有效的英文标题和副标题。' };
    Object.assign(next, { title, subtitle, enabled: form.get('enabled') === '1' });
  } else if (action === 'audience-delete') {
    if (!existing) return { error: '客户卡片已不存在，请刷新重试。' };
    next.cards = current.cards.filter(card => card.id !== existing.id);
  } else {
    const cardId = existing?.id ?? crypto.randomUUID();
    if ((action === 'audience-update' && !existing) || (action === 'audience-create' && current.cards.some(card => card.id === cardId))) {
      return { error: '客户卡片已变动，请刷新重试。' };
    }
    const rank = form.get('position');
    const image = form.get('mediaId');
    const keepDefault = image === ':default' && existing?.mediaId === undefined && audienceSeed.some(card => card.id === existing?.id);
    mediaId = parseMediaLibraryId(image);
    if (image !== '' && !keepDefault && !mediaId) return { error: '请选择有效的媒体库图片。' };
    if ((keepDefault || mediaId) && !text(form.get('alt'), audienceLimits.alt)) return { error: '请填写图片的英文 ALT。' };
    const card = readCard({
      id: cardId, type: form.get('type'), title: form.get('title'), description: form.get('description'),
      alt: form.get('alt') ?? '', mediaId: keepDefault ? undefined : mediaId, enabled: form.get('visible') === '1',
      position: typeof rank === 'string' && /^\d{1,6}$/.test(rank) ? Number(rank) : NaN,
    });
    if (!card) return { error: '请检查客户类型、英文文案和排序。' };
    next.cards = [...current.cards.filter(item => item.id !== card.id), card];
    anchor = '#factory-audience-editor';
    search = '&audience-edit=' + card.id;
  }

  // Match the settings snapshot and verify the selected media in the same write.
  const write = await db.prepare(`INSERT INTO settings (key,value)
    SELECT ?1,?2 WHERE (?3 IS NULL OR EXISTS (SELECT 1 FROM settings WHERE key=?1 AND value=?3))
      AND (?4 IS NULL OR EXISTS (SELECT 1 FROM media WHERE public_id=?4))
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=datetime('now') WHERE settings.value IS ?3`)
    .bind(factoryAudienceKey,JSON.stringify(next),raw,mediaId).run();
  if (write.meta.changes !== 1) return { error: '客户卡片设置或所选图片已变动，请刷新后重试。' };
  return { anchor, search };
}
