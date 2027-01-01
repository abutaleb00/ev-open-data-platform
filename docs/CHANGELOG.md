# Changelog

Notable changes, newest first. Scope and reasoning live here; `docs/GAP_ANALYSIS.md`
remains the record of the two remediation passes, and `docs/ROADMAP.md` the record of
what is still outstanding.

---

## 2027-01-01 — Public surface redesign, docs upgrade, and hardware role model

### Backend

**New: `GET /open-data/public/stats`** (`feedController.getPublicStats`, routed in
`openDataRoutes.js`).
Aggregate counters — operators, locations, charge points, connectors, tariffs — scoped
to records that are *already* public through the host feeds (`company.status = ACTIVE`
+ `isApproved` + `publish`). Counts only: no names, ids or coordinates, so it cannot be
used to enumerate anything the feeds don't already serve, and it cannot be turned into
a bulk scrape. `Cache-Control: public, max-age=300`.

Added because the landing page advertised live numbers but called
`/open-data/feed` and `/open-data/tariffs`, both removed in the restructure. Without
this the section would have been either dead or marketing fiction.

### Frontend — public pages

**Landing page** (`src/app/page.js`, `src/components/landing/*`) rebuilt on the design
tokens. Previously a patchwork of raw hex and five unrelated accent hues; now
brand / volt / ink throughout.

- Section rhythm reduced from six light↔dark flips to light ×4 → dark → amber → dark.
- Hero: two-line headline, syntax-highlighted OCPI envelope in a window-chrome panel,
  overlapping proof chip, feed-consumer strip.
  The accent line is `brand-700`, **not** `brand-500` — `#f5a524` on white is ≈2:1 and
  fails WCAG AA even at display sizes; `brand-700` is 4.9:1.
- `Stats.jsx` rewired to `/open-data/public/stats` (see above) and given loading /
  offline states.
- "OCPI 2.2" corrected to **2.2.1** throughout; the footer's hardcoded
  "Public feed: Online" claim removed.
- Skip link added; `section[id] { scroll-margin-top: 5rem }` in `globals.css` so anchor
  jumps don't park headings under the sticky nav.

**Auth pages** (`/login`, `/register`) now share `src/components/auth/AuthShell.jsx`.

- Form column is the larger half (56/44). The brand panel is supporting material.
- Form column carries a diagonal brand gradient, blueprint grid, an oversized brand
  bolt watermark and two arc rules — structure without another border.
- One card only. Nested panels inside it were removed; the "create an account"
  call-to-action is now an inline link.
- Register fits one screen: two-column field grid from `sm`, compact `1.` / `2.` step
  rules, submit on a row with the sign-in link.

**Open data docs** (`/open-data/docs`) rebuilt as an API reference: title band, sticky
scroll-spy sidebar, eight sections, and three genuinely new pieces —

| Component | What it does |
|---|---|
| `components/ui/CodeBlock.jsx` | Dark code panel, copy button, optional language tabs |
| `components/docs/TryIt.jsx` | Fires a **real** request at the live feed; shows status, elapsed ms, OCPI pagination headers and the highlighted body |
| `components/docs/VocabularyBrowser.jsx` | Loads the enums live from `GET /open-data/vocabularies`, with a filter |

`TryIt` reads only the four headers the backend lists in CORS `exposedHeaders`
(`X-Total-Count`, `X-Limit`, `Link`, `Retry-After`) — anything else returns `null` and
would render an empty row. `VocabularyBrowser` loads live rather than hardcoding,
because a printed list drifts from `src/ocpi/enums.js` the first time a value is added;
unknown keys fall back to a humanised label so a new vocabulary needs no frontend change.

The JSON tokeniser moved out of `Hero.jsx` into `src/lib/codeHighlight.jsx`, shared by
both. It is deliberately deterministic so server and client renders match.

