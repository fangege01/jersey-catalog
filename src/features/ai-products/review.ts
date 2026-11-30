import { env } from 'cloudflare:workers';
import { formatMoney } from '../../money';
import { listProductImages, type Product } from '../products/db';
import { productImageAlt } from '../products/imageSeo';
import { richProductValue, productMarkdownSource } from '../products/richFormat';
import { productImageFormat } from '../products/webp';
import { readWholesalePrices, wholesaleRanges } from '../products/wholesale';
import { disallowedCopy } from './models';
import { workflowSettings } from './settings';
import type { ImageReview } from './workflow';
import type { PriceReference } from './source';

export interface ImageSuggestion {
  imageId: string;
  state: ImageReview['state'] | 'waiting';
  suggestion: string | null;
  match: ImageReview['match_level'];
  error: string | null;
  reference: number | null;
}

export async function imageSuggestions(productId:number):Promise<ImageSuggestion[]> {
  const result=await env.DB.prepare(`SELECT i.public_id AS imageId,
    COALESCE(r.state,'waiting') AS state,
    CASE WHEN r.state='ready' THEN json_extract(r.analysis_json,'$.alt') END AS suggestion,
    r.match_level AS match,r.error,r.reference_index AS reference
    FROM product_images i LEFT JOIN ai_product_image_reviews r ON r.image_id=i.id AND r.image_key=i.image_key
    WHERE i.product_id=? AND i.public_id IS NOT NULL`).bind(productId).all<ImageSuggestion>();
  return result.results;
}

export const priceRanges = [[1,9],[10,49],[50,199],[200,null]] as const;

export function suggestedTiers(offers:PriceReference[], adjustmentCents: number | null) {
  if (adjustmentCents === null) return [];
  return priceRanges.flatMap(([min,max])=>{
    const prices=offers.filter(row=>row.currency==='USD' && row.min===min && row.max===max);
    if(prices.length!==1 || Math.round(prices[0].amount*100)<=adjustmentCents) return [];
    const {amount}=prices[0];
    return [{min,max,amount,suggested:(Math.round(amount*100)-adjustmentCents)/100}];
  });
}

