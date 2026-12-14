# Concepts

`ogc-records-finder` reads **OGC API – Records** servers: catalogs of metadata records (datasets, services, models...). It is read-only,
runs in a browser or in Node, and has no dependency on any map or UI library.

## The pieces

| Piece | What it is |
|---|---|
| **Connection** | The result of `connect(url)`: the landing page, the declared conformance classes, the kind of server and the notes found while connecting. Plain JSON. |
| **Catalog** | A collection whose `itemType` is `record`. `catalogs(connection)` lists them; `searchable` and `crawlable` say what can be done with each. |
| **Record** | One metadata record. It keeps the server's JSON in `original` and adds a few typed helpers (`title`, `time`, `links`...). |
| **Page** | One answer of a search: records, `numberMatched`, `next`, the `curl` that reproduces it, which parameters were applied at the server, and counts of records without geometry or time. |
| **Cursor** | Where a search stands. Plain JSON you can store and give to `resume` later. |
| **Note** | Something the library did or found, as `{code, params}`. There is no prose: your application translates the code. |
| **Error** | One class, `RecordsError`, with a stable `code`, `params`, `status` and `url`. It round-trips through JSON. |

## Rules the library keeps

- **The standard first.** Only the parameters and shapes the standard defines are sent and read. What a particular server does differently is reported as a note or handled by an explicit, switchable tolerance (a later release), never hidden.
- **Nothing is invented.** A record without a geometry has `geometry: null`; a record without a time has `time: null`. The counts are on every page.
- **Paging follows `next` links** the server sent. Offsets are never computed.
- **Credentials go only where they belong.** `requestHeaders` and `credentials` are sent to the connection's origin and to `credentialsOrigins`; a `next` link to any other origin is requested without them, and a note says so.
- **Cancelling is normal.** Pass an `AbortSignal`; `isCancelled(error)` tells a cancellation from a failure.
- **Servers differ.** The measured differences are in the project's findings (`spikes/FINDINGS.md`); each one the library copes with has a note code.

## Connecting

```ts
import {connect, catalogs, isCancelled} from "ogc-records-finder";

try {
    const connection = await connect(url, {requestHeaders: {Authorization: `Bearer ${token}`}});
    console.log(connection.kind, connection.title, connection.notes);
    const {catalogs: list} = await catalogs(connection);
    show(list.map((c) => c.title));
} catch (e) {
    if (!isCancelled(e)) throw e;
}
```

`url` can be the landing page, with or without a trailing slash, or any URL below it that a person might paste: `/collections`,
`/conformance`, a catalog, or the catalog's `items`. When it was not the landing page, `connection.givenUrl` keeps what was given
and a note says which landing page was used. A catalog or `items` URL becomes `connection.preselected`.

Conformance is read from the landing page or from `/conformance`; if neither works, the server "declares nothing" and a note says so. The
classes are grouped (`records`, `features`, `filter`, `stac`...) and matched by name, ignoring `http` against `https`.

`connection.kind` is `"records"`, `"features"`, `"stac"`, `"both"` or `"unknown"`.

## The record

```ts
import {readRecord} from "ogc-records-finder";

const r = readRecord({id: "a", geometry: null, properties: {title: "Water survey"}, links: []}, "https://example.org/items");
show(r.id, r.title, r.geometry, r.time);
```

`record.original` is always the exact JSON of the server. `time` is `null`, an instant, or an interval whose open ends are marked; its
`precision` says whether the server gave a year, a day or a second.