**Fixed: hydration mismatch on the docs page.** A JSX text node beginning on a new line
after an inline `<code>` hydrated with a different leading space than it server-rendered
with. Both affected notes now use explicit `<span>` children.

### Frontend — portal

**Keys and preview pages** given the same treatment. `CodeBlock` was promoted from
`components/docs/` into `@/components/ui` so pages import it through the barrel per the
house rule. Keys gained a stat row, an authentication panel with curl / JS / Python tabs,
and samples in the new-key modal with the real key inlined. Preview gained the same
samples pre-filled with the operator's own reference ID, `GET`-chip endpoint rows, and a
highlighted raw-JSON view.

**Account settings** (`/settings`) rebuilt. Was a single narrow column in a wide card with
a near-empty side rail.

- Identity header card: avatar, name, email, and role / operator / location / phone chips.
- Two-column field grid, grouped into "Who you are", "How to reach you" and
  "Profile photo".
- Avatar: a file picker replaces the raw-URL-only input. There is no upload endpoint for
  user avatars — they live inline on the user row — so a picked file is centre-cropped
  and downscaled to 256×256 before becoming a data URI. Without that a 4MB phone photo
  would be base64'd straight into the database. An existing `data:` value renders as a
  description rather than 40KB of base64 in a text input; a plain URL still edits normally.
- "Password" tab renamed **Security** and given a live requirements checklist. Only the
  8-character rule is enforced by the backend; the other two are presented as advice.
- Side rail now carries real account facts from `GET /users/profile` — role, operator,
  email-verified, status, member since — instead of repeating the name and email.
- The note "changing your password does not sign you out of this session" was checked
  against `userController.changePassword`, which rehashes without invalidating the JWT.

**Company settings** (`/company/settings`) rebuilt on the same pattern: identity header
(logo or initials, name, contact email, status / reference / website chips), a three-tile
stat row from the real `_count` the API already returns (sites, charge points, team
members), a two-column form, and a side rail that now carries both **full public feed
URLs** with copy buttons rather than only the bare reference ID.

- Fields are locked for `STAFF`. `PUT /companies/profile` is restricted to
  `COMPANY_ADMIN` / `SUPER_ADMIN`, so the previous form would have 403'd on save.
- A `PENDING` company now gets an explicit callout saying work is possible but nothing
  publishes until activation.

> **Surfaced, not yet fixed:** `companyController.getAllCompanies` returns
> `name: realOperatorName` — the registered `company.name` is **replaced** by
> `operatorData.name` whenever a sync payload supplied one. The settings form therefore
> prefills with the published operator name, and saving writes that into the registered
> name. The page now warns when this is happening; the endpoint should return the
> registered name separately. Tracked in `docs/ROADMAP.md`.

**Feed preview** (`/open-data/preview`) — the list half rebuilt so it answers
"what does a consumer actually get?" rather than just counting records.

- The Sites / Tariffs / Raw JSON switch moved from the pale `Segmented` control to the
  branded `Tabs`, with counts. The nested Sites/Tariffs switch *inside* the Raw JSON
  tab stays a `Segmented` — a second branded tab bar there would compete with the first.
- Site cards gained a "What a driver can plug in" row: connectors collapsed to one chip
  per distinct standard + power with an ×n multiplier, rather than repeating identical
  sockets.
- Each site now has **View JSON**, expanding the exact record that site publishes,
  `_portal` annotations stripped so it can't misrepresent the feed.
- The compliance issue count was tiny grey text; it is now a red/amber/green badge —
  it is the most important thing on the card.
- Tariff cards show every price component, not only `ENERGY`, with per-type units
  (per kWh / per hour / per hour parked / per session). Unrecognised component types
  still render, labelled by their raw type, rather than vanishing.

**Analytics** (`/analytics`) — the content was already honest; the layout was not.

- The status card sat in a stretching grid row, so a network with one live status
  rendered a single bar above ~350px of empty card. `items-start` sizes it to content.
