import { describe, expect, it } from 'vitest';
import { syncWholesaleDescription } from './pricingCopy';

const pricing = { currency: 'USD', price_cents: 1400, wholesale_prices: '[1200,1000,900]' };

describe('AI product pricing copy', () => {
  it('replaces older pricing with real ranges and exact savings while keeping the rest of the copy', () => {
    const old = 'Original product intro.\n\n## Wholesale Pricing\n\n### Bulk Order Discounts\n\n- Save $1.50 or $3 for 100+ pieces.\n\n## Customization\n\nOriginal customization.\n\n**批发定价**\n\n旧报价\n\n## Shipping\n\nOriginal shipping.';
    const copy = syncWholesaleDescription(old, pricing);
    expect(copy).toContain('10–49 pieces: $12.00 per piece (save $2.00');
    expect(copy).toContain('50–199 pieces: $10.00 per piece (save $4.00');
    expect(copy).toContain('200+ pieces: $9.00 per piece (save $5.00');
    expect(copy).not.toMatch(/\$1\.50|100\+ pieces|旧报价/);
    for (const sentence of ['Original product intro.', 'Original customization.', 'Original shipping.']) expect(copy).toContain(sentence);
    expect(syncWholesaleDescription(copy, pricing)).toBe(copy);
  });

  it('localizes the generated block and omits discounts when there is no base quote', () => {
    const copy = syncWholesaleDescription('## 批发价格\n\n旧报价\n\n## 定制\n\n定制说明',
      { ...pricing, price_cents: 0, wholesale_prices: '[1200,null,null]' }, true);
    expect(copy).toContain('10–49 件：每件 $12.00');
    expect(copy).toContain('定制说明');
    expect(copy).not.toMatch(/旧报价|每件省|50–199/);
  });
});
