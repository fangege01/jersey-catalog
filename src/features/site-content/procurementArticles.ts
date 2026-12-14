import { getConfig } from '../../config';
import { FXF_BRAND } from './brand';
import { procurementPaths } from './procurementPaths';
import bulk from './guides/how-to-order-wholesale-football-jerseys-in-bulk.md?raw';
import supplier from './guides/how-to-choose-a-wholesale-soccer-jersey-supplier.md?raw';
import sizing from './guides/how-to-prepare-a-soccer-team-size-breakdown.md?raw';

export const procurementArticles = {
  bulk: {
    path: procurementPaths.bulk,
    title: 'How to Order Wholesale Football Jerseys in Bulk',
    description: 'Shortlist football jerseys, prepare a mixed-size order and send the product links, quantities and destination needed for a wholesale quote.',
    body: bulk,
    examples: ['2025-2026-argentina-brazil-split-design-fan-jersey', '2024-2025-argentina-charcoal-orange-goalkeeper-fan-jersey'],
  },
  supplier: {
    path: procurementPaths.supplier,
    title: 'How to Choose a Wholesale Soccer Jersey Supplier',
    description: 'Compare soccer jersey suppliers on product specifications, sizes, customization, pre-dispatch checks and delivery terms.',
    body: supplier,
    examples: ['2025-2026-argentina-brazil-split-design-fan-jersey'],
  },
  sizing: {
    path: procurementPaths.sizing,
    title: 'How to Prepare a Soccer Team Size Breakdown',
    description: 'Build a size tally for a team jersey order, compare garment measurements and organize goalkeeper styles, names and numbers.',
    body: sizing,
    examples: ['2026-argentina-dark-goalkeeper-jersey-graphic-hem', '2026-argentina-away-player-version-jersey'],
  },
};

export function procurementArticlesEnabled() {
  const config = getConfig();
  return config.storeName === FXF_BRAND && config.features.catalogOnly && import.meta.env.MINSHOP_THEME === 'teal';
}
