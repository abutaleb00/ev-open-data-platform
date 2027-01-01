# Platform System Architecture

## 1. System Overview

The EV Open Data Platform is a multi-tenant SaaS for EV Charge Point Operators (CPOs):

- **Operators** (`Company` records, `COMPANY_ADMIN` / `STAFF` users) manage their own `Location` → `ChargePoint` (EVSE) → `Connector` inventory and `Tariff` pricing through a Next.js admin portal.
- **Super Admins** (`SUPER_ADMIN` role, no `companyId`) oversee every tenant: approving companies, moderating submissions, configuring platform-wide rate limiting and maintenance gates, and viewing traffic/audit telemetry.
- **The public** consumes a conformant **OCPI 2.2.1** open-data feed of approved locations/EVSEs/tariffs, with no authentication, scoped per operator.
- **Partners** push data into the platform using per-company `ApiKey` credentials, and can patch individual records via the same key.

```
                         ┌─────────────────────────┐
                         │   Next.js Frontend       │
                         │  (static export, SPA-ish)│
                         │  App Router, Zustand,    │
                         │  Axios, Leaflet          │
                         └────────────┬─────────────┘
                                      │ HTTPS (Bearer JWT / cookies)
                                      ▼
        ┌────────────────────────────────────────────────────┐
        │             Nginx / IIS ARR / Caddy                 │
        │        (adds X-Forwarded-For, TLS termination)      │
        └────────────────────────┬────────────────────────────┘
                                 ▼
        ┌────────────────────────────────────────────────────┐
        │   server.js  — env validation, listen, shutdown     │
        │   src/app.js — helmet → CORS → body parsers →       │
        │                globalRateLimiter → /uploads →       │
        │                src/routes/index.js → errorHandler   │
        └────────────────────────┬────────────────────────────┘
                                 ▼
        ┌────────────────────────────────────────────────────┐
        │  src/ocpi/  — enums · normalize · serialize ·       │
        │               compliance · envelope                 │
        └────────────────────────┬────────────────────────────┘
                                 ▼
        ┌────────────────────────────────────────────────────┐
        │  src/config/prisma.js — ONE shared PrismaClient     │
        │          (relationMode: "prisma")                   │
        └────────────────────────┬────────────────────────────┘
                                 ▼
                         ┌──────────────────┐
                         │   SQL Server      │
                         │  (see §10)        │
                         └──────────────────┘
```

Production deployment targets Windows Server: the API runs behind IIS with Application Request Routing (`deploy/iis/`), or via the Docker Compose stack (`docker-compose.yml`, Caddy + SQL Server). The frontend is built via `next build` (`output: 'export'`) and the resulting static `frontend/out` bundle is served as static files — there is no Node server process for the frontend in production.

## 2. Backend Layout

```
backend/
  server.js                  process entry: env validation, listen, graceful shutdown
  scripts/ocpi-selfcheck.js  offline OCPI conformance check (no DB, no server)
  src/
    app.js                   Express assembly — importable without binding a port
    config/
      env.js                 one validated view of the environment
      prisma.js              the single shared PrismaClient for the process
    core/
      ApiError.js            thrown errors the error handler turns into responses
      asyncHandler.js        promise-rejection forwarding
      audit.js               audit-trail writer (failures never fail the action)
      errorHandler.js        central error + 404 handling; never leaks internals
      http.js                getClientIp, parseNumericId, parsePagination, safeJsonParse
      respond.js             the { success, data, message } internal envelope
    ocpi/                    see §3
    controllers/
    middlewares/
    routes/index.js          the whole API surface, in one file
    utils/
```

**Conventions that matter:**

- **Never call `new PrismaClient()`.** Import `src/config/prisma.js`. Before this was enforced, every controller constructed its own client — roughly 23 independent connection pools for one process, which accumulated further on every nodemon reload.
- **Never read `process.env` from a controller.** Import `src/config/env.js`, which resolves and validates everything once at boot.
- **Never leak an error to a client.** Throw an `ApiError` for anything the caller should see; everything else is logged server-side and answered with a generic 500 by `core/errorHandler.js`.
- **No defensive middleware wrappers.** An earlier `safeMw()` helper replaced any middleware that resolved to `undefined` with a pass-through — which would silently remove a role check on an import typo. Routers now mount handlers directly, so a mistake crashes at boot instead.

