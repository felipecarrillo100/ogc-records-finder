# Compatibility: what servers do

What we measured on the servers we tested, and what the library does about it. **These are samples, not statistics**: demo and test servers, one
network, one afternoon (2026-12-13), small catalogs, one request set per server. They show how *differently* servers behave. They say nothing
about how often. Servers change; the recordings are in the repository (`spikes/`, `test/fixtures/`), and the tables below are rebuilt from them by a test.

| Key | Software | Catalog probed |
|---|---|---|
| pygeoapi | pygeoapi (public demo) | `dutch-metadata` |
| pycsw | pycsw (public demo) | `metadata:main` |
| cubewerx | CubeWerx test server | `cwtepcat2` |
| geonetwork5 | GeoNetwork 5 (GeoCat demo) | the first of two |
| archub | ArcGIS Hub Search API | `site` |
| wis2gdc | WIS2 Global Discovery Catalogue (Canada) | `wis2-discovery-metadata` |
| local-pygeoapi, local-pycsw | our own containers (`testbed/`) | the 36-record seed |

## What a probe found

`worked`: the answer changed as the parameter says it should. **`ignored`**: a 200 and nothing changed. **`refused`**: a 4xx. **`failed`**: a 5xx, or
answers that contradict each other. `untested`: nothing in the catalog to build the probe from, or the probe could not tell the parameter from the
property it used (it is not a verdict). Read [capabilities](capabilities.md) for how a probe works.

### The standard's parameters

<!-- compat:core -->
| Server | `bbox` | `datetime` | `q` | `type` | `ids` | `sortby` | `limit-cap` | `numberMatched` |
|---|---|---|---|---|---|---|---|---|
| pygeoapi | worked | untested | worked | worked | **ignored** | worked | worked | worked |
| pycsw | worked | **failed** | worked | worked | worked | worked | worked | worked |
| cubewerx | worked | untested | **failed** | worked | worked | **ignored** | untested | worked |
| geonetwork5 | **failed** | worked | worked | worked | worked | untested | untested | worked |
| archub | worked | untested | worked | worked | **refused** | untested | untested | worked |
| wis2gdc | worked | worked | worked | worked | **failed** | worked | untested | worked |
| local-pygeoapi | worked | worked | worked | worked | **ignored** | worked | untested | worked |
| local-pycsw | worked | untested | worked | worked | worked | worked | worked | worked |
<!-- /compat:core -->

### CQL2 filters, by group of operators

<!-- compat:filter -->
| Server | `filter-text` | `cql-like` | `cql-in` | `cql-null` | `cql-casei` | `cql-spatial` | `cql-temporal` |
|---|---|---|---|---|---|---|---|
| pygeoapi | **ignored** | **ignored** | **ignored** | **ignored** | **ignored** | **ignored** | **refused** |
| pycsw | worked | worked | worked | worked | **refused** | **refused** | untested |
| cubewerx | **ignored** | **ignored** | **ignored** | **ignored** | **ignored** | **ignored** | **ignored** |
| geonetwork5 | untested | worked | **failed** | **failed** | **failed** | **failed** | **failed** |
| archub | **refused** | **refused** | **refused** | **refused** | **refused** | **refused** | **refused** |
| wis2gdc | untested | untested | untested | untested | **failed** | worked | **failed** |
| local-pygeoapi | **ignored** | **ignored** | **ignored** | **ignored** | **ignored** | **ignored** | **ignored** |
| local-pycsw | worked | worked | worked | worked | **refused** | **refused** | untested |
<!-- /compat:filter -->

Read these with care:

- `ids` is **ignored** by pygeoapi, **refused** by ArcGIS Hub and answers nothing on WIS2: do not rely on it without a probe.
- `limit-cap` is `untested` where the catalog is smaller than the limit the probe asks for.
- GeoNetwork 5: a `bbox` around a record and one at the antipode give the same count, which we cannot explain. Its filter operators answer 500 for
  `IN`, `IS NULL`, `CASEI`, spatial and temporal; part of that may be that the probe used `title`, which is not a field GeoNetwork knows by that name.
- WIS2 reads `S_INTERSECTS` with a polygon but refuses `BBOX(...)`: the library writes the polygon (tolerance `filter.bbox-literal`).
- pycsw reads comparisons, `LIKE`, `IN` and `IS NULL` and refuses `CASEI` and both spatial forms. A POST filter works there only as `application/json`.
- pygeoapi and CubeWerx **accept every filter and apply none**. Only a probe tells.

## Behaviour the library reads and reports

| Field behaviour | Seen on | What the library does |
|---|---|---|
| A JSON envelope whose only member is `jsonLink` | GeoNetwork 5 | follows it once (`document.json-link-followed`) |
| Several links per relation, with different media types | GeoNetwork 5, CubeWerx | chooses by `rel` and `type` in its own order |
| `itemType` as an array | GeoNetwork 5, WIS2 | accepts a collection whose array has `record` (`catalog.item-type-array`) |
| `time` as absent, `null`, `{"interval": [null, null]}`, a year, a year-month | all | reads each; no time is no time (`record.time-null-interval`) |
| `created` as a date, `2021-12-08Z`, or an epoch number | pycsw, pygeoapi, ArcGIS Hub | reads them (`record.date-from-epoch`) |
| `numberMatched` capped at 10 000 | ArcGIS Hub | says it is a lower bound (`page.matched-capped`) |
| `next` links of another origin | servers behind proxies | follows without credentials (`page.next-foreign-origin`) |
| Paging by `startindex` | ArcGIS Hub | follows `next`, never builds offsets |
| `limit=0` | answered 400, 500, all records or nothing | never sent: `count` asks for one record |
| Errors in six shapes, HTML on a 500 | all | one `RecordsError`; HTML is never shown |
| The data URL in `properties.url` | ArcGIS Hub | only the resolver, only when asked (`arcgisHub` profile) |
| Windows paths and message brokers as links | pycsw, WIS2 | marked not usable, with a reason |

## Browsers

All six public servers answered a cross-origin `GET` with an `Access-Control-Allow-Origin`. A preflight asking for `Authorization` succeeded on five;
**pycsw's demo does not allow it**, so a bearer token cannot be sent to it from a page.

## What we have not covered

Servers we did not reach (the Esri Geoportal sandbox fails TLS verification, which we do not disable), ldproxy, GeoServer, EOEPCA, GeoNode, and any
server behind authentication. Languages (`Accept-Language` was ignored everywhere we tried), `bbox-crs`, caching headers, large catalogs, and POST
filtering beyond one server. The full findings are in [spikes/FINDINGS.md](../spikes/FINDINGS.md) and `docs/research/`.
