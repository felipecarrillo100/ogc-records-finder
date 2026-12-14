# ogc-records-finder: draft architecture

**Status:** draft 0.4, 2026-12-13. Nothing is built. Everything here is open to review. Names of functions and types are
illustrative: they show the shape of the design, not a frozen API.
**Changes since 0.1:** the evidence of our own spikes (`spikes/FINDINGS.md`) is folded in; the gaps found when we
re-read MapEvolution's request 15 are closed (§5.4, §6.5, §7, §9.5, §9.6); a decision log is added (§16).

**Changes since 0.3:** a `count` helper that avoids the `limit=0` trap (§5.1, §5.3, D13); a profile mechanism that scopes vendor deviations on both the request and the response side, with the public-server quirks as its first user (§4, §8.1, D14, D15); two resolver additions, the `record-alternate` flag and the `arcgis-rest` kind (§9.1); the spatial `BBOX(...)` form as a measured tolerance entry (§8.1); the CQL2 dependency on `ogc-cql2` (§11).

**Also since 0.3:** the CQL2 question is decided (D16): we use `ogc-cql2`; the release policy is stated (D17): `0.x.x` flexible, API frozen from `1.0.0`.

**Changes since 0.2:** (first-stage CQL2 operators, §6.2); a typed "unavailable" error that carries the capability, so an application can offer the user a choice (§5.3, §10, D10); browser-first and tree-shaking constraints from MapEvolution's request 16 (§11, D11); a hand-checked gold set for the resolver (§12, D12).

**Audience:** the maintainers, and the first client's developers (MapEvolution), who review it before we plan.

## 1. Purpose

A TypeScript client library for **OGC API – Records**. It lets an application connect to a Records service, find its
catalogs, search them, read records, and understand what a record points to. It is read-only.

It is written for the standard, and for any application. MapEvolution is the first client, not the only one.

**Not in scope (first release):** transactions and harvesting (Part 3 draft), federated search (Part 4 draft), opening
the data a record points to, UI of any kind, and any dependency on a map or GIS library.

## 2. Principles, in order of precedence

1. **The standard first.** Part 1 (Core 1.0, doc 20-004r1) and what it builds on: OGC API – Features Part 1, Features
   Part 3 (filtering, queryables), CQL2, OGC API – Common. What we send is standard-conformant. We never bend the core
   model to fit a server or a client.
2. **The field second.** Real servers deviate and sometimes fail (see §3.2). The library tolerates this on **input**,
   in a separate layer, reports it, and lets the application switch it off. It never changes what the core sends.
3. **A coherent, professional design.** One idea per module, small public surface, plain data, no hidden behaviour.
4. **Many clients.** The core uses standard vocabulary only. A client's own concepts are translated by the client's
   adapter, not by us.
5. **Say what you did.** Every assumption, downgrade or fallback is reported as data (a note with a stable code and
   parameters). Nothing is fixed silently.

## 3. The standard, and the field

### 3.1 The standard, as we model it

Status read on 2026-12-13 (to re-check before release):

| Document | Status | Our use |
|---|---|---|
| Records Part 1: Core 1.0 (20-004r1) | approved | the whole core |
| Features Part 1: Core | approved | collections, items, paging, links |
| Features Part 3: Filtering | approved | `filter`, `filter-lang`, `filter-crs`, queryables |
| CQL2 1.0 | approved | the filter language (text and JSON) |
| Common Part 3 / Features Part 5: Schemas | approved (2026) | queryables and sortables as JSON Schema |
| Records Part 2: Facets | draft | modelled, read-only, enabled only when the server declares it |
| Records Part 3: CRUD and harvest | draft | extension points only, nothing built |
| Records Part 4, 5 (federated search, STAC) | draft | not read in depth, no commitment |

Facts the design rests on:

- Search is `GET /collections/{id}/items`. A catalog is a collection with `itemType: "record"`. There is no global
  `/search` in Part 1.
- Only `id` is required on a record. `geometry` and `time` may be null. `time` is a top-level member
  (`date`, `timestamp`, `interval`, open end `..`).
- Records add `q`, `type`, `ids`, `externalIds` and per-property equality. They inherit `bbox`, `datetime`, `limit`.
  `sortby` uses `+`/`-` over the sortables. `filter`, `filter-lang`, `filter-crs` bring CQL2.
