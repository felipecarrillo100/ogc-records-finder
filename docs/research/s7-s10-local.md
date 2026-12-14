# Spikes S7 to S10: authentication, filters, paging, `q` and `datetime` on the local test bed

Run on 2026-12-13 with `spikes/s6-local-phase4.mjs` against the local pygeoapi and pycsw through the proxy (`npm run testbed:up`).
Every request and answer is in `spikes/recordings-local/phase4/` (ignored by git; the script regenerates them). The seed has 36 records.
This is **our own** setup, small and clean: it shows what a server can do, not how often servers do it.

## S7: authentication, rate limits, preflight (proxy behaviours)

| Case | Answer |
|---|---|
| Basic, no credentials / wrong credentials | `401`, `WWW-Authenticate: Basic realm="…"`, JSON body `{code, description}` |
| Basic, right | `200` |
| Bearer, no credentials | `401`, `WWW-Authenticate: Bearer` |
| Bearer, right | `200` |
| Preflight, strict policy | `204`, `Access-Control-Allow-Headers: content-type, accept` (no `authorization`) |
| Preflight, open policy | `204`, `…allow-headers: content-type, accept, authorization` |
| Rate limit (every 4th request) | `429`, `Retry-After: 1`, JSON body |
| `problem` / `html-error` | `500` with `application/problem+json` / an HTML page |

What it means for the library: the 401 scheme and the 429 `Retry-After` are in the error `params` (already done in Phase 1). A strict preflight
reaches a browser as a network failure, not a status, so the library cannot tell it from any other `network.failed`; the documentation says
how to recognise it (a request with `Authorization` fails and the same request without it works). The proxy only ever answers 401 for a wrong
credential, so 403 is covered by unit tests, not by this bed.

## S8: filters

| Request | pygeoapi (local) | pycsw (local) |
|---|---|---|
| `filter=type = 'dataset'` (text, GET) | **200, all 36: ignored** | 200, 8: worked |
| `title LIKE '%urban%'` | ignored | 8: worked |
| `type IN ('dataset','service')` | ignored | 15: worked |
| `CASEI(title) = CASEI('urban')` | ignored | **400** `CQL evaluator error: 'CASEI'` |
| `created BETWEEN … AND …` | ignored | 200, 0 (no value to compare) |
| `description IS NULL` | ignored | 200, 0 |
| `S_INTERSECTS(geometry, POLYGON(…))` | ignored | **400** parse error |
| `S_INTERSECTS(geometry, BBOX(…))` | ignored | **400** parse error |
| nonsense text | 400 `Bad CQL text` | 400 parse error |
| `filter` without `filter-lang` | ignored | worked (defaults to text) |
| CQL2 JSON in a GET `filter` | 400 | 400 |
| POST `application/query-cql-json` | **ignored (200, 36)** | **405** `transactions not allowed` |
| POST `application/json` | ignored | **200, 8: worked** |

- pygeoapi accepts a valid `filter` and **does not apply it** (the provider here does not filter), and says nothing. Only a probe that must change the result can tell.
- pycsw reads CQL2 **text** for comparison, `LIKE` and `IN`, refuses `CASEI` and **both spatial forms**, and takes a POST body only as plain `application/json` (the standard media type gives a 405).
- The 400 body of pycsw names the cause; a client can read the message but must not rely on its wording.

## S9: paging

- `next` is an absolute link on both. Walking `limit=7` with `next` ends after 6 pages with 36 distinct records on both: no duplicates, no loop.
- Past the end (`offset=36`, `100000`): **200 with no records** and the real `numberMatched` on both.
- `offset=-1`: pygeoapi **400** (`offset value should be positive or zero`); pycsw **200**, treating it as an offset (next says `offset=9`).
- A large `limit`: pygeoapi returns everything (36); **pycsw caps at 10 and keeps the requested `limit` in `next`** (`limit=100000&offset=10`), so a client that sizes pages by `limit` is told nothing; the page size is `numberReturned`.

## S10: `q` and `datetime`

| Request | pygeoapi | pycsw |
|---|---|---|
| `q=water` | 7 | 10 (matched 10) |
| `q=water,forest` (comma) | 14 (OR) | 18 (OR) |
| `q=water forest` (space) | **0** (the whole string) | **6** (AND) |
| `q="water and urban"` (phrase) | 0 | 0 |
| `q=WATER`, `q=wat` | same as `water` (case-blind, prefix) | same |
| `q=zzzqqqxxx` | 0 | 0 |

`q` searches any text of the record on both. Comma-as-OR works on both; whitespace means AND on pycsw and "no match" on pygeoapi; phrases work on neither.

`datetime`:
- **pygeoapi:** an interval works (`2010…2012`: 9 of 36; far future: 0), an instant (`2000-06-15T00:00:00Z`) and a malformed value (`yesterday`) both **500**.
- **pycsw:** always 0 on this seed (it has no temporal extent), and a malformed value is **not rejected** (200, 0). The seed would need ISO 19139 records.

## What this changes in the design

1. **`ignored` is a real, common state.** A server can accept a parameter or filter, return 200 and apply nothing (pygeoapi `filter`, and `ids`, measured earlier). Probes must build a request that changes the result if honoured, and compare.
2. **Operator-level capabilities are justified:** pycsw honours comparison, `LIKE` and `IN`, refuses `CASEI`, and refuses both spatial forms.
3. **POST is not a safe default.** Even when it works it can depend on the content type (`application/json` only). A POST capability is verified per connection.
4. **Page size is `numberReturned`,** never the requested `limit` (pycsw's cap).
5. **Rate limiting and authentication** are already covered by the transport; the only addition is documentation on the strict preflight.
