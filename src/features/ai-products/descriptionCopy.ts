import { defaultProductCommercialTerms } from '../products/detailSections';
import type { Product } from '../products/db';
import type { WorkflowSettings } from './settings';
import { syncWholesaleDescription } from './pricingCopy';

export const plainCopy = (text: string) => text.replace(/[\\\x60*#_<>\[\]]/gu, '\\$&');

export function auditCommercialCopy(body:string, policies:WorkflowSettings['policies'], prices:readonly number[]) {
  const headings=['Wholesale Pricing','Customization','Shipping & Delivery','Contact Us'];
  const sections=new Map<string,string>();
  for(const block of body.split(/^## /mu).slice(1)){
    const split=block.indexOf('\n');
    const heading=block.slice(0,split).trim();
    const text=block.slice(split+1).trim();
    sections.set(heading,sections.has(heading)?'':text);
  }
  const issues=headings.filter(heading=>!sections.get(heading)).map(heading=>`商业段落缺失或重复：${heading}。`);
  const usd=(cents:number)=>`US$${(cents/100).toFixed(cents%100?2:0)}`;
  const rows=sections.get(headings[0])?.split('\n').filter(line=>line.startsWith('- '))??[];
  const expected=['1–9','10–49','50–199','200+'].map((range,index)=>{
    const savings=prices[0]-prices[index];
    return `- ${range} pieces: ${usd(prices[index])} per piece${savings>0?` (Save ${usd(savings)} per piece)`:''}`;
  });
  if(rows.length!==4||rows.some((row,index)=>row!==expected[index]))issues.push('四档采购数量、价格或差额与商业报价不一致。');
  const defaults=defaultProductCommercialTerms;
  const customization=sections.get(headings[1])??'';
  const terms=policies.customization
    ? policies.customization.split(/\r?\n/u).map(line=>line.trim().replace(/^[-•]\s+/u,'')).filter(Boolean).map(plainCopy)
    : [defaults.playerPrint,defaults.sponsorPrint];
  if(terms.some(term=>!customization.includes(term)))issues.push('定制费用与已确认商业规则不一致。');
  const shipping=sections.get(headings[2])??'';
  const delivery=[policies.shipping||defaults.shipping,policies.ddp||(policies.shipping?'':defaults.ddp)];
  if(delivery.filter(Boolean).some(term=>!shipping.includes(plainCopy(term))))issues.push('运输方式、时效或 DDP 与商业规则不一致。');
  return issues;
}

export function aiProductDescription(productText: string, policies: WorkflowSettings['policies'],
  pricing: Pick<Product, 'price_cents' | 'wholesale_prices' | 'currency'>) {
  const defaults = defaultProductCommercialTerms;
  const customization = policies.customization
    ? policies.customization.split(/\r?\n/u).map(line => line.trim()).filter(Boolean).map(line => '- '+plainCopy(line.replace(/^[-•]\s+/u,''))).join('\n')
    : `- **Name and number printing:** ${defaults.playerPrint} per piece.\n- **Sponsor logo printing:** ${defaults.sponsorPrint} per piece.`;
  const shipping = policies.shipping || defaults.shipping;
  const ddp = policies.ddp || (policies.shipping ? '' : defaults.ddp);
  const whatsapp = policies.whatsapp ? `[WhatsApp](https://wa.me/${policies.whatsapp.replace(/^\+/u,'')})` : 'WhatsApp';
  return syncWholesaleDescription([
    productText,
    '## Wholesale Pricing\n\nPricing is pending confirmation.',
    '## Customization\n\n'+customization,
    '## Shipping & Delivery\n\n'+[shipping,ddp].filter(Boolean).map(plainCopy).join(' '),
    `## Contact Us\n\nContact us via ${whatsapp} with your order quantity and customization requirements for a precise wholesale quotation.`,
  ].filter(Boolean).join('\n\n'),pricing);
}