- Paging follows `next` links. The standard names no offset parameter.
- Links carry relations (IANA and OGC) and optional templated links.
- **OGC API Common concepts are used as the family defines them**: the landing page and its links, `/conformance`, `/collections`, relation types, queryables and sortables as JSON Schema, CQL2, and `application/problem+json`. A sibling OGC API library follows the same concepts, so applications meet the same ideas in both. Nothing more is shared (D9).
- The spec has known internal inconsistencies (conformance names, `itemType` arrays, `q`/`sortby` possibly moving to
  Features). We match conformance by **family and prefix**, never by one exact string.

### 3.2 The field, as measured (`spikes/FINDINGS.md`)

Six public servers, 30–200 records each. These findings justify layers 3–5. They are not frequencies.

- **Declared is not honoured.** `filter` ignored (pygeoapi, CubeWerx), `sortby` ignored (CubeWerx), `bbox` always 0
  (GeoNetwork 5 demo), `q` always 500 (CubeWerx).
- **The same request gives different statuses**: 400 on one server, 500 on another, 200 with 0 results on a third.
- **`q` is not portable beyond one word.** Whitespace is ordered AND, unordered AND, or OR, depending on the server.
  A comma is OR on only some.
- **`datetime` matches whatever the server is configured to match**: `time` (pycsw, GeoNetwork 5), `updated` (WIS2).
- **Link selection must use `rel` and `type`**: several links share a `rel` and differ by media type.
- **Sortables are the only reliable source of sortable names** (GeoNetwork 5 accepts only its own).
- **Errors in six shapes**, including HTML and XML. **Time in at least five shapes.** `rel` on record links is unreliable.
- **Paging works by `next` everywhere** (ArcGIS Hub uses `startindex` inside its own links).
- **Browsers:** CORS open on all six; pycsw's preflight does not allow `Authorization`.

## 4. Layers

```
            application (any client)
                    │  plain data, functions
┌───────────────────▼────────────────────────────┐
│ 5  Access resolver     links → ranked options   │  pure, offline
├─────────────────────────────────────────────────┤
│ 4  Field tolerance     quirks table, reporting  │  switchable, input side only
├─────────────────────────────────────────────────┤
│ 3  Capabilities        declared / verified      │  probing optional, lazy
├─────────────────────────────────────────────────┤
│ 2  Records core        model, requests, paging  │  the standard, nothing else
├─────────────────────────────────────────────────┤
│ 1  Transport           fetch, abort, timeouts   │  injected, no globals
└─────────────────────────────────────────────────┘
```

Rule: a lower layer never imports a higher one. Layers 1–2 know nothing about quirks. Layer 4 may adjust how input is
read, never how a request is built by layer 2. A behaviour that changes a request (a parameter a server refuses) is a
**capability** in layer 3, and is reported.

**Vendor deviations** (a server that offers a different endpoint, filter dialect or hierarchy) are handled by **profiles**
(§8.1): opt-in, named, reported, and kept in separate modules that the core never imports. The core stays the standard.

## 5. Public surface (sketch)

### 5.1 Functions

```ts
const conn = await connect(url, { fetch, signal, requestHeaders, credentials, timeoutMs, tolerance })

conn.kind            // "records" | "features" | "stac" | "both" | "unknown"
conn.conformance     // declared classes, grouped by family
conn.capabilities    // per capability: { declared, verified, evidence }
conn.notes           // [{ code, params }]

await catalogs(conn, opts)                        // record catalogs (searchable and crawlable)
const pages = search(conn, catalogId, request, opts)
for await (const page of pages) { /* see 5.3 */ }
await resume(conn, page.next)                     // opaque cursor, plain JSON
await getRecord(conn, catalogId, id)
await count(conn, catalogId, request)            // { value, exactness: "exact" | "capped" | "unknown" }, never limit=0
await queryables(conn, catalogId); await sortables(conn, catalogId); await facets(conn, catalogId)
await probe(conn, catalogId, ["bbox", "q", ...])  // optional, explicit
resolveAccess(record, opts)                       // pure, offline → AccessOption[]
groupAccess(options[])                            // batch grouping by shared service
await validate(option, { fetch, signal })         // opt-in reachability check
```

All results are **plain JSON**: no methods, no class instances, safe through `structuredClone`, a worker or a backend.
Errors are plain data too, with `toJSON` and `fromJSON`.

### 5.2 Connecting: URL tolerance

