# Search Intelligence Center

The admin route is /admin/search-intelligence. It uses the storefront's existing
administrator session or verified Cloudflare Access gate. All form writes require
the same origin. The module makes read-only search-data calls and publishes no
storefront changes.

## Activation order

1. Deploy only after isolated verification and separate production approval.
   Migration 0070 adds four tables. Apply the migration to the isolated D1 first.
   For production, approve the migration separately from the Worker release.
   Take the usual D1 backup and record the current Worker version before release.
2. Configure a dedicated Google OAuth **Web application** client, with the
   website origin and the exact redirect:
   https://www.fxfsource.com/api/admin/search-intelligence/oauth-callback .
   For a loopback instance on port 8798, register
   http://127.0.0.1:8798/api/admin/search-intelligence/oauth-callback separately.
   The callback uses the exact origin in the browser. Enable Search Console API
   in the same Google Cloud project. After launch, save the Web client ID and
   secret in Connections → Google. The secret is encrypted and never displayed
   again. Existing Worker-provided client credentials remain available as a fallback.
   Verify the existing SECRETS_KEK binding is present without rotating it.
   The same-origin callback checks PKCE, state and administrator session.
   Authorize webmasters.readonly on sc-domain:fxfsource.com from the UI.
   Use a separate Google Cloud project for testing revocation, which can affect
   other clients registered in the same project.
3. Verify one historical date range, then a single URL Inspection, before
   enabling bulk or recurring jobs. Google Search Analytics results only
   contain rows the service returns. Google coverage reports can be imported
   as CSV. They are distinct from URL Inspection and search performance.
4. Supply an official Bing Webmaster API key via the authenticated UI.
   Bing's API key is not scope-limited by the provider, so the integration
   allowlists only read-only calls and checks FXF site ownership before storage.
   An operator should own the credentials and revoke keys at the provider when
   rotating or disconnecting. Google revocation is wired to its OAuth endpoint.
5. Connect each AI provider independently with a supported search-capable
   model ID. Check a run after explicit cost authorization. Use the consumer
   observation form for real consumer UI sessions. A saved API key does not
   indicate that a search was executed or an account verified.
6. Background work is off without SEARCH_INTELLIGENCE_SCHEDULE=1. The existing
   5-minute Cron is reused. Enable individual schedules from Reports & Alerts
   after reviewing sources and, for AI, obtaining billing permission. While
   recurring work is off, run authorized tasks manually from the admin UI.
   The issue log remains available through job statuses and exports.

## Storage and evidence

Connections store encrypted token/key material using the existing AES-GCM vault
and retain the last run status without exposing the token. Jobs use a unique
work identity and lease to avoid concurrent duplicate fetches. Unpaid transient
provider failures retry up to three attempts. AI queue starts are limited to 12
per rolling 24 hours, responses have output limits, and a failed AI run is not
automatically reissued. For Google/Bing the source determines finality, official
quotas and metrics coverage. Exact AI costs are unknown in the module, and platform
budgets remain the hard account-level spending boundary.

Reports and raw response evidence are visible only to admins. The job sweeper
retains search/report evidence for 180 days and crawler evidence for 30 days
while background work is enabled. Crawler imports do not store query strings or
client IPs. For a supported crawler with an IP present in the import, current
official prefixes can be checked transiently. A prefix match corroborates an
imported log, not original Cloudflare provenance or the historical IP feed.

## Release checks and rollback

- Compare Worker bindings, routes, existing scheduled Cron and all storefront
  routes with the live baseline. Check the four new tables in isolation.
- Validate and document provider authorizations and actual data using that
  account. Use mock fixtures for rate-limit and malformed-response scenarios.
- To pause only collection, disable individual schedules or remove the opt-in.
  To roll back code, deploy the last accepted Worker version via the project's
  approved versions flow. The four additive tables can remain in place.
- Do not delete evidence to roll back code. If data retirement is separately
  approved, export authorized evidence and remove only the new tables after
  all Worker versions using the feature are out of service.
