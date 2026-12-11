CREATE TABLE search_intelligence_connections (
  provider TEXT PRIMARY KEY CHECK (provider IN ('google','bing','openai','gemini','claude','grok')),
  config TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config)),
  secret TEXT,
  last_success INTEGER,
  last_error TEXT,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE search_intelligence_jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  provider TEXT NOT NULL,
  dedupe_key TEXT UNIQUE,
  input TEXT NOT NULL CHECK (json_valid(input)),
  state TEXT NOT NULL CHECK (state IN ('pending','running','completed','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at INTEGER,
  scheduled_at INTEGER NOT NULL DEFAULT (unixepoch()),
  lease TEXT,
  lease_until INTEGER,
  error TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  finished_at INTEGER
);
CREATE INDEX search_intelligence_job_claim ON search_intelligence_jobs(state, scheduled_at, lease_until);
CREATE INDEX search_intelligence_paid_attempts ON search_intelligence_jobs(last_attempt_at) WHERE kind='geo-api';
CREATE TABLE search_intelligence_evidence (
  id TEXT PRIMARY KEY,
  fingerprint TEXT UNIQUE,
  job_id TEXT UNIQUE REFERENCES search_intelligence_jobs(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  kind TEXT NOT NULL,
  window_start TEXT,
  window_end TEXT,
  request_json TEXT NOT NULL CHECK (json_valid(request_json)),
  response_json TEXT CHECK (json_valid(response_json)),
  result_json TEXT CHECK (json_valid(result_json)),
  status INTEGER,
  recorded_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX search_intelligence_evidence_lookup ON search_intelligence_evidence(source, kind, recorded_at DESC);
CREATE INDEX search_intelligence_evidence_retention ON search_intelligence_evidence(recorded_at);
CREATE TABLE search_intelligence_records (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('prompt','keyword','competitor','opportunity','schedule')),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX search_intelligence_records_kind ON search_intelligence_records(kind, updated_at DESC);
