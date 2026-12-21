// Diagnostics are controlled codes and numeric positions only, never provider text.
type Kind =
  | "decode"
  | "truncated"
  | "format"
  | "duplicate"
  | "missing"
  | "count"
  | "length";
export class TranslationResponseError extends Error {
  constructor(kind: Kind, index?: number, count?: number) {
    super(
      "invalid-" +
        kind +
        (index === undefined ? "" : "-" + index) +
        (count === undefined ? "" : "-count-" + count),
    );
  }
}

export function decodeTranslation(
  content: unknown,
  finish: unknown,
  expected: number,
) {
  if (finish === "length") throw new TranslationResponseError("truncated");
  if (typeof content !== "string" || (finish != null && finish !== "stop"))
    throw new TranslationResponseError("format");
  if (content.length > 48000) throw new TranslationResponseError("length");
  let obj: unknown;
  try {
    obj = JSON.parse(content);
  } catch {
    throw new TranslationResponseError("decode");
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj))
    throw new TranslationResponseError("format");
  // JSON.parse keeps the last duplicate. Scan the validated JSON string tokens too,
  // decoding escaped key names. A translation response may only be a flat object.
  const keys = new Set<string>();
  for (const token of content.matchAll(/"(?:[^"\\]|\\.)*"\s*(:)?/gu)) {
    if (!token[1]) continue;
    const key: string = JSON.parse(token[0].slice(0, -1));
    const pos = /^(0|[1-9]\d?)$/.test(key) ? Number(key) : undefined;
    if (keys.has(key)) throw new TranslationResponseError("duplicate", pos);
    keys.add(key);
  }
  const fields = obj as Record<string, unknown>;
  const size = Object.keys(fields).length;
  for (let i = 0; i < expected; i++) {
    if (!Object.hasOwn(fields, i))
      throw new TranslationResponseError(
        "missing",
        i,
        size === expected ? undefined : size,
      );
    const value = fields[i];
    if (typeof value !== "string" || !value.trim())
      throw new TranslationResponseError("format", i);
  }
  if (size !== expected) throw new TranslationResponseError("count", size);
  return fields;
}
