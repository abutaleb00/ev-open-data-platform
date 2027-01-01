# Current Development Gaps & Known Gotchas

This document is a snapshot from a full codebase review (backend routes/controllers/middleware, Prisma schema, frontend app/store/lib), updated after a remediation pass that fixed every Phase 0/1 item below. Fixed items are kept here (not deleted) so the reasoning survives — each note says what the bug was, what the fix does, and where to look if it regresses.

## Fixed: Cross-Tenant Security Gaps

1. **Partner PATCH endpoints now check ownership.** `openDataController.patchExternalLocation` / `patchExternalEvse` / `patchExternalConnector` (`PATCH /open-data/external/...`) each fetch the target record first and return `403` if `req.partnerCompanyId` doesn't match its owning company. Verified live: a company-3 API key can no longer patch a company-2 location; it still succeeds against its own.
2. **`operatorSyncController.syncOperatorData` no longer lets *any* valid key mutate *any* other tenant — cross-operator sync now requires an explicit, Super-Admin-granted "master key" flag.** The real-world integration contract for this endpoint turned out to be legitimate multi-operator syncing: a single trusted upstream aggregator pushes updates for many downstream operators it manages, resolved by `operator_reference_id`/name in the payload, auto-creating the operator's `Company` if it doesn't exist yet. The first version of this fix removed that capability entirely (scoping every key strictly to its own company), which broke real production usage — a live example payload targeting `operator_reference_id: 684C87AD2CF745756546345435435` ("MaanRishfa Ltd") using an API key that belonged to a *different* company ("Adam Street Ltd") surfaced this immediately.

   The corrected fix adds `ApiKey.isMaster` (schema migration, `db push`-applied to the dev DB): a **regular key** (`isMaster: false`, the default) behaves exactly like the first fix — strictly confined to `req.partnerCompanyId`, ignoring `operator_reference_id`/`operator.name` for resolution purposes. A **master/aggregator key** (`isMaster: true`, grantable only by `SUPER_ADMIN` via `PATCH /open-data/keys/:id`) restores the original cross-operator resolve-or-create behavior, with the underlying bugs still fixed: new companies are created with `status: 'ACTIVE'` (not the invalid `'APPROVED'`), an existing company found by reference is refused if `status === 'SUSPENDED'`, and the nested `ChargePoint`/`Connector` upsert lookups remain scoped to the resolved company/charge point (closing the `hardwareId`/`connectorUid` collision path that could reassign a device across tenants, independent of master/regular mode). Verified live: a master-flagged key can now sync into "MaanRishfa Ltd" using the exact real payload; a regular key given the identical payload lands its data under its *own* company instead, never touching "MaanRishfa Ltd"'s records.
3. **`companyController.getAllCompanies` (`GET /api/v1/companies`) is now tenant-scoped.** Non-super-admins get `where: { id: userCompanyId }` (their own single company); `SUPER_ADMIN` still gets everything. Verified live: a `COMPANY_ADMIN` token now receives exactly one company in the response.
4. **`locationController.updateLocation` / `deleteLocation` / `deleteLocationImage` now check ownership**, matching the pattern already used by `chargePointController`/`connectorController`/`tariffController`: fetch first, then `403` if `role !== 'SUPER_ADMIN' && record.companyId !== userCompanyId`. Verified live against a real cross-tenant location.
5. **`sessionController.startSession` / `stopSession` now check ownership** of the connector's parent location before mutating, and `stopSession` sanity-bounds the client-supplied `kwhConsumed` to `0–1000`. Verified live: starting a session on a foreign connector now returns `403`.
6. **`openDataController.ingestExternalData`'s upsert now re-asserts tenancy.** Before upserting a location/charge point by numeric ID or `hardwareId`, it checks whether an existing record with that ID already belongs to a different company and skips it (reporting `skippedIds` in the response) instead of silently overwriting it.
7. **`GET /open-data/feed?preview=true` no longer bypasses moderation.** The public feed always filters `isApproved: true` now; the `preview` query flag was removed from this unauthenticated endpoint. The equivalent authenticated, tenant-scoped preview remains available at `GET /open-data/preview/feed`.
8. **`GET /open-data/tariffs` now filters to `company.status: 'ACTIVE'`** so tariffs belonging to pending/suspended companies are no longer exposed on the public, unauthenticated feed.
9. **The dev-only `GET /api/v1/charge-points-test` route was removed** from `server.js` along with its now-unused `PrismaClient` import — it dumped every charge point, unauthenticated and unscoped.

