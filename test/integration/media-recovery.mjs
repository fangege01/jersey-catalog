import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { Miniflare } from 'miniflare';
import { unstable_splitSqlQuery } from 'wrangler';
import { hashPassword } from '../../src/features/auth/password.ts';

const dist = resolve(process.env.CATALOG_TEST_DIST || 'dist');
const binary = readFileSync('public/teal/football-kits-540.webp');
const replacementBytes = readFileSync('public/teal/football-kits-900.webp');
const migrations = readdirSync('migrations').filter(file => file.endsWith('.sql')).sort();
const archiveMigration = migrations.findIndex(file => file.startsWith('0063_'));
assert.ok(archiveMigration > 0);

async function fixture(archiveAvailable = true) {
  const mf = new Miniflare({
    host: '127.0.0.1', port: 0, modules: true,
    scriptPath: resolve(dist, 'server/entry.mjs'), modulesRoot: resolve(dist, 'server'),
    assets: { directory: resolve(dist, 'client'), binding: 'ASSETS', routerConfig: { has_user_worker: true } },
    compatibilityDate: '2026-07-20', compatibilityFlags: ['nodejs_compat'],
    d1Databases: ['DB'], r2Buckets: archiveAvailable ? ['BUCKET','FILES'] : ['BUCKET'], kvNamespaces: ['SESSION'],
    bindings: { AUTH_SECRET: randomUUID() },
  });
  try {
    const db = await mf.getD1Database('DB');
    const bucket = await mf.getR2Bucket('BUCKET');
    const backup = archiveAvailable ? await mf.getR2Bucket('FILES') : null;
    const migrate = async file => db.batch(unstable_splitSqlQuery(readFileSync('migrations/'+file,'utf8')).map(sql => db.prepare(sql)));
    for (const file of migrations.slice(0, archiveMigration)) await migrate(file);
    await db.prepare("INSERT INTO media(image_key,original_name) VALUES ('media/older.webp','Unexpected name.webp')").run();
    await db.prepare("INSERT INTO media(image_key,original_name) VALUES ('media/import-journal.webp','Example.webp')").run();
    await db.prepare("INSERT INTO publication_upload_objects(object_key,task_id,source_hash,started_at,delete_after,state) VALUES ('media/import-journal.webp','fixture','fixture',unixepoch(),unixepoch()+2000,'attached')").run();
    for (const file of migrations.slice(archiveMigration)) await migrate(file);
    const migrated = await db.prepare("SELECT public_id,origin FROM media WHERE image_key='media/older.webp'").first();
    assert.match(migrated.public_id,/^med_[0-9a-f]{10}$/);
    assert.equal(migrated.origin,'unknown');
    assert.equal(await db.prepare("SELECT origin FROM media WHERE image_key='media/import-journal.webp'").first('origin'),'catalog_import');
    const password = randomUUID();
    await db.prepare("INSERT INTO settings(key,value) VALUES ('setup_complete','1'),('admin_password_hash',?)").bind(await hashPassword(password)).run();
    const origin = (await mf.ready).origin;
    const route = (path,options={}) => fetch(origin+path,{redirect:'manual',...options});
    const login = await route('/admin/login',{method:'POST',headers:{origin},body:new URLSearchParams({password})});
    const cookie = login.headers.getSetCookie().find(value => value.startsWith('admin_session='))?.split(';')[0];
    assert.ok(cookie);
    const get = path => route(path,{headers:{cookie}});
    const post = (path,data,accept='') => route(path,{method:'POST',headers:{origin,cookie,accept},body:data instanceof FormData ? data : new URLSearchParams(data)});
    const add = async (id,name=id) => {
      const key='media/'+id+'.webp';
      await bucket.put(key,binary,{httpMetadata:{contentType:'image/webp'}});
      await db.prepare("INSERT INTO media(public_id,image_key,original_name,mime_type,size_bytes) VALUES (?,?,?,'image/webp',?)")
        .bind(id,key,name,binary.length).run();
      return key;
    };
    const archive = id => db.prepare('SELECT * FROM media_removals WHERE public_id=?').bind(id).first();
    return {mf,db,bucket,backup,get,post,add,archive,origin,cookie,migrated};
  } catch (error) { await mf.dispose(); throw error; }
}

