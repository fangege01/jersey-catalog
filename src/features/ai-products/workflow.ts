import { env } from 'cloudflare:workers';
import { getConfig } from '../../config';
import { generatePublicId } from '../ids/publicId';
import { uniqueSlug } from '../products/slug';
import { defaultProductDetailCopy } from '../products/detailSections';
import { productImageFormat } from '../products/webp';
import { collectProduct, readSourceImage, RetryableSourceError, type SourceProduct } from './source';
import { ModelBalanceError, visualProvider, type ImageFacts, type ModelCall } from './models';
import { advanceEditorial, editorialCopy } from './editorial';
import { aiProductDescription, auditCommercialCopy } from './descriptionCopy';
import { defaultDraftWholesaleUsd, modelKey, workflowSettings, type WorkflowSettings } from './settings';

export interface ReferencePhoto { url:string; objectKey?:string; facts?:ImageFacts; error?:string; calls?:ModelCall[]; digest?:string; modelVersion?:string }
const visionVersion='fxf-vision-3.1';
const visionKey=(settings:WorkflowSettings)=>JSON.stringify([visionVersion,settings.model,[...settings.banned].sort()]);
async function imageDigest(bytes:Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
}
export interface WorkflowJob {
  id:string; source_url:string; product_id:number|null; stage:'source'|'reference'|'copy'|'done';
  status:'queued'|'running'|'done'|'failed'; source_json:string|null; reference_json:string;
  retries:number; attempts:number; error:string|null; updated_at:string; created_at:string;
}
export interface ImageReview {
  image_id:number; image_key:string; state:'queued'|'running'|'ready'|'failed';
  analysis_json:string|null; reference_index:number|null; match_level:'high'|'medium'|'low'|null;
  reviewed_alt:string|null; error:string|null; retries:number;
}

function sameSourceProduct(left:string,right:string|null) {
  if(!right) return false;
  if(left===right) return true;
  const a=new URL(left), b=new URL(right);
  const slug=a.searchParams.get('slug');
  return !!slug && a.origin===b.origin && a.pathname===b.pathname && slug===b.searchParams.get('slug');
}

export function workflowError(error:unknown) {
  if (error instanceof Error && /^[\p{Script=Han}D]/u.test(error.message) &&
       !/(?:D1_ERROR|D1_TYPE_ERROR|DATABASE|SQLITE|secret|https?:\/\/)/i.test(error.message)) {
    return error.message.slice(0,300);
  }
  return '操作未完成，请检查网络或模型配置后重试。';
}

export async function queueSources(links:string[]) {
  if (!links.length || links.length>10) throw new Error('每次请提交 1 至 10 个有效链接。');
  const count=await env.DB.prepare("SELECT COUNT(*) AS count FROM ai_product_jobs WHERE status IN ('queued','running')").first<number>('count');
  if ((count??0)+links.length>100) throw new Error('任务队列暂满，请等待现有任务处理后重试。');
  const result=await env.DB.batch(links.map(url=>env.DB.prepare(
    'INSERT OR IGNORE INTO ai_product_jobs(id,source_url) VALUES (?,?)').bind(crypto.randomUUID(),url)));
  return result.reduce((total,item)=>total+Number(item.meta.changes??0),0);
}

export function matchReference(facts:ImageFacts, references:ReferencePhoto[]) {
  const normalized=(value:string)=>value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const same=(left:string,right:string)=>{
    const a=normalized(left), b=normalized(right);
    return a !== '' && !['none','unknown','uncertain','not visible','n a'].includes(a) && a===b;
  };
  const candidates=references.flatMap(({facts:other},index)=>{
    if(!other || ['other','uncertain'].includes(facts.view) || other.view!==facts.view) return [];
    let evidence=0;
    if(same(facts.color,other.color)) evidence++;
    if(same(facts.pattern,other.pattern)) evidence++;
    if(same(facts.detail,other.detail)) evidence++;
    return [{index,evidence}];
  }).sort((a,b)=>b.evidence-a.evidence);
  const first=candidates[0];
  if(!first || !first.evidence) return {index:null,level:'low'} as const;
  if(candidates[1]?.evidence===first.evidence) return {index:null,level:'medium'} as const;
  return {index:first.index,level:first.evidence>=2?'high':'medium'} as const;
}

async function claimJob(lease:string) {
  return env.DB.prepare("UPDATE ai_product_jobs SET status='running',lease=?,lease_until=unixepoch()+240,updated_at=CURRENT_TIMESTAMP WHERE id=(SELECT id FROM ai_product_jobs WHERE (status='queued' AND available_at<=unixepoch()) OR (status='running' AND lease_until<=unixepoch()) ORDER BY updated_at,id LIMIT 1) RETURNING *")
    .bind(lease).first<WorkflowJob>();
}