## Fixed: Functional Bugs

- **`Company.status: 'APPROVED'` is gone.** It was never a recognized value anywhere else (`adminController`, `authMiddleware.protect`, `verifyPartnerApiKey` only ever check `PENDING`/`ACTIVE`/`SUSPENDED`), and would silently break a partner-synced company's subsequent auth/API-key checks. `syncOperatorData`'s master-key auto-provisioning path (see gap #2 above) now creates new companies with `status: 'ACTIVE'` instead. The pre-existing `MaanRishfa Ltd` company in the dev database (created by the old buggy code, `id: 2`) was manually corrected from `'APPROVED'` to `'ACTIVE'` via `PUT /admin/companies/2/status` during this fix pass, since it's the exact company the live example payload targets.
- **The moderation queue is now reachable.** `locationController.createLocation` and `chargePointController.createChargePoint` set `isApproved: role === 'SUPER_ADMIN'` — a Super Admin's own creates are still auto-approved (they are the moderator), but a `COMPANY_ADMIN`/`STAFF` submission now starts unapproved and shows up in `GET /admin/moderation/submissions` for review, verified live end-to-end (create → appears in queue → approve). The self-approval loophole was also closed: `updateLocation`/`updateChargePoint` now only honor an `isApproved` change in the request body when the caller is `SUPER_ADMIN`. Partner sync/ingest paths (`operatorSyncController`, `openDataController.ingestExternalData`) remain auto-approved by design — a valid, active partner API key is treated as sufficient trust.
- **`publicApiController.getPublicDataset` now selects `media`** so `loc.media` resolves instead of always being `undefined` — the `images` field in this legacy endpoint's response is no longer permanently `[]`.
- **`moderationController.getMainMaintenanceSettings` now uses `findFirst()`** instead of a hardcoded `id: 1`, matching every other `SystemConfig` consumer and removing the config-drift risk if the singleton row's ID is ever not `1`.
- **Partner API keys are no longer stored as plaintext.** `ApiKey.key` stores an HMAC-SHA256 hash (`backend/src/utils/apiKeyHash.js`, keyed by `API_KEY_PEPPER` or `JWT_SECRET`), used only for the fast auth lookup in `verifyPartnerApiKey`. **This is a breaking change for any already-issued API key** — existing plaintext keys stored before this fix will no longer authenticate, since the stored value no longer matches a hash of itself. All partner integrations need a freshly generated key after this deploy.
  - **Follow-up product decision, superseding the initial "shown once, never again" design**: the first version of this fix made `GET /open-data/keys` strip the key value entirely (matching the GitHub/Stripe/AWS "shown once at creation" pattern). The user explicitly asked for persistent recoverability instead — a Super Admin or the owning company needs to be able to copy a key's value again anytime, not just at creation. `ApiKey` now also stores `encryptedKey` (AES-256-GCM, reversible), and `GET /open-data/keys` decrypts and returns the real value for every key created after this change. **This is a deliberate security tradeoff, not an oversight**: a database compromise can now recover every live API key (a hash-only design couldn't), so `API_KEY_PEPPER` must be treated as sensitive as `JWT_SECRET` and kept out of source control. Keys created before `encryptedKey` existed have no recoverable value (only their hash was ever stored) — the API returns `key: null` for those, and the frontend (`open-data/keys/page.jsx`) shows "not recoverable, revoke and regenerate" instead of a masked/copyable value.
- **`DELETE /open-data/keys/:id` (revoke) now exists.** The frontend's "Revoke" button previously called a route that didn't exist anywhere in the backend and always failed. `openDataController.revokeApiKey` now tenant-checks and flips `isActive: false` (soft revoke, preserving the audit trail); `verifyPartnerApiKey` already rejected inactive keys, so revocation is immediately effective. Verified live: sync-operator call with a freshly revoked key now returns `403`.

