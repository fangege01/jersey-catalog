import { currencyDecimals } from '../../money';

export interface PriceReference { amount: number; currency: string; min: number | null; max: number | null }

export const priceRanges = [[1,9],[10,49],[50,199],[200,null]] as const;

type JsonRecord=Record<string,unknown>;
const record=(value:unknown):JsonRecord|null=>value && typeof value==='object' && !Array.isArray(value)?value as JsonRecord:null;
const values=(value:unknown):unknown[]=>Array.isArray(value)?value:value==null?[]:[value];
const quantity=(value:unknown)=>value==null||value===''?null:Number(value);

function amountFrom(value: unknown) {
  const match = (typeof value === 'number' || typeof value === 'string' ? String(value).trim() : '')
    .match(/^(\d{1,8}(?:\.\d{1,3})?)\s*\+?$/u);
  return match ? Number(match[1]) : 0;
}

function price(row:JsonRecord, fallbackCurrency:unknown):PriceReference|null {
  const amount=amountFrom(row.price);
  const currency=String(row.priceCurrency??fallbackCurrency??'').trim().toUpperCase();
  if(!Number.isFinite(amount)||amount<=0||!/^[A-Z]{3}$/u.test(currency)) return null;
  const explicit=record(row.eligibleQuantity)??record(row.referenceQuantity);
  let min=quantity(explicit?.minValue);
  let max=quantity(explicit?.maxValue);
  const unit=explicit?.unitCode;
  if(unit && unit!=='C62' && unit!=='H87') return null;
  if(min===null && max===null && typeof row.description==='string'){
    const range=row.description.match(/(?:^|:\s*)(\d{1,6})(?:\s*[-–—]\s*(\d{1,6})|(\+))\s*(?:pcs?\.?|pieces?|units?)\s*$/iu);
    if(range){
      min=Number(range[1]); max=range[2]?Number(range[2]):null;
      if(explicit?.value!=null && Number(explicit.value)!==min) return null;
    }
  }
  if((min!==null&&(!Number.isSafeInteger(min)||min<1))||
     (max!==null&&(min===null||!Number.isSafeInteger(max)||max<min))) return null;
  return {amount,currency,min,max};
}

export function readVisibleSourcePrices(rows: readonly string[]): PriceReference[] {
  const normalized = rows.map(row => row.replace(/&nbsp;|&#160;/giu, ' ')
    .replace(/&ndash;|&#8211;|&mdash;|&#8212;/giu, '–').replace(/&middot;|&#183;/giu, '·')
    .replace(/\s+/gu, ' ').trim());
  const heading = normalized.find(row => /\b(?:wholesale|tier(?:ed)?|bulk)\b.*\b(?:pricing|prices?|quotes?)\b/iu.test(row));
  if (!heading) return [];
  const usd = /\bUSD\b/iu.test(heading);
  return normalized.flatMap(row => {
    const tier = row.match(/^(\d{1,6})\s*(?:[-–—]\s*(\d{1,6})|\+)\s*(?:pcs?|pieces?|units?)\b\.?/iu);
    if (!tier) return [];
    const tail = row.slice(tier[0].length).trim();
    const money = tail.match(/^(?:\(sample\)\s*|[·•]\s*save\s*(?:US\$|\$)?\d+(?:\.\d{1,3})?\s*)?(US\$|USD\s*\$?|\$)?\s*(\d{1,8}(?:\.\d{1,3})?\s*\+?)$/iu);
    if (!money || (!usd && !/^(?:US\$|USD)/iu.test(money[1] ?? ''))) return [];
    const amount = amountFrom(money[2]);
    const min = Number(tier[1]);
    const max = tier[2] ? Number(tier[2]) : null;
    return amount > 0 && min > 0 && (max === null || max >= min) ? [{ amount, currency: 'USD', min, max }] : [];
  });
}

export function sourcePriceDefaults(offers: readonly PriceReference[], currency: string): Array<number | undefined> {
  const decimals = currencyDecimals(currency);
  return priceRanges.map(([min, max]) => {
    const amounts = new Set(offers.filter(row => row.currency === currency.toUpperCase() && row.min === min && row.max === max)
      .map(row => row.amount));
    if (amounts.size !== 1) return undefined;
    const [amount] = amounts;
    return amount > 0 && amount < 100_000_000 && Number(amount.toFixed(decimals)) === amount ? amount : undefined;
  });
}

export function readSourcePrices(value:unknown):PriceReference[] {
  const output=new Map<string,PriceReference>();
  const stack=values(value).slice(0,30).map(item=>({item,currency:undefined as unknown,depth:0})).reverse();
  for(let inspected=0;stack.length&&inspected<90;inspected++){
    const {item,currency,depth}=stack.pop()!;
    const row=record(item);
    if(!row)continue;
    const entry=price(row,currency);
    if(entry)output.set(JSON.stringify(entry),entry);
    if(depth<2){
      const money=row.priceCurrency??currency;
      stack.push(...[...values(row.offers),...values(row.priceSpecification)].slice(0,30).reverse()
        .map(child=>({item:child,currency:money,depth:depth+1})));
    }
  }
  return [...output.values()].slice(0,30);
}
