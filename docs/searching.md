# Searching

```ts
import {search, count, getRecord, resume} from "ogc-records-finder";

const first = await search(connection, catalog, {q: "water", bbox: [4, 50, 6, 52], limit: 20}).first();
show(first.records.length, first.numberMatched, first.curl);
```

`search` returns a lazy result. Nothing is requested until you ask: `first()` reads one page, `for await (const page of results)`
reads them one by one, and `results.records()` yields records across pages.

```ts
import {search} from "ogc-records-finder";

for await (const page of search(connection, catalog, {q: "water"}, {maxPages: 5, maxRecords: 100})) {
    show(page.totals, page.missing, page.notes);
    if (page.next === null) break;
}
```

## What can be asked

Only parameters the standard defines: `q`, `bbox`, `datetime`, `type`, `ids`, `externalIds`, `properties` (equality), `sortby` and `limit`.
The request is checked **before** anything is sent: a box with the south above the north, a `datetime` that is not RFC 3339, or
`limit: 0` throws a `RecordsError` with code `request.invalid`.

| Member | Notes |
|---|---|
| `q` | A string or a list; a list is sent as a comma list (OR). What several words mean is up to the server. |
| `bbox` | Four numbers, or six with heights. West may be larger than east. |
| `datetime` | An instant, an interval as text (`2020-01-01/..`), or `{start, end}` (a missing end is open). `Date` values are sent in UTC. |
| `sortby` | `{property, direction}`. Ascending is sent without a sign. Which names a server sorts by is in its sortables (a later release). |
| `limit` | A positive integer. |

A parameter that a server ignores is **not** detected by `search`: the standard says unknown parameters may be ignored, and some servers do
ignore `ids`, `sortby` or `datetime`. Verifying what a server honours is the capabilities layer (a later release).

## Counting

```ts
import {count} from "ogc-records-finder";

const n = await count(connection, catalog, {q: "water"});
show(n.value, n.quality);   // quality: "exact", "capped" (a server that stops counting at 10 000) or "unknown"
```

`count` reads one record and the server's own `numberMatched`. It never sends `limit=0`: servers answer it with an error, with
everything, or with nothing.

## One record, and resuming

```ts
import {getRecord, resume} from "ogc-records-finder";

const one = await getRecord(connection, catalog, recordId);       // ids with ":" or "/" are percent-encoded
const stored = JSON.stringify(cursor);                            // a cursor is plain JSON
const later = await resume(connection, JSON.parse(stored)).first();
show(one.title, later.totals);
```

## Reading a page

Each `Page` has:

- `records`, `numberReturned` and `numberMatched` (when the server reports one; `numberMatchedIsLowerBound` when it is probably a ceiling),
- `next`, a `Cursor` or `null`,
- `request` and `curl`: what was asked, so a person can reproduce it,
- `plan`: which parameters went to the server (`atServer`) and which were applied in this library (`here`, empty unless you asked for local work),
- `missing`: how many records have no geometry, no time, or neither,
- `notes`: for example `page.next-foreign-origin`, `page.matched-capped`, `page.records-array-records`, `record.without-id`.

## Errors

| Code | When |
|---|---|
| `request.invalid` | The request or a URL is not valid. Nothing was sent. |
| `http.unauthorized`, `http.forbidden`, `http.not-found`, `http.rate-limited`, `http.error` | The server answered with that status. `params` has `status`, `scheme` (for 401) or `retryAfterSeconds` (for 429). |
| `response.not-json`, `response.invalid-json` | The body was not JSON (HTML and XML are never shown as a message; only a short excerpt). |
| `network.failed`, `timeout`, `aborted` | The request did not complete. |
