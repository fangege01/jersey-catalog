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
   Bing's API key is not scope-limited by the provider, so collection uses an
   explicit read-only allowlist and checks FXF site ownership before storage.
   An operator should own the credentials and revoke keys at the provider when
   rotating or disconnecting. Google revocation is wired to its OAuth endpoint.
5. Connect each AI provider independently with a supported search-capable
   model ID. Check a run after explicit cost authorization. Use the consumer
   observation form for real consumer UI sessions. A saved API key does not
   indicate that a search was executed or an account verified.
6. Background work is off without SEARCH_INTELLIGENCE_SCHEDULE=1. The existing
   5-minute Cron is reused. Enable individual schedules from Reports & Alerts
   after reviewing sources. Scheduled paid API calls also require
   SEARCH_INTELLIGENCE_PAID_SCHEDULE=1 and billing approval on the schedule. While
   recurring work is off, run authorized tasks manually from the admin UI.
   The issue log remains available through job statuses and exports.

## Free-mode operation

- In Google, queue a historical window (up to 90 days) or use the seven-day
  incremental action. The latter checks saved finalized windows for each
  dimension and fills gaps within that lookback, using the Pacific-time
  estimate for the last complete day. Empty results remain evidence of a
  completed request, with metrics unavailable. Follow the displayed cursor
  for additional rows. The Google Coverage CSV and individual URL Inspection
  remain distinct sources.
- In Bing, select the official read method for traffic, queries, pages,
  sitemap feeds, crawl stats, URL info or submission quota. API date coverage
  varies; fall back to a label- and date-stamped genuine Bing export if data
  are missing. URL submission is off unless SEARCH_INTELLIGENCE_BING_SUBMIT=1.
  An administrator confirms each public URL and the system checks Bing quota
  before attempting a submit. It records at most one attempt per URL per UTC
  day and does not automatically retry an uncertain outcome.
- In Crawlers, supply SEARCH_CLOUDFLARE_LOGS_ACCOUNT_ID and provision
  SEARCH_CLOUDFLARE_LOGS_TOKEN as a Worker Secret scoped to Workers
  Observability Read. The query is temporary and reads up to 100 events in
  the preceding hour from the production Worker. It does not enumerate WAF
  blocks or provide a census. Events without UA, timestamp, status or a
  usable website URL cannot identify an agent. Count actual observations by
  role and verification level. Google-Extended is evaluated in robots.txt
  only. A Cloudflare verified-bot signal identifies an event as a verified
  bot, while the specific platform still depends on available identity
  evidence. CSV import remains usable without a Worker log credential.
- In Technical Audit, check an FXF public HTTP response, raw SSR, robots
  policy, metadata, schema, links and a sample of up to six first-party
  images. Content rules show what was observed for theme, entities, contact,
  headings, FAQs and procurement. Rules are local heuristics and cannot
  establish a search ranking, citation or supply capability. Pick
  robots.txt, sitemap.xml or llms.txt as the URL to inspect those files.
- For browser layout evidence, set FXF_BROWSER_DRIVER_MODULE to an installed
  Playwright module and, optionally, FXF_CHROMIUM_EXECUTABLE to Chromium.
  Run `node --experimental-strip-types scripts/capture-search-intelligence-browser.mjs https://www.fxfsource.com/`
  and import the emitted JSON in Technical Audit. It records eight widths
  (320–1440), HTTP status, horizontal layout and one navigation measurement
  per width. Keep the browser result separate from field Core Web Vitals.
- In Keywords, saved mappings are matched to platform evidence by exact
  query. Google page-query and authorized Bing CSV can support a page
  match. Query-only data do not establish which page ranks. Competitor
  HTML is administrator-supplied public source for a registered domain;
  only its summary is stored, with no server fetch to arbitrary hosts.
- In Reports, select 7, 28 or 90 days and create a snapshot. Google requires
  an exact finalized total for that window, while Bing requires explicit
  daily rows that cover it. Incomplete data are labeled unavailable.
  Crawler trends are sampled and source-separated. The report keeps
  source IDs and bounded findings, and exports CSV or JSON. The general
  queue button only processes free jobs. A separate paid workflow remains
  available with an explicit confirmation.

## Storage and evidence

Google and Bing connection state is derived from individual evidence records.
New connections carry a random credential generation. Verification and job
evidence record the generation used, without including credentials. Legacy
rows remain available as history. An administrator can revalidate a saved
Google refresh grant or Bing key from its platform tab without replacing it.
Temporary failures preserve previous success evidence.

Bing's performance form queues its site traffic, query and page methods once
per requested window and short deduplication period. The selected dates filter
the dates actually returned by Bing, not invented API parameters. A site total
requires explicitly reported data for every day in the window. Query and page
rows can have provider-reported average impression position; site daily
traffic has no site-wide average position. Owned search data, reports and
revalidation remain administrator-initiated when scheduling is off.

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
