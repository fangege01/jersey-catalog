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
  const minimum = prices.reduce<number | null>((best, price, index) =>
    price && price > 0 && (best === null || price < prices[best]!) ? index : best, null);
  const confirmed = [`## ${heading}`, ''];
  if (minimum === null) {
    confirmed.push(chinese ? '报价待确认。' : 'Pricing is pending confirmation.');
  } else {
    const amount = formatMoney(prices[minimum]!, product.currency);
    const range = wholesaleRanges[minimum];
    confirmed.push(chinese ? '批发单价按采购数量计算，具体报价请见上方价目表。' : 'Wholesale rates vary by order quantity. See the pricing table above for the full breakdown.', '',
      chinese ? `- **批发起价**为每件 ${amount}（${range} 件档）。`
        : `- **Starting unit price:** ${amount} per piece for orders of ${range} pieces.`);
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
