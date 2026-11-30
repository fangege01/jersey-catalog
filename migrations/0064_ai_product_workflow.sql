CREATE TABLE ai_product_jobs (
  id TEXT PRIMARY KEY,
  source_url TEXT NOT NULL UNIQUE,
  product_id INTEGER UNIQUE REFERENCES products(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'source' CHECK (stage IN ('source','reference','copy','done')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','failed','done')),
  source_json TEXT,
  reference_json TEXT NOT NULL DEFAULT '[]',
  available_at INTEGER NOT NULL DEFAULT (unixepoch()),
  retries INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  lease_until INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_ai_product_jobs_queue ON ai_product_jobs(status, available_at, lease_until, updated_at);

CREATE TABLE ai_product_steps (
  job_id TEXT NOT NULL REFERENCES ai_product_jobs(id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('source','reference','copy')),
  status TEXT NOT NULL CHECK (status IN ('running','done','retrying','failed')),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(job_id,stage)
);

CREATE TABLE ai_product_image_reviews (
  image_id INTEGER PRIMARY KEY REFERENCES product_images(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('queued','running','ready','failed')),
  image_key TEXT NOT NULL,
  analysis_json TEXT,
  reference_index INTEGER,
  match_level TEXT CHECK (match_level IN ('high','medium','low')),
  reviewed_alt TEXT,
  available_at INTEGER NOT NULL DEFAULT (unixepoch()),
  retries INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  lease_until INTEGER,
  error TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_ai_product_image_queue ON ai_product_image_reviews(state, available_at, lease_until, updated_at);
