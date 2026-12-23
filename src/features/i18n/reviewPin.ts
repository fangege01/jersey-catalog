import pins from './review625.json' with { type: 'json' };

import pilot from './review63.json' with { type: 'json' };

import frIt from './reviewFrIt.json' with { type: 'json' };

import deNl from './reviewDeNl.json' with { type: 'json' };

const current: Record<string, string> = { ...pins, ...pilot, ...frIt, ...deNl };

// An editorial snapshot pin is not approval. Review, revision and publication
// switches remain mandatory. Replace the pin through review if the source changes.
export async function matchesReview(locale: string, path: string, copy: string) {
  const expected = current[locale + ':' + path];
  if (!expected) return true;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(copy));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('') === expected;
}
