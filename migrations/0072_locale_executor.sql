-- All execution is opt-in. Source edits coalesce before fan-out.
CREATE TABLE locale_policy (
 id INTEGER PRIMARY KEY CHECK(id=1), automatic INTEGER NOT NULL DEFAULT 0,
 allow_reviewed INTEGER NOT NULL DEFAULT 0, running INTEGER NOT NULL DEFAULT 0, model TEXT NOT NULL DEFAULT '',
 daily_micros INTEGER NOT NULL DEFAULT 0, input_rate INTEGER NOT NULL DEFAULT 0,
 output_rate INTEGER NOT NULL DEFAULT 0, busy_until INTEGER NOT NULL DEFAULT 0
);
INSERT INTO locale_policy(id) VALUES(1);
CREATE TABLE locale_changes(entity TEXT,public_id TEXT,version TEXT NOT NULL,PRIMARY KEY(entity,public_id));
ALTER TABLE locale_queue ADD COLUMN priority INTEGER NOT NULL DEFAULT 0;
ALTER TABLE locale_queue ADD COLUMN paused INTEGER NOT NULL DEFAULT 0;
ALTER TABLE locale_queue ADD COLUMN checkpoint TEXT;
ALTER TABLE locale_queue ADD COLUMN issue TEXT;
CREATE TABLE locale_usage (
 lease TEXT PRIMARY KEY, locale TEXT,entity TEXT,public_id TEXT,revision INTEGER,model TEXT,
 started INTEGER,finished INTEGER,attempt INTEGER,result TEXT,reserved INTEGER,
 input_tokens INTEGER,output_tokens INTEGER,cost_micros INTEGER
);
CREATE INDEX locale_daily ON locale_usage(started);
CREATE INDEX locale_review_title ON storefront_translations(locale,entity,title);
CREATE INDEX locale_active_lease ON locale_queue(available) WHERE lease IS NOT NULL;
CREATE INDEX locale_active_jobs ON locale_publications(status) WHERE status='running';
CREATE INDEX locale_priority ON locale_queue(paused,priority DESC,available) WHERE available<253402300799;
CREATE TRIGGER intl_products_INSERT AFTER INSERT ON products
WHEN NEW.public_id IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='product' AND public_id=NEW.public_id;
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'product',NEW.public_id,hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE TRIGGER intl_products_UPDATE AFTER UPDATE OF name,description,slug,active,seo_title,meta_description,detail_sections,import_seo_json,team,image_key,release_year,catalog_category_id,product_type,sleeve_type,product_tags ON products
WHEN (OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description OR OLD.slug IS NOT NEW.slug OR OLD.active IS NOT NEW.active OR OLD.seo_title IS NOT NEW.seo_title OR OLD.meta_description IS NOT NEW.meta_description OR OLD.detail_sections IS NOT NEW.detail_sections OR OLD.import_seo_json IS NOT NEW.import_seo_json OR OLD.team IS NOT NEW.team OR OLD.image_key IS NOT NEW.image_key OR OLD.release_year IS NOT NEW.release_year OR OLD.catalog_category_id IS NOT NEW.catalog_category_id OR OLD.product_type IS NOT NEW.product_type OR OLD.sleeve_type IS NOT NEW.sleeve_type OR OLD.product_tags IS NOT NEW.product_tags) AND NEW.public_id IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='product' AND public_id=NEW.public_id;
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'product',NEW.public_id,hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE TRIGGER intl_categories_INSERT AFTER INSERT ON categories
WHEN NEW.public_id IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='category' AND public_id=NEW.public_id;
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'category',NEW.public_id,hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE TRIGGER intl_categories_UPDATE AFTER UPDATE OF name,description,slug,enabled,robots_index,seo_title,meta_description ON categories
WHEN (OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description OR OLD.slug IS NOT NEW.slug OR OLD.enabled IS NOT NEW.enabled OR OLD.robots_index IS NOT NEW.robots_index OR OLD.seo_title IS NOT NEW.seo_title OR OLD.meta_description IS NOT NEW.meta_description) AND NEW.public_id IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='category' AND public_id=NEW.public_id;
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'category',NEW.public_id,hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE TRIGGER intl_pages_INSERT AFTER INSERT ON pages
WHEN NEW.public_id IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='page' AND public_id=NEW.public_id;
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'page',NEW.public_id,hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE TRIGGER intl_pages_UPDATE AFTER UPDATE OF title,slug,published,body_markdown ON pages
WHEN (OLD.title IS NOT NEW.title OR OLD.slug IS NOT NEW.slug OR OLD.published IS NOT NEW.published OR OLD.body_markdown IS NOT NEW.body_markdown) AND NEW.public_id IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='page' AND public_id=NEW.public_id;
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'page',NEW.public_id,hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE TRIGGER intl_product_images_INSERT AFTER INSERT ON product_images
WHEN (SELECT public_id FROM products WHERE id=NEW.product_id) IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='product' AND public_id=(SELECT public_id FROM products WHERE id=NEW.product_id);
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'product',(SELECT public_id FROM products WHERE id=NEW.product_id),hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE TRIGGER intl_product_images_UPDATE AFTER UPDATE OF alt,image_key,title,caption ON product_images
WHEN (OLD.title IS NOT NEW.title OR OLD.caption IS NOT NEW.caption OR OLD.alt IS NOT NEW.alt OR OLD.image_key IS NOT NEW.image_key) AND (SELECT public_id FROM products WHERE id=NEW.product_id) IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='product' AND public_id=(SELECT public_id FROM products WHERE id=NEW.product_id);
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'product',(SELECT public_id FROM products WHERE id=NEW.product_id),hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE TRIGGER intl_product_images_DELETE AFTER DELETE ON product_images
WHEN (SELECT public_id FROM products WHERE id=OLD.product_id) IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='product' AND public_id=(SELECT public_id FROM products WHERE id=OLD.product_id);
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'product',(SELECT public_id FROM products WHERE id=OLD.product_id),hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE VIRTUAL TABLE locale_search USING fts5(locale,public_id UNINDEXED,title,body,tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER intl_search_remove AFTER DELETE ON locale_publications WHEN OLD.entity='product' AND OLD.status='published'
BEGIN
 DELETE FROM locale_search WHERE rowid=OLD.rowid;
END;
CREATE TRIGGER intl_search_status AFTER UPDATE OF status ON locale_publications WHEN NEW.entity='product' AND (OLD.status='published' OR NEW.status='published')
BEGIN
 DELETE FROM locale_search WHERE rowid=OLD.rowid;
 INSERT INTO locale_search(rowid,locale,public_id,title,body) SELECT NEW.rowid,locale,public_id,title,body FROM storefront_translations
 WHERE NEW.status='published' AND locale=NEW.locale AND entity='product' AND public_id=NEW.public_id;
END;

CREATE TRIGGER intl_search_insert AFTER INSERT ON locale_publications WHEN NEW.entity='product' AND NEW.status='published'
BEGIN
 INSERT INTO locale_search(rowid,locale,public_id,title,body) SELECT NEW.rowid,locale,public_id,title,body FROM storefront_translations
 WHERE locale=NEW.locale AND entity='product' AND public_id=NEW.public_id;
END;
CREATE TRIGGER intl_product_categories_INSERT AFTER INSERT ON product_categories
WHEN (SELECT public_id FROM products WHERE id=NEW.product_id) IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='product' AND public_id=(SELECT public_id FROM products WHERE id=NEW.product_id);
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'product',(SELECT public_id FROM products WHERE id=NEW.product_id),hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
CREATE TRIGGER intl_product_categories_DELETE AFTER DELETE ON product_categories
WHEN (SELECT public_id FROM products WHERE id=OLD.product_id) IS NOT NULL
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='product' AND public_id=(SELECT public_id FROM products WHERE id=OLD.product_id);
 INSERT INTO locale_changes(entity,public_id,version)
 SELECT 'product',(SELECT public_id FROM products WHERE id=OLD.product_id),hex(randomblob(16)) WHERE (SELECT automatic FROM locale_policy WHERE id=1)=1
 ON CONFLICT(entity,public_id) DO UPDATE SET version=excluded.version;
END;
