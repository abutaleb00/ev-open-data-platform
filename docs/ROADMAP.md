# Future Development Roadmap

Phase 0 (pre-launch security blockers), Phase 1 (data-integrity bugs) and the OCPI
2.2.1 conformance pass are complete — see `docs/GAP_ANALYSIS.md` for exactly what
changed in each case. What remains is deployment readiness, hardening, and net-new
features.

## Phase 1.5 — Deployment readiness

- [x] **Migration history reconciled with the SQL Server datasource.** The four MySQL migrations are archived under `prisma/migrations-mysql-archive/`; the live history is a single `0_init` baseline generated with `prisma migrate diff --from-empty --to-schema-datamodel`, marked applied with `migrate resolve`. `migration_lock.toml` uses `provider = "mssql"` (Prisma's internal name for `sqlserver` — `"sqlserver"` there fails with P3019). `prisma migrate status` reports clean.
- [x] **End-to-end verified against SQL Server** with the real dataset: public OCPI feed, compliance audit, and all 17 portal screens, with zero browser console errors.
- [ ] **Rotate the credentials currently sitting in `backend/.env`.** The file holds plaintext SSH and Windows server passwords in trailing lines. It is untracked, but those secrets should be rotated and moved to a password manager, and the file trimmed to real variables only.
- [ ] **Decide the production SQL Server auth method.** Local dev uses `integratedSecurity=true` (Windows auth), which works for the IIS deployment but not for the Docker Compose stack — that one passes SA credentials in the connection string. Pick one per environment and document it.
- [ ] **Two operators had no `operatorReferenceId`.** They were assigned `ECOCHARGE01` / `MAANRISHFA01` during the SQL Server migration because SQL Server's unique index treats multiple NULLs as duplicates, so the constraint could not be created otherwise. Confirm those are the references you want partners to use, since they form the public feed URL.

## Phase 2 — Platform Hardening

- [ ] **Enforce the hardware role model server-side.** The portal now treats charge points, connectors and tariffs as Super-Admin-managed (see `docs/CHANGELOG.md`), but `chargePointController.createChargePoint`, `connectorController.createConnector` and `tariffController.createTariff` still accept a `COMPANY_ADMIN`/`STAFF` caller and merely scope the write to their own company. The UI gate is therefore cosmetic: a crafted HTTP request bypasses it. Needs a `SUPER_ADMIN` check on create/update/delete for all three, plus a field-level exception on the charge-point update path so a host may still set `floorLevel` at any time and `evseLatitude`/`evseLongitude` only while they are unset — mirroring `locationMetadataController`, which already ignores a host's payload for Super-Admin-only fields rather than just hiding them.
- [ ] **Return the registered company name separately from the published operator name.** `companyController.getAllCompanies` builds `name: realOperatorName`, which starts as `company.name` but is overwritten by `operatorData.name` whenever a sync payload supplied one. `/company/settings` prefills its form from that field, so pressing Save writes the payload-derived operator name into the registered `Company.name` — a silent rename driven by partner data. The page warns when it detects this (`company.operator?.name` present), but the real fix is for the endpoint to return both, e.g. `name` (registered) and `operatorName` (published), and for the settings form to edit the former.
- [ ] **Add `createdAt`/`updatedAt` to `Connector`** so a connector-only change moves its own `last_updated` instead of inheriting its EVSE's. The serializer already prefers `conn.updatedAt` when present, so this needs only the migration.
- [ ] **Redis-backed rate limiting** (`rate-limit-redis`) for both limiters, so limits hold once the backend runs as more than one process.
- [ ] **Wire up or remove `checkPortalGate`.** The System alerts screen has an "Operator portal" switch that writes `SystemConfig.portalBlocked`, but no route consumes the gate — the switch currently does nothing. Either mount it on the mutating portal routes or remove the switch.
- [ ] Standardise the last two non-conforming internal responses (`authController.login`, `dashboardController.getDashboardMetrics`) onto `{ success, data, message }`. Needs matching frontend updates, so scope it as its own change. The public OCPI envelope stays separate by design.
- [ ] Replace the in-JS aggregation in `dashboardController.getDashboardMetrics` with DB-side `groupBy`/aggregate queries as session volume grows.
- [ ] Add re-verification (or at minimum a confirmation email) when a user changes their account email via `userController.updateProfile`.
- [ ] Per-key audit visibility for master-key syncs specifically — which operator was touched, when — since one master key can legitimately write to many companies.

## Phase 3 — Observability & Developer Experience

- [ ] **Automated tests.** `backend/scripts/ocpi-selfcheck.js` is the pattern to extend: no database, no server, assertions against real defect cases. Highest value next targets are tenant scoping and the auth middleware, then the frontend auth flow.
- [ ] Wire `swagger-ui-express`/`yamljs` (already dependencies) into a real OpenAPI spec served from the backend, or remove them. The OCPI vocabularies endpoint and the envelope documentation in `docs/ARCHITECTURE.md` §6–7 are the starting material.
- [ ] Structured request/error logging to replace the scattered `console.error` calls, cross-referenced with `RequestLog`/`AuditLog`.
- [ ] Surface the compliance report to partners as well as hosts — e.g. a `GET /open-data/public/compliance/:operatorReferenceId` summary, so a data consumer can see an operator's data quality without inferring it.

## Phase 4 — Feature Roadmap

- [ ] **A real forgot-password flow.** Nothing exists today; the login screen now says "ask your administrator" rather than linking to a page that 404s.
- [ ] **Inbound OCPI validation feedback.** The ingest and sync endpoints now normalise silently. Returning a per-record report of what was coerced or dropped would let partners fix their source data instead of discovering the repair in the feed.
- [ ] API key scoping (read-only vs write-enabled) for partner integrations.
- [ ] Key rotation with a grace period, so a replacement key can overlap the old one rather than requiring a hard cutover.
- [ ] Webhook alerts for sustained high 429/500 rates on partner sync endpoints, built on the existing `RequestLog` telemetry.
- [ ] Exportable audit-log and traffic reports. Transactions already export CSV client-side (`transactions/page.jsx`) — that is the pattern to reuse.
- [ ] A bulk "fix all" action on the data-quality screen for the mechanical corrections (party_id, country code, coordinate precision, eMI3 EVSE IDs), since the compliance report already computes the corrected value for each.