const shop = await fixture();
try {
  const {db,bucket,backup,get,post,add,archive,migrated,origin,cookie} = shop;
  const photos = Object.fromEntries(await Promise.all(
    ['aaaaaaaaaa','bbbbbbbbbb','cccccccccc','dddddddddd','eeeeeeeeee','ffffffffff','gggggggggg','hhhhhhhhhh','jjjjjjjjjj']
      .map(async token => ['med_'+token,await add('med_'+token)]),
  ));
  await db.batch([
    db.prepare("INSERT INTO settings(key,value) VALUES ('site_image:home-slide:000000001',?),('site_image:about',?)").bind(photos.med_aaaaaaaaaa,photos.med_bbbbbbbbbb),
    db.prepare("INSERT INTO products(public_id,name,slug,price_cents,active,image_key) VALUES ('prod_aaaaaaaaaa','Gallery jersey','gallery-jersey',1200,1,?)").bind(photos.med_cccccccccc),
    db.prepare("INSERT INTO product_images(public_id,product_id,image_key,alt) SELECT 'pimg_aaaaaaaaaa',id,?,'Jersey side view' FROM products WHERE slug='gallery-jersey'").bind(photos.med_dddddddddd),
    db.prepare("INSERT INTO storefront_showcase_items(section,image_id,title_en,title_zh,alt_en,alt_zh,visible) SELECT 'cases',id,'Case fixture','案例测试','Team case photo','客户合影',1 FROM media WHERE public_id='med_eeeeeeeeee'"),
    db.prepare("INSERT INTO product_image_url_aliases(alias_key,image_key) VALUES ('seo/old-customer-photo.webp',?)").bind(photos.med_ffffffffff),
  ]);
  const usedHtml = await (await get('/admin/media?usage=used&mime=image%2Fwebp')).text();
  assert.match(usedHtml,/首页首屏图/);
  assert.match(usedHtml,/公司介绍 · 工厂图片/);
  assert.match(usedHtml,/Gallery jersey · 相册/);
  assert.match(usedHtml,/案例测试/);
  assert.match(usedHtml,/Jersey side view/);
  assert.match(usedHtml,/历史 SEO 图片链接/);
  assert.doesNotMatch(usedHtml,/med_gggggggggg/);

  for (const token of ['aaaaaaaaaa','bbbbbbbbbb','cccccccccc','dddddddddd','eeeeeeeeee','ffffffffff']) {
    const id='med_'+token;
    const response=await post('/api/admin/media/'+id,{_action:'delete'},'application/json');
    assert.equal(response.status,409);
    assert.ok(await bucket.head(photos[id]));
    assert.equal(await archive(id),null);
  }
  const single='med_gggggggggg';
  const route='/api/admin/media/'+single;
  const notConfirmed = await post(route,{_action:'delete'});
  assert.match(decodeURIComponent(notConfirmed.headers.get('location')),/确认/);
  assert.ok(await bucket.head(photos[single]));
  const deletion = await post(route,{_action:'delete',confirm_removal:'1'});
  assert.match(decodeURIComponent(deletion.headers.get('location')),/回收备份/);
  assert.equal(await bucket.head(photos[single]),null);
  assert.equal(await db.prepare('SELECT id FROM media WHERE public_id=?').bind(single).first(),null);
  const entry=await archive(single);
  assert.equal(entry.state,'archived');
  assert.deepEqual(Buffer.from(await (await backup.get(entry.backup_key)).arrayBuffer()),binary);
  assert.notEqual((await get('/images/'+entry.backup_key)).status,200,'private backup is not publicly served');
  const restore=await post('/api/admin/media/manage',{action:'restore',removal_id:single});
  assert.match(decodeURIComponent(restore.headers.get('location')),/原地址/);
  assert.ok(await bucket.head(photos[single]));
  assert.equal(await archive(single),null);

  const batch=await post('/api/admin/media/manage',[
    ['action','delete'],['confirm_removal','1'],['selected','med_hhhhhhhhhh'],
    ['selected','med_jjjjjjjjjj'],['selected','med_aaaaaaaaaa'],['filter_usage','unused'],
  ]);
  assert.match(decodeURIComponent(batch.headers.get('location')),/跳过/);
  assert.match(batch.headers.get('location'),/usage=unused/);
  assert.equal(await bucket.head(photos.med_hhhhhhhhhh),null);
  assert.equal(await bucket.head(photos.med_jjjjjjjjjj),null);
  assert.ok(await bucket.head(photos.med_aaaaaaaaaa));

  await post('/api/admin/media/manage',{action:'mark-legacy',selected:migrated.public_id,confirm_removal:'1'});
  const proven=await(await get('/admin/media?origin=legacy_import')).text();
  assert.match(proven,/Unexpected name\.webp/);
  assert.doesNotMatch(proven,/import-journal\.webp/);
  for (const path of ['/','/zh','/about','/zh/about','/products/gallery-jersey']) {
    const response=await get(path);
    assert.equal(response.status,200,path);
    const html=await response.text();
    assert.match(html,/med_[a-f]{10}\.webp/,path);
  }

  const legacyId = 'med_old-site_case_1';
  const legacyKey = await add(legacyId, 'customer-case-1.webp');
  const legacyDeletion = await fetch(origin+'/api/admin/media/'+legacyId, { method:'POST',redirect:'manual',
    headers:{origin,cookie,'x-fxf-admin-mutation':'1'},body:new URLSearchParams({_action:'delete',confirm_removal:'1'}) });
  assert.equal(legacyDeletion.status,200);
  assert.match((await legacyDeletion.json()).message,/回收备份/);
  assert.equal(await bucket.head(legacyKey),null);
  assert.equal((await archive(legacyId)).state,'archived');
  await post('/api/admin/media/manage',{action:'restore',removal_id:legacyId});
  assert.ok(await bucket.head(legacyKey));
  const legacyBatch = await post('/api/admin/media/manage',{action:'delete',confirm_removal:'1',selected:legacyId});
  assert.match(new URL(legacyBatch.headers.get('location'), origin).searchParams.get('success'),/已删除 1 张/);
  assert.equal(await bucket.head(legacyKey),null);

  const mediaId = 'med_dddddddddd';
  const oldKey = photos[mediaId];
  const stored = () => db.prepare('SELECT * FROM media WHERE public_id=?').bind(mediaId).first();
  const original = await stored();
  const gallery = () => db.prepare("SELECT id,position,image_key,alt FROM product_images WHERE public_id='pimg_aaaaaaaaaa'").first();
  const originalGallery = await gallery();
  const oldAlias = 'seo/pimg_aaaaaaaaaa/0123456789abcdef0123/older-gallery.webp';
  await db.batch([
    db.prepare("UPDATE products SET image_key=?,description=? WHERE slug='gallery-jersey'").bind(oldKey,`![Original description](/images/${oldKey})`),
    db.prepare("INSERT INTO settings(key,value) VALUES ('site_image:home-slide:000000002',?)").bind(oldKey),
    db.prepare("INSERT INTO product_image_translations(image_id,locale,image_key,alt_text,image_title,caption) VALUES (?,'zh-CN',?,'球衣侧面','','')").bind(originalGallery.id,oldKey),
    db.prepare("INSERT INTO ai_product_image_reviews(image_id,image_key,state,reviewed_alt) VALUES (?,?,'ready','Jersey side view')").bind(originalGallery.id,oldKey),
    db.prepare('INSERT INTO product_image_url_aliases(alias_key,image_key) VALUES (?,?)').bind(oldAlias,oldKey),
  ]);
  const mediaHtml = await (await get('/admin/media?usage=used')).text();
  assert.match(mediaHtml,/data-media-replacement/);
  const replace = async (file, expected = oldKey) => {
    const data = new FormData();
    data.set('_action','replace');
    data.set('expected_key',expected);
    data.set('replacement',file);
    return post('/api/admin/media/'+mediaId,data,'application/json');
  };
  assert.equal((await replace(new File(['invalid'],'fake.webp',{type:'image/webp'}))).status,422);
  assert.equal((await stored()).image_key,oldKey);
  const file = new File([replacementBytes],'replacement.webp',{type:'image/webp'});
  const replaced = await replace(file);
  assert.equal(replaced.status,200,await replaced.clone().text());
  const updated = await stored();
  assert.equal(updated.id,original.id);
  assert.notEqual(updated.image_key,oldKey);
  assert.equal(updated.original_name,'replacement.webp');
  assert.deepEqual(await gallery(),{...originalGallery,image_key:updated.image_key});
  assert.equal(await db.prepare("SELECT value FROM settings WHERE key='site_image:home-slide:000000002'").first('value'),updated.image_key);
  assert.deepEqual(await db.prepare('SELECT image_key,alt_text FROM product_image_translations WHERE image_id=?').bind(originalGallery.id).first(),
    {image_key:updated.image_key,alt_text:'球衣侧面'});
  assert.equal(await db.prepare('SELECT reviewed_alt FROM ai_product_image_reviews WHERE image_id=? AND image_key=?').bind(originalGallery.id,updated.image_key).first('reviewed_alt'),'Jersey side view');
  assert.deepEqual(await db.prepare("SELECT image_key,description FROM products WHERE slug='gallery-jersey'").first(),
    {image_key:updated.image_key,description:`![Original description](/images/${updated.image_key})`});
  assert.deepEqual(Buffer.from(await (await bucket.get(updated.image_key)).arrayBuffer()),replacementBytes);
  const oldImage = await get('/images/'+oldAlias);
  assert.equal(oldImage.status,200);
  assert.ok(Buffer.from(await oldImage.arrayBuffer()).equals(binary));
  assert.ok((await (await get('/')).text()).includes(updated.image_key));
  const productHtml = await (await get('/products/gallery-jersey')).text();
  assert.ok(productHtml.includes(updated.image_key));
  assert.match(productHtml,/alt="Jersey side view"/);
  assert.equal((await replace(file)).status,409);
  assert.equal((await post('/api/admin/media/'+mediaId,{_action:'delete'},'application/json')).status,409);
} finally { await shop.mf.dispose(); }

const failed = await fixture(false);
try {
  const id='med_zzzzzzzzzz';
  const key=await failed.add(id);
  const response=await failed.post('/api/admin/media/'+id,{_action:'delete'},'application/json');
  assert.equal(response.status,202);
  assert.match((await response.json()).warning,/清理尚未完成/);
  const row=await failed.archive(id);
  assert.equal(row.state,'failed');
  assert.match(row.last_error,/失败/);
  assert.ok(await failed.bucket.head(key),'must preserve the source if there is no private backup');
  assert.match(await (await failed.get('/admin/media')).text(),/清理失败/);
  const recovered=await failed.post('/api/admin/media/manage',{action:'restore',removal_id:id});
  assert.match(decodeURIComponent(recovered.headers.get('location')),/原地址/);
  assert.ok(await failed.bucket.head(key));
} finally { await failed.mf.dispose(); }

console.log('Media recovery integration passed: legacy public IDs and provenance, all reference guards, confirmation, archive isolates R2 copies, restoration, partial batch, filters, bilingual pages and explicit storage failure.');