`connect` accepts any of these and finds the landing page: the landing URL, with or without a trailing slash; a
`/collections` or `/conformance` URL; a catalog URL (`/collections/{id}`) or an `items` URL; a URL carrying `f=` or other
query parameters. When the input names one catalog, the connection records it as the *preselected* catalog. It never
guesses silently: a note says which URL was taken as the landing page and why. A server that answers HTML to JSON
requests is handled as in §10.

### 5.3 Search: request, page, plan

```ts
request: { q, bbox, datetime, type, ids, externalIds, properties, filter, sortby: [{property, direction}], limit }
options: { signal, maxRecords, onUnavailable: "fail" | "skip" | "local" }
page:    { records, numberMatched, numberMatchedIsLowerBound, next,
           request, curl,                       // what really went out, and the same as a curl line (no tokens)
           plan: { atServer: [...], here: [...] },
           missing: { geometry, time, both },   // counts in this page, and cumulative on `totals`
           notes }
```

- `count` answers "how many" without reading records. It sends `limit=1` (or what the capability probe proved cheaper; ArcGIS Hub
  accepts `limit=0`, GeoNetwork 5 answers it with 500 and CubeWerx with everything), reads `numberMatched`, and says whether
  the figure is `exact`, `capped` (ArcGIS Hub stops at 10 000) or `unknown` (D13).
- `curl` is the effective request as a command line, without credentials, so an application can offer "copy the request".
- `plan` says which parts of the request ran at the server and which were applied here. With `onUnavailable: "fail"`
  (the default) `here` is always empty.
- `missing` counts records without geometry and without time, so an application can say so. A record with neither is a
  normal result.
- With `onUnavailable: "fail"` the error is a **typed `unavailable` error**: it carries the capability that was missing
  (for example `filter.casei`), what the server declared, what we verified and the evidence. An application can then ask
  its user "this server cannot do X: skip it, apply it to this page only, or stop?" and call again with the choice. The
  error is never a bare exception (D10).

### 5.4 Catalogs

Each entry has `id`, `title`, `description`, `extent` (spatial, and temporal with the open-end rules), `itemType`,
`keywords`, `links`, and two flags: `searchable` (has an `items` link) and `crawlable` (`child` or `item` links). A
crawlable catalog is walked lazily with a depth and a count limit chosen by the caller, and cycle protection. Large
lists of collections are paged by `next`. **Collection search** (`q`, `bbox`, `datetime` on `/collections`) is a
capability, verified like the others, with a local fallback when the caller chooses `"local"`.

## 6. Layer 2: Records core

### 6.1 Record model

- `Record` mirrors the standard: `id` (string or integer), `type: "Feature"`, `geometry | null`, `time | null`,
  `properties`, `links`, `linkTemplates`, `conformsTo`. Every member optional except `id`.
- The **original JSON is always kept** next to any normalised view, which is derived, never a replacement.
- Normalised helpers (derived, never required): `title`, `description`, `type`, `created`, `updated`, `keywords`,
  `themes`, `language`, `license`, `contacts`, `externalIds`, `formats`.
- **Time keeps precision and meaning.** A year is a year (`precision: "year"`). *No time* (absent, null,
  `{"interval":[null,null]}`) is distinct from *unbounded* (`..`). The measured shapes are in §3.2 and
  `FINDINGS.md` §4.
- **No geometry is a normal result.** The library never invents a footprint.

### 6.2 Request building

- One function builds the URL from a typed request. No raw query-string appends.
- Encoding rules in one place: comma lists for `q`, `type`, `ids`, `externalIds`, `sortby`; `+` encoded as `%2B`;
  `datetime` as an instant or `start/end` with `..` for open ends; `bbox` as four or six numbers.
- `filter` is a structured CQL2 tree, serialised to `cql2-text` (GET). `filter-lang` is always sent explicitly. The JSON
  encoding over POST is a **server extension** (not in Part 1), offered only where a probe proves it (§7).
- **First-stage operators**, in the order the first client asked for them: `=` and `in`; `like`; comparisons and `between` on dates;
  `intersects` (bounding box or polygon); `isNull` and `notNull`. The rest (`CASEI`, temporal and array functions, other spatial
  relations) only when a server proves it, because the servers measured reject them. Capabilities are reported per operator (§7).
- Invalid input (a longitude of 200, a malformed instant) is refused before any request, with an error code.
- Only parameters in the standard are sent. Server-specific parameters are not part of the core.

### 6.3 Paging

- Follow the `next` link, resolved against the response URL, and **only on the connection's origin** unless the
  application allowed another (§10).
