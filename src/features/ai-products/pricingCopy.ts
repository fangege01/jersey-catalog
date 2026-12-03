import { formatMoney } from '../../money';
import type { Product } from '../products/db';
import { productMarkdownSource, richProductValue } from '../products/richFormat';
import { readWholesalePrices, wholesaleRanges } from '../products/wholesale';

const priceHeading = /^(?:#{2,6}[ \t]+|\*\*|__)?(?:wholesale pric(?:ing|es?)|批发[ \t]*(?:定价|价格|报价))[ \t]*[:：]?(?:\*\*|__|[ \t]+#+)?[ \t]*[:：]?[ \t]*$/iu;
const otherHeading = /^(?:#{1,6}[ \t]+\S|\*\*[^*\n]+\*\*\s*[:：]?\s*$|__[^_\n]+__\s*[:：]?\s*$)/u;
const priceSubheading = /^(?:#{2,6}[ \t]+|\*\*|__)?(?:bulk(?: order)? discounts?|volume discounts?|minimum order (?:quantity|tiers?)|base pric(?:ing|es?)|批量(?:采购|订单)?折扣|起订量|基础价格|最小订量(?:梯级)?)[ \t]*[:：]?(?:\*\*|__)?[ \t]*[:：]?[ \t]*$/iu;
const htmlTable = /^\s*<table(?=[\s>])/iu;
const markdownTableSeparator = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/u;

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
  let priceSection = -1;
  let showTable = false;
  let skipping = false;
  for (const [index, line] of lines.entries()) {
    if (priceHeading.test(line.trimEnd())) {
      if (priceSection < 0) priceSection = output.length;
      skipping = true;
      continue;
    }
    if (skipping && otherHeading.test(line) && !priceSubheading.test(line)) skipping = false;
    if (skipping && (htmlTable.test(line) || (line.includes('|') && markdownTableSeparator.test(lines[index + 1] ?? '')))) {
      showTable = true;
    }
    if (!skipping) output.push(line);
  }
  if (showTable) {
    const quantity = chinese ? '订购数量' : 'Order quantity';
    const unitPrice = chinese ? '每件参考价' : 'Unit price';
    const rows = wholesaleRanges.map((range, index) => {
      const price = prices[index];
      const amount = price && price > 0 ? formatMoney(price, product.currency) : chinese ? '询价' : 'On request';
      return `| ${range} ${chinese ? '件' : 'pcs'} | ${amount} |`;
    });
    confirmed.splice(2, confirmed.length - 2, `| ${quantity} | ${unitPrice} (${product.currency.toUpperCase()}) |`, '| --- | --- |', ...rows);
  }
  if (priceSection >= 0) output.splice(priceSection, 0, ...confirmed, '');
  else output.push('', '', ...confirmed);
  return richProductValue(output.join('\n'));
}
