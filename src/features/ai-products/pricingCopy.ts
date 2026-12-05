import type { Product } from '../products/db';
import { hasRichProductFormat, productMarkdownSource, richProductValue } from '../products/richFormat';
import { formatWholesaleAmount, lowestWholesaleTier, wholesaleTiers } from '../products/wholesale';

const priceHeading = /^(?:#{2,6}[ \t]+|\*\*|__)?(?:wholesale pric(?:ing|es?)|批发[ \t]*(?:定价|价格|报价))[ \t]*[:：]?(?:\*\*|__|[ \t]+#+)?[ \t]*[:：]?[ \t]*$/iu;
const otherHeading = /^(?:#{1,6}[ \t]+\S|\*\*[^*\n]+\*\*\s*[:：]?\s*$|__[^_\n]+__\s*[:：]?\s*$)/u;
const priceSubheading = /^(?:#{2,6}[ \t]+|\*\*|__)?(?:bulk(?: order)? discounts?|volume discounts?|minimum order (?:quantity|tiers?)|base pric(?:ing|es?)|批量(?:采购|订单)?折扣|起订量|基础价格|最小订量(?:梯级)?)[ \t]*[:：]?(?:\*\*|__)?[ \t]*[:：]?[ \t]*$/iu;
const legacyUnitSubheading = /^(?:\*\*|__)[^\n]+[·:][ \t]*USD per piece(?:\*\*|__)$/iu;
const htmlTable = /^\s*<table(?=[\s>])/iu;
const markdownTableSeparator = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/u;

function splitWholesaleDescription(description: string) {
  const lines = productMarkdownSource(description).replace(/\r\n?/gu, '\n').split('\n');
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
    if (skipping && otherHeading.test(line) && !priceSubheading.test(line) && !legacyUnitSubheading.test(line.trim())) skipping = false;
    if (skipping && (htmlTable.test(line) || (line.includes('|') && markdownTableSeparator.test(lines[index + 1] ?? '')))) {
      showTable = true;
    }
    if (!skipping) output.push(line);
  }
  return { output, priceSection, showTable };
}

/** The catalog renders the live quote table from the product's structured rates. */
export function withoutWholesaleDescription(description: string) {
  const { output, priceSection } = splitWholesaleDescription(description);
  if (priceSection < 0) return description;
  const markdown = output.join('\n').trim();
  return hasRichProductFormat(description) && markdown ? richProductValue(markdown) : markdown;
}

export function syncWholesaleDescription(description: string | null,
  product: Pick<Product, 'price_cents' | 'wholesale_prices' | 'currency'>, chinese = false) {
  const tiers = wholesaleTiers(product.price_cents, product.wholesale_prices);
  const minimum = lowestWholesaleTier(tiers);
  const heading = chinese ? '批发定价' : 'Wholesale Pricing';
  const confirmed = [`## ${heading}`, ''];
  const unit = chinese ? '件' : 'pc';
  const unitPrice = (price: number) => `${formatWholesaleAmount(price, product.currency)} / ${unit}`;
  if (!minimum) {
    confirmed.push(chinese ? '报价待确认。' : 'Pricing is pending confirmation.');
  } else {
    const amount = unitPrice(minimum.price);
    confirmed.push(chinese ? '批发价格按订单总采购数量计算。完整报价请见上方价目表。' : 'Wholesale pricing is based on total order quantity. See the pricing table above for the full breakdown.', '',
      chinese ? `- **批发起价：** ${amount}（${minimum.range} 件档）。`
        : `- **Starting unit price:** ${amount} (${minimum.range} pcs).`);
  }
  const { output, priceSection, showTable } = splitWholesaleDescription(description ?? '');
  if (showTable) {
    const quantity = chinese ? '订购数量' : 'Order quantity';
    const priceHeading = chinese ? '每件参考价' : 'Unit price';
    const rows = tiers.map(({ range, price }) => {
      const amount = price !== null ? unitPrice(price) : chinese ? '询价' : 'On request';
      return `| ${range} ${chinese ? '件' : 'pcs'} | ${amount} |`;
    });
    confirmed.splice(2, confirmed.length - 2, `| ${quantity} | ${priceHeading} |`, '| --- | --- |', ...rows);
  }
  if (priceSection >= 0) output.splice(priceSection, 0, ...confirmed, '');
  else output.push('', '', ...confirmed);
  return richProductValue(output.join('\n'));
}