- `limit` is the page size we request. A shorter page is normal. The server's cap is learned, not assumed.
- `numberMatched` is advisory. It can be absent or capped (ArcGIS Hub stops at 10 000), and the library flags a lower
  bound when it can tell.
- Offsets are never built.

### 6.4 Link selection

Servers advertise several links with the same `rel` and different media types. The library chooses a link by `rel` and
by `type`, in an explicit order of preference (GeoJSON, JSON, others), and keeps the other links. A link without a `type`
is usable but marked as a guess.

### 6.5 Discovery and catalogs

- Discovery lists `/collections` and keeps the collections with `itemType: "record"` (a string; an array is accepted).
  The autodiscovery link (`ogc-catalog` relation) is used when present and never relied on.
- A feature collection is never reported as a record catalog.
- Landing, conformance and collection documents are read with `Accept: application/json`. A server that answers HTML is
  retried with `f=json` and a note records that.

## 7. Layer 3: capabilities

Each capability is a record of three fields:

```
{ name: "bbox", declared: true|false|"unknown", verified: "worked"|"ignored"|"refused"|"failed"|"untested", evidence: "…" }
```

- **Declared** comes from `conformsTo`, matched by family and prefix.
- **Verified** comes from a probe or from a previous successful use. A probe is a request that **must change the
  result** if the parameter is honoured. It tells *worked*, *ignored*, *refused* and *failed* apart. It builds its test
  value from the catalog's own first page (a box around a record, a word from a title).
- Probing is **lazy** (first use of a parameter) or **explicit** (`probe()`). Connecting never probes. Probes are
  cached per connection and cost as few requests as possible.
- A parameter that is *refused* or *failed* is not sent again in the same connection, and the application is told. A 500
  on a valid parameter is a capability fact, not an exception, and is never retried in a loop.
- A capability that cannot be probed safely stays *untested*.
- When a requested parameter is unavailable, a **caller policy** applies: `"fail"` (default), `"skip"` (with a note), or
  `"local"` (applied to the page read and flagged *this page only*). Local application never changes totals or paging.

**Capabilities are not all-or-nothing.** Measured: `q` works with one word on most servers but not with commas or
phrases; CQL2 works on pycsw for comparison and `LIKE` but not for `CASEI` or spatial functions; WIS2 accepts
`S_INTERSECTS` with a polygon but not with `BBOX(...)`. The capability list is therefore operator-level where it matters.

First list: `bbox`, `datetime`, `datetime-member` (which member is matched: `time`, `updated`, other, unknown), `q`,
`q-or`, `q-phrase`, `type`, `ids`, `externalIds`, `property-equality`, `sortby`, `filter-text`, `filter-json-post`,
operator groups (`cql-comparison`, `cql-like`, `cql-casei`, `cql-spatial`, `cql-temporal`), `queryables`, `sortables`,
`facets`, `limit-cap`, `numberMatched`, `collection-search`, `bbox-crs`.

**Sortables are the source for `sortby`.** Without a sortables document, `sortby` is a capability to verify, not to assume.

## 8. Layer 4: field tolerance

Purpose: read what real servers send without throwing, and report it. Rules:

- **Input only.** It widens what we accept: `time` as absent, null or `[null,null]`; `created` as a date, a date with `Z`,
  an epoch number; `language` as a string or an object; a missing `rel`; `itemType` as an array; an access URL kept in
  `properties` instead of `links`; error bodies in six shapes. It never changes a request.
- **Data, not code paths.** A table of entries, each with: what it detects, what it does, a source (a measured server and
  date), and a note code. Entries are added only for a measured reason.
- **Switchable.** `tolerance: false` gives the strict standard reading, and the result says what was not understood.
- **Reported.** Each applied entry becomes a note on the result.
- **A symptom, not a vendor.** An entry matches what is seen, wherever it can. A vendor-specific entry must say why the
  symptom cannot be detected.

### 8.1 Profiles: scoped vendor deviations

Some servers deviate from the standard on the **request** side as well as the response side: another endpoint for
queryables, a filter dialect, a hierarchy of collections. Tolerance (above) only reads. A **profile** is the one place where
such a deviation may live.

- **What a profile is.** A named bundle of small hooks, each optional: *detect* (does this connection match), *discover*
  (extra or renamed endpoints and relations), *request* (change the endpoint, parameters, method or body, or refuse a
  parameter), *read* (adjust the envelope, a record or a page), *capabilities* (extra capabilities, always namespaced as
  `vendor:<name>/<capability>`) and *resolve* (extra access kinds). Hooks receive and return plain data.
