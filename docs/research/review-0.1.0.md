# Review pass before 0.1.0 (2026-12-14)

Two re-readings, done against the code as it stands: the Part 1 requirement list (`conformance-matrix.md`), and MapEvolution's requests 15 to 17.
It lists what is built, what is not, and where we differ on purpose. Nothing here was run against a client: it is a reading of the library, its tests
and its recordings.

## 1. Part 1 (20-004r1) against the matrix

157 statements: 117 `reads`, 28 `sends`, 12 `na`. By the phase the matrix gave each:

| Matrix says | Rows | State |
|---|---|---|
| reads, phase 2 (record, catalog, discovery, content types) | 110 | **Built** (Phase 2). Records are read tolerantly and kept losslessly. |
| sends, phase 2 built, 4 verified (parameters) | 14 | **Built**: one request builder; each parameter is a capability probed in Phase 4. |
| sends, phase 5 (`sortby`, `filter`, queryables, CQL2) | 14 | **Built**, with the differences below. |
| reads, phase 2 flag, later deep crawl | 7 | **Partly**: `crawlable` is a flag; **crawling is not built**. |
| na, awareness only (`profile` parameter, HTML, OpenAPI) | 12 | Nothing to build, as planned. |

Differences from what the matrix promised (none is hidden in the docs; each is a limit of 0.1.0):

1. **`filter-crs` is never sent.** Filters assume CRS84, which is the standard's default. A client with another CRS must convert its literals first.
2. **JSON filters over POST are not sent** (the matrix said "only where a probe proves it"). Only pycsw takes them, as `application/json`, and GET reaches the same servers. The probe for it does not exist.
3. **No crawling** of `child`/`item` links: the flag only.
4. **`sortby` with a raw `+` is never written**: ascending is the plain name and descending is `-`, as the standard's examples are, and `%2B` is not used.
   (The matrix said "from the sortables document, else verified": that is what `verify` does.)
5. **Content negotiation by `f=`**: JSON only. HTML and XML are never requested.

Nothing else in the matrix is unaccounted for. The class names of the standard are inconsistent between its tables; we match by family, as the matrix says.

## 2. MapEvolution's requests 15 to 17 against the implemented surface

Their numbering (R1 to R21, section 6), with what our response 1 promised. **Built** means present, tested and documented.

| Item | Promised | State in 0.1.0 |
|---|---|---|
| R1 discovery | list collections, keep `itemType: record` | Built. |
| R2, R3, R4 verified parameters, silent ignoring, a 500 is a fact | capabilities with evidence | Built (`probe`; a 5xx is `failed`, never retried). |
| R5, R6, R7 `next`, own page size, `numberMatched` advisory | follow `next`; lower bound flagged | Built. |
| R8 to R12 resolver | ranked options, evidence, `usable` with a reason | Built. The gold set is labelled by group, not link by link (`labelBasis`). |
| R13 to R15 lossless, time, no geometry | original kept; counts of missing | Built. |
| **R16 collection search** | "a capability like the others, with a local fallback" | **Not built.** `catalogs()` lists; it does not search the list. |
| R17 queryables | names and types, or none | Built (`queryables`, with `kind`). |
| **R18 sort options** | "sortables, otherwise a verified default list" | **Partly**: sortables are read and decide `sortby`; there is no default list, only a probe of `title`. |
| R19 facets, histogram | read-only, a normalised bucket form | **Built, narrowly**: definitions (`facets()`) and values returned with a page (`page.facets`, GeoNetwork 5 only). The library never asks for facets. |
| R20, R21 errors, abort | six shapes read; abort normal | Built. |
| 6.1 connect | tolerant URL, `kind`, conformance, notes | Built. |
| **6.2 catalogs** | "crawling is lazy with depth and count limits" | **Partly**: flags only; no crawl. |
| 6.3 search | request, curl, plan, counts of missing | Built. |
| 6.4 capabilities | declared, verified, evidence, per operator | Built. |
| 6.5 normalisation | original plus helpers | Built. |
| 6.6 access options | resolver, batch grouping, opt-in `validate` | Built (`resolveAccess`, `groupAccess`, `validate`). |
| 6.7 histogram | facets, else precision-aware `time` | As R19. |
| 7 notes, curl | `{code, params}`, curl without tokens | Built. |
| 8 behaviours to reject | off-origin `next` without credentials; `numberMatched` not trusted | Built. |
| 9 Records and STAC | no mapping | Built: `kind` says `stac` or `both`; nothing is mapped. |
| 10 tests | fixtures per server, synthetic, gold set, live suite, a browser check | Built, with these limits: the live suite is `npm run test:live`; the browser check was done once by hand (headless Chrome, a Vite build), not automated. |

### What this means for the message to MapEvolution

Three things in response 1 are not true of 0.1.0 and must be said plainly in the next message:

1. **Collection search (R16) and crawling (6.2) are not in 0.1.0.** They are open items for a later version.
2. **There is no default sort list (R18).** An application takes `sortables()`, or probes.
3. **Facet values appear only where a server volunteers them** (GeoNetwork 5 among the eight we recorded). Asking for facets is not implemented.

A fourth is a correction on our side: response 1 and our Phase 5 notes said no server we recorded returns facet values with a search. That was wrong
(GeoNetwork 5 does, by default); it is fixed in the library and in decision D32.

## 3. Decisions this review changed

- Facet values are now read (`page.facets`), with the definitions reader kept as it was.
- No other behaviour changed. The gaps above are listed in the CHANGELOG as known limits of `0.1.0`.
