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
  const money = (cents: number) => formatMoney(cents, product.currency);
  const items = wholesaleRanges.flatMap((label, index) => {
    const price = prices[index];
    if (!price || price <= 0) return [];
    const savings = product.price_cents > 0 ? product.price_cents - price : 0;
    if (chinese) return [`- ${label} 件：每件 ${money(price)}${savings > 0 ? `（较 1–9 件档每件省 ${money(savings)}）` : ''}`];
    return [`- ${label} pieces: ${money(price)} per piece${savings > 0 ? ` (save ${money(savings)} per piece vs. the 1–9 tier)` : ''}`];
  });
  const heading = chinese ? '批发定价' : 'Wholesale Pricing';
  const confirmed = [`## ${heading}`, '', ...(items.length ? items : [chinese ? '报价待确认。' : 'Pricing is pending confirmation.'])];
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
