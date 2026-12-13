import { describe, expect, it } from 'vitest';
import { csvRows } from './analysis';
import { redactSearchExport, searchEvidenceCsv } from './export';

const evidence = {
  id: 'fixture-evidence', source: 'google', kind: 'metrics', start: '2026-11-24',
  end: '2026-11-25', recordedAt: '2026-11-26T00:00:00.000Z',
  status: 200, request: null, response: null,
};
const url = 'https://www.fxfsource.com/products/test,a';

describe('Google and Bing evidence exports', () => {
  it('keeps Google dimension keys, intervals, counts and zero metrics', () => {
    const rows = [{ keys: ['2026-11-24', url], impressions: 20, clicks: 0, ctr: 0, position: 4 }];
    const [row] = csvRows(searchEvidenceCsv({ ...evidence, result: { rows } }));
    expect(JSON.parse(row.keys)).toEqual(rows[0].keys);
    expect(row).toMatchObject({ evidenceid: evidence.id, source: 'google', start: evidence.start, end: evidence.end,
      impressions: '20', clicks: '0', ctr: '0', position: '4', state: 'data', status: '200' });
  });

  it('keeps Bing page, metrics, missing values and row count', () => {
    const rows = [{ Date: evidence.start, Url: url, Impressions: 2, Clicks: 0, Query: null },
      { Date: evidence.end, Url: url, Impressions: 6, Clicks: 2, Query: 'football kit' }];
    const exported = csvRows(searchEvidenceCsv({ ...evidence, source: 'bing', kind: 'bing-api', result: rows }));
    expect(exported).toHaveLength(2);
    expect(exported.map(row => [row.date, row.url, Number(row.impressions), Number(row.clicks), row.query || null]))
      .toEqual(rows.map(row => [row.Date, row.Url, row.Impressions, row.Clicks, row.Query]));
  });

  it.each(['google', 'bing'])('distinguishes empty and failed %s retrieval from zero', source => {
    const result = source === 'google' ? { rows: [] } : [];
    const [empty] = csvRows(searchEvidenceCsv({ ...evidence, source, result }));
    const [failed] = csvRows(searchEvidenceCsv({ ...evidence, source, status: 403, request: { errorCode: 'denied' }, result: null }));
    expect(empty).toMatchObject({ state: 'empty', status: '200', errorcode: '' });
    expect(failed).toMatchObject({ state: 'error', status: '403', errorcode: 'denied' });
    expect(empty.clicks).toBeUndefined();
    expect(failed.impressions).toBeUndefined();
  });

  it('redacts known credential fields and URL parameters without changing public evidence', () => {
    const secrets = ['fixture-access', 'fixture-refresh', 'fixture-secret', 'fixture-key', 'fixture-auth', 'fixture-query'];
    const result = redactSearchExport({
      access_token: secrets[0], refreshToken: secrets[1], clientSecret: secrets[2], nested: { APIKey: secrets[3], Authorization: secrets[4] },
      url, echoed: url + '?api_key=' + secrets[5] + '&lang=en', credentialGeneration: 'fixture-generation',
    });
    const output = JSON.stringify(result);
    for (const secret of secrets) expect(output).not.toContain(secret);
    expect(result).toMatchObject({ url, credentialGeneration: 'fixture-generation' });
    expect(JSON.parse(output).echoed).toContain('lang=en');
  });
});
