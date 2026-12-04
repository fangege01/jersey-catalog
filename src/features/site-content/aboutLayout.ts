export const aboutLayoutKey = 'about_layout';
export const aboutBlocks = {
  banner: '顶部品牌 Banner', company: '公司介绍', highlights: '企业实力',
  factory: '工厂与定制展示', partnership: '企业合作优势', audience: '客户类型', closing: '底部采购询价',
} as const;
export const aboutGroups = {
  blocks: Object.keys(aboutBlocks) as Array<keyof typeof aboutBlocks>,
  highlights: ['1', '2', '3', '4'], partnership: ['1', '2', '3', '4', '5', '6'], audience: ['1', '2', '3'],
} as const;
export const aboutIcons = {
  bag: '购物袋', people: '团队', store: '商店', sliders: '选项', shirt: '球衣',
  shield: '质量', globe: '全球', factory: '工厂', tags: '报价',
} as const;
export type AboutIcon = keyof typeof aboutIcons;
export const aboutFactoryIds = ['factory', 'documents', 'customize'] as const;
const linkNames = ['bannerLink', 'closingLink', 'productsLink'] as const;
export const aboutButtonOptions = {
  showBannerButton: { label: '顶部 Banner · 显示 WhatsApp 按钮', default: false },
  showClosingButton: { label: '底部询价 · 显示 WhatsApp 按钮', default: true },
  showProductsButton: { label: '底部询价 · 显示商品目录按钮', default: true },
} as const;
const buttonNames = Object.keys(aboutButtonOptions) as Array<keyof typeof aboutButtonOptions>;
export const aboutModuleControls = {
  banner: { buttons: ['showBannerButton'], links: ['bannerLink'] },
  closing: { buttons: ['showClosingButton', 'showProductsButton'], links: ['closingLink', 'productsLink'] },
} as const;
export const factoryDirections = ['auto', 'left', 'right'] as const;
const defaultIcons: AboutIcon[] = ['sliders', 'shirt', 'shield', 'globe', 'factory', 'tags'];
type Group = keyof typeof aboutGroups;
type AboutLayout = Record<Group, { id: string; enabled: boolean }[]> &
  Record<typeof linkNames[number], string> & Record<keyof typeof aboutButtonOptions, boolean> & {
    icons: AboutIcon[];
    directions: Partial<Record<typeof aboutFactoryIds[number], typeof factoryDirections[number]>>;
  };

function readRows(raw: unknown, ids: readonly string[]): AboutLayout[Group] {
  if (Array.isArray(raw) && raw.length === ids.length &&
    ids.every(id => raw.some(item => item?.id === id && typeof item.enabled === 'boolean'))) return raw;
  return ids.map(id => ({ id, enabled: true }));
}

export function aboutLink(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 350 || /[\\\s]/.test(value)) return null;
  if (!value || /^\/(?!\/)/.test(value)) return value;
  try {
    const target = new URL(value);
    return target.protocol === 'https:' && !target.username && !target.password ? target.href : null;
  } catch {
    return null;
  }
}

export function readAboutLayout(raw?: string | null): AboutLayout {
  let saved: Partial<AboutLayout> = {};
  try { saved = JSON.parse(raw ?? '{}') ?? {}; } catch { /* Use defaults. */ }
  return {
    blocks: readRows(saved.blocks, aboutGroups.blocks), highlights: readRows(saved.highlights, aboutGroups.highlights),
    partnership: readRows(saved.partnership, aboutGroups.partnership), audience: readRows(saved.audience, aboutGroups.audience),
    icons: defaultIcons.map((icon, i) => Object.hasOwn(aboutIcons, saved.icons?.[i] ?? '') ? saved.icons![i] : icon),
    directions: Object.fromEntries(aboutFactoryIds.map(id => [id, factoryDirections.find(value => value === saved.directions?.[id]) ?? 'auto'])),
    bannerLink: aboutLink(saved.bannerLink) ?? '', closingLink: aboutLink(saved.closingLink) ?? '', productsLink: aboutLink(saved.productsLink) ?? '',
    showBannerButton: typeof saved.showBannerButton === 'boolean' ? saved.showBannerButton : aboutButtonOptions.showBannerButton.default,
    showClosingButton: typeof saved.showClosingButton === 'boolean' ? saved.showClosingButton : aboutButtonOptions.showClosingButton.default,
    showProductsButton: typeof saved.showProductsButton === 'boolean' ? saved.showProductsButton : aboutButtonOptions.showProductsButton.default,
  };
}

export function aboutLayoutFromForm(form: FormData, current: AboutLayout): AboutLayout | null {
  const group = form.get('group');
  if (group === 'banner' || group === 'closing') {
    const controls = aboutModuleControls[group];
    const updated = { ...current };
    for (const name of controls.buttons) updated[name] = form.get(name) === '1';
    for (const name of controls.links) {
      const value = aboutLink(form.get(name));
      if (value === null) return null;
      updated[name] = value;
    }
    return updated;
  }
  if (group === 'buttons') {
    const updated = { ...current };
    for (const name of buttonNames) updated[name] = form.get(name) === '1';
    return updated;
  }
  if (group === 'links') {
    const updated = { ...current };
    for (const field of linkNames) {
      const value = aboutLink(form.get(field));
      if (value === null) return null;
      updated[field] = value;
    }
    return updated;
  }
  if (group === 'directions') {
    const directions = { ...current.directions };
    for (const slot of aboutFactoryIds) {
      const direction = factoryDirections.find(item => item === form.get('direction-' + slot));
      if (!direction) return null;
      directions[slot] = direction;
    }
    return { ...current, directions };
  }
  if (typeof group !== 'string' || !Object.hasOwn(aboutGroups, group)) return null;
  const key = group as Group;
  const entries = aboutGroups[key].map(id => ({
    id, enabled: form.get('enabled-' + id) === '1', rank: Number(form.get('order-' + id)),
  }));
  if (entries.some(item => !Number.isInteger(item.rank) || item.rank < 1 || item.rank > entries.length) ||
    new Set(entries.map(item => item.rank)).size !== entries.length) return null;
  const value = entries.sort((a, b) => a.rank - b.rank).map(({ id, enabled }) => ({ id, enabled }));
  if (key !== 'partnership') return { ...current, [key]: value };
  const icons: AboutIcon[] = [];
  for (const id of aboutGroups.partnership) {
    const icon = Object.keys(aboutIcons).find(item => item === form.get('icon-' + id)) as AboutIcon | undefined;
    if (!icon) return null;
    icons.push(icon);
  }
  return { ...current, partnership: value, icons };
}
