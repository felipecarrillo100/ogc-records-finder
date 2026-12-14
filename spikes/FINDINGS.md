# Spike findings: OGC API – Records servers in the field

**Status:** our own spikes, 2026-12-13 (local; server timestamps in UTC may show the 14th). Written for the maintainers. Independent of any client's measurements.
**Scripts:** `lib.mjs`, `s1-discovery.mjs`, `s2-parameters.mjs`, `s3-records.mjs`, `s4-geonetwork.mjs`.
**Recordings:** `recordings/<server>/*.json` (every request and response, with headers). `recordings/_s2-summary.json`,
`_s3-summary.json` hold the aggregates.

## 0. Method and limits (read first)

- Servers come from the official implementations list of `opengeospatial/ogcapi-records` plus the WIS2 Global Discovery
  Catalogue. Probes are derived from the standard's resource model and parameters, not from anyone's probe list.
- Each parameter probe is built **from the server's own first page** and must *change* the result if honoured, so we can
  tell *worked* from *ignored*.
- **Limits:** demo or test servers; one network; roughly one afternoon; 30 to 200 records per server; 6 servers. These
  show how *differently* servers behave. They do not give frequencies. We claim no percentages beyond the sample.
- **Not reached:** the Esri Geoportal sandbox fails in Node with `SELF_SIGNED_CERT_IN_CHAIN`. We do not disable TLS
  verification, so it is recorded as unreachable. (Not covered: ldproxy, GeoServer, EOEPCA, GeoNode.)
- Two early results were **artifacts of our own harness** (a link chosen by `rel` alone, a path built on a URL that
  already had a query string; a locale-aware sort check). Both are fixed and are lessons below.

| Key | Software | Catalog used | Records sampled |
|---|---|---|---|
| pygeoapi | pygeoapi (demo, 0.26 dev) | `dutch-metadata` | 60 (309 total) |
| pycsw | pycsw demo | `metadata:main` | 171 |
| cubewerx | CubeWerx test server | `cwtepcat2` | 200 (907 total) |
| geonetwork5 | GeoNetwork 5 (GeoCat demo) | first of 2 | 30 |
| archub | ArcGIS Hub Search API | `site` (5 catalogs) | 200 (10 000 reported) |
| wis2gdc | WIS2 Global Discovery Catalogue (Canada) | `wis2-discovery-metadata` | 200 (638 total) |

## 1. Discovery

- **All six answered with JSON on the landing page** via `Accept: application/json`, with open CORS. Landing latency
  was 0.3 to 0.8 s. The conformance page was fast everywhere (0.1 to 0.2 s).
- **Link relations are used, with several links per relation.** GeoNetwork 5 advertises `data` links as `text/html`,
  `application/json`, `application/xml`. CubeWerx advertises `items` links as XML, GeoJSON and HTML, with the XML
  first. **A client must choose a link by `rel` and by `type`, in its own order of preference.** Taking the first link
  returned HTML or XML on two servers.
- **Catalog discovery:** every server marked its record catalogs with `itemType: "record"` in `/collections`, as a
  string (never an array). pygeoapi mixes 13 feature collections and 3 collections with no `itemType` in with its
  record catalog. Only pycsw carries the `ogc-catalog` autodiscovery link on the landing page.
- **Conformance** counts: 9 (ArcGIS Hub) to 44 (pygeoapi). Records-1 classes declared:

| Server | records-1 classes |
|---|---|
| pygeoapi | core, html, json, opensearch, sorting |
| pycsw | core, sorting, json, html (plus records-2 and records-4 families) |
| cubewerx | core, html, json, opensearch, **record-filter**, xml |
| geonetwork5 | core, **searchable-catalogue**, record-collection, **records-api**, html, json, sorting (plus records-2) |
| archub | core, json |
| wis2gdc | core, html, json, opensearch, sorting |

  The class names are not uniform (`searchable-catalogue`, `records-api`, `record-filter`). Matching must be by family.
- **Queryables:** served by link on pygeoapi, pycsw, GeoNetwork 5, ArcGIS Hub and WIS2. CubeWerx serves them only at
  `/queryables` with no link, as `application/json`. Schemas are JSON Schema 2019-09 (2020-12 on GeoNetwork 5).
- **Sortables:** a real document only on GeoNetwork 5 (10 sortables, including `relevance`, `popularity`,
  `resourceTitleObject`) and, as XML, on CubeWerx. 404 on pygeoapi, ArcGIS Hub and WIS2. 500 with an HTML body on pycsw.