async function completeJob(job:WorkflowJob, lease:string) {
  const settings=await workflowSettings();
  const key=await modelKey();
  if(settings.test?.text!=='已连接'||settings.test?.vision!=='已连接') throw new Error('请先完成文字和图片模型测试。');
  if(job.stage==='source') {
    const source=await collectProduct(job.source_url,settings.hosts,settings.imageHosts);
    const references=source.images.map(url=>({url}));
    await env.DB.prepare("UPDATE ai_product_jobs SET source_json=?,reference_json=?,stage=?,status='queued',lease=NULL,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND lease=?")
      .bind(JSON.stringify(source),JSON.stringify(references),references.length?'reference':'copy',job.id,lease).run();
    return;
  }
  const source=JSON.parse(job.source_json??'null') as SourceProduct|null;
  if(!source) throw new Error('缺少已采集的来源资料。');
  const photos=JSON.parse(job.reference_json) as ReferencePhoto[];
  if(job.stage==='reference') {
    if(!key) throw new Error('请配置 DeepSeek API Key 后重试。');
    const remaining=photos.map((photo,index)=>({photo,index})).filter(({photo})=>!photo.facts&&!photo.error).slice(0,3);
    const version=visionKey(settings);
    const sourceUrl=new URL(job.source_url);
    const originPath=sourceUrl.origin+sourceUrl.pathname;
    const archived=(await env.DB.prepare("SELECT source_url,reference_json FROM ai_product_jobs WHERE id<>? AND instr(source_url,?)=1 AND reference_json<>'[]' ORDER BY updated_at DESC LIMIT 30")
      .bind(job.id,originPath).all<{source_url:string;reference_json:string}>()).results
      .filter(row=>sameSourceProduct(job.source_url,row.source_url)).slice(0,5)
      .flatMap(row=>JSON.parse(row.reference_json) as ReferencePhoto[]);
    const cache=new Map([...archived,...photos].flatMap(photo=>photo.digest&&photo.facts&&photo.modelVersion===version&&photo.facts.view!=='uncertain'
      ? [[photo.digest,Promise.resolve(photo.facts)] as const] : []));
    let blocked: ModelBalanceError|undefined;
    const results=await Promise.all(remaining.map(async ({photo,index})=>{
      try {
        const image=await readSourceImage(photo.url,settings.imageHosts);
        photo.calls??=[];
        const digest=await imageDigest(image.bytes);
        let analysis=cache.get(digest);
        if(!analysis){
          analysis=visualProvider(settings,key,entry=>photo.calls?.push(entry)).analyze(image);
          cache.set(digest,analysis);
        }
        const facts=await analysis;
        const objectKey=`ai-reference/${job.id}/${index}`;
        await env.FILES.put(objectKey,image.bytes,{httpMetadata:{contentType:image.type,cacheControl:'private, no-store'}});
        photo.objectKey=objectKey;
        photo.facts=facts;
        photo.digest=digest;
        photo.modelVersion=version;
        return false;
      } catch(error){
        delete photo.facts;
        if(error instanceof ModelBalanceError){blocked=error;return false;}
        if(error instanceof RetryableSourceError && job.retries<3) return true;
        photo.error=workflowError(error);
        return false;
      }
    }));
    if(blocked||results.some(Boolean)){
      await env.DB.prepare("UPDATE ai_product_jobs SET reference_json=? WHERE id=? AND lease=?")
        .bind(JSON.stringify(photos),job.id,lease).run();
      if(blocked)throw blocked;
      throw new RetryableSourceError('来源图片或视觉服务暂时不可用，稍后重试。');
    }
    const pending=photos.some(photo=>!photo.facts&&!photo.error);
    await env.DB.prepare("UPDATE ai_product_jobs SET reference_json=?,stage=?,status='queued',error=NULL,lease=NULL,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND lease=?")
      .bind(JSON.stringify(photos),pending?'reference':'copy',job.id,lease).run();
    return;
  }
  if(job.stage!=='copy') return;
  const identity=source.editorial?.identity;
  const neighbors=identity?.team&&identity.year ? (await env.DB.prepare(
    'SELECT p.name, substr(p.description,1,1200) AS description,j.source_url FROM products p LEFT JOIN ai_product_jobs j ON j.product_id=p.id WHERE p.release_year=? AND instr(lower(p.name),lower(?))>0 ORDER BY p.id DESC LIMIT 32')
    .bind(Number(identity.year),identity.team).all<{name:string;description:string|null;source_url:string|null}>()).results
    .filter(row=>!sameSourceProduct(job.source_url,row.source_url)).slice(0,24)
    .map(({name,description})=>({name,description})) : [];
  let editorial;
  try { editorial=await advanceEditorial(settings,key,source,photos,neighbors); }
  catch(error){
    if(error instanceof ModelBalanceError&&source.editorial)await env.DB.prepare('UPDATE ai_product_jobs SET source_json=? WHERE id=? AND lease=?')
      .bind(JSON.stringify(source),job.id,lease).run();
    throw error;
  }
  source.editorial=editorial;
  if(!editorial.audit||editorial.regenerate){
    await env.DB.prepare("UPDATE ai_product_jobs SET source_json=?,status='queued',error=NULL,lease=NULL,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND lease=?")
      .bind(JSON.stringify(source),job.id,lease).run();
    return;
  }
  const copy=editorialCopy(editorial,settings.banned);
  if(!copy) throw new Error('缺少商品策划结果，请重试。');
  if(editorial.audit&&(copy.titleChanged||copy.descriptionChanged)) {
    const prior=editorial.audit;
    const dropped=(grade:typeof prior.title)=>({...grade,score:null,dimensions:[],issues:[...grade.issues,'保存内容经过安全修正，需要重新核对。']});
    editorial.audit={...prior,requiresReview:true,issues:[...prior.issues,'部分内容保存为安全草稿，原审核仅适用于修正前版本。'],
      title:copy.titleChanged?dropped(prior.title):prior.title,description:copy.descriptionChanged?dropped(prior.description):prior.description};
  }
  const altCounts=new Map<string,number>();
  for(const photo of photos){
    const alt=photo.facts?.alt.trim().toLowerCase();
    if(alt)altCounts.set(alt,(altCounts.get(alt)??0)+1);
  }
  if(editorial.audit&&[...altCounts.values()].some(count=>count>1)){
    editorial.audit.issues.push('参考图存在相同 ALT 候选，请按图片编号分别核对。');
    editorial.audit.requiresReview=true;
  }
  const slug=await uniqueSlug(env.DB,copy.slug);
  const publicId=generatePublicId('product');
  const currency=getConfig().currency;
  const details=JSON.stringify({source:defaultProductDetailCopy,english:defaultProductDetailCopy});
  const wholesaleUsd=settings.draftWholesaleUsd??defaultDraftWholesaleUsd;
  const [base,...tiers]=wholesaleUsd;
  const description=aiProductDescription(copy.markdown,settings.policies,{price_cents:base,wholesale_prices:JSON.stringify(tiers),currency:'USD'});
  editorial.commercialIssues=auditCommercialCopy(description,settings.policies,wholesaleUsd);
  if(editorial.audit&&editorial.commercialIssues.length) {
    editorial.audit.issues.push(...editorial.commercialIssues);
    editorial.audit.requiresReview=true;
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO products(public_id,name,slug,description,price_cents,currency,active,release_year,seo_title,meta_description,detail_sections) SELECT ?,?,?,?,0,?,0,?,?,?,? WHERE EXISTS(SELECT 1 FROM ai_product_jobs WHERE id=? AND lease=? AND product_id IS NULL)")
      .bind(publicId,copy.name,slug,description,currency,copy.year,copy.seoTitle,copy.metaDescription,details,job.id,lease),
    env.DB.prepare("UPDATE ai_product_jobs SET product_id=(SELECT id FROM products WHERE public_id=?),source_json=?,stage='done',status='done',error=NULL,lease=NULL,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND lease=? AND product_id IS NULL")
      .bind(publicId,JSON.stringify({...source,detailReview:{markdown:copy.markdown,skipped:0,wholesaleUsd}}),job.id,lease),
  ]);
}

