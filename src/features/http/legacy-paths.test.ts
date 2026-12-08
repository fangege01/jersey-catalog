import { expect, it } from 'vitest';
import reviewedExpression from '../../../docs/fxfsource-single-redirect.txt?raw';
import { businessPageSlashAliases, legacyRedirectExactPaths, legacyRedirectPrefixes } from './legacy-paths';

it('keeps the reviewed Cloudflare Single Redirect expression in sync with the Worker', () => {
  const exact = [...new Set([...legacyRedirectExactPaths, ...businessPageSlashAliases.keys()])]
    .sort().map((path) => JSON.stringify(path));
  const exclusions = [
    'http.request.uri.path in {' + exact.join(' ') + '}',
    ...legacyRedirectPrefixes.map((prefix) => 'starts_with(http.request.uri.path, ' + JSON.stringify(prefix) + ')'),
  ];
  const expected = [
    '(http.host eq "fxfsource.com" or (http.host eq "www.fxfsource.com" and not ssl))',
    'and http.request.method in {"GET" "HEAD"}',
    'and not (',
    '  ' + exclusions.join('\n  or '),
    ')',
  ].join('\n');
  const reviewed = reviewedExpression.replace(/\r\n/g, '\n').trimEnd();
  expect(reviewed, 'Cloudflare expression drifted. Review the changed path or predicate before updating the candidate.').toBe(expected);
});