- **Facets:** a real facets document on pycsw (`application/facets+json`) and GeoNetwork 5. 404 elsewhere.
  GeoNetwork 5 also returns a `facets` member in its items responses by default.
- **Content negotiation by `Accept` is mostly not honoured on items.** For the items URL, `Accept: text/html` returned JSON
  on five of six servers. Only pycsw returned HTML. `f=json` broke ArcGIS Hub (400).

## 2. Parameters (observed behaviour)

Cells show what the request did. *Honoured* means the result changed as it should. *Ignored* means a 200 with an
unchanged result. Counts are `numberMatched`.

| Parameter | pygeoapi | pycsw | cubewerx | geonetwork5 | archub | wis2gdc |
|---|---|---|---|---|---|---|
| `limit` cap | 10 (silent) | 100 | none | none | 100 | none |
| `limit=0` | 400 | 400 | returns all | 500 | 200, 0 records | 400 |
| `bbox` | honoured | honoured | honoured | **always 0, even world** | honoured | honoured |
| invalid `bbox` (3 values) | 400 | 400 | 400 | **ignored** | 400 | 400 |
| `datetime` interval | honoured | 1 record whatever the range | 0 (its records have no time) | honoured (2 with time) | **400** | honoured |
| `datetime` instant | **500 (HTML)** | 0 | 0 | 0 | 400 | 0 |
| invalid `datetime` | **500** | 200, 0 | 200, 0 | **500** | 400 | **500** |
| `q` (word from a record) | honoured | honoured | **500** | honoured | 0 results | honoured |
| `q=word,nonsense` (spec: OR) | OR | OR | 500 | **0 (not OR)** | 0 | OR |
| `type` | honoured | honoured | honoured | honoured | honoured | honoured |
| `ids` | **ignored** | honoured | honoured | honoured | 400 | **0 results** |
| `prop=value` (title) | honoured | honoured | **ignored** | 0 | changes result, unclear | honoured |
| `sortby=title` | asc, byte order | asc, byte order | **ignored** | **500** (own names only) | 400 | asc, byte order |
| `sortby=-title` | desc | desc | ignored | 500 | 400 | desc |
| `sortby=%2Btitle` | asc | **500** | ignored | 500 | 400 | asc |
| `sortby=+title` (raw plus) | 400 | 500 | ignored | 500 | 400 | 400 |
| unknown sort property | 400 | **500** | **200, ignored** | 400 | 400 | 400 |
| `filter` (cql2-text) | **ignored** | honoured | **ignored** | 0 | 400 with `filter-lang`, honoured without | 0 |
| `filter-lang=cql2-json` (GET) | 400 | 400 | ignored | ignored | 400 | 400 |
| malformed `filter` | 400 | 400 | **ignored** | 500 | 400 | 400 |
| unknown query parameter | ignored | 400 | ignored | ignored | 400 | **200 with 0 results** |

Observations:

- **Declaration and behaviour diverge.** pygeoapi declares CQL2 and `filter` is ignored. CubeWerx declares
  `record-filter` and ignores `filter` and `sortby` completely, even for a nonsense property. pycsw declares JSON
  filters and refuses them over GET (that may be correct, since JSON filters may be POST only: not tested).
- **Sorting is by byte order** (uppercase before lowercase) on pygeoapi, pycsw and WIS2, not by collation.
- **A raw `+` in `sortby` is a space after decoding**, and fails everywhere. `%2B` works on three servers, and pycsw
  answers 500 for it. This confirms the standard's open issue about `+`.
- **GeoNetwork 5's `bbox` is unusable on this demo.** Every box returned 0, including `-180,-90,180,90`, a box tight
  around a record, with and without `bbox-crs`. Its `sortby` accepts only its own sortables.
- **`numberMatched`** is present on all six. ArcGIS Hub reports at most 10 000 (a lower bound).
- **Errors have six shapes:** `{code,type,description}`, `{code,description}`, `application/problem+json`,
  `{message,error,statusCode}` (ArcGIS Hub), plain HTML (pygeoapi 500 on an instant), and XML. A client must read all.
- **The same request class gives 400 or 500** depending on the server (invalid `datetime`, `limit=abc`, unknown sort
  property), so the status code alone does not say whose fault it was.

## 3. Paging

- Every server paged with `next` links, **absolute** in all samples. Four hops with `limit=7` gave no duplicates
  and no gaps on any server.