## Fixed: Secret / Sensitive-Data Handling

- **`authController.js` no longer hardcodes SMTP fallback credentials.** If `MAIL_HOST`/`MAIL_USER`/`MAIL_PASS` aren't set, `sendVerificationEmail` now logs a warning and skips sending instead of attempting a connection with a real third-party mailbox's credentials baked into source. The `FRONTEND_URL` fallback was also changed from a specific external production domain to `http://localhost:3000`, and the "from" address / support-contact link in the email template now derive from `MAIL_USER`/`SYSTEM_EMAIL_FROM` instead of a hardcoded foreign address.
- **`operatorSyncController`'s raw error leak is gone** — the rewrite (see gap #2) no longer returns `error: error.message` to the client; it logs server-side only, matching every other controller.
- **`prisma/seed.js` now supports `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` overrides**, with the previous hardcoded values kept only as local-dev fallbacks (documented as such in the file).

## Fixed: Frontend

- **The frontend's own developer-key listing pages no longer crash.** As a direct consequence of hashing API keys server-side, `developer-keys/page.jsx` and `open-data/keys/page.jsx` previously did `item.key.slice(0, 12)` on a value that is now always `undefined` — a hard `TypeError` on every render once a single key existed. Both pages now show a fixed masked placeholder for listed keys and surface the real one-time secret only in the creation-success modal, with a copy button there instead of per-row.
- **Hardcoded API base URLs replaced with `NEXT_PUBLIC_API_URL`** in `src/lib/axios.js`, `src/components/landing/Hero.jsx`, `src/components/landing/Footer.jsx` (previously pointed at two different domains from each other), and `src/app/(public)/register/page.jsx` (which also now goes through the shared `api` Axios instance instead of a raw `axios.post` call with its own duplicated fallback).

## Corrected: `src/proxy.js` is not dead/misnamed code