- **The standard profile is the default**, and has no hooks. The public-server quirks (§8) are expressed through the same
  hooks. This is deliberate: if the measured quirks of six servers fit the mechanism, a vendor profile will fit it too (D14).
- **Opt-in and visible.** An application selects a profile by name, or lets detection suggest one. Detection never switches a
  profile on silently: it reports a note, and the application confirms. Every effect of a profile (a rewritten request, a
  changed record) becomes a note, and `curl` and `plan` show the request that really went out.
- **Never weaken the standard path.** A profile cannot remove a standard capability or change the result type. Vendor
  results that have no place in the standard shapes go in a namespaced `ext` field of plain data.
- **Separate modules.** Profiles live in their own subpath exports, are tree-shakeable, and nothing in the core imports
  them. An application that does not use one never loads one.
- **Stability.** The hook interface is a public API. It is marked experimental until a second profile besides the quirks
  table has used it (D15), and is then frozen like the rest.
- **Measured entries so far** (from our spikes): WIS2 accepts `S_INTERSECTS` with a polygon but rejects `BBOX(...)`,
  and the `ogc-cql2` text serialiser writes `BBOX(...)`, so the spatial form is rewritten per server where a probe proves it;
  pygeoapi publishes the protocol in `type` while `rel` is `item`; ArcGIS Hub keeps the data URL in `properties.url`.
- **Not in scope now.** No vendor profile is built or assumed. The first one comes in a later phase, tested against a server
  we can reach, and it must prove the interface before the interface is frozen.

## 9. Layer 5: access resolver

A record is metadata about a resource. The resolver turns its links, and where asked its `properties`, into **access
options**:

```
{ kind, href, how, confidence, usable, notes, source }
```

### 9.1 Kinds
A small, open vocabulary built on standards: OGC API family (`ogc-api-features`, `-tiles`, `-maps`, `-coverages`,
`-records`), OGC web services (`wms`, `wfs`, `wmts`, `wcs`, `csw`), `stac-catalog` / `stac-collection` / `stac-item`,
file kinds by media type, `arcgis-rest` (FeatureServer, MapServer, ImageServer, StreamServer, VectorTileServer), `web-page`,
`archive`, `messaging`, `unknown`. Clients must tolerate unknown values.

**An alternate representation of the record itself** (the JSON, RDF/XML, XML or shapefile alternates a server such as
GeoNetwork 5 publishes) is **not an access option for the data**. It is flagged `recordAlternate: true` and is kept out of
the ranking by default, so it never competes with data.

### 9.2 Evidence and confidence
`how` is the evidence, in this order, each step lowering confidence: (a) a standard relation or media type, (b) a protocol
label in `type` (`OGC:WMS`, `OGC:WFS`, `WWW:LINK`), (c) the shape of the URL, (d) the record's own `formats` and
`type`. Confidence is an ordered label (`explicit`, `labelled`, `inferred`, `assumed`) plus the evidence text.

### 9.3 Usable, with a reason
`usable` is a verdict with a reason, never a deletion. Measured cases: Windows UNC paths (51 on one server), `mqtts://`
and `mqtt://` broker links (757 on one server, filed under `rel: items`), `wss://`, private or `.local` hosts, a plain
`http` link from an `https` page (when the application tells us its origin). A web page is a valid result.

### 9.4 Properties
Some servers keep the data URL in `properties` (ArcGIS Hub: `properties.url`, with the service type in
`properties.type`). The resolver reads it when asked, and the entry is a reported tolerance.

### 9.5 Batch grouping
`groupAccess` groups the options of several records that share the same service (same kind and base URL, differing only
in layer or item), so an application can offer one "open all".

### 9.6 Validation, opt-in
`validate(option, { fetch, signal })` does a `HEAD` (supported on every server we measured) or a minimal `GET` and
reports reachability, content type and CORS. The application owns the `fetch`, so it owns credentials and privacy. It is
never part of search.

The resolver is **pure and offline**: same record in, same options out. It makes no request, opens nothing, and does not
know any application's layer types. A STAC option is reported as such; the application hands it to its STAC client.

## 10. Errors, notes, credentials

- **Errors:** a single error type with `code`, `params`, `status`, `url`, the RFC 9457 `problem` when the body is
  `application/problem+json`, and a bounded, safe excerpt of any other body. `toJSON` and `fromJSON` round-trip. Codes are
  stable and dotted. The `unavailable` error also carries `capability`, `declared`, `verified` and `evidence` (§5.3).