## 3. The OCPI 2.2.1 Layer (`src/ocpi/`)

Everything that enters or leaves the platform as OCPI goes through here. This is the single source of truth for the spec.

| File | Responsibility |
|---|---|
| `enums.js` | The controlled vocabularies (status, capabilities, parking types, facilities, connector standards/formats/power types, parking restrictions, image categories/types, energy sources), plus an alias map for legacy spellings already in the database (`OFFLINE` → `INOPERATIVE`, `FAULT` → `OUTOFORDER`, `CCS` → `IEC_62196_T2_COMBO`, …). |
| `normalize.js` | Total value coercers. Junk in, spec-legal value or `null` out — never throws. Handles `party_id` (exactly 3 chars), `country` (ISO alpha-3), coordinates (5–7 decimal places, as strings), `evse_id` (eMI3 `GB*ABC*E12345`), `max_voltage` (line-to-neutral for 3-phase), `max_electric_power` (watts, reconciled against V × A × phases), image type (format, not MIME), opening hours, energy mix, and `compact()` which drops empty optionals. |
| `serialize.js` | Prisma row → OCPI object. One implementation shared by the public feed, the portal preview and the compliance audit, so what a host sees and what a consumer receives cannot drift. |
| `compliance.js` | The same rules run in reverse: audits a Location and reports, in plain language, what is wrong and how to fix it. Drives the portal's data-quality screens. |
| `envelope.js` | The OCPI response wrapper — `{ data, status_code, status_message, timestamp }` — plus the `X-Total-Count` / `X-Limit` / `Link` pagination headers. |

**Why both a serializer and a compliance checker?** The serializer repairs what it can and omits what it can't, so the feed is always valid. That means a data-quality problem is invisible from the outside — `compliance.js` exists to make it visible from the inside.

**Values are normalised on write as well as on read.** Partner sync, the admin portal, and the delta PATCH endpoints all coerce onto the vocabulary before storing, so the database accumulates spec-legal values instead of relying on the feed to repair them on every request.

`npm run --prefix backend` is not wired for tests; run the conformance check directly:

```
node backend/scripts/ocpi-selfcheck.js
```

It builds a synthetic Location carrying every known defect class, serialises it, and asserts the published result — 62 assertions, no database required.

## 4. Request Lifecycle (Backend)

`server.js` validates the environment, primes the feed rate limiter from `SystemConfig`, then starts `src/app.js`, which composes:

1. **`app.set('trust proxy', 1)`** — required so `req.ip` / `X-Forwarded-For` reflect the real client behind the reverse proxy. Affects rate limiting, `RequestLog.ipAddress` and `AuditLog.ipAddress` everywhere.
2. **`helmet()`** — security headers, with `crossOriginResourcePolicy: 'cross-origin'` relaxed so the frontend (a different origin) can load `/uploads` images.
3. **CORS** — allow-list from `env.cors.allowedOrigins`, `credentials: true`, and `exposedHeaders` covering the OCPI pagination headers so a browser client can actually read them. Requests with no `Origin` (server-to-server, Postman) pass through.
4. **Body parsers** — `express.json` / `express.urlencoded`, capped at `10mb`.
5. **`globalRateLimiter`** — 300 requests / 15 minutes per IP across `/api/`, keyed by an IP with any IIS-ARR port suffix stripped.
6. **`/uploads` static serving** over `backend/uploads`, world-readable.
7. **`/api/v1` → `src/routes/index.js`.**
8. **`notFoundHandler`** then **`errorHandler`**, always last.

Per-request, protected routes additionally pass through:

- **`authMiddleware.protect`** — JWT from `Authorization: Bearer` or a `token` cookie; reloads the `User` (+ `company`) from the DB on every request and enforces lifecycle state (`User.status === 'ACTIVE'`; `Company.status` must be `ACTIVE` unless the caller is `SUPER_ADMIN`).
- **`authMiddleware.restrictTo(...roles)`** — role allow-list, after `protect`.
- **`authMiddleware.verifyPartnerApiKey`** — validates the `x-api-key` header against the stored HMAC, requires `isActive` and an `ACTIVE` parent company, attaches `req.partnerCompanyId` and `req.isMasterKey`.
- **`maintenanceInterceptor`** (`checkLocationsGate`, `checkTariffsGate`, `checkPortalGate`) — reads the singleton `SystemConfig` row and short-circuits with `503` when a Super Admin has taken that surface offline.

## 5. Multi-Tenancy Model

Tenancy root is `Company`. Two identifiers matter:

- **`Company.id`** — internal PK, used by the admin portal and internal API.
- **`Company.operatorReferenceId`** — the external identifier partners use, and the path segment of the public feed URL.

Standard scoping pattern: `isSuperAdmin ? {} : { companyId }`, or the relation-walking equivalent (`ChargePoint` → `location.companyId`; `Connector` → `chargePoint.location.companyId`; `Session` → `connector.chargePoint.location.companyId`). `AuditLog` has no `companyId`, so it is scoped via `{ user: { companyId } }`. `RequestLog` has only `operatorReferenceId`, so `telemetryController` resolves the caller's company to its reference first, and fails closed (an impossible filter) when the company has none.

For mutating a record by ID: **fetch it, check ownership, then write.** Cross-tenant links are checked too, not just ownership of the record being written — attaching a `tariffId` to a connector verifies the tariff belongs to the same company.

## 6. API Surface (all mounted under `/api/v1`, see `src/routes/index.js`)

| Base path | Auth | Purpose |
|---|---|---|
| `/health` | none | Liveness probe |
| `/auth` | none | Register (company + admin), login, email verification |
| `/companies` | `protect` (+ `restrictTo`) | Company CRUD, self-service profile update |
| `/locations` | `protect` | Location CRUD, image upload (`POST /:id/media`), image delete |
| `/charge-points` | `protect` | EVSE CRUD, with eMI3 `evse_id` validation on write |
| `/connectors` | `protect` | Connector CRUD, with cross-tenant tariff-link checks |
| `/tariffs` | `protect` + `restrictTo` | Tariff CRUD |
| `/analytics` | `protect` | Tenant-scoped network overview (`GET /overview`) |
| `/sessions` | `protect` | Live charging sessions & transaction history |
| `/users` | `protect` | Self-service profile/password |
| `/audit` | `protect` | Paginated audit log |
| `/dashboard` | `protect` | Aggregated dashboard metrics + 7-day chart |
| `/open-data` | mixed (see below) | Public feeds, partner ingestion, key management, previews, compliance |
| `/admin/moderation` | `protect` + `SUPER_ADMIN` | Approval queue, maintenance toggles |
| `/admin` | `protect` + `SUPER_ADMIN` | Platform-wide user/company status, rate-limit config |

### `/open-data` detail

