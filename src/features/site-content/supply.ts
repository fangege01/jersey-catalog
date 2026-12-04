import { aboutLink } from './aboutLayout';

export const supplyLayoutKey = 'supply_layout';
export const stockPreparationKey = 'stock_preparation';
export const stockPreparationFields = ['stockEyebrow', 'point1Title', 'point1Text', 'stockButton', 'stockImageAlt'] as const;

type StockPreparation = { enabled: boolean; linkType: 'whatsapp' | 'custom'; url: string };

export function readStockPreparation(raw?: string | null): StockPreparation {
  let stored: Partial<StockPreparation> = {};
  try { stored = JSON.parse(raw ?? '{}') ?? {}; } catch { /* Use defaults. */ }
  const url = aboutLink(stored.url) ?? '';
  return { enabled: stored.enabled !== false, linkType: stored.linkType === 'custom' && url ? 'custom' : 'whatsapp', url };
}

export function stockPreparationFromForm(form: FormData): StockPreparation | null {
  const enabled = form.get('stockEnabled');
  const linkType = form.get('stockLinkType');
  const input = form.get('stockUrl');
  const url = aboutLink(typeof input === 'string' ? input.trim() : '');
  if ((enabled !== '1' && enabled !== '0') || (linkType !== 'whatsapp' && linkType !== 'custom') ||
      url === null || (linkType === 'custom' && !url)) return null;
  return { enabled: enabled === '1', linkType, url };
}
export const orderProductionSteps = [
  { id: 'production', title: 'productionTitle', text: 'productionText' },
  { id: 'printing', title: 'productionCustomizationTitle', text: 'productionCustomizationText' },
  { id: 'quality', title: 'productionQualityTitle', text: 'productionQualityText' },
  { id: 'packing', title: 'productionShippingTitle', text: 'productionShippingText' },
] as const;
export const orderProductionFields = [
  'orderProductionTitle', 'orderProductionIntro', ...orderProductionSteps.flatMap(({ title, text }) => [title, text]),
] as const;

export const supplyServices = [
  { id: 'overview', title: 'panelTitle', text: 'body' },
  { id: 'printing', title: 'customizationTitle', text: 'customizationText' },
  { id: 'quality', title: 'point2Title', text: 'point2Text' },
  { id: 'packing', title: 'point3Title', text: 'point3Text' },
] as const;

export const supplyGallery = [
  { slot: 'factoryWarehouse', alt: 'warehouseAlt', fallback: '/teal/supply-packing.webp', label: '备货与包装图' },
  { slot: 'factoryGallery2', alt: 'factoryGallery2Alt', fallback: undefined, label: '工厂与生产环境图' },
  { slot: 'factoryGallery3', alt: 'factoryGallery3Alt', fallback: undefined, label: '球衣细节或质量检查图' },
] as const;

type ServiceId = (typeof supplyServices)[number]['id'];
type GallerySlot = (typeof supplyGallery)[number]['slot'];
type SupplyLayout = {
  services: Array<{ id: ServiceId; enabled: boolean }>;
  gallery: GallerySlot[];
};

const serviceIds = supplyServices.map(item => item.id);
const gallerySlots = supplyGallery.map(item => item.slot);

export function readSupplyLayout(raw?: string | null): SupplyLayout {
  const defaults: SupplyLayout = {
    services: serviceIds.map(id => ({ id, enabled: true })),
    gallery: gallerySlots,
  };
  try {
    const stored = JSON.parse(raw ?? '{}') as Partial<SupplyLayout> | null;
    if (Array.isArray(stored?.services) && stored.services.length === serviceIds.length &&
        serviceIds.every(id => stored.services?.some(item => item?.id === id && typeof item.enabled === 'boolean'))) {
      defaults.services = stored.services;
    }
    if (Array.isArray(stored?.gallery) && stored.gallery.length === gallerySlots.length &&
        gallerySlots.every(slot => stored.gallery?.includes(slot))) {
      defaults.gallery = stored.gallery;
    }
  } catch {
    // Existing stores use the default order until an administrator saves it.
  }
  return defaults;
}

function ordered<T extends string>(form: FormData, ids: readonly T[], prefix: string): T[] | null {
  const entries = ids.map(id => {
    const value = form.get(prefix + id);
    return { id, position: typeof value === 'string' && /^[1-4]$/.test(value) ? Number(value) : 0 };
  });
  if (entries.some(item => item.position < 1 || item.position > ids.length) ||
      new Set(entries.map(item => item.position)).size !== ids.length) return null;
  return entries.sort((a, b) => a.position - b.position).map(item => item.id);
}

export function supplyLayoutFromForm(form: FormData): SupplyLayout | null {
  const services = ordered(form, serviceIds, 'service-order-');
  const gallery = ordered(form, gallerySlots, 'gallery-order-');
  if (!services || !gallery) return null;
  return { services: services.map(id => ({ id, enabled: form.get('service-enabled-' + id) === '1' })), gallery };
}
