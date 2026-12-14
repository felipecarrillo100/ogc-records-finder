# Troubleshooting

Every error `code` and every note `code` the library produces, what it means, and what to do. Errors are thrown as `RecordsError`; notes are
`{code, params}` in `notes` of a connection, a page, a catalog list or an option. **There is no prose in either**: show your own text, chosen from the code.

```ts
import {catalogs, connect, isCancelled, isRecordsError} from "ogc-records-finder";

try {
    const connection = await connect(url);
    const list = await catalogs(connection);
    show(list.notes.map((n) => n.code));
} catch (e) {
    if (isCancelled(e)) return;                                   // the user cancelled: not a failure
    if (isRecordsError(e)) show(e.code, e.status, e.params);      // look the code up below
    else throw e;
}
```

## Errors

| `code` | Meaning | What to do |
|---|---|---|
| `aborted` | The request was cancelled with an `AbortSignal`. | Nothing: it is a normal outcome (`isCancelled`). |
| `timeout` | No answer within `timeoutMs`. | Retry, or raise `timeoutMs`. `params.timeoutMs` has the limit. |
| `network.failed` | `fetch` rejected: DNS, TLS, offline, or a **CORS** refusal. | In a browser, test the same request without `Authorization`; a preflight refused by the server looks exactly like this (see [authentication](authentication.md)). |
| `http.unauthorized` | 401. | `params.scheme` is the scheme the server asks for. Give `requestHeaders`. |
| `http.forbidden` | 403. | The credentials are not enough. `params.serverMessage` may say why. |
| `http.not-found` | 404. | The URL is wrong, or the server has no such document. |
| `http.rate-limited` | 429. | Wait `params.retryAfterSeconds` when it is there. The library does not retry. |
| `http.error` | Any other status outside 200 to 299. | `status` and `params.serverMessage` say more. A 5xx on a valid request is the server's fault. |
| `response.not-json` | The answer was HTML, XML or text where JSON was expected. | The server may negotiate by `f=json`; `connect` already retries once. `bodyKind` and `excerpt` describe the body. |
| `response.invalid-json` | The body claimed to be JSON and was not, or was not an object. | A server fault; report it with the `url`. |
| `request.invalid` | The request was refused **before sending**: a bad `limit`, a reversed `bbox`, a `datetime` that is not RFC 3339, a reserved property name, an invalid filter, a `sortby` that the catalog's sortables do not list. | `params.field` and `params.reason` say what. Fix the input. |
| `unavailable` | A parameter the server is known not to honour was asked for, and the policy is `fail`. | `params.capability`, `declared`, `verified` and `evidence` say what was found. Choose `onUnavailable`: `skip` or `local`. |

## Notes: connecting

| `code` | Meaning |
|---|---|
| `connect.landing-derived` | The URL given was not the landing page; the landing page was derived from it (`params.given`, `params.landing`). |
| `connect.trailing-slash` | The landing page answered only with the other form of the slash (`params.used`). Tolerance `trailing-slash`. |
| `connect.format-fallback` | The first answer was not JSON, so the request was repeated with `f=json`. Tolerance `format.fallback`. |
| `connect.conformance-empty` | The server declares no conformance classes; declared capabilities are `"unknown"`. |
| `connect.conformance-unavailable` | The conformance document could not be read (`params.code`, `params.status`). The connection works without it. |
| `document.json-link-followed` | A JSON envelope whose only useful member was `jsonLink` was followed once (GeoNetwork 5). Tolerance `envelope.json-link`. |

## Notes: catalogs and search