| Method & path | Middleware | Controller | Notes |
|---|---|---|---|
| `GET /public/location/:operatorReferenceId` | `feedRateLimiter` → `logApiRequest` → `checkLocationsGate` | `feedController` | Public OCPI 2.2.1 Location feed. Requires an **ACTIVE** company; returns only `isApproved && publish` sites |
| `GET /public/tariff/:operatorReferenceId` | `feedRateLimiter` → `logApiRequest` → `checkTariffsGate` | `feedController` | Public OCPI 2.2.1 Tariff feed; ids line up with `connector.tariff_ids` |
| `GET /vocabularies` | none | `feedController` | The controlled vocabularies, cacheable. The portal's pickers are built from this, so the UI cannot offer a value the feed would reject |
| `POST /sync-operator`, `/sync-tariffs`, `/sync-operator-login` | `verifyPartnerApiKey` | `operatorSyncController` | Bulk partner sync. Regular keys stay in their own company; master keys may target any operator |
| `POST /ingest` | `verifyPartnerApiKey` | `partnerIngestController` | Bulk location/EVSE upsert, normalised on the way in |
| `PATCH /external/locations/:id` | `verifyPartnerApiKey` | `partnerIngestController` | Partial location update |
| `PATCH /external/locations/:locationId/evses/:evseId` | `verifyPartnerApiKey` | `partnerIngestController` | Partial EVSE + connector update |
| `PATCH /external/evses/:evseId/connectors/:connectorId` | `verifyPartnerApiKey` | `partnerIngestController` | Partial connector update |
| `PATCH /location/:id/metadata` | `protect` | `locationMetadataController` | The portal's "edit this site" save |
| `GET /location/:id/editor` | `protect` | `feedController` | Everything the site editor needs in one call: stored values, the operator's tariffs, and the compliance report |
| `GET /compliance`, `GET /compliance/:id` | `protect` | `feedController` | Data-quality audit, ranked by how many sites share each problem |
| `GET /preview/feed`, `GET /preview/tariffs` | `protect` | `feedController` | The operator's own records through the same serializer, annotated with `_portal` |
| `GET /admin/traffic-metrics`, `GET /admin/rate-limit-telemetry` | `protect` | `telemetryController` | Traffic and limiter telemetry |
| `GET/POST/PATCH/DELETE /keys[/:id]` | `protect` | `apiKeyController` | Partner API key management |

## 7. Response Envelopes

Two shapes, deliberately different — do not mix them.

**Internal admin API** (`src/core/respond.js`):
```json
{ "success": true, "data": {}, "message": "optional" }
```

**Public OCPI feeds** (`src/ocpi/envelope.js`):
```json
{ "data": [], "status_code": 1000, "status_message": "Success", "timestamp": "2027-01-01T09:30:00Z" }
```

Pagination for the OCPI feeds travels in headers (`X-Total-Count`, `X-Limit`, `Link; rel="next"`) as the spec requires. A non-standard `meta` block is attached alongside as a documented extension, because the portal's preview screens read it; OCPI clients ignore unknown keys.

## 8. Rate Limiting Layers

Two independent limiters:

1. **`globalRateLimiter`** (`src/app.js`) — static, in-memory, 300 req / 15 min per IP across `/api/`.
2. **`feedRateLimiter`** (`src/middlewares/requestTracker.js`) — DB-configured from `SystemConfig`, applied to the public feeds. Because `express-rate-limit` fixes `windowMs` at construction, the limiter instance is **rebuilt** whenever the configured window changes; previously a window change was stored and reported but never actually enforced.

429s are written to `RequestLog` inside the limiter's own handler; `logApiRequest` explicitly skips them, so a throttle is counted once.

All rate limiting is **in-memory per Node process**, so the limit is per instance rather than global under horizontal scaling. See `docs/ROADMAP.md`.

## 9. Auth & Identity

- **Registration** (`POST /auth/register`): creates a `Company` (`status: 'PENDING'`) and its first `User` (`COMPANY_ADMIN`, `isActivated: false`), emails an activation link, writes an `AuditLog` entry.
- **Email verification** (`GET /auth/verify-email`): flips `isActivated: true` and archives the token in place rather than nulling it.
- **Login** (`POST /auth/login`): `bcrypt.compare`, issues a 1-day JWT. Does not check the parent company's status at login time — `protect` does, on the next request.
- **Session state**: stateless JWT. No refresh tokens, and **no forgot-password flow exists** in the backend or frontend; the login screen says so rather than linking to a page that doesn't exist.
- **Partner API keys**: stored twice (`src/utils/apiKeyHash.js`) — a one-way HMAC for the auth lookup, and a reversible AES-256-GCM copy so an authorised viewer can recover the value at any time. Keys predating the `encryptedKey` column return `key: null`.

