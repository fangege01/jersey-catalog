import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { hashPassword } from '../src/features/auth/password.ts';

const dist=resolve('dist');
const mf=new Miniflare({host:'127.0.0.1',port:0,modules:true,modulesRoot:resolve(dist,'server'),scriptPath:resolve(dist,'server/entry.mjs'),
  assets:{directory:resolve(dist,'client'),binding:'ASSETS',routerConfig:{has_user_worker:true}},
  compatibilityDate:'2026-07-20',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET','FILES'],
  kvNamespaces:['SESSION'],bindings:{AUTH_SECRET:randomUUID()}});
try {
  const db=await mf.getD1Database('DB');
  for(const file of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort()){
    await db.batch(unstable_splitSqlQuery(readFileSync('migrations/'+file,'utf8')).map(sql=>db.prepare(sql)));
  }
  const password=randomUUID();
  await db.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES ('setup_complete','1'),('admin_password_hash',?),('site_content:about:en',?)")
    .bind(await hashPassword(password),JSON.stringify({aboutVersion:1,partnershipTitle:'Preserved partnership',seoTitle:'Existing About SEO'})).run();
  const origin=(await mf.ready).origin;
  const req=(path,init={})=>fetch(origin+path,{redirect:'manual',...init});
  const login=await req('/admin/login',{method:'POST',headers:{origin},body:new URLSearchParams({password})});
  const cookie=login.headers.getSetCookie().find(x=>x.startsWith('admin_session='))?.split(';')[0];
  assert.ok(cookie);
  const admin=locale=>'/admin/site-content?section=about&locale='+locale;
  const save=(locale,body)=>req(admin(locale),{method:'POST',headers:{origin,cookie},body:new URLSearchParams(body)});
  const company=(title,kicker,intro,body,imageAlt)=>({_action:'copy',group:'about-company-copy',title,kicker,intro,body,imageAlt});
  const en=company('Our Production Site','OUR PRODUCTION SITE','Short company introduction.','First paragraph.\n\nSecond paragraph.','Factory building front view');
  const zh=company('公司生产基地','运动服饰制造','公司简要介绍。','第一段介绍。\n\n第二段介绍。','工厂正面照片');
  for(const [locale,fields] of [['en',en],['zh-CN',zh]]){
    const result=await save(locale,fields);
    assert.equal(result.status,303,await result.text());
    assert.match(result.headers.get('location'),/#about-company-copy$/);
    const form=await req(admin(locale),{headers:{cookie}}).then(r=>r.text());
    assert.match(form,/<textarea rows="7"[^>]+name="body"/);
    assert.match(form,/#about-company-image/);
    assert.match(form,new RegExp(fields.title));
  }
  const hero=async path=>(await req(path).then(r=>r.text())).match(/<section[^>]+aria-labelledby="about-company"[\s\S]*?<\/section>/)?.[0]??'';
  const noImage=await hero('/about');
  assert.match(noImage,/Our Production Site/);
  assert.doesNotMatch(noImage,/OUR PRODUCTION SITE|about-hero-grid-with-photo/);
  assert.match(noImage,/<p[^>]*>First paragraph\.<\/p><p[^>]*>Second paragraph\.<\/p>/);
  const bucket=await mf.getR2Bucket('BUCKET');
  const key='media/about-layout-fixture.webp';
  await bucket.put(key,readFileSync('public/teal/supply-packing.webp'),{httpMetadata:{contentType:'image/webp'}});
  await db.prepare("INSERT INTO media(image_key,original_name,mime_type) VALUES (?,?,'image/webp')").bind(key,'Factory fixture.webp').run();
  const img=await save('en',{_action:'image',slot:'about',image:key});
  assert.equal(img.status,303,await img.text());
  assert.match(img.headers.get('location'),/#about-company-image$/);
  assert.equal((await req('/images/'+key)).status,200);
  const english=await hero('/about');
  const chinese=await hero('/zh/about');
  assert.doesNotMatch(english,/href="\/factory"/);
  assert.match(english,/Factory building front view/);
  assert.doesNotMatch(chinese,/href="\/zh\/factory"/);
  assert.match(chinese,/工厂正面照片/);
  assert.match(chinese,/运动服饰制造/);
  assert.match(english,/about-layout-fixture\.webp/);
  assert.match(chinese,/about-layout-fixture\.webp/);
  const about=await req('/about').then(r=>r.text());
  assert.match(about,/<title>Existing About SEO<\/title>/);
  assert.match(about,/Preserved partnership/);
  assert.doesNotMatch(await req('/contact').then(r=>r.text()),/id="about-company"/);
  console.log('About company copy and paragraph rendering, image replacement, locale isolation, SEO and partnership all passed.');
}finally{await mf.dispose();}