async function processImage() {
  const lease=crypto.randomUUID();
  const review=await env.DB.prepare("UPDATE ai_product_image_reviews SET state='running',lease=?,lease_until=unixepoch()+120,updated_at=CURRENT_TIMESTAMP WHERE image_id=(SELECT image_id FROM ai_product_image_reviews WHERE (state='queued' AND available_at<=unixepoch()) OR (state='running' AND lease_until<=unixepoch()) ORDER BY updated_at,image_id LIMIT 1) RETURNING *")
    .bind(lease).first<ImageReview>();
  if(!review)return;
  try {
    const row=await env.DB.prepare('SELECT i.image_key,j.reference_json FROM product_images i JOIN ai_product_jobs j ON j.product_id=i.product_id WHERE i.id=?')
      .bind(review.image_id).first<{image_key:string;reference_json:string}>();
    if(!row||row.image_key!==review.image_key) throw new Error('图片已更换，请重新提交识别。');
    const image=await env.BUCKET.get(row.image_key);
    if(!image||image.size>5*1024*1024)throw new Error('未找到可识别的商品图片，或图片超过 5 MB。');
    const bytes=new Uint8Array(await image.arrayBuffer());
    const type=productImageFormat(bytes);
    if(type!=='image/webp')throw new Error('请先上传真实 WebP 商品图片。');
    const [settings,key]=await Promise.all([workflowSettings(),modelKey()]);
    const references=JSON.parse(row.reference_json) as ReferencePhoto[];
    const digest=await imageDigest(bytes);
    const version=visionKey(settings);
    const previous=review.analysis_json?JSON.parse(review.analysis_json) as (ImageFacts & {digest?:string;modelVersion?:string;calls?:ModelCall[]}):undefined;
    const calls=[...(previous?.calls??[])];
    const cached=previous?.digest===digest&&previous.modelVersion===version&&previous.view!=='uncertain'?previous
      :references.find(photo=>photo.digest===digest&&photo.modelVersion===version&&photo.facts?.view!=='uncertain')?.facts;
    const facts=cached??await visualProvider(settings,key,entry=>calls.push(entry)).analyze({bytes,type});
    const match=matchReference(facts,references);
    await env.DB.prepare("UPDATE ai_product_image_reviews SET state='ready',analysis_json=?,reference_index=?,match_level=?,error=NULL,lease=NULL,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE image_id=? AND lease=?")
      .bind(JSON.stringify({...facts,digest,modelVersion:version,calls}),match.index,match.level,review.image_id,lease).run();
  } catch(error) {
    const retry=error instanceof RetryableSourceError && review.retries<3;
    await env.DB.prepare("UPDATE ai_product_image_reviews SET state=?,available_at=unixepoch()+?,retries=retries+?,error=?,lease=NULL,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE image_id=? AND lease=?")
      .bind(retry?'queued':'failed',retry?20*2**review.retries:0,retry?1:0,workflowError(error),review.image_id,lease).run();
  }
}

