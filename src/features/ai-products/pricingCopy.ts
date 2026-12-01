import { formatMoney } from '../../money';
import type { Product } from '../products/db';
import { productMarkdownSource, richProductValue } from '../products/richFormat';
import { readWholesalePrices, wholesaleRanges } from '../products/wholesale';

const priceHeading = /^(?:#{2,6}[ \t]+|\*\*|__)?(?:wholesale pric(?:ing|es?)|批发[ \t]*(?:定价|价格|报价))[ \t]*[:：]?(?:\*\*|__|[ \t]+#+)?[ \t]*[:：]?[ \t]*$/iu;
const otherHeading = /^(?:#{1,6}[ \t]+\S|\*\*[^*\n]+\*\*\s*[:：]?\s*$|__[^_\n]+__\s*[:：]?\s*$)/u;
const priceSubheading = /^(?:#{2,6}[ \t]+|\*\*|__)?(?:bulk(?: order)? discounts?|volume discounts?|minimum order (?:quantity|tiers?)|base pric(?:ing|es?)|批量(?:采购|订单)?折扣|起订量|基础价格|最小订量(?:梯级)?)[ \t]*[:：]?(?:\*\*|__)?[ \t]*[:：]?[ \t]*$/iu;

export function syncWholesaleDescription(description: string | null,
  product: Pick<Product, 'price_cents' | 'wholesale_prices' | 'currency'>, chinese = false) {
  const prices = [product.price_cents, ...readWholesalePrices(product.wholesale_prices)];
  const heading = chinese ? '批发定价' : 'Wholesale Pricing';
  const confirmed = [`## ${heading}`, ''];
  if (!prices.some(price => price && price > 0)) {
    confirmed.push(chinese ? '报价待确认。' : 'Pricing is pending confirmation.');
  } else {
    const money = (price: number) => product.currency.toUpperCase() === 'USD'
      ? `US$${(price / 100).toFixed(price % 100 ? 2 : 0)}` : formatMoney(price, product.currency);
    confirmed.push(chinese ? '批发单价按采购数量计算。' : 'Our tiered wholesale pricing offers better value for larger orders:', '');
    prices.forEach((price, index) => {
      if (!price || price < 0) return;
      const saving = prices[0] ? prices[0] - price : 0;
      const range = wholesaleRanges[index];
      confirmed.push(chinese ? `- ${range} 件：每件 ${money(price)}${saving > 0 ? `（每件省 ${money(saving)}）` : ''}`
        : `- ${range} pieces: ${money(price)} per piece${saving > 0 ? ` (Save ${money(saving)} per piece)` : ''}`);
    });
  }
  const lines = productMarkdownSource(description ?? '').replace(/\r\n?/gu, '\n').split('\n');
  const output: string[] = [];
  let inserted = false;
  let skipping = false;
  for (const line of lines) {
    if (priceHeading.test(line.trimEnd())) {
      if (!inserted) output.push(...confirmed, '');
      inserted = true;
      skipping = true;
      continue;
    }
    if (skipping && otherHeading.test(line) && !priceSubheading.test(line)) skipping = false;
    if (!skipping) output.push(line);
  }
  if (!inserted) output.push('', '', ...confirmed);
  return richProductValue(output.join('\n'));
}
