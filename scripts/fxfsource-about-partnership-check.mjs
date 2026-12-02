import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { hashPassword } from '../src/features/auth/password.ts';

const dist = resolve('dist');
const mf = new Miniflare({
  host:'127.0.0.1',port:0,modules:true,modulesRoot:resolve(dist,'server'),scriptPath:resolve(dist,'server/entry.mjs'),
  assets:{directory:resolve(dist,'client'),binding:'ASSETS',routerConfig:{has_user_worker:true}},
  compatibilityDate:'2026-07-20',compatibilityFlags:['nodejs_compat'],
  d1Databases:['DB'],r2Buckets:['BUCKET','FILES'],kvNamespaces:['SESSION'],bindings:{AUTH_SECRET:randomUUID()},
});
try {
  const db=await mf.getD1Database('DB');
  for(const file of readdirSync('migrations').filter(x=>x.endsWith('.sql')).sort()){
    await db.batch(unstable_splitSqlQuery(readFileSync('migrations/'+file,'utf8')).map(sql=>db.prepare(sql)));
  }
  const password=randomUUID();
  await db.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES ('setup_complete','1'),('admin_password_hash',?),('site_content:about:en',?)")
    .bind(await hashPassword(password),JSON.stringify({aboutVersion:1,title:'Existing Company Heading',seoTitle:'Existing About SEO'})).run();
  const origin=(await mf.ready).origin;
  const request=(path,init={})=>fetch(origin+path,{redirect:'manual',...init});
  const page=async path=>{
    const response=await request(path);
    assert.equal(response.status,200,path);
    return response.text();
  };
  const block=html=>html.match(/<section[^>]+aria-labelledby="about-partnership"[\s\S]*?<\/section>/)?.[0]??'';
  const english=await page('/about');
  const chinese=await page('/zh/about');
  assert.match(english,/Existing Company Heading/);
  assert.match(english,/<title>Existing About SEO<\/title>/);
  assert.match(block(english),/Why Work With Us/);
  assert.match(block(chinese),/为什么选择与我们合作/);
  assert.equal([...block(english).matchAll(/<li /g)].length,6);
  assert.equal([...block(chinese).matchAll(/<li /g)].length,6);
  assert.ok(english.indexOf('id="about-audience"')<english.indexOf('id="about-partnership"'));
  assert.equal(block(await page('/contact')),'');
  const login=await request('/admin/login',{method:'POST',headers:{origin},body:new URLSearchParams({password})});
  const cookie=login.headers.getSetCookie().find(x=>x.startsWith('admin_session='))?.split(';')[0];
  assert.ok(cookie);
  const getAdmin=async lang=>request('/admin/site-content?section=about&locale='+lang,{headers:{cookie}}).then(r=>r.text());
  const post=(lang,fields)=>request('/admin/site-content?section=about&locale='+lang,{method:'POST',headers:{origin,cookie},body:new URLSearchParams({_action:'copy',group:'about-partnership-copy',...fields})});
  const en={partnershipKicker:'Partner with FXF',partnershipTitle:'Working With FXF',partnershipBenefit1:'Order Options for Teams',partnershipBenefit2:'Custom Jerseys',partnershipBenefit3:'Quality Checks',partnershipBenefit4:'Shipping Support',partnershipBenefit5:'Our Factory',partnershipBenefit6:'Bulk Quotes'};
  const zh={partnershipKicker:'团队合作',partnershipTitle:'与 FXF 合作',partnershipBenefit1:'多种订单选项',partnershipBenefit2:'球衣定制',partnershipBenefit3:'质量检查',partnershipBenefit4:'国际配送',partnershipBenefit5:'自有工厂',partnershipBenefit6:'批量报价'};
  assert.match(await getAdmin('en'),/保存合作优势/);
  const invalid=await post('en',{...en,partnershipBenefit4:''});
  assert.equal(invalid.status,400);
  assert.match(block(await page('/about')),/Why Work With Us/);
  for(const [lang,values] of [['en',en],['zh-CN',zh]]){
    const response=await post(lang,values);
    assert.equal(response.status,303,await response.text());
    assert.match(response.headers.get('location'),/saved=1/);
    const persisted=await db.prepare('SELECT value FROM settings WHERE key=?').bind('site_content:about:'+lang).first('value');
    for(const [field,value] of Object.entries(values)) assert.equal(JSON.parse(persisted)[field],value);
    assert.match(await getAdmin(lang),new RegExp(values.partnershipTitle));
  }
  const updated=await page('/about');
  const zhUpdated=await page('/zh/about');
  assert.match(block(updated),/Working With FXF/);
  assert.match(block(zhUpdated),/与 FXF 合作/);
  assert.doesNotMatch(block(updated),/与 FXF 合作/);
  assert.match(updated,/Existing Company Heading/);
  assert.match(updated,/<title>Existing About SEO<\/title>/);
  console.log('About partnership defaults, six cards, locale isolation, admin save/reload, invalid input, contact isolation and existing SEO passed.');
} finally {
  await mf.dispose();
}
