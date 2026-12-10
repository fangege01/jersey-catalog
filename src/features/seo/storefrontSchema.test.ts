import { describe, expect, it } from 'vitest';
import { serializeJsonLd } from './storefrontSchema';

describe('serializeJsonLd for inline HTML', () => {
  it.each([
    ['ordinary less-than sign', 'Label < tag'],
    ['script end tag', '</script>'],
    ['mixed-case script end tag', '</ScRiPt>'],
    ['ampersand and greater-than sign', 'Retail & wholesale > 10'],
    ['Chinese text', '批发球衣 < 询盘 & 报价'],
    ['Unicode separators', 'line\u2028paragraph\u2029end'],
    ['quotes, backslashes and control characters', '"\\\n\t\u0000'],
    ['literal escape sequence', '\\u003c'],
  ])('preserves %s without leaving raw HTML-sensitive characters', (_, text) => {
    const json = serializeJsonLd({ text });
    expect(json).not.toMatch(/[<>&\u2028\u2029]/u);
    expect(JSON.parse(json)).toEqual({ text });
  });

  it('emits literal JSON escapes exactly once', () => {
    expect(serializeJsonLd({ text: '<>&\u2028\u2029' }))
      .toBe('{"text":"\\u003c\\u003e\\u0026\\u2028\\u2029"}');
  });

  it('round-trips nested objects, arrays, null and ordinary JSON values', () => {
    const value = { list: [null, false, 0, '', { name: '中文 & <tag>' }], empty: {} };
    expect(JSON.parse(serializeJsonLd(value))).toEqual(value);
    expect(JSON.parse(serializeJsonLd([null, '<', value]))).toEqual([null, '<', value]);
  });
});