- **Offset-based everywhere except ArcGIS Hub, which uses `startindex`** inside its own `next` URL. Following `next`
  works on all of them. A client that builds offsets would fail on ArcGIS Hub.
- `prev` appears from the second page on, on all six servers. pycsw also sends `first`.
- A request beyond the end returns 200 with zero records and no `next` on pycsw, CubeWerx, GeoNetwork 5 and WIS2. **pygeoapi returns a full page of 10 records** (it does not honour the offset past the end). ArcGIS Hub answers 400.
- The `next` link carries a `type` on some servers and none on CubeWerx.

## 4. Record shapes

| Aspect | What we saw |
|---|---|
| `id` | a string on every server. |
| top-level `time` | **absent** (CubeWerx, 28 of 30 GeoNetwork records); **`null`** (pycsw 165/171, ArcGIS Hub 200/200); **`{"interval":[null,null]}` on every record** (pygeoapi); real intervals (WIS2). |
| `time.interval` shapes (WIS2, 196 records) | `YYYY-MM-DD` with open end `..` (161); date to date (17); date-time (6); **year `YYYY`** (4); **`YYYY-MM`** (2); an unrecognised shape (6). The member `resolution` also appears (119). |
| `created` | date-time (CubeWerx, GeoNetwork, WIS2); **date only** (pycsw); **`2021-12-08Z`** (pygeoapi); **epoch number** (ArcGIS Hub); missing on 72 of 171 pycsw records and 12 of 200 CubeWerx. |
| `updated` | absent on all CubeWerx and ArcGIS Hub records. |
| `geometry` | mostly Polygon; null on 61/200 (ArcGIS Hub), 2/171 (pycsw), 2/30 (GeoNetwork), 1/60 (pygeoapi); MultiPolygon and MultiPoint on WIS2. |
| `properties.type` | free text: `dataset`/`service`, `vector digital data`, a URN (CubeWerx), `Hub Site Application`. No overlap. |
| `language` | a string, an object `{code,dir}` or `{code}`, null, or absent. |
| `themes` | always `array<{concepts, scheme}>`, but `scheme` is missing on some. |
| `formats` | an array of strings (CubeWerx) or objects. |
| `license` | a string, or absent. |
| `description` | null on 92 of 200 ArcGIS Hub records. |
| `conformsTo` on records | `.../conf/record-core` (pygeoapi), **`.../req/record-core`** (GeoNetwork 5), a WMO class (WIS2), absent elsewhere. |
| vendor members | `cw:`, `s1:` (CubeWerx), `wmo:` (WIS2), a whole portal item copied into `properties` (ArcGIS Hub), `resourceId` and `generated_by` at the top level. |

## 5. Links (what a record points at)

| Server | Links per record | `rel` use | Notable |
|---|---|---|---|
| pygeoapi | 153 over 59 records | **`item` only**, with the protocol in `type`: `OGC:WMS` (56), `download` (40), `OGC:WFS` (37), `website` (8) | 12 links to private hosts; no `self` link on records (also none on GeoNetwork 5; WIS2 has one on 10 of 200) |
| pycsw | 791 | **no `rel` on 350 of 791**; `self`, `collection`, `related` | **51 Windows UNC paths** (`\\server\share\...`) |
| cubewerx | 3 975 | rich: `alternate`, `repositoryItem`, `item`, `service`, `thumbnail`, `preview`, `ogcApiLandingPage` | many odd or missing `type` values; CSW, ebRIM and Atom alternates |
| geonetwork5 | 286 | **no `rel` on 150 of 286**; `preview`, `icon`, `related`, `enclosure`, `ogc-catalog` | alternates for XML, RDF, CSV |
| archub | 400 | `self`, `collection` only | **the data URL is in `properties.url`, not in `links`** |
| wis2gdc | 1 210 | `items` (767), `license`, `data`, `search`, `canonical` | **757 of 1 210 are `mqtts://` message-broker links**, filed under `rel: items` |

- Schemes: `https` and `http` mostly; also `UNC`, `mqtts`, `mqtt`, `wss`.
- `type` carries a media type, a protocol label (`OGC:WMS`), a plain word (`download`, `website`), `collection`,
  `OAFeat`, `OARec`, or nothing.
- **`rel: item` does not mean "the record's data"** on pygeoapi. `rel: items` on WIS2 means message brokers.
- **No record in the samples links a STAC catalog.** We saw `OARec` and `OAFeat` type labels on 5 WIS2 links each.