- **Bodies are read in the shapes the field uses**: `{code,type,description}`, `{code,description}`, `problem+json`,
  `{message,error,statusCode}`, text, HTML, XML. An HTML or XML body is never surfaced; only a bounded excerpt is kept.
- **The status class is not reliable** (a bad `limit` is 400 on one server and 500 on another). The library reports the
  status and does not decide whose fault it was.
- **Notes:** `{code, params}` on connections, pages and resolver results. No prose. Applications translate.
- **Cancellation** is a normal outcome, reported as such, never as a failure.
- **Credentials:** the library sends only what the application gives it (`requestHeaders`, `credentials`), and only to
  the connection's origin, plus origins the application lists. `next` and other links on another origin are requested
  without them. Nothing is stored. A browser may refuse an `Authorization` header in a preflight (pycsw does), which is
  reported as a CORS error, not as a server error.

## 11. Runtime and packaging

- ESM only, no DOM, no Node-only APIs, no global state. `fetch`, clock and `AbortSignal` are injected or standard.
- Zero or minimal runtime dependencies. CQL2: **decided**: we use `ogc-cql2` (1.7.x today; MIT, no dependencies, `sideEffects: false`,
  subpath exports) and take its `Cql2Filter` as our filter tree (D16). It is a **peer dependency on a version range**, so an
  application and its libraries share one copy. We import only the subpaths we need (`ogc-cql2/text`, perhaps `/validate`), never `/sql`.
  A gap we find is fixed in `ogc-cql2`, not worked around here. A server that cannot run an operator is an unavailable
  capability (D5), not a conversion error.
- Browser first, Node for tests: only standard `fetch`, `AbortSignal` and ES2022. Tree-shakeable, with the resolver and the
  quirks table separable, because many screens need neither.
- Subpath exports, so a client imports only what it uses: the core, the resolver, a replay helper for tests. Anything
  specific to one application would be a separate package, never part of these.
- Public API snapshot and documentation snippets compiled in tests as quality gates. Semantic versioning, a CHANGELOG.
- **Release policy (D17).** Versions `0.x.x` are flexible: breaking changes may happen, and probably will, with a CHANGELOG
  entry each time. We stay careful and tell the first client before a change that touches it, but without a strong commitment.
  The API is **frozen from `1.0.0`**. From there, no breaking change within a major version, and the same care with note and
  error codes as stac-finder takes.

## 12. Testing

- **A hand-checked gold set for the resolver** (D12): built from the raw records MapEvolution sent (`samples/`) and our own
  recordings, labelled by hand, not by a heuristic. Their corpus labels are a first guess only (see our response 2).

- **Standard fixtures:** responses built from the standard's own examples, covering every shape it allows.
- **Recorded servers:** our own recordings (`spikes/recordings`, 6 servers) become the committed fixtures, replayed through
  the injected `fetch`. They are a compatibility reference, never the definition of correct behaviour. A recorder
  re-records them on demand, and a recording is dated.
- **Synthetic fixtures** for shapes live servers cannot give on demand: null geometry and time, partial dates, a relative
  `next`, a link with no relation, a UNC path, an `mqtts://` link, a 500 with an HTML body, an epoch `created`.
- **Quirk tests**, one per tolerance or capability entry: "server ignores `filter`, the probe detects it", "server returns
  500 on `%2Btitle`, the parameter is not sent again".
- **Resolver corpus:** hand-labelled links with the expected kind. The place where a labelled set earns its cost.
- **Live smoke suite:** shapes only, never counts or dates, non-blocking.
- A **browser check** for CORS and mixed content, which Node cannot show.

## 13. Fit check: a client adapter

A client's adapter should stay thin. As a test of this design, here is how a connector for MapEvolution's catalog contract
(as we understand it today) would map our output. A check, not something we build.

| Their contract | Our output |
|---|---|
| search input: area, time, text, limit, advanced | `bbox`, `datetime`, `q`, `limit`, `filter` / `sortby` |
| entry: id, title, footprint or null, time, thumbnail, kind hint, native | record fields, `geometry`, `time`, the resolver's options, the original JSON |
| page: entries, opaque `next`, optional total | `records`, `next`, `numberMatched` with its lower-bound flag |
| open: layer commands or none with a reason | `resolveAccess` and `groupAccess`, mapped by their adapter |
| "copy the request", "what ran where" | `page.curl`, `page.plan` |
| errors and notes as `{code, params}` | our error and note codes |

