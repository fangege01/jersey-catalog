export const procurementPaths = {
  bulk: '/guides/how-to-order-wholesale-football-jerseys-in-bulk',
  supplier: '/guides/how-to-choose-a-wholesale-soccer-jersey-supplier',
  sizing: '/guides/how-to-prepare-a-soccer-team-size-breakdown',
};

const paths = new Set(Object.values(procurementPaths));

export function isProcurementPath(path: string): boolean {
  return paths.has(path);
}
