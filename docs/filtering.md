# Filters, queryables, sortables and facets

A catalog may publish documents that say what you can ask of it. Each is optional, and a server that has none is the common case: the library
reads them when you ask and reports an absent one as a result with a note, never as an error.

```ts
import {facets, queryables, sortables} from "ogc-records-finder";

const q = await queryables(connection, catalogId);
for (const p of q.properties) show(p.name, p.kind, p.format, p.enum);
const s = await sortables(connection, catalogId);
const f = await facets(connection, catalogId);
show(q.available, s.available, f.available, q.notes);
```

| Reader | What it gives | When it is not there |
|---|---|---|
| `queryables` | The properties a filter may use: `name`, `kind` (`string`, `number`, `integer`, `boolean`, `date`, `datetime`, `geometry`, `array`, `object`, `unknown`), `type`, `format`, `title`, `description`, `enum`, `role`; and the document as sent. | `available: false` with `schema.absent` (404), `schema.not-json` (XML or HTML), `schema.failed` (5xx), `schema.refused` (other 4xx), `schema.not-a-schema`, or `schema.no-properties`. A `401`, `403` or `429` is thrown. |
| `sortables` | The same shape, for `sortby`. | The same notes. |
| `facets` | The facets a catalog says it can compute (Part 2 is a draft): `id`, `type`, `property`, `bucketCount`, `sortedBy`, and the facet as sent. These are the definitions; the values come with a search (below). | The same notes, plus `schema.no-facets`. |

### Facet values

A server that computes facets returns them with the page. GeoNetwork 5 does, by default; none of the other seven we recorded sends them unasked. They are on
`page.facets`: each has `id`, `type` (`term`, `histogram`, `filter`), `property`, `buckets` (`value`, `count`, and `min` and `max` for a range) and
`more`. Values are kept as the server wrote them (a histogram's `value` is a number written as text), and the facet as sent is in `original`.
They count the whole result, not the page. The library does not ask for facets: how a client requests them is in a draft that no server we
recorded follows, so only what a server volunteers is read.

```ts
import {search} from "ogc-records-finder";

const first = await search(connection, catalogId, {q: "water"}).first();
for (const f of first.facets ?? []) show(f.id, f.type, f.buckets.map((b) => `${b.value}: ${b.count}`));
```

## Filtering

`search` takes a CQL2 filter as a tree of [`ogc-cql2`](https://www.npmjs.com/package/ogc-cql2) (`Cql2Filter`). It is an **optional** peer
dependency: an application that never filters never loads it. The tree is written as CQL2-text and sent with `filter-lang=cql2-text`; a filter that
cannot be written (a property name CQL2-text cannot say, an invalid tree) is refused with `request.invalid` before anything is sent.

```ts
import {search} from "ogc-records-finder";

const first = await search(connection, catalogId, {
    filter: {op: "and", args: [
        {op: "like", args: [{property: "title"}, "River%"]},
        {op: "s_intersects", args: [{property: "geometry"}, {bbox: [-20, 30, 50, 70]}]},
    ]},
    limit: 20,
}, {verify: true}).first();
show(first.records.length, first.request.url, first.notes.map((n) => n.code));
```

If you write CQL2-text yourself, pass `filterText` instead (and not both). It is sent as is.

### What servers do with it

Our probes found, on the same filter, three different behaviours: the server applies it, **accepts it and applies nothing** (pygeoapi, CubeWerx: `200`
with every record), or refuses it (`400`). Operators differ too: pycsw reads comparisons, `LIKE`, `IN` and `IS NULL`, and refuses `CASEI` and
`S_INTERSECTS` in both forms; WIS2 reads `S_INTERSECTS` with a polygon but not with `BBOX(...)`. So filter support is reported **per group of
operators**, in `connection.capabilities`: `filter-text` (equality and comparison), `cql-like`, `cql-in`, `cql-null`, `cql-casei`, `cql-spatial`,
`cql-temporal`. A search with `verify: true`:

1. reads the catalog's queryables and checks the filter against them (an unknown property or a literal of the wrong type is refused before any request);
2. probes the operator groups the filter uses, once per connection, with a request that must change the result;
3. applies `onUnavailable` to a group that is known not to work: `"fail"` (an `unavailable` error that names the group), `"skip"` (the filter is
   left out and a note says so), or `"local"` (the filter is evaluated on each page with `ogc-cql2/evaluate`, flagged "this page only").

A probe that matches nothing for a value a record has says that the property may not be filterable this way, and gives `untested`: it is not a
verdict about the server. `filterText` has no tree, so it cannot be applied locally.

A `BBOX(w, s, e, n)` literal is written as a polygon unless you turn the `filter.bbox-literal` tolerance off (`tolerance: false`), because the polygon is
the form servers read. POST with a JSON filter is not sent: only pycsw takes it, only as `application/json`, and a GET reaches the same servers.

### Sorting

`sortby` names a property. With `verify: true`, a catalog that publishes sortables is asked first: a property not listed is refused before any
request (`request.invalid`, reason `not-sortable`), and a listed one is not probed (`search.sortby-from-sortables`). Without a sortables
document, `sortby` is verified with a probe, as before.

## Notes this layer adds

`schema.absent`, `schema.not-json`, `schema.failed`, `schema.refused`, `schema.not-a-schema`, `schema.no-properties`, `schema.no-facets`,
`search.sortby-from-sortables`, `filter.bbox-as-polygon`.
