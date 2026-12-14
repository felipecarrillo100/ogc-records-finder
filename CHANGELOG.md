# Changelog

All notable changes to `ogc-records-finder` are written here. Versions `0.x.x` are flexible and may break without notice; the API is frozen from `1.0.0`.

## 0.1.0 (2026-12-14)

The first version. Known limits: no collection search, no crawling of `child` links, no `filter-crs`, no POST filter, no default sort list, and facets are only read where a server returns them (see `docs/research/review-0.1.0.md`).

- Repository, tooling and test bed (Phase 0).
- Transport (Phase 1): `createTransport` with an injected `fetch`, `AbortSignal`, timeouts, `proxify`, and credentials sent only to the connection's origin and an allow-list.
- `RecordsError` (one error type, plain data with `toJSON` and `fromJSON`), its stable codes, `isCancelled`, and `note`. Error bodies are read in the six shapes the field uses; HTML and XML are never shown, only a bounded excerpt.
- `ogc-records-finder/testing`: `replayFetch`, `recordFetch`, `trimBody` and the `Fixture` format, for offline tests of a client.
- Records core (Phase 2): `connect` (URL tolerance, conformance grouped by family, kind detection), `catalogs` and `getCatalog`, `search` (async pages, `first()`, `records()`), `resume` with a plain-JSON `Cursor`, `count` (never `limit=0`), `getRecord`, and the record model with `time` and counts of records without geometry or time. Every page carries `curl` and `plan`.
- The request builder `buildSearchUrl` refuses invalid input (`request.invalid`) before anything is sent.
- Field tolerance read by the core: an envelope with a `jsonLink` is followed once (GeoNetwork 5), `f=json` is retried when a landing page is not JSON, and a landing page that answers only with or without a trailing slash is found. Each is a note.
- Docs: `concepts` and `searching`, compiled by the test suite. The API surface is recorded in `api/ogc-records-finder.api.txt`.
- Access resolver (Phase 3), at `ogc-records-finder/resolver`: `resolveAccess` turns a record's links (and, when asked, members of `properties`) into ranked access options with `kind`, `role`, `format`, evidence (`how`), `confidence`, `usable` with a `reason`, and `recordAlternate`; `classifyLink`, `usability`, `groupAccess` and an opt-in `validate`. Pure and offline; the core never imports it.
- A gold set of 984 reviewed links (203 groups) from MapEvolution's corpus and our own recordings (`test/fixtures/gold/links.jsonl`, built by `scripts/build-gold-set.mjs`), used as the resolver's test oracle. Labelled group by group, not link by link; `label2` waits for a second reviewer.
- Fixed (Phase 2 code): `readLinks` resolved a Windows path or a connection string against the page URL and invented an address; such values are now kept as sent.
- Docs: `access`.
- Capabilities (Phase 4): `probe` verifies `bbox`, `datetime`, `q`, `type`, `ids`, `sortby`, `limit-cap` and `numberMatched` with paired requests (`worked`, `ignored`, `refused`, `failed`, `untested`), `declaredCapabilities`, `isUnavailable`, and the error code `unavailable`.
- `search` options `onUnavailable` (`fail`, `skip`, `local`) and `verify`; local filtering is one page only and says so.
- A tolerance table (`TOLERANCES`, `enabledTolerances`) with seven measured entries, switchable with the `tolerance` option of `connect`.
- Profiles: the `Profile` interface (experimental) and `ogc-records-finder/profiles` with the `arcgisHub` profile and `suggestProfiles`.
- Spikes S7 to S10 on the local test bed (`docs/research/s7-s10-local.md`) and probe recordings for eight servers (`test/fixtures/probes`).
- Docs: `capabilities`.
- Filtering (Phase 5): `search` takes `filter` (an `ogc-cql2` `Cql2Filter` tree) or `filterText`, sent as CQL2-text; `ogc-cql2` is an optional peer dependency loaded only when used. `filterToText`, `operatorsOf`, `bboxAsPolygon`, `filterRecords`.
- Operator-level capabilities: `PROBED_FILTER` (`filter-text`, `cql-like`, `cql-in`, `cql-null`, `cql-casei`, `cql-spatial`, `cql-temporal`) are verified by probe; a search with `verify` checks the filter against the queryables first, and `onUnavailable: "local"` evaluates the tree on each page.
- `queryables`, `sortables` and `facets` (definitions): optional documents read as plain data; an absent one is a result with a note. Sortables decide `sortby` when published.
- Tolerance `filter.bbox-literal`: a `BBOX(...)` literal is written as a polygon.
- Docs: `filtering`. Probe recordings for the filter operators on eight servers (`test/fixtures/probes-filter`).
- Facet values (Phase 6): `page.facets` reads the `facets` member a server returns with a search (GeoNetwork 5 does), as `FacetResult` with `buckets`; `readFacetResults`. The earlier statement that no server returns them was wrong.
