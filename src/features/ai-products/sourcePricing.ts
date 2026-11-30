export interface PriceReference { amount: number; currency: string; min: number | null; max: number | null }

type JsonRecord=Record<string,unknown>;
const record=(value:unknown):JsonRecord|null=>value && typeof value==='object' && !Array.isArray(value)?value as JsonRecord:null;
const values=(value:unknown):unknown[]=>Array.isArray(value)?value:value==null?[]:[value];
const quantity=(value:unknown)=>value==null||value===''?null:Number(value);

function price(row:JsonRecord, fallbackCurrency:unknown):PriceReference|null {
  const amount=Number(row.price);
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
