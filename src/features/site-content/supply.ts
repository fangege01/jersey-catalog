export const supplyLayoutKey = 'supply_layout';
export const stockPreparationKey = 'stock_preparation';
export const stockCapabilities = [
  { title: 'stockStyleTitle', text: 'stockStyleText', icon: 'M21 4h-7M10 4H3m18 8h-9m-4 0H3m18 8h-5m-4 0H3M14 2v4m-6 4v4m8 4v4' },
  { title: 'stockCheckingTitle', text: 'stockCheckingText', icon: 'M9 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3M9 14l2 2 4-4M9 3h6v4H9z' },
  { title: 'stockAvailabilityTitle', text: 'stockAvailabilityText', icon: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 12l3 3 5-6' },
] as const;
export const stockPreparationCopyFields = ['stockEyebrow', 'point1Title', 'point1Text', 'stockImageAlt'] as const;
export const stockPreparationFields = [...stockPreparationCopyFields, ...stockCapabilities.flatMap(({ title, text }) => [title, text])] as const;

type StockPreparation = { enabled: boolean };

export function readStockPreparation(raw?: string | null): StockPreparation {
  let stored: Partial<StockPreparation> = {};
  try { stored = JSON.parse(raw ?? '{}') ?? {}; } catch { /* Use defaults. */ }
  return { enabled: stored.enabled !== false };
}

export function stockPreparationFromForm(form: FormData): StockPreparation | null {
  const enabled = form.get('stockEnabled');
  return enabled === '1' || enabled === '0' ? { enabled: enabled === '1' } : null;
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
