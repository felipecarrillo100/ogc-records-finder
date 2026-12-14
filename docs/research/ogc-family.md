# The OGC API Records family, and what we rely on from the rest of OGC API

**Checked:** 2026-12-13, against `https://github.com/opengeospatial/ogcapi-records` (README, `master`) and the Part 1 page.

## The parts of Records

| Part | State | Document | Our stance |
|---|---|---|---|
| Part 1: Core | approved 1.0.0 (`20-004r1`; approval 2025-04-07, publication 2025-05-02) | https://docs.ogc.org/is/20-004r1/20-004r1.html | Implemented. See `conformance-matrix.md`. |
| Part 2: Facets | draft (`25-013`) | https://docs.ogc.org/DRAFTS/25-013.html | Read-only facets later (Phase 5), only where a server returns them. |
| Part 3: Create, Replace, Update, Delete, Harvest | draft (`25-015`) | https://docs.ogc.org/DRAFTS/25-015.html | Out of scope: the library is read-only. |
| Part 4: Federated Search | draft (`26-006`) | https://docs.ogc.org/DRAFTS/26-006.html | Out of scope, awareness only. |
| Part 5: STAC | draft (`26-026`) | https://docs.ogc.org/DRAFTS/26-026.html | A server that is both is reported `kind: "both"`; we do not map STAC onto Records. |

This confirms the numbering we sent to MapEvolution (Part 3 = CRUD and harvest, Part 4 = federated search, Part 5 = STAC) and the Part 1 dates MapEvolution re-checked.

## What Records takes from the rest of the family

Only these concepts are shared with sibling OGC API libraries (decision D9); code shape and API style are not.

- **OGC API – Common:** the landing page and its links, `/conformance`, `/collections`, link relation types, JSON as the baseline encoding, `f=` is not part of the standard but is widely accepted.
- **OGC API – Features (Part 1 and Part 3):** items, `limit`, `bbox`, `datetime`, paging by `next`; Part 3 brings filtering, queryables and CQL2.
- **CQL2 (OGC 21-065r2):** the filter language, in text and JSON encodings; we use the `ogc-cql2` package.
- **RFC 9457:** `application/problem+json` for errors, read when present.

## What we do not rely on
The OpenAPI definition (`/api`): servers differ from it, so behaviour is probed, not read from it. HTML encodings: never requested.