- Zero-count statuses are now listed as muted chips under a "No units currently report"
  heading. "Nothing is OUTOFORDER" is a different statement from "we didn't look", and
  the bars alone couldn't tell the two apart.
- The pricing tile now shows for every role — it is a PCPR 2023 compliance figure and a
  Super Admin needs it as much as a host. Five tiles use a five-column grid rather than
  wrapping raggedly off a four.

### Partner-synced connectors had no resolvable price

A real defect, surfaced by adding KPI tiles to the Tariffs page: it reported
**0/7 tariffs reaching the feed** and **0 connectors priced**, while the public feed was
serving all seven and every connector referenced them.

**Cause.** `operatorSyncController` stored the payload's `tariff_ids` in
`Connector.tariffIdsJson` and never set `Connector.tariffId`. Those array entries are
`Tariff.tariffUid` values, not internal ids, so a connector could carry a perfectly valid
reference while its relational link stayed null. The feed was fine — it reads
`tariffIdsJson` directly — but nothing in the portal could find a price. Symptoms:
tariffs shown as "Unused", connectors as "Priced from feed" with no figure, the connector
view rendering seven UUIDs run together with no separator, and PCPR pricing counts at zero.

**Fixed in four places:**

- **On write** — the sync now resolves `tariff_ids` against the operator's own tariffs
  (scoped to `company.id`, so a UID can never resolve across tenants) and links the first
  match. The full array is still stored; OCPI allows several.
- **On read** — `feedController` exposes `resolvedTariffId` per connector and
  `connectorController` returns `referencedTariffs` / `unresolvedTariffIds`, so pages can
  show a name and price instead of an opaque id.
- **Counting** — `tariffController.getAllTariffs` counts connectors referencing a tariff
  relationally *or* by UID. It also returns `summary.pricedConnectors`, a **distinct**
  count: summing the per-tariff figures multiply-counts, which is how the tile first read
  98 for 14 connectors across 7 tariffs.
- **Historic rows** — `src/startup/repairConnectorTariffLinks.js`, run from `server.js`
  on every boot, so **a deployment repairs live data with nobody running anything**. It
  only fills nulls, only matches within a company, caps at 5000 rows per boot, writes in
  chunks of 200 rather than one long-lock transaction, and never throws — a failed repair
  must not stop the API starting. `scripts/backfill-connector-tariffs.js` calls the same
  module for on-demand use, so the two can't drift.

Verified by clearing all 14 links and restarting: `Connector tariff links repaired: 14 of
14 candidate(s)`. The Tariffs page now reads 7/7 and 14; the location view shows
`£ 0.25/kWh` per connector instead of "Priced from feed".

### Other changes

**Tables now page themselves.** Paging lived on 2 of 13 screens; every other table
rendered its whole result set. `DataTable` gained it directly, with a rows-per-page
control (10/25/50/100), a record window, and first/prev/numbered/next/last buttons that
collapse to an ellipsis past seven pages. Three modes: client-side by default,
`pagination={false}` to opt out, or a `pagination={{…}}` object for server-side paging.
The page is clamped during render rather than corrected in an effect — an effect renders
one empty frame first, then re-renders to fix itself. A caller `pageSize` outside the
options list is folded in, so the select can't show a different number from the one in
effect.

**Moved off `/super-admin/`:** `request-logs` → `/open-data/request-logs`,
`traffic-analytics` → `/open-data/traffic`. Both were linked in the "Open data" menu,
which `COMPANY_ADMIN` sees, so the URL claimed a restriction that didn't exist. The data
itself was never exposed — `telemetryController.scopeToOperator` already restricts a
non-super-admin to their own `operatorReferenceId` and fails closed with `__none__` when
the company has no reference. The request detail modal was rebuilt around the request
line itself (method, path, outcome in one dark panel) plus four labelled tiles, instead
of seven right-aligned rows.