| `code` | Meaning |
|---|---|
| `catalog.items-link-built` | The catalog had no `items` link, so the URL was built from its id. |
| `catalog.item-type-array` | `itemType` was an array that includes `record`. Tolerance `itemtype.array`. |
| `catalog.skipped` | A collection was left out because its `itemType` is not `record` (`params.itemType`). |
| `catalog.none-listed` | No record catalog was listed, but the URL pointed at one (`params.preselected`): search it directly. |
| `page.records-array-records` | The records were in a member named `records` instead of `features`. |
| `page.no-records-array` | The answer had no records array. |
| `page.next-foreign-origin` | A `next` link points to another origin (`params.origin`, `params.followed`). Followed without credentials when the tolerance `next.foreign-origin` is on, otherwise paging stops. |
| `page.next-type-guessed` | The `next` link had no `type`, so it was chosen by relation alone. |
| `page.matched-capped` | `numberMatched` equals the server's cap (10 000): it is a lower bound (`numberMatchedIsLowerBound`). |
| `page.filtered-locally` | The policy `local` applied parameters to **this page only** (`params.applied`, `before`, `after`). Totals and paging are the server's. |
| `request.parameter-skipped` | The policy `skip` left out a parameter the server does not honour (`params.capability`, `verified`). |
| `search.sortby-from-sortables` | `sortby` was checked against the catalog's sortables instead of being probed. |
| `filter.bbox-as-polygon` | A `BBOX(...)` literal in the filter text was written as a polygon. Tolerance `filter.bbox-literal`. |

## Notes: records

| `code` | Meaning |
|---|---|
| `record.without-id` | A record had no `id`. |
| `record.date-from-epoch` | `created` or `updated` was a number of milliseconds or seconds since 1970; it was written as an RFC 3339 instant (`params.member`). Tolerance `created.epoch`. |
| `record.date-not-understood` | A date was left out because it was not understood (`params.member`). |
| `record.time-null-interval` | `time` was `[null, null]`: the record has no time. Tolerance `time.null-interval`. |
| `record.time-not-understood` | The `time` member had a shape the library does not read. |

## Notes: schemas and facets

| `code` | Meaning |
|---|---|
| `schema.absent` | The document (queryables, sortables or facets) does not exist (404). |
| `schema.not-json` | The document is XML or HTML (`params.bodyKind`). |
| `schema.failed` | The server failed (5xx) on the document. |
| `schema.refused` | Another 4xx. |
| `schema.not-a-schema` | The JSON is not a JSON Schema object. |
| `schema.no-properties` | A schema with no properties. |
| `schema.no-facets` | A facets document with no facets. |

## Notes: profiles

| `code` | Meaning |
|---|---|
| `profile.selected` | The application chose a profile. |
| `profile.capability-ignored` | A profile offered a capability whose name does not start with `vendor:<name>/` and it was ignored. |
| `profile.request-changed` | A profile changed the request URL. |
| `profile.request-unsupported` | A profile asked for a method other than `GET`; it was not applied. |
| `profile.record-changed` | A profile changed records of the page (`params.count`). |

## Notes: access options and validation

| `code` | Meaning |
|---|---|
| `access.credentials-in-url` | A link has a user name and password in it. The `href` is kept as the server wrote it; do not show or store it. |
| `validate.not-usable` | `validate` was asked about an option that cannot be opened (`params.reason`). |
| `validate.head-refused` | The server refused `HEAD` (405, 501, 403, 404), so a one-byte `GET` was tried. |
| `validate.head-failed` | `HEAD` failed at the network level; a `GET` was tried. |
| `validate.network-failed` | The `GET` also failed. The link is `reachable: false`. |

## Common situations

- **Everything fails in a browser with `network.failed`, and works in Node.** CORS. Check the server's `Access-Control-Allow-Origin`, and the preflight if you send `Authorization`.
- **A search returns every record whatever you ask.** The server accepts the parameter and ignores it (`ids` on pygeoapi, `filter` on pygeoapi and CubeWerx). `probe` shows `ignored`; use `onUnavailable`.
- **A catalog list is empty.** `notes` has `catalog.skipped` for collections that are not records, or the server lists none (`catalog.none-listed`).
- **`numberMatched` is 10 000.** ArcGIS Hub caps it. The note `page.matched-capped` says so.
- **A filter works on one server and answers 400 on another.** Servers read different parts of CQL2; see [compatibility](compatibility.md) and [filtering](filtering.md).