export async function runAiProductWork() {
  const lease=crypto.randomUUID();
  const job=await claimJob(lease);
  await Promise.all([
    processImage(),
    (async()=>{
      if(!job)return;
      await stepStatus(job,'running');
      try {
        await completeJob(job,lease);
        const current=await env.DB.prepare('SELECT stage,status FROM ai_product_jobs WHERE id=?').bind(job.id).first<Pick<WorkflowJob,'stage'|'status'>>();
        if(current?.status==='failed')await stepStatus(job,'failed');
        else if(current?.stage!==job.stage)await stepStatus(job,'done');
      }
      catch(error) {
        const retry=error instanceof RetryableSourceError && job.retries<3;
        const seconds=20*2**job.retries;
        await env.DB.prepare("UPDATE ai_product_jobs SET status=?,available_at=unixepoch()+?,retries=retries+?,error=?,lease=NULL,lease_until=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND lease=?")
          .bind(retry?'queued':'failed',retry?seconds:0,retry?1:0,workflowError(error),job.id,lease).run();
        await stepStatus(job,retry?'retrying':'failed');
      }
    })(),
  ]);
}

async function stepStatus(job: WorkflowJob, status: 'running'|'done'|'retrying'|'failed') {
  await env.DB.prepare(`INSERT INTO ai_product_steps(job_id,stage,status) VALUES (?,?,?)
    ON CONFLICT(job_id,stage) DO UPDATE SET status=excluded.status,updated_at=CURRENT_TIMESTAMP`)
    .bind(job.id,job.stage,status).run();
}

export async function dispatchAiWork(delaySeconds=0) {
  if(env.AI_PRODUCT_QUEUE) await env.AI_PRODUCT_QUEUE.send({kind:'drain'},{delaySeconds});
}

export async function drainAiProductQueue() {
  await runAiProductWork();
  const row=await env.DB.prepare(`SELECT MIN(ready) AS next FROM (
    SELECT available_at AS ready FROM ai_product_jobs WHERE status='queued'
    UNION ALL SELECT available_at FROM ai_product_image_reviews WHERE state='queued'
  )`).first<{next:number|null}>();
  if(row?.next!=null) await dispatchAiWork(Math.max(0, Math.min(300,row.next-Math.floor(Date.now()/1000))));
}
