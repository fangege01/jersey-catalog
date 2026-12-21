import pins from './review625.json' with { type: 'json' };

// An editorial snapshot pin is not approval. Review, revision and publication
// switches remain mandatory. Replace the pin through review if the source changes.
export async function matchesReview(locale: string, path: string, copy: string) {
  const expected = (pins as Record<string, string>)[locale + ':' + path];
  if (!expected) return true;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(copy));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('') === expected;
}
