ALTER TABLE media ADD COLUMN origin TEXT NOT NULL DEFAULT 'unknown'
  CHECK (origin IN ('unknown', 'new_upload', 'legacy_import', 'catalog_import'));

-- Authenticated admin IDs only. The immutable image_key and public image URLs
-- do not change. Preserve every ID already issued.
UPDATE media SET public_id='med_' || lower(hex(randomblob(5)))
WHERE public_id IS NULL OR public_id='';

-- An attached upload journal verifies catalog import, but does not identify
-- a previous storefront. Old-site provenance is recorded only when confirmed.
UPDATE media SET origin='catalog_import' WHERE EXISTS (
  SELECT 1 FROM publication_upload_objects p WHERE p.object_key=media.image_key AND p.state='attached'
);
CREATE INDEX media_origin_order ON media(origin, created_at DESC, id DESC);
CREATE INDEX media_alias_image_key ON product_image_url_aliases(image_key);

CREATE TABLE media_removals (
  public_id TEXT PRIMARY KEY,
  image_key TEXT NOT NULL UNIQUE,
  snapshot TEXT NOT NULL,
  batch_id TEXT NOT NULL,
  backup_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL DEFAULT 'queued'
    CHECK (state IN ('queued','running','archived','failed','missing','restoring','restore_failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  lease_until INTEGER,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX media_removals_pending ON media_removals(state, created_at, public_id);
