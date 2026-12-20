-- English remains the source. No changes to existing English or Chinese rows.
INSERT INTO languages VALUES
('es','es','Spanish','Español',0,0,'ltr',2),
('pt','pt','Portuguese','Português',0,0,'ltr',3),
('fr','fr','French','Français',0,0,'ltr',4),
('ar','ar','Arabic','العربية',0,0,'rtl',5),
('de','de','German','Deutsch',0,0,'ltr',6),
('it','it','Italian','Italiano',0,0,'ltr',7),
('nl','nl','Dutch','Nederlands',0,0,'ltr',8);

CREATE TABLE locale_publications (
 locale TEXT NOT NULL REFERENCES languages(locale) CHECK(locale NOT IN ('en','zh-CN')),
 entity TEXT NOT NULL,
 public_id TEXT NOT NULL,
 path TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('queued','running','translated','review','published','failed','stale')),
 PRIMARY KEY(locale,entity,public_id),
 FOREIGN KEY(locale,entity,public_id) REFERENCES storefront_translations(locale,entity,public_id) ON DELETE CASCADE,
 UNIQUE(path,locale)
);
CREATE INDEX locale_map ON locale_publications(locale,status,path);
CREATE TABLE locale_queue (
 locale TEXT NOT NULL, entity TEXT NOT NULL, public_id TEXT NOT NULL,
 revision INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 available INTEGER NOT NULL DEFAULT 0, lease TEXT, token_limit INTEGER NOT NULL CHECK(token_limit>0),
 tokens_used INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(locale,entity,public_id),
 FOREIGN KEY(locale,entity,public_id) REFERENCES locale_publications(locale,entity,public_id) ON DELETE CASCADE
);
CREATE INDEX locale_due ON locale_queue(available);
CREATE TRIGGER locale_refresh_product AFTER UPDATE OF name,description,slug,active,seo_title,meta_description ON products
WHEN OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description OR OLD.slug IS NOT NEW.slug OR OLD.active IS NOT NEW.active OR OLD.seo_title IS NOT NEW.seo_title OR OLD.meta_description IS NOT NEW.meta_description
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='product' AND public_id=OLD.public_id;
END;
CREATE TRIGGER locale_remove_product AFTER DELETE ON products
BEGIN
 DELETE FROM locale_publications WHERE entity='product' AND public_id=OLD.public_id;
END;
CREATE TRIGGER locale_refresh_category AFTER UPDATE OF name,description,slug,enabled,robots_index ON categories
WHEN OLD.name IS NOT NEW.name OR OLD.description IS NOT NEW.description OR OLD.slug IS NOT NEW.slug OR OLD.enabled IS NOT NEW.enabled OR OLD.robots_index IS NOT NEW.robots_index
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='category' AND public_id=OLD.public_id;
END;
CREATE TRIGGER locale_remove_category AFTER DELETE ON categories
BEGIN
 DELETE FROM locale_publications WHERE entity='category' AND public_id=OLD.public_id;
END;
CREATE TRIGGER locale_refresh_page AFTER UPDATE OF title,slug,published,body_markdown ON pages
WHEN OLD.title IS NOT NEW.title OR OLD.slug IS NOT NEW.slug OR OLD.published IS NOT NEW.published OR OLD.body_markdown IS NOT NEW.body_markdown
BEGIN
 UPDATE locale_publications SET status='stale' WHERE entity='page' AND public_id=OLD.public_id;
END;
CREATE TRIGGER locale_remove_page AFTER DELETE ON pages
BEGIN
 DELETE FROM locale_publications WHERE entity='page' AND public_id=OLD.public_id;
END;
CREATE INDEX locale_source ON locale_publications(entity,public_id);