Nothing in this table needs a MapEvolution-specific field in our core.

## 14. Staged delivery (to be refined in the plan)

1. **Foundations and recordings.** Transport, error and note types, the replay helper, and our recordings turned into
   fixtures with a recorder.
2. **Records core.** Model, request building, link selection, paging, catalogs, `getRecord`. Connect without probing.
3. **Access resolver and corpus.** Early, because it is the least certain and most valuable part, and needs no network.
4. **Capabilities, probes and the tolerance layer.**
5. **Queryables, sortables and CQL2.**
6. **Facets (read-only) and crawlable catalogs.**

## 15. Risks and open questions

- The standard and its drafts are moving (`q`/`sortby` may migrate to Features; conformance names are inconsistent).
  Mitigation: family matching, one place per spec-dependent decision, re-checking before release.
- Field evidence is thin (small samples on demo servers). Mitigation: our own recordings, and no frequencies claimed.
- CQL2 is decided (D16): depending on `ogc-cql2` ties the core to that library's releases. Mitigation: a peer dependency on a version range, one owner for both, and gaps fixed in `ogc-cql2`.
- The profile interface (§8.1) is built from a single user (the quirks table) before a second exists. Mitigation: experimental until a second profile uses it; no frozen API until then.
- The resolver is a "should" for the first client, not a "must". It stays early in the order for what we learn, but it is not a release condition for the first stage.
- How much local filtering to offer (§7). The default is `"fail"`. It exists only as an explicit caller choice.
- Whether any real server pairs a Records catalog with an OGC API link a client can hand on directly. Unverified; the
  resolver copes either way.
- Unreached servers (the Esri Geoportal sandbox fails TLS verification from Node; ldproxy, GeoServer, EOEPCA not tried).

## 16. Decision log

