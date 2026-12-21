import { matchesReview } from './reviewPin.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { publicPath, source } from './international.ts';
import { review, type Snapshot } from './segments.ts';
import type { Target } from './lexicon.ts';

// Private service boundary. No storefront or admin endpoint accepts approvals.
// A reviewer must check the exact revision, business terms and final rendered links.
export async function releaseReviewed(
  db: D1Database,
  approval: { entity: string; id: string; locale: Target; revision: number; reviewedCopy: string },
  read: (path: string) => Promise<Snapshot>,
  inspect: (path: string, links: string[], labels: Record<string, string>) => Promise<boolean>,
) {
  const { entity, id, locale, revision, reviewedCopy } = approval;
  const src = await source(db, entity, id);
  if (!src?.live || !publicPath(src.path)) return false;
  if (entity === 'product' && !(await matchesReview(locale, src.path, reviewedCopy))) return false;
  const s = await read(src.path);
  const copy = JSON.parse(reviewedCopy);
  if (
    copy.owner !== 'machine' ||
    !copy.segments ||
    copy.issues?.length !== 0 ||
    JSON.stringify(copy.links) !== JSON.stringify(s.links) ||
    review(s, locale, copy.labels).length ||
    copy.meta !== copy.labels[s.meta] ||
    copy.seo !== copy.labels[s.seo] ||
    copy.message !== copy.labels[s.message] ||
    !(await inspect(src.path, s.links, copy.labels))
  )
    return false;
  const result = await db
    .prepare(
      `UPDATE locale_publications SET status='published'
 WHERE locale=? AND entity=? AND public_id=? AND status='review' AND path=?
 AND EXISTS(SELECT 1 FROM locale_policy WHERE id=1 AND allow_reviewed=1)
 AND EXISTS(SELECT 1 FROM languages WHERE locale=? AND is_enabled=1)
 AND EXISTS(SELECT 1 FROM storefront_translations WHERE locale=? AND entity=? AND public_id=?
    AND revision=? AND publication_json=? AND title=? AND body=?)
 AND NOT EXISTS(SELECT 1 FROM storefront_translations WHERE locale=? AND entity=? AND title=? AND public_id<>?)`,
    )
    .bind(
      locale,
      entity,
      id,
      src.path,
      locale,
      locale,
      entity,
      id,
      revision,
      reviewedCopy,
      copy.labels[s.title],
      s.segments.map((k) => copy.labels[k]).join('\n'),
      locale,
      entity,
      copy.labels[s.title],
      id,
    )
    .run();
  return result.meta.changes > 0;
}
