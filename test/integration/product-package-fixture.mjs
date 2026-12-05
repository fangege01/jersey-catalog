import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { packageFiles } from '../../src/features/ai-products/packageZip.ts';

const digest=value=>createHash('sha256').update(value).digest('hex');
/** @param {{id?:string,name?:string,slug?:string,source?:string,category?:string,subcategory?:string,team?:string,productType?:string,sleeveType?:string,prices?:(string|null)[],ranges?:[number,number|null][],altCount?:number,linkUrl?:string,links?:object[],description?:string,seoTitle?:string,metaDescription?:string,altPrefix?:string}} options */
export function packageContents({id='sample-01',name='Example 2026 Football Jersey',slug='example-2026-football-jersey',
  source='https://example.com/jerseys/1', category='', subcategory='', team='Example', productType='Football Jersey', sleeveType='Short Sleeve',
  prices=['$16+','$14+','$12+','$10+'],
  ranges=[[1,9],[10,49],[50,199],[200,null]], altCount=10,linkUrl='/products/',links,
  description='## Product Introduction\n\nA short-sleeve football jersey with blue panels.',
  seoTitle='Example 2026 Short-Sleeve Football Jersey',
  metaDescription='See the blue panel design and short sleeves of this 2026 Example football jersey.',
  altPrefix='Football jersey detail '}={}){
  const text=new Map([
    ['product.json',JSON.stringify({product_name:name,product_description:'product-description.md',source_url:source,slug,category,subcategory,product_type:productType,team,release_year:2026,version:'Player Version',sleeve_type:sleeveType})],
    ['product-description.md',description],
    ['seo-metadata.json',JSON.stringify({seo_title:seoTitle,meta_description:metaDescription,url_slug:slug,primary_keyword:'football jersey',secondary_keywords:['short-sleeve jersey']})],
    ['pricing.json',JSON.stringify({currency:'USD',source:'competitor',tiers:prices.flatMap((price,i)=>price===null?[]:[{min_quantity:ranges[i][0],max_quantity:ranges[i][1],original_price:price,unit_price:Number(price.replace(/[$+]/g,''))}])})],
    ['image-alt.csv','image_index,image_filename,image_position,image_alt,image_description\n'+Array.from({length:altCount},(_,i)=>i+1+',photo-'+(i+1)+'.webp,'+(i+1)+','+altPrefix+(i+1)+',Reference angle').join('\n')],
    ['keyword-research.csv','keyword,keyword_type,search_intent,target_market,placement,data_source,verified_status\nfootball jersey,primary,buyer,US,title,source title,unverified'],
    ['competitor-analysis.md','## Design analysis\n\nReference design notes.'],
    ['internal-links.json',JSON.stringify(links ?? [{target_category:'Football Jerseys',anchor_text:'football jerseys',suggested_url:linkUrl,link_type:'catalog'}])],
    ['seo-quality-report.json',JSON.stringify({total_score:88,keyword_score:90,title_score:90,description_score:89,meta_score:89,image_alt_score:87,originality_score:91,factual_accuracy_score:90,recommendations:['Verify actual image angles.']})],
  ]);
  const files=Object.fromEntries([...text].map(([name,body])=>[name,digest(body)]));
  text.set('manifest.json',JSON.stringify({package_version:'1.0',package_id:id,product_name:name,source_url:source,created_at:'2026-12-01T00:00:00Z',files,
    checksum:digest(packageFiles.slice(1).map(name=>name+':'+files[name]).join('\n'))}));
  return text;
}

export function zipProductPackage(entries){
  const local=[], central=[];
  let offset=0;
  for(const [key,value] of entries){
    const name=Buffer.from(key), content=Buffer.from(value), packed=deflateRawSync(content);
    let crc=0xffffffff;
    for(const byte of content){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    crc=(crc^0xffffffff)>>>0;
    const header=Buffer.alloc(30), record=Buffer.alloc(46);
    header.writeUInt32LE(0x04034b50);header.writeUInt16LE(20,4);header.writeUInt16LE(8,8);
    header.writeUInt32LE(crc,14);header.writeUInt32LE(packed.length,18);header.writeUInt32LE(content.length,22);header.writeUInt16LE(name.length,26);
    record.writeUInt32LE(0x02014b50);record.writeUInt16LE(20,6);record.writeUInt16LE(8,10);
    record.writeUInt32LE(crc,16);record.writeUInt32LE(packed.length,20);record.writeUInt32LE(content.length,24);
    record.writeUInt16LE(name.length,28);record.writeUInt32LE(offset,42);
    local.push(header,name,packed);central.push(record,name);
    offset+=header.length+name.length+packed.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);end.writeUInt16LE(central.length/2,8);end.writeUInt16LE(central.length/2,10);
  end.writeUInt32LE(central.reduce((sum,entry)=>sum+entry.length,0),12);end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,...central,end]);
}
