import {maxPackageBytes,packageFiles,sha256,unpackProductZip} from './packageZip';

const decode=new TextDecoder('utf-8',{fatal:true});
const targetTiers=[[1,9],[10,49],[50,199],[200,null]] as const;
const hash=/^[a-f0-9]{64}$/u;
export const packagePriceRanges=targetTiers.map(([min,max])=>max===null?min+'+':min+'–'+max);
const object=(x:unknown):Record<string,unknown>=>{
  if(!x||typeof x!=='object'||Array.isArray(x))throw new Error('资料包 JSON 字段必须为对象。');
  return x as Record<string,unknown>;
};
function field(x:unknown,label:string,limit:number,optional=false){
  if(optional&&(x===undefined||x===null||x===''))return '';
  if(typeof x!=='string'||!x.trim()||x.length>limit||x.includes('\0'))throw new Error(label+' 缺失或格式无效。');
  return x.trim();
}
function list(x:unknown,limit:number){if(!Array.isArray(x)||x.length>limit)throw new Error('资料包列表无效或过长。');return x;}
function url(x:unknown){
  let value:URL;
  try{value=new URL(field(x,'来源网址',2048));}catch{throw new Error('来源网址无效。');}
  if(value.protocol!=='https:'||value.username||value.password)throw new Error('来源网址须为 HTTPS。');
  value.hash='';
  for(const key of [...value.searchParams.keys()])if(/^(?:utm_|fbclid$|gclid$)/iu.test(key))value.searchParams.delete(key);
  value.searchParams.sort();return value.href;
}
export function packagePrice(value:unknown) {
  const raw=typeof value==='number'?String(value):typeof value==='string'?value.trim():'';
  const match=raw.match(/^(?:US\$|\$)?(\d{1,8})(?:\.(\d{1,2}))?\+?$/u);
  if(!match)throw new Error('价格须为正数 USD，可带 $ 和末尾 +。');
  const cents=Number(match[1])*100+Number((match[2]??'').padEnd(2,'0'));
  if(cents<=0)throw new Error('价格必须大于零，缺失档位请留空。');
  return cents;
}
function csv(text:string,columns:string[]){
  const lines:string[][]=[];
  let row:string[]=[], cell='', quoted=false, closed=false;
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(quoted){
      if(char==='"'&&text[i+1]==='"'){cell+='"';i++;}
      else if(char==='"'){quoted=false;closed=true;}
      else cell+=char;
      continue;
    }
    if(char==='"'&&!cell&&!closed){quoted=true;continue;}
    if(char===','||char==='\n'||char==='\r'){
      row.push(cell);cell='';closed=false;
      if(char!==','){lines.push(row);row=[];if(char==='\r'&&text[i+1]==='\n')i++;}
      continue;
    }
    if(closed||char==='"')throw new Error('CSV 引号格式无效。');
    cell+=char;
  }
  if(quoted)throw new Error('CSV 引号未闭合。');
  if(row.length||cell||closed)lines.push([...row,cell]);
  const [header,...data]=lines;
  if(header?.join(',')!==columns.join(',')||data.length>100||data.some(line=>line.length!==columns.length))throw new Error('CSV 列名、行数或字段数量不符合规范。');
  return data;
}
export async function readProductPackage(file:File){
  if(file.size<22||file.size>maxPackageBytes||!/\.zip$/iu.test(file.name))throw new Error('请上传不超过 512 KB 的 ZIP 资料包。');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const parts=await unpackProductZip(bytes);
  const read=(key:string)=>decode.decode(parts.get(key)).trim();
  const json=(key:string):unknown=>{try{return JSON.parse(read(key));}catch{throw new Error(key+' 不是有效的 JSON。');}};
  const manifest=object(json('manifest.json'));
  if(![1,'1.0'].includes(manifest.package_version as string|number))throw new Error('当前支持资料包版本 1.0。');
  const id=field(manifest.package_id,'资料包编号',80);
  if(!/^[a-z0-9][a-z0-9_-]*$/iu.test(id)||!Number.isFinite(Date.parse(field(manifest.created_at,'创建时间',40))))throw new Error('资料包编号或创建时间无效。');
  const source=url(manifest.source_url);
  const sums=object(manifest.files);
  const payload=packageFiles.filter(name=>name!=='manifest.json');
  if(Object.keys(sums).length!==payload.length)throw new Error('manifest 文件清单不完整。');
  const hashes=await Promise.all(payload.map(async name=>{
    const expected=sums[name];
    if(typeof expected!=='string'||!hash.test(expected)||expected!==await sha256(parts.get(name)!))throw new Error(name+' 的 SHA-256 校验失败。');
    return name+':'+expected;
  }));
  const checksum=await sha256(new TextEncoder().encode(hashes.join('\n')));
  if(manifest.checksum!==checksum)throw new Error('资料包总校验值不匹配。');
  const product=object(json('product.json')), seo=object(json('seo-metadata.json'));
  const name=field(product.product_name,'商品名称',120);
  if(name!==field(manifest.product_name,'清单商品名称',120)||url(product.source_url)!==source)throw new Error('清单与商品资料不一致。');
  const description=field(read('product-description.md'),'商品描述',15500);
  if(product.product_description!==undefined&&product.product_description!=='product-description.md'&&product.product_description!==description)throw new Error('商品描述字段与 Markdown 文件不一致。');
  if(!/[a-z]/iu.test(description)||/\p{Script=Han}/u.test(name+' '+description)||/<\/?[a-z!]/iu.test(description)||/!\[/u.test(description))throw new Error('商品文案须为英文 Markdown，且不能包含 HTML 或图片。');
  const slug=field(seo.url_slug,'Slug',80);
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(slug)||(product.slug&&product.slug!==slug))throw new Error('Slug 格式无效或两个文件中的 Slug 不一致。');
  const seoTitle=field(seo.seo_title,'SEO Title',95);
  const metaDescription=field(seo.meta_description,'Meta Description',230);
  if(/[|｜]|[-–—]\s*fxfsource\s*$/iu.test(seoTitle)||/\p{Script=Han}/u.test(seoTitle+' '+metaDescription))throw new Error('请提供英文 SEO 内容，标题不能带品牌后缀。');
  const pricing=object(json('pricing.json'));
  if(pricing.currency!=='USD'||pricing.source!=='competitor')throw new Error('价格资料须标为 USD 和 competitor。');
  const tiers=list(pricing.tiers,30).map(raw=>{
    const t=object(raw), min=t.min_quantity, max=t.max_quantity;
    if(typeof min!=='number'||!Number.isSafeInteger(min)||min<1||(max!==null&&(typeof max!=='number'||!Number.isSafeInteger(max)||max<min)))throw new Error('价格数量区间无效。');
    const original=field(t.original_price,'原始价格',24);
    const cents=packagePrice(original);
    if(typeof t.unit_price!=='number'||packagePrice(t.unit_price)!==cents)throw new Error('原始价格与数字价格不一致。');
    return {min,max:max as number|null,original,cents};
  });
  if(new Set(tiers.map(t=>t.min+':'+t.max)).size!==tiers.length)throw new Error('资料包包含重复价格区间。');
  const amounts=targetTiers.map(([min,max])=>tiers.find(t=>t.min===min&&t.max===max)?.cents??null);
  const mappingRequired=tiers.some(t=>!targetTiers.some(([min,max])=>t.min===min&&t.max===max));
  const alts=csv(read('image-alt.csv'),['image_index','image_filename','image_position','image_alt','image_description']).map(([index,filename,position,alt,detail])=>{
    if(!/^\d{1,3}$/u.test(index)||Number(index)<1||!/^\d{1,3}$/u.test(position)||Number(position)<1)throw new Error('ALT 的编号与位置应为正整数。');
    if(/\p{Script=Han}/u.test(alt)||!/[a-z]/iu.test(alt))throw new Error('图片 ALT 须为英文。');
    return {index:Number(index),position:Number(position),filename:field(filename,'图片文件名',180,true),alt:field(alt,'图片 ALT',180),detail:field(detail,'图片说明',500,true)};
  });
  if(new Set(alts.map(a=>a.index)).size!==alts.length||new Set(alts.map(a=>a.position)).size!==alts.length)throw new Error('ALT 的编号与位置不能重复。');
  const keywords=csv(read('keyword-research.csv'),['keyword','keyword_type','search_intent','target_market','placement','data_source','verified_status'])
    .map(row=>row.map((value,index)=>field(value,'关键词资料',300,index!==0)));
  const links=list(json('internal-links.json'),30).map(raw=>{
    const row=object(raw);
    const href=field(typeof row.suggested_url==='string'?row.suggested_url.trim():row.suggested_url,'建议内链',2048,true);
    if(href&&(!href.startsWith('/')||href.startsWith('//')||/[\s\\]/u.test(href)))throw new Error('建议内链请留空或填写站内相对路径。');
    return {href,category:field(row.target_category,'目标分类',100),anchor:field(row.anchor_text,'锚文本',180),type:field(row.link_type,'链接类型',40)};
  });
  const quality=object(json('seo-quality-report.json'));
  for(const key of ['total_score','keyword_score','title_score','description_score','meta_score','image_alt_score','originality_score','factual_accuracy_score']){
    if(typeof quality[key]!=='number'||!Number.isFinite(quality[key])||quality[key]<0||quality[key]>100)throw new Error('SEO 评分须介于 0 与 100。');
  }
  const analysis=field(read('competitor-analysis.md'),'来源分析',12000);
  return {id,source,name,description,slug,seoTitle,metaDescription,checksum,fileName:file.name.slice(0,180),
    category:field(product.category,'分类',100,true),subcategory:field(product.subcategory,'子分类',100,true),
    team:field(product.team,'球队',80,true),type:field(product.product_type,'商品类型',80,true),
    year:product.release_year==null?'':field(String(product.release_year),'年份',4),version:field(product.version,'版本',60,true),
    sleeve:field(product.sleeve_type,'袖型',80,true),amounts,tiers,mappingRequired,alts,keywords,links,analysis,
    primaryKeyword:field(seo.primary_keyword,'主关键词',120),secondaryKeywords:list(seo.secondary_keywords,20).map(x=>field(x,'次关键词',120)),
    quality:{...quality,total_score:quality.total_score as number,recommendations:list(quality.recommendations,20).map(x=>field(x,'SEO 建议',400))}};
}
