import { describe, expect, it } from 'vitest';
import { readSourcePrices, readVisibleSourcePrices, sourcePriceDefaults } from './sourcePricing';

describe('AI draft price defaults', () => {
  it('normalizes three starting prices and leaves the unquoted tier blank', () => {
    const prices = readVisibleSourcePrices([
      'Wholesale price (USD) / piece',
      '1–9 pcs $15+',
      '10–49 pcs $20+',
      '50–199 pcs · save $1 $25+',
      '200+ pcs · save $2',
    ]);
    expect(sourcePriceDefaults(prices, 'USD')).toEqual([15, 20, 25, undefined]);
  });

  it('skips ambiguous tiers and source prices in another currency', () => {
    const prices = readSourcePrices({ priceCurrency: 'USD', priceSpecification: [
      { price: '15+', eligibleQuantity: { minValue: 1, maxValue: 9 } },
      { price: '16+', eligibleQuantity: { minValue: 1, maxValue: 9 } },
      { price: '20+', priceCurrency: 'CAD', eligibleQuantity: { minValue: 10, maxValue: 49 } },
      { price: '25+', eligibleQuantity: { minValue: 50 } },
      { price: '9.50+', eligibleQuantity: { minValue: 200 } },
    ] });
    expect(sourcePriceDefaults(prices, 'usd')).toEqual([undefined, undefined, undefined, 9.5]);
  });

  it('requires wholesale pricing context and a clear currency', () => {
    expect(readVisibleSourcePrices(['Customization (USD)', '1–9 pcs $14+'])).toEqual([]);
    expect(readVisibleSourcePrices(['Wholesale price (CAD)', '1–9 pcs $14+'])).toEqual([]);
  });
});