## 6. CORS and browsers

- All six answered a cross-origin `GET` with an `Access-Control-Allow-Origin` (`*`, or the request origin echoed).
- A preflight asking for `authorization, accept` succeeded on five of six. **pycsw's allowed headers do not include
  `Authorization`** (`DNT, X-CustomHeader, ..., Content-Type`), so a bearer token from a browser would be blocked there.
- No server sent useful caching headers on items (not measured in depth).

## 7. What this means for the design

1. **Choose links by `rel` and `type`**, in an explicit order of preference, and keep the others. (§1)
2. **Discovery lists `/collections` and keeps `itemType: "record"`**, and treats the autodiscovery link as a bonus. (§1)
3. **Conformance is a menu with non-uniform names.** Match by family. Never gate a feature on one exact class URI. (§1)
4. **Verified behaviour matters.** Three servers declare a feature and ignore or break it (`filter`, `sortby`, `bbox`). A
   probe that must change the result is the only way to know. (§2)
5. **Sortables are the source for `sortby`.** GeoNetwork 5 works only with its own names. Without a sortables document,
   `sortby` is a capability to verify, not to assume. (§1, §2)
6. **`+` is encoded as `%2B`**, and the library must expect a failure or a 500 even then. (§2)
7. **Follow `next`, never build offsets.** ArcGIS Hub uses `startindex`. (§3)
8. **Treat `numberMatched` as a hint**; ArcGIS Hub caps it at 10 000. (§2)
9. **Errors come in six shapes** and the status class is not reliable. Never show HTML. (§2)
10. **A tolerant, lossless record reader.** `time` has four absent or empty forms and partial dates. `created` has
    five shapes. Geometry can be null. Keep the original. (§4)
11. **Time needs precision and a distinction** between *no time*, *unknown* and *unbounded*. (§4)
12. **The resolver cannot trust `rel`.** It must classify by evidence: `type` labels, then the URL, then the record's
    own `formats` and `type`, and it must flag UNC paths, brokers and private hosts. Some servers keep the data URL in
    `properties`. (§5)
13. **Browser use needs care:** open CORS is common, but `Authorization` may be refused by a preflight. (§6)
14. **A tolerance layer is justified by evidence, not by guesses**: every entry above has a measured server behind it.

## 8. Round 2: depth probes (spike 5, 2026-12-13)

Same method. A probe is only conclusive when the result differs in a way the standard predicts. Where the sample was
too small to tell, the cell says so.

### 8.1 `q` is not portable beyond a single word

The standard says: a comma separates alternatives (OR), whitespace-separated words must appear **in order** (AND),
case-insensitive. Measured with two words from one record's title:

| Server | `w1 w2` (in order) | `w2 w1` (reversed) | `w1,w3` (comma) | `"w1 w2"` quoted | Fields searched |
|---|---|---|---|---|---|
| pygeoapi | 1 (narrows) | **0** (order enforced) | OR (2+1=3) | 0 (quotes are text) | title, description |
| pycsw | 2 | **2 (order not enforced)** | inconclusive (same word picked) | 0 | title, description, keywords |
| cubewerx | 500 on every `q` | 500 | 500 | 500 | not testable |
| geonetwork5 | 1 | 1 (order not enforced) | **0 (not OR)** | 0 | title, description, keywords |
| archub | 1 | 1 (order not enforced) | **0 (not OR)** | **1 (phrase works)** | also accent-insensitive |
| wis2gdc | **98 (more than `w1` alone, 36: acts as OR)** | 98 | OR (370) | **1 (phrase works)** | title, description, keywords |

- Only pygeoapi follows both rules. Whitespace behaves as ordered AND, unordered AND, or OR, depending on the server.
- A repeated `q=a&q=b` is read as the first value on pygeoapi, pycsw and WIS2, as nothing (0 results) on GeoNetwork 5
  and as a 500 on ArcGIS Hub.
- `+` for a space works wherever a space works, since it decodes to a space.
- **Consequence:** a client may rely on `q` with one word. Anything richer needs a probe or a stated caution.

### 8.2 Which member does `datetime` match?

The standard says the record's temporal extent. We found:

