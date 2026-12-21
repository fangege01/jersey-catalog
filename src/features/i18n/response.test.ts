import { describe, it, expect } from "vitest";
import { decodeTranslation } from "./response";
import { chunk } from "./memory";
describe("isolated translations", () => {
  it.each([
    ['{"0":"ok","0":"no"}', "stop", "invalid-duplicate-0"],
    ['{"0":"ok","\\u0030":"no"}', "stop", "invalid-duplicate-0"],
    ['{"1":"ok"}', "stop", "invalid-missing-0"],
    ["{}", "stop", "invalid-missing-0-count-0"],
    ['{"0":"yes","1":"extra"}', "stop", "invalid-count-2"],
    ["[]", "stop", "invalid-format"],
    ['{"0":3}', "stop", "invalid-format-0"],
    ["{", "stop", "invalid-decode"],
    ["{", "length", "invalid-truncated"],
    ["x".repeat(48001), "stop", "invalid-length"],
  ] as const)("diagnoses invalid output %#", (raw, finish, error) => {
    expect(() => decodeTranslation(raw, finish, 1)).toThrow(error);
  });
  it("preserves quoted strings", () => {
    const fields = { "0": 'L’Italia "1": text, $12.00' };
    expect(decodeTranslation(JSON.stringify(fields), "stop", 1)).toEqual(
      fields,
    );
  });
  it("splits 64 fields without reordering or cutting paragraphs", () => {
    const all = Array.from({ length: 64 }, (_, i) => "text" + i);
    const parts = [chunk(all), chunk(all.slice(24)), chunk(all.slice(48))];
    expect(parts.map((p) => p.length)).toEqual([24, 24, 16]);
    expect(parts.flat()).toEqual(all);
    expect(chunk(["x".repeat(4701)])).toEqual([]);
  });
});