export function syncWholesaleDescription(description: string | null, product: Pick<Product,'price_cents'|'wholesale_prices'|'currency'>) {
  const prices=[product.price_cents,...readWholesalePrices(product.wholesale_prices)];
  const items=wholesaleRanges.flatMap((label,index)=>{
    const price=prices[index];
    return price && price > 0 ? [`- ${label} pieces: ${formatMoney(price,product.currency)} per piece`] : [];
  });
  const confirmed='## Wholesale Pricing\n\n'+(items.join('\n') || 'Pricing is pending confirmation.');
  const source=productMarkdownSource(description??'');
  const match=source.match(/^##[ \t]+Wholesale Pricing[ \t]*$/im);
  let updated=source;
  if(match?.index!==undefined) {
    const from=match.index;
    const bodyStart=from+match[0].length;
    const next=source.slice(bodyStart).search(/^#{2,3}[ \t]+/m);
    const end=next<0?source.length:bodyStart+next;
    updated=source.slice(0,from)+confirmed+(end<source.length?'\n\n'+source.slice(end):'');
  } else updated=source.trimEnd()+'\n\n'+confirmed;
  return richProductValue(updated);
}

export async function queueProductImages(productId:number, selected?:string, newOnly=false) {
  const gallery=await listProductImages(env.DB,productId);
  const images=selected?gallery.filter(row=>row.public_id===selected):gallery;
  if(!images.length)throw new Error('请先在商品编辑页上传自己的图片。');
  await env.DB.batch(images.map(image=>env.DB.prepare(
    "INSERT INTO ai_product_image_reviews(image_id,image_key,state) VALUES (?,?,'queued') ON CONFLICT(image_id) DO UPDATE SET image_key=excluded.image_key,state='queued',analysis_json=NULL,reference_index=NULL,match_level=NULL,error=NULL,lease=NULL,lease_until=NULL,retries=0,available_at=unixepoch(),updated_at=CURRENT_TIMESTAMP WHERE (?=0 AND state NOT IN ('queued','running')) OR image_key<>excluded.image_key",
  ).bind(image.id,image.image_key,newOnly?1:0)));
}

export async function confirmImageAlt(product:Product, form:FormData, refs:number) {
  const publicId=String(form.get('image')??'');
  const image=(await listProductImages(env.DB,product.id)).find(row=>row.public_id===publicId);
  if(!image)throw new Error('商品图片已不存在。');
  const expected=String(form.get('current_alt')??'');
  const parsed=productImageAlt(form.get('alt'));
  if('error' in parsed)throw new Error(parsed.error);
  const alt=parsed.alt.trim();
  const {banned}=await workflowSettings();
  if(!alt||alt.length>180||!/[a-z]/i.test(alt)||/\p{Script=Han}/u.test(alt)||disallowedCopy(alt,banned)) {
    throw new Error('请确认这一张图的有效英文 ALT。');
  }
  const raw=String(form.get('reference')??'').trim();
  const ref=raw===''?null:Number(raw);
  if(ref!==null&&(!Number.isInteger(ref)||ref<0||ref>=refs))throw new Error('所选参考图不存在。');
  const object=await env.BUCKET.get(image.image_key);
  if(!object||object.size>5*1024*1024||productImageFormat(new Uint8Array(await object.arrayBuffer()))!=='image/webp') {
    throw new Error('请上传真实 WebP 原图后确认 ALT。');
  }
  const [update]=await env.DB.batch([
    env.DB.prepare("UPDATE product_images SET alt=? WHERE id=? AND product_id=? AND image_key=? AND COALESCE(alt,'')=? AND EXISTS(SELECT 1 FROM products WHERE id=product_images.product_id AND active=0)")
      .bind(alt,image.id,product.id,image.image_key,expected),
    env.DB.prepare("INSERT INTO ai_product_image_reviews(image_id,image_key,state,reviewed_alt,reference_index) SELECT ?,?,'ready',?,? WHERE changes()=1 ON CONFLICT(image_id) DO UPDATE SET image_key=excluded.image_key,reviewed_alt=excluded.reviewed_alt,reference_index=excluded.reference_index,state='ready',lease=NULL,lease_until=NULL,error=NULL,updated_at=CURRENT_TIMESTAMP")
      .bind(image.id,image.image_key,alt,ref),
  ]);
  if(!update.meta.changes)throw new Error('图片或 ALT 已被修改，请刷新后重试。');
}

type PublicationFields = Pick<Product,'name'|'description'|'seo_title'|'meta_description'|'slug'|'catalog_category_id'|'price_cents'|'wholesale_prices'>;

export async function publicationIssues(product:PublicationFields, id:number) {
  const [images, result, prefs, duplicate]=await Promise.all([
    listProductImages(env.DB,id),
    env.DB.prepare('SELECT r.* FROM ai_product_image_reviews r JOIN product_images i ON i.id=r.image_id WHERE i.product_id=?').bind(id).all<ImageReview>(),
    workflowSettings(),
    env.DB.prepare('SELECT 1 FROM products WHERE id<>? AND name=? COLLATE NOCASE LIMIT 1').bind(id,product.name).first(),
  ]);
  const checked=new Map(result.results.map(row=>[row.image_id,row]));
  const alts=images.map(row=>(row.alt??'').trim().toLowerCase().replace(/\s+/gu,' '));
  const fields=[product.name,product.description,product.seo_title,product.meta_description];
  const issues:string[]=[];
  if(fields.some(text=>!text?.trim()))issues.push('请填写标题、正文及两个 SEO 文案字段。');
  if(fields.some(text=>/\p{Script=Han}/u.test(text??'')))issues.push('请检查前台商品文案是否为英文。');
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.slug))issues.push('请填写有效网址别名。');
  if(duplicate)issues.push('商品标题与其他商品重复。');
  if(!product.catalog_category_id)issues.push('请设置主要分类。');
  if(product.price_cents<=0) {
    issues.push('请在原商品编辑器填写实际报价。');
  }
  if(fields.some(text=>disallowedCopy(text??'',prefs.banned)))issues.push('文案含有禁用表达，请检查授权、品质与其他声明。');
  if(!images.length)issues.push('请上传自己的商品图片。');
  if(alts.some(alt=>!alt))issues.push('有图片缺少 ALT。');
  if(new Set(alts.filter(Boolean)).size!==alts.filter(Boolean).length)issues.push('有图片 ALT 重复。');
  if(images.some(image=>{
    const review=checked.get(image.id);
    return !review||review.image_key!==image.image_key||!review.reviewed_alt||review.reviewed_alt!==image.alt;
  }))issues.push('请核对每张实际 WebP 图片及 ALT，并在图片审核中保存。');
  return issues;
}