| # | Decision | Reason | Date |
|---|---|---|---|
| D1 | Sibling library `ogc-records-finder`, not part of stac-finder | One purpose per library; neutral core | 2026-12-13 |
| D2 | Standard first, field second, coherent design | Owner's rule | 2026-12-13 |
| D3 | Links chosen by `rel` and `type` | Measured: several links share a `rel` | 2026-12-13 |
| D4 | Conformance matched by family, never by one exact string | Measured: non-uniform class names | 2026-12-13 |
| D5 | Capabilities are operator-level where servers differ | Measured: CQL2, `q` | 2026-12-13 |
| D6 | JSON filter over POST is an extension, offered only if probed | Not in Part 1; only pycsw works | 2026-12-13 |
| D7 | `onUnavailable` defaults to `"fail"` | Local filtering misleads totals and paging | 2026-12-13 |
| D8 | `curl` and `plan` returned on every page | Application needs "copy the request" and "what ran where" | 2026-12-13 |
| D9 | Shared OGC API concepts (landing page, conformance, collections, links, queryables and sortables, CQL2, problem details) are treated the way the OGC API family defines them, so sibling OGC API libraries agree on the concepts. Code shape and API style are not shared. | Owner's guidance: consistency only where the family has concepts in common | 2026-12-13 |
| D10 | The "unavailable" error is typed and carries the capability, declared, verified and evidence | The application must be able to ask the user how to proceed; MapEvolution request 16 §8 | 2026-12-13 |
| D11 | Browser first, tree-shakeable, resolver and quirks table separable | MapEvolution request 16 §6 | 2026-12-13 |
| D12 | The resolver's test corpus is labelled by hand | Their heuristic labels hide services and files under "web page" (response 2) | 2026-12-13 |
| D13 | `count` is a helper that never sends `limit=0` | Measured: 500, everything, or 0 records depending on the server; the first client needs a count per collection | 2026-12-13 |
| D14 | Public-server quirks and vendor profiles share one hook mechanism | If six real servers fit it, a vendor profile will | 2026-12-13 |
| D15 | The profile interface is experimental until a second profile uses it | Do not freeze an interface proven only once | 2026-12-13 |
| D16 | We depend on `ogc-cql2` (peer dependency, version range) and use its `Cql2Filter` | One filter tree across the application, stac-finder and ria-geotiff; one owner for both libraries | 2026-12-13 |
| D17 | `0.x.x` releases are flexible and may break; the API freezes at `1.0.0` | Learn from the first clients before committing | 2026-12-13 |
| D18 | A JSON envelope with only a `jsonLink` (GeoNetwork 5) is followed once and noted (`document.json-link-followed`); the landing URL is never stripped of `/api` (it is a common landing path) | Phase 2: scenario recording found both | 2026-12-13 |
| D19 | The resolver is a separate entry point (`ogc-records-finder/resolver`), pure, and its output has a `role` (data, service, process, documentation, license, preview, other) besides `kind`; a record's own alternates are recognised by its address (`.../items/{id}`), not by their media type alone | Phase 3: gold set review | 2026-12-13 |
| D20 | The gold set is labelled by group, not link by link, and says so (`labelBasis`); a second label column is reserved for MapEvolution's corrections | Phase 3: honest limits | 2026-12-13 |
| D21 | A capability probe asks twice and counts a parameter as verified only if the answers differ; a `5xx` is tried again with up to three test values, a `401`/`403`/`429` is thrown and never a verdict; a `sortby` error is `untested` until Phase 5 reads the sortables | Phase 4: cubewerx failed `q` on one word and not on another; a sortby on a non-sortable field is not a server fault | 2026-12-13 |
| D22 | The tolerance table has seven entries, every one measured (`envelope.json-link`, `format.fallback`, `trailing-slash`, `itemtype.array`, `time.null-interval`, `created.epoch`, `next.foreign-origin`); each leaves a note and can be switched off | Phase 4: measured quirks are data, not scattered code | 2026-12-13 |
| D23 | The `Profile` interface lives in the core (types only); implementations live in `ogc-records-finder/profiles`, which nothing else imports (a layers test checks it) | Phase 4: keeps vendor behaviour out of the standard path | 2026-12-13 |
| D24 | `onUnavailable: "local"` filters one page in the library and says so (`page.filtered-locally`); totals and paging stay the server's | Phase 4: no silent partial results | 2026-12-13 |
| D25 | Recorded fixtures are trimmed, so a verdict that depends on the size of an answer (`limit-cap`) is checked against the live run, not the replay | Phase 4: found when replaying cubewerx | 2026-12-13 |
| D26 | `ogc-cql2` is an optional peer dependency, loaded with `import()` only when a filter is used (`ogc-cql2/text`, `/validate`, `/evaluate`); `filter` takes its `Cql2Filter` tree, `filterText` takes text written by the application | Phase 5: a client that never filters never loads it; D16 stays | 2026-12-13 |
| D27 | Filter support is reported per operator group (`filter-text`, `cql-like`, `cql-in`, `cql-null`, `cql-casei`, `cql-spatial`, `cql-temporal`), each probed with a paired request | Phase 5: pycsw reads comparisons and `LIKE` but not `CASEI` or spatial; pygeoapi accepts every filter and applies none | 2026-12-13 |
| D28 | A filter probe whose near request matches nothing is `untested`, not `failed`; the property is taken from the queryables the records carry, `title` first | Phase 5: GeoNetwork 5 and WIS2 answered 0 for a title a record has | 2026-12-13 |
| D29 | A `BBOX(...)` literal in filter text is written as a polygon (tolerance `filter.bbox-literal`, on by default) | Phase 5: WIS2 reads the polygon and refuses the box; no server we recorded needs the box form | 2026-12-13 |
| D30 | The `local` policy evaluates a filter tree page by page with `ogc-cql2/evaluate`; `filterText` cannot be applied locally | Phase 5: totals and paging stay the server's, as in D24 | 2026-12-13 |
| D31 | Sortables, when published, decide `sortby` (a listed property is not probed, an unlisted one is refused); queryables validate a filter before any probe | Phase 5: ask the catalog before asking the server to prove itself | 2026-12-13 |
| D32 | Facet definitions are read by `facets()`; facet values are read from the `facets` member of a search answer when the server sends it (`page.facets`, buckets as sent), and never requested | Phase 6 correction: GeoNetwork 5 returns facet values by default (FINDINGS section 1), which Phase 5 had missed; no server documents how to ask | 2026-12-14 |
| D33 | POST filtering is not sent by `search`; the probe evidence is that only pycsw takes it, as `application/json` | Phase 5: extension (D6); a GET filter reaches every server a POST does | 2026-12-13 |
| D34 | 0.1.0 ships without collection search, crawling, `filter-crs`, a POST filter and a default sort list; each is listed as a known limit (`docs/research/review-0.1.0.md`) | Phase 6 review: promised in response 1, not built; saying so beats a late surprise | 2026-12-14 |