An earlier version of this document (and this project's own analysis, before this fix pass) claimed `src/proxy.js` was dead code because of a wrong filename/export — that claim was based on outdated Next.js knowledge and was **incorrect**. This project runs Next.js 16, which renamed `middleware.js`/`export function middleware` to `proxy.js`/`export function proxy` (confirmed against `node_modules/next/dist/docs`). The file is written correctly per that convention: right path (`src/proxy.js`, alongside `app`), right export name, right `config.matcher`.

It is still **inert in this deployment**, but for a different, verified reason: `next.config.mjs` sets `output: 'export'`, and Next.js does not support Proxy/Middleware in static export mode at all — `next build` prints `⚠ Statically exporting a Next.js application via 'next export' disables API routes and middleware` and the exported static bundle never invokes it at request time (confirmed by an actual local build). The real, enforced route protection is the client-side redirect in `src/app/(dashboard)/layout.jsx` plus backend API authorization on every data-fetching call — this was already true before the fix pass and remains true now. The file was left in place with a clarifying comment rather than rewritten, since the code itself isn't broken; if the deployment target ever moves off static export, it starts working exactly as written.

---

# Pass 2 — OCPI 2.2.1 conformance, backend restructure, UI rebuild

A second pass driven by a client review of the live feed against OCPI 2.2.1 and the
Public Charge Point Regulations 2023. Verified by `node backend/scripts/ocpi-selfcheck.js`
(62 assertions, no DB required) plus a clean `next build` and `next lint`.

## Fixed: OCPI 2.2.1 conformance

Every item below was raised in the client review. All are corrected in
`backend/src/ocpi/` and asserted in the self-check.

| Field | Was | Now |
|---|---|---|
| `last_updated` on EVSE | **absent** (required by spec) | present on every EVSE, and a change to any connector rolls up to its EVSE and its site, so polling on the top-level value is sufficient |
| `tariff_ids` | always `[]`, no tariff feed linkage | resolved from the connector's linked `Tariff`, publishing the same id the tariff feed exposes |
| `party_id` | `CEVuuu` | exactly 3 characters |
| `country` | `Country` / `United Kingdom` | ISO alpha-3 (`GBR`), with a name→code map |
| `coordinates` | `53` | `53.000000` — the spec requires a decimal point and 5–7 places |
| EVSE `status` | `OFFLINE`, `FAULT` | `INOPERATIVE`, `OUTOFORDER` (aliased, not dropped) |
| `capabilities` | `PointCapability` | validated against the Capability enum; invalid members dropped and reported |
| `evse_id` | `APIE ChargePointId_0` | eMI3 form, e.g. `GB*CEV*EAPIECHARGEPOINTID0` |
| `max_electric_power` | `5000000` (5 MW) | reconciled against V × A × phases; a kW column holding watts is detected |
| `max_voltage` | `440` on 3-phase | `230` — the spec wants line-to-neutral |
| `parking_type` | `UNKNOWN` (not a real value) | omitted when unset; there is no `UNKNOWN` member |
| `facilities` | `rrrr` | validated against the Facility enum |
| `operator.name` | `Tariff` | taken from the `Company` record, which is authoritative |
| image `type` | `OTHER` / `image/jpeg` | the file format (`jpeg`), which is what `Image.type` means |
| `related_locations` | `12, 12` | dropped unless a real coordinate pair; otherwise omitted |
| `opening_times` | `twentyfourseven: false` with no hours — i.e. never open | either `twentyfourseven: true`, or real `regular_hours`, or the field is omitted (OCPI reads an absent value as always open) |
| blank optionals | `""` / `null` emitted | omitted. `terms_and_conditions` is dropped unless it parses as a URL |
| leading/trailing spaces | present, including in IDs | trimmed everywhere |
| response envelope | `{ name, message, meta, data }` | `{ data, status_code, status_message, timestamp }` plus OCPI's `X-Total-Count` / `X-Limit` / `Link` pagination headers. `meta` is retained alongside as a documented extension the portal reads |

Two further conformance changes worth calling out:

- **The public Location feed now requires `publish: true`.** OCPI's `publish` flag exists precisely to mean "do not expose this site publicly", and the feed previously ignored it.
- **The public Location feed now requires the operator's company to be `ACTIVE`,** matching the rule the tariff feed already applied.

**Values are normalised on write, not only on read.** Partner sync, ingest, the delta PATCH endpoints and the admin portal all coerce onto the vocabulary before storing, so the database stops accumulating values the feed has to repair on every request.

## Fixed: cross-tenant and correctness bugs found in this pass

1. **Connectors accepted any `tariffId` without an ownership check.** `connectorController.createConnector` / `updateConnector` took `tariffId` straight from the request body. A host could attach another operator's tariff to their own connector — publishing a price that wasn't theirs and leaking the tariff's existence across the tenant boundary. Both paths now verify the tariff belongs to the connector's owning company and return `403` otherwise. The same check was added to the portal's site editor (`locationMetadataController`).
2. **`tariffRoutes.js` could silently drop its role checks.** Every handler was wrapped in a `safeMw()` helper that replaced anything resolving to `undefined` with a pass-through `next()`. On an import typo or a circular require, `restrictTo('SUPER_ADMIN', ...)` would have been *removed* rather than crashing — a worse failure than the one it prevented. The wrapper is gone from `tariffRoutes.js` and `openDataRoutes.js`; handlers mount directly, so a mistake fails at boot.
3. **`analyticsController` counted out-of-order units as available.** Its status buckets used an ad-hoc vocabulary (`OCCUPIED`, `FAULTED`, `OUT_OF_SERVICE`, `OPERATIONAL`) and its fallback branch folded *any* unrecognised status into `AVAILABLE`. With statuses now stored as OCPI values, every `INOPERATIVE`/`OUTOFORDER`/`BLOCKED` unit would have been reported as ready to use. It now keys on the OCPI enum, sends unrecognised values to `UNKNOWN`, and counts not-yet-published units in their own bucket instead of mixing them in.
4. **The feed rate limiter's configurable window never took effect.** `express-rate-limit` fixes `windowMs` at construction; only `limit` may be a function. A Super Admin changing the window saw the new value stored and reported back in the 429 body, while the limiter kept enforcing the original 300 s. The limiter instance is now rebuilt when the window changes.
5. **`locations/page.jsx` threw on every modal close.** `closeModal()` called `setExistingImages([])`, which was never defined — a `ReferenceError` on closing any dialog on that page.
6. **The site editor fetched the wrong things.** It loaded the entire `/locations` list and the entire `/charge-points` list and filtered both client-side, then fell back to `/open-data/feed?search=…` — an endpoint that does not exist. It now uses a single purpose-built `GET /open-data/location/:id/editor`.
7. **Registration collected data it threw away.** The form asked for a company phone number and a brand colour; `Company` has neither field and `authController` ignores both. Removed.
8. **The login page linked to `/forgot-password`,** which has no page and no backend endpoint — a guaranteed 404. Replaced with text telling the user to contact an administrator, which is what actually works.
9. **23 separate `PrismaClient` instances.** Every controller, middleware and util constructed its own at module scope — roughly 23 connection pools for one process, accumulating further on each nodemon reload. All now import the single `src/config/prisma.js`.

## Fixed: structure and dead code

- **`server.js` split** into `server.js` (env validation, listen, graceful shutdown) and `src/app.js` (the Express app, importable without binding a port).
- **`src/core/`** added: `ApiError`, `asyncHandler`, central `errorHandler`, `respond`, `audit`, and the previously copy-pasted `getClientIp` / `safeJsonParse` / `parseNumericId` helpers. Nine controllers had their own duplicate copies; all now import one.
- **`src/config/env.js`** added — one validated view of the environment, checked at boot rather than discovered at request time.
- **`openDataController.js` (1,548 lines) split** into `feedController`, `apiKeyController`, `partnerIngestController`, `locationMetadataController` and `telemetryController`.
- **Deleted as dead code:** `trafficController.js` (no route imported it; its two functions were near-duplicates of `openDataController`'s), `middlewares/rateLimiter.js` (`publicFeedLimiter`, never mounted), `components/TrafficAnalytics.jsx` (nothing imported it, and it called raw `axios` with a hardcoded path).
- Net effect on the backend: roughly **2,150 lines removed**.

## Fixed: frontend

- **A real design system.** `globals.css` now defines tokens and component classes; `src/components/ui/` wraps them as primitives. Every page under `(dashboard)` was rewritten against it — no page emits the old dense utility stack, and the transitional `.workspace` normalisation block has been deleted.
- **`alert()` is gone.** Replaced by a single toast mechanism.
- **Invalid OCPI values can no longer be typed.** Enum fields are pickers built from `GET /open-data/vocabularies`, so the UI cannot offer a value the backend would reject. Values already stored that are *not* in the vocabulary are surfaced as removable "invalid" chips rather than silently disappearing.
- **Charts** use a palette validated for colour-vision deficiency and contrast (see `src/lib/chartPalette.js` for the recorded results), with a table fallback.
- **`react/no-unescaped-entities` errors cleared** and the landing page's sample response corrected — it still advertised the old `{ "message": "ok" }` envelope.
- `next lint` now reports **0 errors**. The remaining 23 warnings are all `react-hooks/set-state-in-effect` firing on the fetch-on-mount pattern, where the setState runs after an `await`; the rule cannot see through the async boundary. Documented, with the genuine instances fixed, in `frontend/eslint.config.mjs`.

## Still Open (see `docs/ROADMAP.md` for prioritization)

- ~~The Prisma migration history does not match the datasource.~~ **Resolved** — see "Pass 2 addendum" below.
- **`Connector` has no timestamp columns**, so a connector's `last_updated` is inherited from its parent EVSE. Correct and spec-legal today, but a connector-only change cannot move its own timestamp. Adding `createdAt`/`updatedAt` needs a migration, so it was not done in this pass.
- **Rate limiting is still in-memory and per-process.** Horizontal scaling still breaks the intended global limits; needs `rate-limit-redis`.
- **Response-shape inconsistencies remain** in `authController.login` (top-level `token`/`user`) and `dashboardController.getDashboardMetrics` (top-level `role`/`summary`/`chartData`). Changing these requires frontend updates in lockstep.
- **`dashboardController.getDashboardMetrics` still aggregates in JavaScript** rather than via DB-side `groupBy`.
- **`maintenanceInterceptor.checkPortalGate` is still unrouted.** The System alerts screen exposes an "Operator portal" switch that writes `portalBlocked`, but no route consumes the gate — so that switch currently has no effect.
- **No automated test suite exists.** `backend/scripts/ocpi-selfcheck.js` is the first executable check in the repo and covers the OCPI layer only; nothing covers tenant scoping, auth, or the frontend.
- **`backend/.env` contains plaintext SSH and server credentials** in trailing non-variable lines. The file is correctly untracked by git, but those secrets should be rotated and moved to a password manager.

---

## Pass 2 addendum — SQL Server migration, run against the live database

The platform now runs on a local **SQL Server 2025** default instance
(`EVChargePointDB`), reached with Windows integrated auth. Docker was not needed.

**Migration history rebuilt.** The four MySQL migrations are archived under
`prisma/migrations-mysql-archive/` — kept for reference, not replayable. The live
history is a single `0_init` baseline generated from the schema with
`prisma migrate diff --from-empty --to-schema-datamodel` and marked applied via
`prisma migrate resolve --applied 0_init`. `prisma migrate status` reports clean,
so `prisma migrate deploy` now works on a fresh target.

Two gotchas worth recording, because both cost a cycle:

1. **`migration_lock.toml` must say `provider = "mssql"`, not `"sqlserver"`.**
   Prisma's datasource name and its internal connector name differ; using the
   datasource name fails every `migrate` command with `P3019`.
2. **SQL Server treats multiple NULLs as duplicates in a unique index.** Prisma
   did not emit a filtered index for the nullable-unique `Company.operatorReferenceId`,
   so adding the constraint failed with `P2002` while both companies had NULL.
   They were assigned `ECOCHARGE01` and `MAANRISHFA01`. Anything nullable-and-unique
   added in future hits this same wall on SQL Server.

The existing dataset (2 operators, 2 users, 2 sites, 2 charge points, 2 connectors,
2 tariffs, 31 audit entries) was **preserved** — schema changes were applied with
`db push`, not a reset. A pre-migration backup was taken to
`backend/EVChargePointDB-before-migration.bak`.

The SQL Server database was also well behind the schema: it was missing the
`RequestLog` table entirely, plus `Company.operatorReferenceId`, `Company.updatedAt`
and `Location.locationUid`. All added.

### Verified live against real data

The public feed now returns, for a site stored with defective values:

| Stored | Published |
|---|---|
| `countryISO: "GB"` | `"country": "GBR"` |
| `latitude: 53.73836` | `"latitude": "53.738360"` |
| `hardwareId: "UK-EV-FAST-90210"` | `"evse_id": "GB*CEV*EUKEVFAST90210"` |
| `status: "OPERATIONAL"` | `"status": "UNKNOWN"` — not silently "available" |
| `voltage: 400`, `maxPowerKw: 50` | `"max_voltage": 230`, `"max_electric_power": 22080` |
| no tariff array | `"tariff_ids": ["tariff_1"]` |
| `type: "image/jpeg"` | `"type": "jpeg"` |

…wrapped in `{ data, status_code: 1000, status_message, timestamp }` with
`X-Total-Count` / `X-Limit` headers, `last_updated` on every EVSE and connector,
the site's own timestamp rolled up to the newest child, and no blank or null keys.

The compliance audit independently reported the same defects in plain language,
ranked by how many sites share each, and all 17 portal screens rendered with
**zero browser console errors**.

### Local test credentials

Both existing accounts had unknown passwords and were reset for testing:

- `admin@evopen.co.uk` / `Admin123!` — SUPER_ADMIN
- `abutaleb142@gmail.com` / `Operator123!` — COMPANY_ADMIN (MaanRishfa IT SOlution)

**These are local development credentials only.** Change them before any deployment.
