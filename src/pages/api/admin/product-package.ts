import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getConfig } from '../../../config';
import { readProductPackage, packagePrice } from '../../../features/ai-products/productPackage';
import { maxPackageBytes } from '../../../features/ai-products/packageZip';
import { boundedBytes } from '../../../features/ai-products/source';
import { workflowSettings } from '../../../features/ai-products/settings';
import { disallowedCopy } from '../../../features/ai-products/models';
import { createProduct } from '../../../features/products/db';
import { parseProductForm } from '../../../features/products/form';
import { richProductValue } from '../../../features/products/richFormat';
import { adminProductSlug } from '../../../features/products/slug';
import { isProductSlugConflict } from '../../../features/products/seo';
import { wholesaleFields } from '../../../features/products/wholesale';
import { defaultProductDetailCopy } from '../../../features/products/detailSections';
import { parseProductTaxonomy } from '../../../features/categories/productTaxonomy';

export const POST:APIRoute=async ({request,url})=>{
  const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
  if(!getConfig().features.catalogOnly)return json({error:'功能不可用。'},404);
  const origin=request.headers.get('origin');
  if(origin!==url.origin)return json({error:'请在已登录的后台提交资料包。'},403);
  const mode=url.searchParams.get('mode');
  if(mode!=='preview'&&mode!=='confirm')return json({error:'导入操作无效。'},400);
  let data:Awaited<ReturnType<typeof readProductPackage>>;
  try{
    const filename=decodeURIComponent(request.headers.get('x-fxf-filename')??'');
    if(!filename||filename.length>180||!request.body)throw new Error('请先选择 ZIP 文件。');
    const bytes=await boundedBytes(new Response(request.body),maxPackageBytes);
    data=await readProductPackage(new File([bytes],filename,{type:'application/zip'}));
  }catch(error){
    return json({error:error instanceof RangeError||error instanceof TypeError?'ZIP 文件无效或超出大小限制。':(error as Error).message.slice(0,240)},400);
  }
  try{
    // All package data remains private and no URLs from the package are fetched.
    const {banned}=await workflowSettings();
    if(disallowedCopy([data.name,data.description,data.seoTitle,data.metaDescription].join(' '),banned))return json({error:'商品文案含禁用或未经确认的表达。'},400);
    const duplicate=await env.DB.prepare("SELECT 1 FROM ai_product_jobs WHERE source_url=? OR (json_valid(source_json) AND (json_extract(source_json,'$.package.id')=? OR json_extract(source_json,'$.package.checksum')=?)) LIMIT 1")
      .bind(data.source,data.id,data.checksum).first();
    if(duplicate||await env.DB.prepare('SELECT 1 FROM products WHERE name=? COLLATE NOCASE LIMIT 1').bind(data.name).first())return json({error:'资料包、来源或同名商品已经导入。'},409);
    const slug=await adminProductSlug(env.DB,data.slug,data.name);
    if('error' in slug)return json({error:slug.error},409);
    const {results:categories}=await env.DB.prepare("SELECT c.id,c.public_id,c.name,t.title AS name_zh,c.slug,c.parent_id FROM categories c LEFT JOIN storefront_translations t ON t.entity='category' AND t.locale='zh-CN' AND t.public_id=c.public_id WHERE c.enabled=1").all<{
      id:number;public_id:string;name:string;name_zh:string|null;slug:string;parent_id:number|null;
    }>();
    const match=(label:string,parent:number|null)=>{
      if(!label)return null;
      const normalized=label.normalize('NFC').toLowerCase();
      const matches=categories.filter(row=>row.parent_id===parent&&[row.name,row.name_zh,row.slug,row.public_id].some(value=>value?.normalize('NFC').toLowerCase()===normalized));
      return matches.length===1?matches[0]:null;
    };
    const root=match(data.category,null);
    const child=root?match(data.subcategory,root.id):null;
    const missingCategory=!!((data.category&&!root)||(data.subcategory&&!child));
    if(mode==='preview')return json({name:data.name,description:data.description,seoTitle:data.seoTitle,metaDescription:data.metaDescription,slug:data.slug,
      category:data.category,subcategory:data.subcategory,missingCategory,checksum:data.checksum,tiers:data.tiers,amounts:data.amounts,
      mappingRequired:data.mappingRequired,altCount:data.alts.length,score:data.quality.total_score});
    const options=JSON.parse(request.headers.get('x-fxf-confirm')??'null') as {checksum?:string;amounts?:unknown[];map?:boolean;category?:boolean}|null;
    if(!options||options.checksum!==data.checksum||!Array.isArray(options.amounts)||options.amounts.length!==4||
      (data.mappingRequired&&options.map!==true)||(missingCategory&&options.category!==true))return json({error:'请重新预览资料包并确认价格映射与分类提示。'},400);
    let amounts:(number|null)[];
    try{amounts=options.amounts.map(value=>value===''||value===null?null:packagePrice(value));}
    catch(error){return json({error:(error as Error).message},400);}
    const fields=new FormData();
    for(const [key,value] of Object.entries({name:data.name,description:richProductValue(data.description),price:amounts[0]==null?'':String(amounts[0]/100),
      currency:'usd',release_year:data.year,primary_category:root?.public_id??'',subcategory:child?.public_id??'',team:data.team,
      product_type:data.type,sleeve_type:data.sleeve,product_tags:data.version,seo_title:data.seoTitle,meta_description:data.metaDescription}))fields.set(key,value);
    wholesaleFields.forEach((field,index)=>fields.set(field,amounts[index+1]==null?'':String(amounts[index+1]!/100)));
    const parsed=parseProductForm(fields,{catalogOnly:true});
    const taxonomy=await parseProductTaxonomy(env.DB,fields);
    if('error' in parsed||'error' in taxonomy)return json({error:'error' in parsed?parsed.error:'error' in taxonomy?taxonomy.error:''},400);
    const id=crypto.randomUUID();
    const {id:packageId,checksum,fileName,alts,keywords,links,analysis,tiers,quality,primaryKeyword,secondaryKeywords,version}=data;
    const sourceJson=JSON.stringify({title:data.name,description:data.description,facts:{Version:version},images:[],offers:[],
      package:{id:packageId,checksum,fileName,alts,keywords,links,analysis,tiers,quality,primaryKeyword,secondaryKeywords,version,amounts,nameKey:data.name.normalize('NFC').toLowerCase()}});
    const categoryIds=[...new Set([root?.id,child?.id].filter((value):value is number=>value!==undefined))];
    await createProduct(env.DB,{...parsed.data,...taxonomy.data,active:0,slug:slug.slug,image_key:null,seo_title:data.seoTitle,
      meta_description:data.metaDescription,detail_sections:JSON.stringify({source:defaultProductDetailCopy,english:defaultProductDetailCopy})},
      undefined,publicId=>[
        env.DB.prepare("INSERT INTO ai_product_jobs(id,source_url,product_id,stage,status,source_json) SELECT ?,?,id,'done','done',? FROM products WHERE public_id=?")
          .bind(id,data.source,sourceJson,publicId),
        ...categoryIds.map(categoryId=>env.DB.prepare('INSERT OR IGNORE INTO product_categories(product_id,category_id) SELECT id,? FROM products WHERE public_id=?').bind(categoryId,publicId)),
      ]);
    return json({href:'/admin/imports?job='+id+'&success='+encodeURIComponent('资料包已导入，商品草稿已创建。')},201);
  }catch(error){
    if(isProductSlugConflict(error))return json({error:'此商品 Slug 已被使用。'},409);
    if(/UNIQUE constraint failed/u.test(String(error)))return json({error:'此资料包、来源或同名商品已导入。'},409);
    console.error('Product package import failed',error instanceof Error?error.name:'unknown');
    return json({error:'资料包建档失败，商品未保存。'},500);
  }
};
