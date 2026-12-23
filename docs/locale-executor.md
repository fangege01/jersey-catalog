# Storefront translation operations

Run 0072 after 0071. All gates default to off. Keep them off for Phase 6.2.
English publishing only writes a coalesced event when locale_policy.automatic is 1.
No ZIP, admin, product or media copies. No HTTP route for privileged operations.
The trusted D1 operator may requestTranslation with entity and public ID (fixed pages
use the canonical path), pilot up to ten distinct products, or pauseTranslation.
Use one product per invocation on constrained plans. No public model calls.

## Controlled trial after authorization

* Confirm text model, price currency, rates in micro-units per million tokens,
  daily budget in micro-units, and approve the pilot independently of public exposure.
  Match locale_policy.model exactly to the existing AI workflow text model.
  Both running and FXF_TRANSLATE must be on. Leave automatic off for selected trials.
* The scheduled storefront runner selects es and pt. It does not start jobs unless
  the execution flags and budget allow them. One event per pass, up to 24 segments
  and 4700 UTF-16 units per chunk. Without burst, only one chunk runs. With burst,
  the runner permits one active lease per language and up to twelve slots within
  the 90-second dispatch window. Concurrent jobs share one source read per path
  per wave. The explicit single-step pilot still runs one chunk.
* Leases expire at 300s. On a metered facts/placeholder error, one retry targets
  failed fields only, retaining a source/model-bound checkpoint. Source drift stops
  the retry. Whole-response failures cannot reuse unverified fields. A 429 halts
  execution for reconciliation. Unknown costs retain the reservation for the UTC day. Reconcile interrupted or unknown
  bills with the provider before considering a retry. Do not reset leases to replay them.
* Inspect locale_queue.issue, attempts, available and paused, locale_usage by started
  and locale_publications by status. No task means untranslated. Review with issues
  is blocked. Terminal tasks park outside the due index until a new revision.
* Review terminology, facts, SEO, the rendered HTML and all destinations offline.
  Use releaseReviewed from a trusted operator process with exact copy and revision,
  fresh snapshot and a real inspection callback. Never mutate publication status by hand.
  Machine-owned rows can be refreshed after source edits. Remove machine ownership
  when saving editorial revisions. Automatic public release is not enabled.
  Publication requires allow_reviewed and an enabled language. FXF_INTERNATIONAL
  separately gates public routing. Start with a single approved language in staging.
  Recheck shared page/module snapshots on navigation and static content changes.
* Roll back by reverting Worker traffic to the previously verified UUID. Keep policy off.
  Keep the additive tables for evidence. If a trigger itself disrupts English writes,
  disable only the 0072 intl_* triggers from the reviewed migration under incident
  authorization and reconcile missed edits before resuming. Never restore a whole
  live database over newer orders, uploads or products.

## Named catalog batches

FXF_TRANSLATE=catalog uses the existing five-minute trigger. There is no HTTP
endpoint. Keep automatic and allow_reviewed at zero. With running off and no
active leases, the D1 operator sets locale_changes (catalog-drafts, es-pt)
version to a JSON array of up to 50 distinct approved product public IDs.
Check both languages are enabled, the model and positive rates match the
provider and the daily budget is set before enabling running. Burst allows
up to twelve work slots per tick with at most one call per language in flight.

Only missing pairs are inserted. Stops at 500 products or 50 outstanding
translations per language. No existing publication is selected. Review issues
and failed tasks require inspection. A drained manifest does not mean approval.
Check locale_publications grouped by status and locale_queue.issue for those
IDs. Reconcile unknown charges before resuming. Pause future ticks with
UPDATE locale_policy SET running=0 WHERE id=1 and wait for busy_until to clear
before replacing the manifest. Never change the queue by deleting history.
