import { quoteCsv } from './analysis';

type SearchExport = {
  id: string; source: string; kind: string; start: string | null; end: string | null;
  request: unknown; response: unknown; result: unknown; status: number | null; recordedAt: string;
};

function credentialField(name: string) {
  return /^(?:authorization|proxyauthorization|accesstoken|refreshtoken|idtoken|oauthtoken|apikey|clientsecret|secret|token|credential|password|cookie|setcookie)$/i
    .test(name.replace(/[-_]/g, ''));
}

export function redactSearchExport(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSearchExport);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) =>
      [key, credentialField(key) ? '[redacted]' : redactSearchExport(item)]));
  }
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) {
    const url = URL.canParse(value) ? new URL(value) : null;
    if (url && (url.username || url.password || [...url.searchParams.keys()].some(credentialField))) {
      url.username = '';
      url.password = '';
      for (const name of [...url.searchParams.keys()].filter(credentialField)) url.searchParams.set(name, '[redacted]');
      return url.href;
    }
  }
  return value;
}

export function searchEvidenceCsv(evidence: SearchExport) {
  const value = evidence.result;
  const rows = Array.isArray(value) ? value
    : value && typeof value === 'object' && 'rows' in value && Array.isArray(value.rows) ? value.rows
    : value == null ? [] : [value];
  const state = evidence.status == null ? 'not_obtained'
    : evidence.status < 200 || evidence.status >= 300 ? 'error'
    : rows.length ? 'data' : 'empty';
  const metadata = {
    evidenceId: evidence.id, source: evidence.source, kind: evidence.kind,
    start: evidence.start, end: evidence.end, recordedAt: evidence.recordedAt,
    status: evidence.status, state,
    errorCode: state === 'error' && evidence.request && typeof evidence.request === 'object' && 'errorCode' in evidence.request
      ? evidence.request.errorCode : null,
  };
  const data = state === 'data' ? rows.map(row => ({ ...row, ...metadata })) : [metadata];
  const columns = [...new Set([...Object.keys(metadata), ...data.flatMap(Object.keys)])];
  const cell = (item: unknown) => quoteCsv(item != null && typeof item === 'object' ? JSON.stringify(item) : item);
  return [columns.map(quoteCsv), ...data.map(item => columns.map(key => cell((item as Record<string, unknown>)[key])))]
    .map(line => line.join(',')).join('\r\n');
}
