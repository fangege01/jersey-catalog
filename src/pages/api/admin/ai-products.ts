import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getConfig } from '../../../config';
import { getProduct } from '../../../features/products/db';
import { testText, testVision } from '../../../features/ai-products/modelProbe';
import { classifyLinks, collectProduct, type SourceProduct } from '../../../features/ai-products/source';
import { modelKey, rotateModelKeys, saveModelTests, updateWorkflowSettings, workflowSettings } from '../../../features/ai-products/settings';
import { dispatchAiWork, queueSources, workflowError, type ReferencePhoto, type WorkflowJob } from '../../../features/ai-products/workflow';
import { confirmImageAlt, queueProductImages } from '../../../features/ai-products/review';
import { refreshSeoCopy, rewriteSourceDetails } from '../../../features/ai-products/models';

const home='/admin/imports';
const endpoint=(job?:string)=>job?home+'?job='+encodeURIComponent(job):home;
const withMessage=(path:string,field:'success'|'error',message:string)=>{
  const [route,query]=path.split('?');
  const params=new URLSearchParams(query);params.set(field,message);
  return route+'?'+params.toString();
};

export const GET:APIRoute=async({url})=>{
  if(!getConfig().features.catalogOnly)return new Response(null,{status:404});
  const index=url.searchParams.get('reference');
  if(index!==null){
    const id=url.searchParams.get('job')??'';
    if(!/^[a-f0-9-]{36}$/u.test(id)||!/^\d{1,2}$/u.test(index))return new Response(null,{status:404});
    const json=await env.DB.prepare('SELECT reference_json FROM ai_product_jobs WHERE id=?').bind(id).first<string>('reference_json');
    const reference=json?(JSON.parse(json) as ReferencePhoto[])[Number(index)]:undefined;
    if(!reference?.objectKey || !reference.objectKey.startsWith('ai-reference/'+id+'/')) return new Response(null,{status:404});
    const object=await env.FILES.get(reference.objectKey);
    const type=object?.httpMetadata?.contentType;
    if(!object || object.size>5*1024*1024 || !type || !['image/webp','image/jpeg','image/png'].includes(type)) return new Response(null,{status:404});
    return new Response(await object.arrayBuffer(),{headers:{
      'content-type':type,'cache-control':'private, no-store','x-content-type-options':'nosniff',
    }});
  }
  const jobs=await env.DB.prepare('SELECT id,status,stage,error FROM ai_product_jobs ORDER BY updated_at DESC LIMIT 60').all();
  return Response.json(jobs.results,{headers:{'cache-control':'no-store'}});
};

