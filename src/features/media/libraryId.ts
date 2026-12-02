/** Historical library imports also used opaque slugs as public IDs. Callers
 * must resolve these by exact public_id in the library or its recycle records. */
export function parseMediaLibraryId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return /^(?=[A-Za-z0-9_.-]*[A-Za-z])[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/u.test(value) ? value : null;
}