## 10. Data Model (Prisma, `relationMode: "prisma"`)

```
Company 1──* User
Company 1──* Location 1──* ChargePoint 1──* Connector 1──* Session
Company 1──* Tariff  ─────────────────────────*┘ (Connector.tariffId, optional)
Location  1──* Media
ChargePoint 1──* Media
User 1──* AuditLog
Company 1──* ApiKey
SystemConfig               (singleton row — always accessed via findFirst())
RequestLog                 (append-only traffic/telemetry log)
```

Key notes:
- `relationMode = "prisma"` means **no real foreign-key constraints** — referential integrity and cascading deletes are entirely application-enforced via manual `$transaction` chains. Any new relation needs its own hand-written cascade.
- Many OCPI-shaped attributes are stored as JSON-encoded `String @db.Text` columns. Read them with `normalize.parseJsonColumn` (or `core/http.safeJsonParse`), never a bare `JSON.parse`.
- `Connector` has **no timestamp columns**, so a connector's `last_updated` is inherited from its parent EVSE. Adding `createdAt`/`updatedAt` to `Connector` is a tracked improvement (`docs/ROADMAP.md`).
- **The datasource provider is `sqlserver`, but `prisma/migrations/migration_lock.toml` still says `mysql`** and the existing migration SQL is MySQL DDL. Migrations therefore cannot be replayed against SQL Server as they stand — see `docs/GAP_ANALYSIS.md`.

## 11. Frontend Architecture

- **Next.js App Router, static export** (`output: 'export'`, `images.unoptimized: true`, `trailingSlash: true`). No SSR or Edge Middleware in production.
- **Design system** — `src/app/globals.css` defines the tokens (brand amber, volt green, ink neutrals, surfaces, shadows) and the component classes (`.card`, `.btn`, `.input`, `.badge`, `.table`, …). `src/components/ui/` wraps those as React primitives and is the only thing pages should import from:
  - `primitives.jsx` — Button, Badge, StatusBadge, Card, Panel, EmptyState, Callout, loading states
  - `forms.jsx` — Field, TextField, SelectField, TextareaField, ToggleField, **ChipPicker**, SearchInput, Segmented
  - `layout.jsx` — PageHeader, StatTile/StatGrid, Toolbar, Tabs, SplitLayout
  - `DataTable.jsx`, `Modal.jsx`, `Toast.jsx`, `Compliance.jsx`, `OpeningHours.jsx`, `ImageManager.jsx`
- **Charts** — `src/lib/chartPalette.js` holds a palette validated for colour-vision deficiency and contrast against the chart surface; `src/components/charts/BarChart.jsx` renders single-series columns with a hover layer and a table fallback. One axis, never two.
- **OCPI in the UI** — `src/lib/ocpi.js` fetches the vocabularies from the backend and maps each constant to a plain-English label (`IEC_62196_T2` → "Type 2 (Mennekes)"). Pickers are built from the fetched list, so an invalid value cannot be entered.
- **State**: a single Zustand store (`src/store/authStore.js`, persisted to `localStorage`) holding `{ user, token }`; `token`/`userRole` are mirrored into cookies.
- **API layer**: `src/lib/axios.js` — attaches the bearer token, and on `401` clears auth state and redirects to `/login?expired=true`. All API calls go through this instance.
- **Auth gating**: `src/proxy.js` is correct per Next.js 16's convention but inert under static export. The functioning gate is client-side in `src/app/(dashboard)/layout.jsx`, which hides navigation by role; it is **not** a security boundary — page-level protection relies on the backend rejecting unauthorised requests.

## 12. Documentation Cross-References
- Known bugs, security gaps, dead code: `docs/GAP_ANALYSIS.md`
- Prioritised remediation and feature roadmap: `docs/ROADMAP.md`
- Day-to-day conventions and commands: `../CLAUDE.md`
- Deployment runbooks: `docs/DEPLOYMENT.md`, `docs/DEPLOYMENT_IIS.md`, `docs/DEPLOYMENT_DOCKER.md`
