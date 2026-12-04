import type { D1Database } from '@cloudflare/workers-types';
import { parseMediaLibraryId } from '../media/libraryId';

export const factoryGalleryAdminPath = '/admin/factory-gallery';
export const factoryGalleryContentPath = '/admin/site-content?section=factory';
export const galleryBackgrounds = { mint: '浅薄荷绿', white: '白色' } as const;
export const galleryLayouts = { grid: '桌面双列', single: '桌面单列' } as const;
export const galleryPlacements = { beforeStock: '订单生产之后', afterStock: '库存准备之后', afterAudience: '客户介绍之后' } as const;

type GalleryConfig = {
  enabled: boolean;
  background: keyof typeof galleryBackgrounds;
  layout: keyof typeof galleryLayouts;
  placement: keyof typeof galleryPlacements;
  title?: string;
  subtitle?: string;
  titleZh?: string;
  subtitleZh?: string;
};

export const galleryCopyLimits = { title: 120, subtitle: 600 } as const;

export function readFactoryGallery(raw?: string | null): GalleryConfig {
  let saved: Partial<GalleryConfig> = {};
  try { saved = JSON.parse(raw ?? '{}') ?? {}; } catch { /* Use defaults. */ }
  return {
    enabled: saved.enabled !== false,
    background: saved.background === 'white' ? 'white' : 'mint',
    layout: saved.layout === 'single' ? 'single' : 'grid',
    placement: saved.placement === 'beforeStock' || saved.placement === 'afterAudience' ? saved.placement : 'afterStock',
    title: typeof saved.title === 'string' && saved.title.trim() ? saved.title : undefined,
    subtitle: typeof saved.subtitle === 'string' && saved.subtitle.trim() ? saved.subtitle : undefined,
    titleZh: typeof saved.titleZh === 'string' && saved.titleZh.trim() ? saved.titleZh : undefined,
    subtitleZh: typeof saved.subtitleZh === 'string' && saved.subtitleZh.trim() ? saved.subtitleZh : undefined,
  };
}

export function galleryConfigFromForm(form: FormData): GalleryConfig | null {
  const title = field(form, 'title');
  const subtitle = field(form, 'subtitle');
  const titleZh = field(form, 'titleZh');
  const subtitleZh = field(form, 'subtitleZh');
  const background = field(form, 'background');
  const layout = field(form, 'layout');
  const placement = field(form, 'placement');
  if (!title || title.length > galleryCopyLimits.title || !subtitle || subtitle.length > galleryCopyLimits.subtitle ||
      titleZh.length > galleryCopyLimits.title || subtitleZh.length > galleryCopyLimits.subtitle ||
      !Object.hasOwn(galleryBackgrounds, background) || !Object.hasOwn(galleryLayouts, layout) ||
      !Object.hasOwn(galleryPlacements, placement)) return null;
  return { enabled: form.get('enabled') === '1', title, subtitle, titleZh, subtitleZh,
    background: background as GalleryConfig['background'], layout: layout as GalleryConfig['layout'],
    placement: placement as GalleryConfig['placement'] };
}

type GalleryItem = {
  id: number;
  imageKey: string | null;
  mediaId: string | null;
  imageName: string | null;
  title: string;
  body: string;
  alt: string;
  position: number;
  visible: 0 | 1;
};

export async function listFactoryGallery(db: D1Database, visibleOnly = false): Promise<GalleryItem[]> {
  const { results } = await db.prepare(`SELECT g.id, g.title_en AS title, g.body_en AS body, g.alt_en AS alt, g.position, g.visible,
      m.public_id AS mediaId, m.image_key AS imageKey, m.original_name AS imageName
    FROM factory_gallery_items g LEFT JOIN media m ON m.id=g.image_id
    ${visibleOnly ? 'WHERE g.visible=1' : ''} ORDER BY g.position, g.id`).all<GalleryItem>();
  return results;
}

export const galleryItemLimits = { title: 120, body: 600, alt: 250, position: 999999 } as const;

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

export function galleryItemId(value: FormDataEntryValue | null): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export async function saveFactoryGalleryItem(db: D1Database, form: FormData, id: number | null) {
  const title = field(form, 'title');
  const body = field(form, 'body');
  const alt = field(form, 'alt');
  const rank = field(form, 'position');
  const position = Number(rank);
  const visible = form.get('visible') === '1' ? 1 : 0;
  const mediaId = field(form, 'mediaId');
  if (!title || title.length > galleryItemLimits.title || body.length > galleryItemLimits.body ||
      alt.length > galleryItemLimits.alt || !/^\d{1,6}$/.test(rank) || (mediaId && !parseMediaLibraryId(mediaId))) {
    return { error: '请检查项目标题、说明、图片替代文字和排序。' } as const;
  }
  if (mediaId && !alt) return { error: '请填写所选图片的英文替代文字。' } as const;

  // Resolve the association inside the write so a concurrent media delete cannot
  // produce a dangling reference or silently clear the selection.
  const media = '(SELECT id FROM media WHERE public_id=?1)';
  const available = `(?1='' OR ${media} IS NOT NULL)`;
  const values = [mediaId, title, body, alt, position, visible] as const;
  const statement = id === null
    ? db.prepare(`INSERT INTO factory_gallery_items (image_id,title_en,body_en,alt_en,position,visible)
        SELECT ${media},?2,?3,?4,?5,?6 WHERE ${available} RETURNING id`).bind(...values)
    : db.prepare(`UPDATE factory_gallery_items SET image_id=${media},title_en=?2,body_en=?3,alt_en=?4,position=?5,visible=?6
        WHERE id=?7 AND ${available} RETURNING id`).bind(...values, id);
  const row = await statement.first<{ id: number }>();
  return row ?? { error: '项目或所选素材已不存在，请刷新后重试。' };
}
