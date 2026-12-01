CREATE TABLE category_translation_jobs (
  category_id INTEGER PRIMARY KEY REFERENCES categories(id) ON DELETE CASCADE,
  revision TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'done', 'stale', 'failed')),
  manual INTEGER NOT NULL DEFAULT 0 CHECK (manual IN (0, 1)),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at INTEGER NOT NULL DEFAULT (unixepoch()),
  error TEXT
);
CREATE INDEX category_translation_due ON category_translation_jobs(status, available_at);

ALTER TABLE categories ADD COLUMN standard_key TEXT;
CREATE UNIQUE INDEX category_standard_key ON categories(standard_key) WHERE standard_key IS NOT NULL;