**KPI tiles** added to Sites, Charge points and Connectors — all counted from the rows
already on screen rather than a second query, so a tile can't disagree with the table
below it. Sites: published / charge points / sites with photos / average quality.
Charge points: available / out of service / connectors / publishable eMI3 IDs.
Connectors: total / priced (PCPR) / rapid / fastest.

**`PageHeader`** trimmed ~28px of vertical space — tighter padding, a smaller icon tile,
and the row centre-aligned rather than top-aligned — so more of the page is content.

**`ComplianceScore`** sized its label at a fixed `text-base` regardless of the `size`
prop, so a three-digit score spilled out of the ring wherever it rendered small (the
Sites table at 30px). The label is now fitted to the usable width inside the stroke.

**`Tabs`** (`components/ui/layout.jsx`) changed from a hairline underline to a segmented
control with a brand-filled active pill, matching the active sidebar item. It wraps
rather than scrolls — a clipped final tab reads as "that's all of them", and a horizontal
scrollbar inside an already-scrolling page is easy to miss.

**New: `FieldAffordances`** (`components/ui/forms.jsx`). Wrapping a form in it marks
every *unlocked* control with an "Editable" chip, complementing the existing "Read-only"
padlock. A context rather than a prop, because otherwise each of the ~40 controls on the
enrich page would have to opt in by hand and the one that got missed would be the one
that mattered. Enabled only for non-Super-Admins — on an all-editable form the chip is
noise on every field.

**`Callout`** now sets `break-words` on title and body. Callouts routinely carry EVSE
IDs, URLs and keys; `min-w-0` alone lets the box shrink without letting the token inside
it wrap, which is what pushed the "How this publishes" text outside its card.

### Role model — hardware and pricing

Charge points, connectors and tariffs are now **Super-Admin-managed**, with a narrow
host exception for the on-site details only the operator knows.

| Action | `SUPER_ADMIN` | `COMPANY_ADMIN` / `STAFF` |
|---|---|---|
| Create charge point / connector / tariff | yes | hidden (list, empty state, and the create-mode edit route) |
| Delete | yes | hidden |
| Edit charge point | everything | status, floor level, bay number, capabilities, parking restrictions; **coordinates** only while still unset; EVSE ID, site, internal reference and approval locked with a reason |
| Edit connector / tariff | yes | hidden |
| View | yes | yes |

The charge-point set deliberately mirrors what `PATCH /open-data/location/:id/metadata`
already accepts from a host, so the **same unit answers the same way** whether it is
opened from `/charge-points/edit` or from the Charge points tab of `/locations/enrich`.
An earlier revision of this change had the two screens disagreeing; they are now
verified identical field-by-field.

The coordinate rule keys off the record **as loaded**, not the live form state —
otherwise typing the first digit would lock the field under the user's cursor.

Location (`/locations/enrich`) keeps its existing split, which already matches the
OCPI content set: `facilities`, `directions`, `related_locations`, `energy_mix`,
`images`, `opening_times`, plus per-EVSE `floor_level`, `directions`,
`parking_restrictions`, `images`, `capabilities`, `status` and per-connector tariff.
Registration identity and moderation stay Super-Admin-only.

> **Known gap — this is UI-side only.** `chargePointController.createChargePoint`,
> `connectorController.createConnector` and `tariffController.createTariff` do **not**
> check role; they only scope to the caller's company. A host who crafts the HTTP
> request directly can still create and edit. Enforcing this server-side — including
> the floor-level / coordinates-only exception on the charge-point update path — is
> outstanding work, tracked in `docs/ROADMAP.md`.

### Verification

`next build` exit 0 · `next lint` 0 errors (26 warnings, all the documented
`react-hooks/set-state-in-effect` false positives) · `node backend/scripts/ocpi-selfcheck.js`
62/62 · 0 browser console errors and no horizontal overflow at 1440px and 390px across
the landing, auth, docs, keys, preview, charge point, connector, tariff and enrich
screens, checked signed in as both `SUPER_ADMIN` and `COMPANY_ADMIN`.
