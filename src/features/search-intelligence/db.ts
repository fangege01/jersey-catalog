import type { D1Database } from '@cloudflare/workers-types';
import { decryptSecret, encryptSecret } from '../secrets/crypto';
import { SearchError, type Platform } from './domain';
import type { Evidence } from './providers';

export type Connection = {
  provider: Platform; config: string; secret: string | null; last_success: number | null; last_error: string | null; updated_at: number;
};
export type Job = {
  id: string; kind: string; provider: string; input: string; attempts: number; lease: string; state: string; error?: string;
};
export type RecordRow = { id: string; kind: string; payload: string; updated_at: number };
export type EvidenceRow = {
  id: string; source: string; kind: string; window_start: string | null; window_end: string | null;
  request_json: string; response_json?: string | null; result_json: string | null; status: number; recorded_at: number;
};

const encode = (value: unknown) => JSON.stringify(value ?? null);

export async function connection(db: D1Database, provider: Platform) {
  return db.prepare('SELECT * FROM search_intelligence_connections WHERE provider=?').bind(provider).first<Connection>();
}

export async function connectionList(db: D1Database) {
  return (await db.prepare(`SELECT provider, config, secret IS NOT NULL AS configured, last_success,last_error,updated_at
    FROM search_intelligence_connections ORDER BY provider`).all<Omit<Connection, 'secret'> & { configured: 0 | 1 }>()).results;
}

export async function storeConnection(db: D1Database, kek: string | undefined, provider: Platform, secret: string, config: object) {
  if (!kek) throw new SearchError(503, 'secret_vault_disabled');
  // Bind ciphertext to its provider so swapped rows cannot replay another credential.
  const blob = await encryptSecret(kek, encode({ provider, secret }));
  const generation = crypto.randomUUID();
  await db.prepare(`INSERT INTO search_intelligence_connections(provider, config, secret) VALUES(?,?,?)
    ON CONFLICT(provider) DO UPDATE SET config=excluded.config,secret=excluded.secret,
    last_success=NULL,last_error=NULL,updated_at=unixepoch()`).bind(provider, encode({...config, generation}), blob).run();
  return generation;
}

export async function searchGeneration(db: D1Database, row: Connection) {
  const config = JSON.parse(row.config);
  if (typeof config.generation === 'string') return config.generation as string;
  const generation = crypto.randomUUID();
  const saved = await db.prepare(`UPDATE search_intelligence_connections
    SET config=json_set(config,'$.generation',?) WHERE provider=? AND secret=? AND config=? RETURNING provider`)
    .bind(generation,row.provider,row.secret,row.config).first();
  if (saved) return generation;
  const current = await connection(db,row.provider);
  const existing = current?.secret === row.secret ? JSON.parse(current.config).generation : null;
  if (typeof existing === 'string') return existing as string;
  throw new SearchError(409,'search_credential_changed');
}

export async function connectionSecret(row: Connection | null, kek: string | undefined) {
  if (!kek || !row?.secret) throw new SearchError(409, 'provider_not_connected');
  const clear = await decryptSecret(kek, row.secret);
  if (!clear) throw new SearchError(503, 'credential_unreadable');
  const parsed = JSON.parse(clear);
  if (parsed.provider !== row.provider || typeof parsed.secret !== 'string') throw new SearchError(503, 'credential_unreadable');
  return parsed.secret as string;
}

export function disconnect(db: D1Database, provider: Platform) {
  return db.batch([
    db.prepare(`UPDATE search_intelligence_connections SET secret=NULL,last_error=NULL,updated_at=unixepoch() WHERE provider=?`).bind(provider),
    db.prepare(`UPDATE search_intelligence_jobs SET state='failed',error='provider_disconnected',finished_at=unixepoch(),
      lease=NULL,lease_until=NULL WHERE provider=? AND state IN ('pending','running')`).bind(provider),
  ]);
}

export async function enqueue(db: D1Database, provider: string, kind: string, input: object, dedupe: string) {
  const id = crypto.randomUUID();
  return db.prepare(`INSERT INTO search_intelligence_jobs(id,provider,kind,input,dedupe_key,state)
    VALUES(?,?,?,?,?,'pending') ON CONFLICT(dedupe_key) DO NOTHING RETURNING id`)
    .bind(id, provider, kind, encode(input), dedupe).first<{ id: string }>();
}

export async function claim(db: D1Database, id?: string, paid = false) {
  return db.prepare(`UPDATE search_intelligence_jobs SET state='running',attempts=attempts+1,last_attempt_at=unixepoch(),lease=?,lease_until=unixepoch()+240
    WHERE id=(SELECT id FROM search_intelligence_jobs WHERE (? IS NULL OR id=?) AND attempts<3
       AND (kind<>'bing-url-submit' OR id=?)
       AND (kind='geo-api')=?
       AND ((state='pending' AND scheduled_at<=unixepoch()) OR (kind NOT IN ('geo-api','bing-url-submit') AND state='running' AND lease_until<=unixepoch()))
       AND (kind<>'geo-api' OR (SELECT COUNT(*) FROM search_intelligence_jobs
          WHERE kind='geo-api' AND last_attempt_at>=unixepoch()-86400)<12)
       ORDER BY scheduled_at,id LIMIT 1)
    RETURNING id,kind,provider,input,lease,attempts,state`).bind(crypto.randomUUID(), id ?? null, id ?? null, id ?? null, Number(paid)).first<Job>();
}

