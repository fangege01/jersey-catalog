CREATE TABLE IF NOT EXISTS factory_gallery_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image_id INTEGER REFERENCES media(id) ON DELETE RESTRICT,
  title_en TEXT NOT NULL,
  body_en TEXT NOT NULL,
  alt_en TEXT NOT NULL,
  position INTEGER NOT NULL CHECK (position >= 0),
  visible INTEGER NOT NULL DEFAULT 0 CHECK (visible IN (0, 1))
);

CREATE INDEX IF NOT EXISTS factory_gallery_media ON factory_gallery_items(image_id);
CREATE INDEX IF NOT EXISTS factory_gallery_order ON factory_gallery_items(visible, position, id);

INSERT INTO factory_gallery_items (title_en, body_en, alt_en, position) VALUES
  ('Production & Customization', 'Jersey production, printing, sewing and customization processes.', 'Football jersey production and customization workshop', 10),
  ('Quality Inspection', 'Checking product details, sizes, quantities and customization requirements.', 'Sports jersey quality inspection and product checking', 20),
  ('Stock Preparation', 'Organizing selected jerseys by style and size for each order.', 'Organized football jersey stock preparation warehouse', 30),
  ('Packing & Dispatch', 'Preparing orders for packaging and international shipment.', 'Football jerseys packed and prepared for international shipment', 40);

ALTER TABLE media ADD COLUMN gallery_upload_sha256 TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS media_gallery_upload_sha256 ON media(gallery_upload_sha256)
  WHERE gallery_upload_sha256 IS NOT NULL;

-- Replace only the previous defaults. Keep custom copy and every unrelated field.
WITH copy(key, field, previous, replacement) AS (
  VALUES
    ('site_content:factory:en', 'galleryTitle', 'Supply in Pictures', 'Inside Our Supply Process'),
    ('site_content:factory:en', 'galleryText', 'See how jersey preparation and packing are organized.', 'A closer look at the production, preparation and packing behind our sportswear supply.'),
    ('site_content:factory:zh-CN', 'galleryTitle', '供应实拍', '走进我们的供应流程'),
    ('site_content:factory:zh-CN', 'galleryText', '查看球衣准备和分拣包装的照片。', '了解运动服饰生产、备货和包装的实际流程。')
)
UPDATE settings
SET value = json_patch(value, (
  SELECT json_group_object(field, replacement) FROM copy
  WHERE copy.key = settings.key AND trim(json_extract(settings.value, '$.' || field)) = previous
)), updated_at = datetime('now')
WHERE key IN (SELECT key FROM copy)
  AND CASE WHEN json_valid(value) THEN json_type(value) = 'object' ELSE 0 END;