export const POST:APIRoute=async({request,redirect})=>{
  if(!getConfig().features.catalogOnly)return new Response(null,{status:404});
  const form=await request.formData();
  const action=String(form.get('action')??'');
  const rawId=String(form.get('job')??'');
  const jobId=/^[a-f0-9-]{36}$/u.test(rawId)?rawId:undefined;
  const detail=jobId&&!['retry','discard'].includes(action)?endpoint(jobId):home;
  const path=['settings','test','rotate-keys'].includes(action)?home+'?tab=settings':detail;
  const success=(message:string)=>redirect(withMessage(path,'success',message),303);
  const run=async()=>await dispatchAiWork();
  try{
    if(['settings','test','rotate-keys'].includes(action)){
      if(action==='settings') await updateWorkflowSettings(form);
      if(action==='rotate-keys') await rotateModelKeys();
      const [settings,key]=await Promise.all([workflowSettings(),modelKey()]);
      const [text,vision]=await Promise.allSettled([
        testText(settings,key),
        testVision(settings,key),
      ]);
      const stamp=(result:PromiseSettledResult<void>)=>
        result.status==='rejected'?workflowError(result.reason):'已连接';
      const test={at:new Date().toISOString(),text:stamp(text),vision:stamp(vision)};
      if(!(await saveModelTests(settings,test))){
        throw new Error('模型设置已经修改，请重新测试。');
      }
      if(test.text!=='已连接'||test.vision!=='已连接')throw new Error('连接测试未通过，请查看各模型的测试结果。');
      return success('文字生成和图片识别测试均通过。');
    }
    if(action==='submit'){
      if(!env.AI_PRODUCT_QUEUE) throw new Error('隔离 Worker 尚未配置商品任务队列。');
      const {hosts,test}=await workflowSettings();
      if(test?.text!=='已连接'||test.vision!=='已连接') throw new Error('请先通过文字和视觉模型测试。');
      const raw=String(form.get('links')??'');
      if(raw.length>24_000)throw new Error('提交的链接内容太长。');
      const {links,invalid,duplicate}=classifyLinks(raw,hosts);
      if(!links.length)throw new Error('没有有效链接，请确认已将来源主机加入允许列表。');
      const inserted=await queueSources(links);
      if(inserted)await run();
      return success('已提交 '+inserted+' 个任务，重复 '+(duplicate+links.length-inserted)+' 个，无效 '+invalid+' 个。');
    }
    if(action==='discard-many'){
      const ids=[...new Set(form.getAll('jobs').map(String).filter(id=>/^[a-f0-9-]{36}$/u.test(id)))];
      if(!ids.length||ids.length>30)throw new Error('请选择 1 至 30 个待处理或失败的任务。');
      const changes=await env.DB.batch<{id:string;reference_json:string}>(ids.map(id=>
        env.DB.prepare("DELETE FROM ai_product_jobs WHERE id=? AND product_id IS NULL AND status IN ('queued','failed') RETURNING id,reference_json").bind(id)));
      const removed=changes.flatMap(change=>change.results);
      const keys=removed.flatMap(row=>(JSON.parse(row.reference_json) as ReferencePhoto[])
        .map(photo=>photo.objectKey)
        .filter((key):key is string=>!!key&&key.startsWith('ai-reference/'+row.id+'/')));
      if(keys.length) {
        try { await env.FILES.delete(keys); }
        catch { throw new Error('任务记录已删除，但部分私有参考文件未清理，请检查 R2。'); }
      }
      return success('已删除 '+removed.length+' 个任务。');
    }
    if(!jobId)throw new Error('找不到该任务。');
    const job=await env.DB.prepare('SELECT * FROM ai_product_jobs WHERE id=?').bind(jobId).first<WorkflowJob>();
    if(!job)throw new Error('找不到该任务。');
    const references=JSON.parse(job.reference_json) as ReferencePhoto[];
    if(action==='retry'){
      const balance=/HTTP 402/u.test(job.error??'');
      const recoverImages=balance&&references.some(photo=>!photo.facts&&/HTTP 402/u.test(photo.error??''));
      const reset=references.map(photo=>({...photo,error:!balance||/HTTP 402/u.test(photo.error??'')?undefined:photo.error}));
      const updated=await env.DB.prepare("UPDATE ai_product_jobs SET status='queued',stage=?,reference_json=?,lease=NULL,lease_until=NULL,error=NULL,retries=0,available_at=unixepoch(),attempts=attempts+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='failed' AND product_id IS NULL")
        .bind(recoverImages?'reference':job.stage,JSON.stringify(reset),jobId).run();
      if(!updated.meta.changes)throw new Error('当前任务不能重试。');
      await run();
      return success('任务已重新排队。');
    }
    if(action==='manual'){
      const title=String(form.get('title')??'').trim();
      const description=String(form.get('description')??'').trim();
      if(!title||title.length>300||!description||description.length>8000)throw new Error('请填写原始标题和真实商品描述。');
      const data:SourceProduct={title,description,facts:{},images:[],offers:[]};
      const updated=await env.DB.prepare("UPDATE ai_product_jobs SET source_json=?,reference_json='[]',status='queued',stage='copy',error=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='failed' AND stage='source' AND product_id IS NULL")
        .bind(JSON.stringify(data),jobId).run();
      if(!updated.meta.changes)throw new Error('只有采集失败且未生成草稿的任务可补充资料。');
      await run();
      return success('资料已提交，正在等待生成文案。');
    }
    const product=job.product_id?await getProduct(env.DB,job.product_id):null;
    if(!product||product.active)throw new Error('此操作仅适用于待发布商品。');
    if(action==='refresh-description'){
      const [settings,key]=await Promise.all([workflowSettings(),modelKey()]);
      if(settings.test?.text!=='已连接')throw new Error('请先通过 DeepSeek 文字模型测试。');
      const existing=JSON.parse(job.source_json??'null') as SourceProduct|null;
      if(!existing)throw new Error('没有可更新的来源资料。');
      const fresh=await collectProduct(job.source_url,settings.hosts,settings.imageHosts);
      const detailReview=await rewriteSourceDetails(settings,key,fresh);
      if(!detailReview?.markdown)throw new Error('来源页没有可改写的商品详情正文，请人工补充。');
      const updated=await env.DB.prepare(`UPDATE ai_product_jobs SET source_json=?,updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND source_json IS ? AND EXISTS(SELECT 1 FROM products WHERE id=product_id AND active=0)`)
        .bind(JSON.stringify({...existing,description:fresh.description,details:fresh.details,detailReview}),jobId,job.source_json).run();
      if(!updated.meta.changes)throw new Error('任务已变化，请刷新后重试。');
      return success('已重新读取来源并生成正文建议，请核对后使用。');
    }
    if(action==='refresh-seo'){
      const source=JSON.parse(job.source_json??'null') as SourceProduct|null;
      if(!source)throw new Error('缺少来源资料，无法保存 SEO 建议。');
      const [settings,key]=await Promise.all([workflowSettings(),modelKey()]);
      if(settings.test?.text!=='已连接')throw new Error('请先通过 DeepSeek 文字模型测试。');
      const copy=await refreshSeoCopy(settings,key,product.name,product.description);
      const {name,description,seo_title,meta_description}=product;
      const updated=await env.DB.prepare('UPDATE ai_product_jobs SET source_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND source_json IS ?')
        .bind(JSON.stringify({...source,seoSuggestion:{...copy,baseline:{name,description,seo_title,meta_description}}}),jobId,job.source_json).run();
      if(!updated.meta.changes)throw new Error('任务已变化，请刷新后重试。');
      return success('SEO 建议已生成，请核对后应用。');
    }
    if(action==='apply-seo'){
      const source=JSON.parse(job.source_json??'null') as SourceProduct|null;
      const copy=source?.seoSuggestion;
      if(!copy)throw new Error('请先生成 SEO 建议。');
      const {name,description,seo_title,meta_description}=copy.baseline;
      const updated=await env.DB.prepare(`UPDATE products SET name=?,seo_title=?,meta_description=?
        WHERE id=? AND active=0 AND name=? AND description IS ? AND seo_title IS ? AND meta_description IS ?
        AND EXISTS(SELECT 1 FROM ai_product_jobs WHERE id=? AND product_id=? AND source_json IS ?)`)
        .bind(copy.name,copy.seoTitle,copy.metaDescription,product.id,name,description,seo_title,meta_description,jobId,product.id,job.source_json).run();
      if(!updated.meta.changes)throw new Error('草稿已被修改，请刷新后重试。');
      return success('商品标题和 SEO 文案已更新，请核对新标题。');
    }
    if(action==='analyze'){
      await queueProductImages(product.id,String(form.get('image')??'')||undefined);
      await run();
      return success('图片已加入识别队列。已有 ALT 会保留到你确认。');
    }
    if(action==='confirm-alt'){
      const source=JSON.parse(job.source_json??'null') as SourceProduct|null;
      await confirmImageAlt(product,form,source?.package?.alts.length??references.length);
      return success('图片 ALT 已确认并保存。');
    }
    if(action==='refresh-price'){
      const {hosts,imageHosts}=await workflowSettings();
      const fresh=await collectProduct(job.source_url,hosts,imageHosts);
      const existing=JSON.parse(job.source_json??'null') as SourceProduct|null;
      if(!existing)throw new Error('没有可更新的来源资料。');
      await env.DB.prepare('UPDATE ai_product_jobs SET source_json=?,updated_at=CURRENT_TIMESTAMP WHERE id=?')
        .bind(JSON.stringify({...existing,offers:fresh.offers}),jobId).run();
      return success('参考价格已重新读取，商品售价由你确认。');
    }
    throw new Error('不支持此操作。');
  }catch(error){return redirect(withMessage(path,'error',workflowError(error)),303);}
};
