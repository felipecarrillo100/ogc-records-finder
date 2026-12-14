# Spike S6: the local test bed against the public servers

**Date:** 2026-12-13. **What:** the parameter spike (`spikes/s2-parameters.mjs`), the discovery spike (`s1`), the record spike (`s3`) and the depth spike (`s5`) run with `SPIKE_LOCAL=1` against our own pygeoapi and pycsw (through the proxy's `open` behaviour), and compared with the same spikes on the public demos of the same software.

## Result in one line
The local servers **reproduce the behaviour of the public ones**, probe for probe, so what we learn from the test bed holds for the public servers and what we measured on public servers can be tested locally and offline-reliably.

## Same behaviour, same quirks (status and shape, local against public)
- **pygeoapi:** `limit=0`, `-1` and `abc` give 400 with `{code, type, description}`; `bbox` around a record matches and the whole world excludes records without geometry (30 of 36 locally, the six without geometry are left out); `datetime` instant and invalid give 500; `filter` with `filter-lang=cql2-json` is 400 and an unknown property is ignored (200, everything); `ids` is ignored (200, everything); a request past the end returns a full page; `sortby=+title` raw is 400 while `%2Btitle` works; an unknown parameter is ignored.
- **pycsw:** `filter` text works and JSON over GET is 400; an unknown filter property is 400 and an unknown parameter is 400; `ids` works; a request past the end returns 0 records; `sortby` with `+` (raw or encoded) and a bad one are all 500; `bbox`, `type` and `q` behave as on the public demo.

## Differences, and why
| Probe | Local | Public | Reason |
|---|---|---|---|
| numbers (`numberMatched`) | 36 | 309 (pygeoapi), 171 (pycsw) | our seed is small |
| `limit` cap | 20 default, 50 max (our config) | 10 | a configuration choice: **a local server's caps can be set to test paging limits** |
| CORS preflight status | 204 | 200 | the proxy answers preflight; the servers' own answer is not what a browser sees through it |
| `q` on pygeoapi | needs `_metadata-anytext` in the data | works | the public demo's data has it; the seed now adds it |
| `datetime` on pycsw | 0 matches | matches | the seed is Dublin Core with no temporal extent; ISO records would be needed |
| `q` word matches | 35 of 36 | 1 | the probe takes a word from the first record, and our seed repeats words |

## What a local configuration can change (the point of having one)
- **pygeoapi:** `server.limits.default_items` and `max_items`, the languages, `pretty_print`, the provider, and the collection's `time_field` and `title_field`. Everything about the data.
- **pycsw:** `server.maxrecords`, the facet properties and the loaded records (Dublin Core now; ISO 19139 would enable time).
- **The proxy** adds what neither server has: Basic and Bearer authentication with 401 and 403, a CORS policy without `Authorization` in the allowed headers, 429 with `Retry-After`, slow and truncated responses, and HTML and `problem+json` errors. All were exercised against the real servers through the proxy: the credentials reach the server, a `next` link stays inside the proxy path, and no placeholder URL leaks in bodies or headers.

## Consequences for the plan
- **Phase 2:** record scenario fixtures from the local servers as well as the public ones; the local ones give us 36 known records, so counts and paging can be asserted exactly.
- **Phase 4 (S7 to S10)** can run here: authentication and rate-limit behaviour (S7), POST and spatial CQL2 on pycsw (S8), paging past the end with `limit` caps we set (S9).
- **A gap to close if needed:** a temporal filter on pycsw needs ISO records. Decide when Phase 4 reaches `datetime` semantics.