export async function finish(db: D1Database, job: Job, evidence: Evidence, error?: string) {
  await db.batch([
    db.prepare(`INSERT INTO search_intelligence_evidence(id,job_id,source,kind,window_start,window_end,request_json,response_json,result_json,status)
      SELECT ?,id,provider,kind,?,?,?,?,?,? FROM search_intelligence_jobs WHERE id=? AND state='running' AND lease=?`)
      .bind(crypto.randomUUID(), evidence.start ?? null, evidence.end ?? null, encode(evidence.request),
        encode(evidence.raw), encode(evidence.result), evidence.status, job.id, job.lease),
    db.prepare(`UPDATE search_intelligence_connections SET last_error=?,last_success=CASE WHEN ? IS NULL THEN unixepoch() ELSE last_success END
      WHERE provider=? AND EXISTS(SELECT 1 FROM search_intelligence_jobs WHERE id=? AND state='running' AND lease=?)
      AND secret IS NOT NULL AND (? IS NULL OR json_extract(config,'$.generation')=?)`)
      .bind(error ?? null, error ?? null, job.provider, job.id, job.lease,
        evidence.request.credentialGeneration ?? null, evidence.request.credentialGeneration ?? null),
    db.prepare(`UPDATE search_intelligence_jobs SET state=?,error=?,finished_at=unixepoch(),lease=NULL,lease_until=NULL
      WHERE id=? AND state='running' AND lease=?`).bind(error ? 'failed' : 'completed', error ?? null, job.id, job.lease),
  ]);
}

export function retry(db: D1Database, job: Job, error: SearchError) {
  const next = [0, 300, 900][job.attempts] ?? 900;
  return db.prepare(`UPDATE search_intelligence_jobs SET state='pending',error=?,scheduled_at=unixepoch()+?,
    lease=NULL,lease_until=NULL WHERE id=? AND state='running' AND lease=?`).bind(error.code, next, job.id, job.lease).run();
}

export async function imports(db: D1Database, source: string, kind: string, evidence: Evidence) {
  // Re-importing the same crawler observations should not change request counts
  // when the official prefix lookup happens at a different time.
  const identity = kind === 'crawler' ? crawlerIdentity(evidence.result) : evidence;
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(encode([source, kind, identity])));
  const fingerprint = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
  await db.prepare(`INSERT INTO search_intelligence_evidence(id,fingerprint,source,kind,window_start,window_end,request_json,response_json,result_json,status)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(fingerprint) DO NOTHING`).bind(crypto.randomUUID(), fingerprint, source, kind, evidence.start ?? null, evidence.end ?? null,
    encode(evidence.request), encode(evidence.raw), encode(evidence.result), evidence.status).run();
}

function crawlerIdentity(value: unknown) {
  const crawler = value as {rows: {url: string; at: string; status: number; agent: string | null}[]};
  return crawler.rows.map(row => JSON.stringify([row.url,row.at,row.status,row.agent])).sort();
}

export async function saveRecord(db: D1Database, kind: string, id: string, payload: object) {
  await db.prepare(`INSERT INTO search_intelligence_records(id,kind,payload) VALUES(?,?,?)
    ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,updated_at=unixepoch() WHERE kind=excluded.kind`)
    .bind(id, kind, encode(payload)).run();
}

export async function records(db: D1Database, kind: string) {
  return (await db.prepare('SELECT id,kind,payload,updated_at FROM search_intelligence_records WHERE kind=? ORDER BY updated_at DESC,id LIMIT 100')
    .bind(kind).all<RecordRow>()).results;
}

export async function evidenceRows(db: D1Database, kinds: readonly string[], start: string | null, end: string | null,
  source: string | null = null, limit = 50, offset = 0) {
  if (!kinds.length) return [];
  return (await db.prepare(`SELECT id,source,kind,window_start,window_end,request_json,result_json,status,recorded_at
    FROM search_intelligence_evidence WHERE kind IN (${kinds.map(() => '?').join(',')})
      AND (? IS NULL OR source=?) AND (? IS NULL OR COALESCE(window_end,date(recorded_at,'unixepoch'))>=?)
      AND (? IS NULL OR COALESCE(window_start,date(recorded_at,'unixepoch'))<=?)
    ORDER BY recorded_at DESC,id LIMIT ? OFFSET ?`).bind(...kinds, source, source, start, start, end, end, limit, offset).all<EvidenceRow>()).results;
}

export function getEvidence(db: D1Database, id: string) {
  return db.prepare('SELECT * FROM search_intelligence_evidence WHERE id=?').bind(id).first<EvidenceRow>();
}

export async function prune(db: D1Database) {
  await db.batch([
    db.prepare(`UPDATE search_intelligence_jobs SET state='failed',error='lease_expired',finished_at=unixepoch(),lease=NULL,lease_until=NULL
      WHERE state='running' AND (attempts>=3 OR kind IN ('geo-api','bing-url-submit')) AND lease_until<=unixepoch()`),
    db.prepare(`DELETE FROM search_intelligence_jobs WHERE id IN
      (SELECT id FROM search_intelligence_jobs WHERE finished_at<unixepoch()-15552000 LIMIT 100)`),
    db.prepare(`DELETE FROM search_intelligence_evidence WHERE id IN (SELECT id FROM search_intelligence_evidence
      WHERE recorded_at<unixepoch()-15552000 OR (kind IN ('crawler','cloudflare-crawlers') AND recorded_at<unixepoch()-2592000) LIMIT 100)`),
  ]);
}
