type ProductTypeGroup = {
  label: string;
  zh: string;
  options: ReadonlyArray<{ id: string; label: string; zh: string; aliases?: readonly string[]; reserved?: boolean }>;
};

const productTypeGroups: readonly ProductTypeGroup[] = [
  {
    label: 'Football Jerseys', zh: '足球球衣',
    options: [
      { id: 'home-jersey', label: 'Home Jersey', zh: '主场球衣' },
      { id: 'away-jersey', label: 'Away Jersey', zh: '客场球衣' },
      { id: 'third-jersey', label: 'Third Jersey', zh: '第三球衣', reserved: true },
      { id: 'goalkeeper-jersey', label: 'Goalkeeper Jersey', zh: '守门员球衣' },
      { id: 'special-edition-jersey', label: 'Special Edition Jersey', zh: '特别版球衣',
        aliases: ['Special Edition Football Jersey', 'Dark Edition Jersey'] },
      { id: 'pre-match-jersey', label: 'Pre-Match Jersey', zh: '赛前球衣' },
      { id: 'anniversary-edition-jersey', label: 'Anniversary Edition Jersey', zh: '周年纪念版球衣',
        aliases: ['Anniversary Jersey'] },
      { id: 'world-cup-special-edition-jersey', label: 'World Cup Special Edition Jersey', zh: '世界杯特别版球衣' },
    ],
  },
  {
    label: 'Training Wear', zh: '训练服',
    options: [
      { id: 'training-shirt', label: 'Training Shirt', zh: '训练上衣', aliases: ['Training Jersey'] },
      { id: 'training-vest', label: 'Training Vest', zh: '训练背心' },
      { id: 'training-apparel', label: 'Training Apparel', zh: '其他训练服', reserved: true },
    ],
  },
  {
    label: 'Outerwear', zh: '外套',
    options: [
      { id: 'windbreaker', label: 'Windbreaker', zh: '防风衣' },
      { id: 'training-jacket', label: 'Training Jacket', zh: '训练夹克', reserved: true },
    ],
  },
  {
    label: 'Casual Apparel', zh: '休闲服饰',
    options: [
      { id: 't-shirt', label: 'T-Shirt', zh: 'T 恤' },
      { id: 'vest', label: 'Vest', zh: '背心' },
      { id: 'crop-top', label: 'Crop Top', zh: '露脐上衣' },
    ],
  },
];

const lookup = new Map(productTypeGroups.flatMap(group => group.options.flatMap(option =>
  [option.id, option.label, ...(option.aliases ?? [])].map(value => [value.toLowerCase(), option.id] as const),
)));
export const productTypeIds = productTypeGroups.flatMap(group => group.options.map(option => option.id));

// Reviewed catalog exceptions apply only while the original ambiguous type is stored.
// The stored value still feeds product details and recommendations.
const reviewedLegacyType = 'special edition football jersey';
const reviewedLegacyTypes: ReadonlyMap<string, string> = new Map([
  ['prod_b5trzqhsmc', 'away-jersey'],
  ['prod_ese6a7gq42', 'away-jersey'],
  ['prod_wvs904618z', 'goalkeeper-jersey'],
  ['prod_jf6t6hkwz6', 'pre-match-jersey'],
  ['prod_kb6cyj46nw', 'goalkeeper-jersey'],
  ['prod_5dtgrfrxm0', 'home-jersey'],
]);

export function productTypeId(value: string, publicId?: string | null): string | undefined {
  const normalized = value.trim().toLowerCase();
  return (normalized === reviewedLegacyType && publicId ? reviewedLegacyTypes.get(publicId) : undefined) ??
    lookup.get(normalized);
}

// Only the registry and reviewed IDs above are interpolated. Shopper filters stay bound.
const normalizedType = 'LOWER(TRIM(p.product_type))';
export const productTypeFacetExpression = `CASE ${
  Array.from(reviewedLegacyTypes, ([publicId, id]) =>
    `WHEN ${normalizedType} = '${reviewedLegacyType}' AND p.public_id = '${publicId}' THEN '${id}'`).join(' ')
} ${
  Array.from(lookup, ([value, id]) => `WHEN ${normalizedType} = '${value}' THEN '${id}'`).join(' ')
} ELSE TRIM(p.product_type) END`;

export function groupedProductTypes(available: ReadonlySet<string>, includeConfiguredTypes = false) {
  return productTypeGroups.flatMap(group => {
    const options = group.options.filter(option => available.has(option.id) || (includeConfiguredTypes && !option.reserved));
    return options.length ? [{ ...group, options }] : [];
  });
}
