import { describe, expect, it } from 'vitest';
import { syncWholesaleDescription, withoutWholesaleDescription } from './pricingCopy';

const pricing = { currency: 'USD', price_cents: 1400, wholesale_prices: '[1200,1000,900]' };

describe('AI product pricing copy', () => {
  it('replaces a duplicate price list with the lowest rate and its qualifying quantity', () => {
    const old = 'Original product intro.\n\n## Wholesale Pricing\n\n### Bulk Order Discounts\n\n- Save $1.50 or $3 for 100+ pieces.\n\n## Customization\n\nOriginal customization.\n\n**批发定价**\n\n旧报价\n\n## Shipping\n\nOriginal shipping.';
    const copy = syncWholesaleDescription(old, pricing);
    expect(copy).toContain('See the pricing table above');
    expect(copy).toContain('**Starting unit price:** US$9.00 / pc (200+ pcs).');
    expect(copy).not.toMatch(/\$12\.00|\$10\.00|\$1\.50|100\+ pieces|旧报价/);
    for (const sentence of ['Original product intro.', 'Original customization.', 'Original shipping.']) expect(copy).toContain(sentence);
    expect(syncWholesaleDescription(copy, pricing)).toBe(copy);
  });

  it('localizes the generated block and omits discounts when there is no base quote', () => {
    const copy = syncWholesaleDescription('## 批发价格\n\n旧报价\n\n## 定制\n\n定制说明',
      { ...pricing, price_cents: 0, wholesale_prices: '[1200,null,null]' }, true);
    expect(copy).toContain('**批发起价：** US$12.00 / 件（10–49 件档）。');
    expect(copy).toContain('定制说明');
    expect(copy).not.toMatch(/旧报价|每件省|50–199/);
  });

  it.each([
    '<table><tbody><tr><th>Order quantity</th><th>Unit price (USD)</th></tr><tr><td>10–49 pcs</td><td>$99</td></tr></tbody></table>',
    '| Order quantity | Unit price (USD) |\n| --- | ---: |\n| 10–49 pcs | $99 |',
  ])('keeps an inserted wholesale table in sync with product prices', table => {
    const description = 'Intro\n\n## Wholesale Pricing\n\n' + table + '\n\n## Size Guide\n\n| Size | Fit |\n| --- | --- |\n| M | Regular |';
    const copy = syncWholesaleDescription(description, { ...pricing, wholesale_prices: '[1200,null,900]' });
    expect(copy).toContain('| 1–9 pcs | US$14.00 / pc |');
    expect(copy).toContain('| 10–49 pcs | US$12.00 / pc |');
    expect(copy).toContain('| 50–199 pcs | On request |');
    expect(copy).toContain('| 200+ pcs | US$9.00 / pc |');
    expect(copy).not.toMatch(/\$99|Starting unit price/);
    expect(copy).toContain('| M | Regular |');
    expect(syncWholesaleDescription(copy, { ...pricing, wholesale_prices: '[1200,null,900]' })).toBe(copy);
  });

  it('removes legacy wholesale text from the rendered description while preserving other merchant details', () => {
    const description = 'Intro\n\n### Wholesale Pricing\n\n- Save US$4 for 100+ pieces.\n\n**Short-sleeve jersey · USD per piece**\n\n- 200+ pcs: $9.00\n\n### Customization\n\nName printing: US$1 per piece.';
    const output = withoutWholesaleDescription(description);
    expect(output).not.toMatch(/Wholesale Pricing|Save US|200\+ pcs/);
    expect(output).toContain('Intro');
    expect(output).toContain('Name printing: US$1 per piece.');
  });
});
