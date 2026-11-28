ALTER TABLE categories ADD COLUMN description TEXT;
ALTER TABLE categories ADD COLUMN seo_title TEXT;
ALTER TABLE categories ADD COLUMN meta_description TEXT;
ALTER TABLE categories ADD COLUMN cover_media_id INTEGER REFERENCES media(id);
ALTER TABLE categories ADD COLUMN enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1));
ALTER TABLE categories ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
ALTER TABLE categories ADD COLUMN robots_index INTEGER NOT NULL DEFAULT 1 CHECK (robots_index IN (0, 1));
ALTER TABLE categories ADD COLUMN robots_follow INTEGER NOT NULL DEFAULT 1 CHECK (robots_follow IN (0, 1));
CREATE INDEX idx_category_cover ON categories(cover_media_id);
CREATE INDEX idx_catalog_category_parent ON categories(parent_id, enabled, sort_order);
CREATE INDEX idx_catalog_team ON products(team COLLATE NOCASE) WHERE active = 1;
CREATE INDEX idx_catalog_season ON products(release_year) WHERE active = 1;
CREATE INDEX idx_catalog_type ON products(product_type COLLATE NOCASE) WHERE active = 1;
CREATE INDEX idx_catalog_sleeve ON products(sleeve_type COLLATE NOCASE) WHERE active = 1;

CREATE TABLE category_slug_redirects (
  slug TEXT PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE
);

CREATE TRIGGER category_prevent_cycle BEFORE UPDATE OF parent_id ON categories
WHEN NEW.parent_id IS NOT NULL AND NEW.parent_id IS NOT OLD.parent_id AND EXISTS (
  WITH RECURSIVE descendants(id) AS (
    SELECT OLD.id UNION SELECT c.id FROM categories c JOIN descendants d ON c.parent_id = d.id
  ) SELECT 1 FROM descendants WHERE id = NEW.parent_id
)
BEGIN
  SELECT RAISE(ABORT, 'category cycle');
END;

CREATE TRIGGER category_reserved_slug_insert BEFORE INSERT ON categories
WHEN EXISTS (SELECT 1 FROM category_slug_redirects WHERE slug = NEW.slug)
BEGIN
  SELECT RAISE(ABORT, 'category slug is reserved');
END;

CREATE TRIGGER category_reserved_slug_update BEFORE UPDATE OF slug ON categories
WHEN EXISTS (SELECT 1 FROM category_slug_redirects WHERE slug = NEW.slug AND category_id <> OLD.id)
BEGIN
  SELECT RAISE(ABORT, 'category slug is reserved');
END;

CREATE TRIGGER category_remember_slug AFTER UPDATE OF slug ON categories
WHEN NEW.slug <> OLD.slug
BEGIN
  DELETE FROM category_slug_redirects WHERE slug = NEW.slug AND category_id = OLD.id;
  INSERT INTO category_slug_redirects (slug, category_id) VALUES (OLD.slug, OLD.id);
END;