- **pycsw and GeoNetwork 5** match the `time` member. Records without `time` never match (5 of 171, 2 of 30).
- **WIS2** matched `properties.updated` (a record found by its `updated` day; a record found by `created` was not),
  and not the `time` interval a record carried (an instant inside a record's interval returned 0).
- **pygeoapi** matched neither `time` (all null) nor, for a `created` day, `created`. What it matches is configured
  per server in pygeoapi, so it is not knowable from the standard. Not determined by this probe.
- **CubeWerx**: 0 for every range (its records have no time). **ArcGIS Hub**: 400 for every `datetime`.
- **Consequence:** a `datetime` filter is a statement about "something dated", not "the record's period". The library
  reports which member a server matched when it can verify it.

### 8.3 CQL2

| Probe | pygeoapi | pycsw | cubewerx | geonetwork5 | archub | wis2gdc |
|---|---|---|---|---|---|---|
| `title='x'` | ignored (309) | honoured (1) | ignored | 0 | 400 with `filter-lang` | 0 |
| `title LIKE '%w%'` | ignored | honoured | ignored | 0 | 400 | 0 |
| `CASEI(title) LIKE CASEI(...)` | ignored | **400** | ignored | **500** | 400 | **500** |
| `description IS NULL` | ignored | honoured | ignored | 500 | 400 | 638 (all) |
| `S_INTERSECTS(geometry,BBOX(...))` | ignored | **400** | ignored | 500 | 400 | **500** |
| `S_INTERSECTS(geometry,POLYGON(...))` | ignored | 400 | ignored | 500 | 400 | **honoured (223)** |
| `T_AFTER` | ignored | 400 | ignored | 500 | 400 | 500 |
| JSON via GET (`filter-lang=cql2-json`) | 400 | 400 | ignored | ignored | 400 | 400 |
| JSON via **POST** to `items`, `application/json` | ignored (309) | **honoured (2)** | 0 results | 500 | 404 | 0 results |
| POST with `application/query-cql-json` or `application/cql2+json` | ignored | 400 | 0 results | 500 | 404 | 0 results |

- **pycsw is the only server where a CQL2 text filter and a JSON POST both worked.** It supports a small subset
  (comparison, LIKE, IS NULL, AND) and refuses CASEI, spatial and temporal functions with a 400.
- **WIS2 supports `S_INTERSECTS` with a polygon but not with `BBOX(...)`**, and a `title` comparison returns 0. A
  property name must therefore come from the queryables, and even then a result of 0 may mean "unknown property".
- A POST to `items` is **not defined by Part 1** for Records. It exists as a server extension only.
- **Consequence:** CQL2 must be gated by conformance **and** by a probe that must change the result, and operators
  must be gated one by one. A 500 from `CASEI` or a spatial function is a capability fact, not an exception.

### 8.4 Other parameters

- **`Accept-Language`** changed nothing anywhere. A `language=fr` parameter changed results on WIS2 only (not
  verified to be a translation) and gave 400 on pycsw and ArcGIS Hub. `Content-Language` appears on pygeoapi and WIS2.
- **`bbox-crs`** with CRS84: accepted on pygeoapi, CubeWerx and WIS2, 400 on pycsw and ArcGIS Hub, ignored
  (always 0) on GeoNetwork 5. An unknown CRS: 400 on four servers, **500 on CubeWerx**, **ignored on GeoNetwork 5**.
- **Caching:** an `ETag` only on ArcGIS Hub, and it does **not** honour `If-None-Match` (200, not 304). No
  `Last-Modified` anywhere. `Cache-Control: no-store` on GeoNetwork 5 only. **`HEAD` works everywhere (200).**
- **Single record:** `Accept: text/html` returns HTML on five servers and GeoJSON on ArcGIS Hub.
  `Accept: application/geo+json` returns `application/json` on pygeoapi, CubeWerx and WIS2 (the body is GeoJSON).
  Ids with a colon or slash (`urn:uuid:...`) fetched correctly when percent-encoded on pycsw, CubeWerx and WIS2.
  A missing id gives 404 everywhere, in four body shapes, and GeoNetwork 5 sends its 404 as `application/geo+json`.

## 9. What we have not verified

- **Rate limits and authentication** (401/403 behaviour, token schemes). Not testable on public demos.
- **The records-3 CRUD, records-4 federated search and records-5 STAC drafts** were not touched.
- **What pygeoapi's `datetime` matches** (8.2), and whether `language` on WIS2 translates (8.4).
- **The Esri Geoportal sandbox** (blocked by TLS in Node), ldproxy, GeoServer and EOEPCA.
- **Frequencies.** Larger samples would be needed to say how common any behaviour is.
