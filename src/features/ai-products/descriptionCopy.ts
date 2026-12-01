import { defaultProductCommercialTerms } from '../products/detailSections';
import type { Product } from '../products/db';
import type { WorkflowSettings } from './settings';
import { syncWholesaleDescription } from './pricingCopy';

export const plainCopy = (text: string) => text.replace(/[\\\x60*#_<>\[\]]/gu, '\\$&');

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
