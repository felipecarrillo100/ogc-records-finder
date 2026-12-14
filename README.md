# ogc-records-finder

Read-only OGC API – Records client for web map applications: discover catalogs, search and count records, filter with CQL2, and turn record links into ranked access options, with every server difference reported, not hidden.

It runs in a browser or in Node, depends on no map or UI library, and returns plain JSON. It follows the standard first
([OGC API – Records – Part 1: Core](https://docs.ogc.org/is/20-004r1/20-004r1.html)) and reads what real servers do second: every difference
we measured is a switchable tolerance that leaves a note, never a silent fix.

> **Version `0.1.0`.** Versions `0.x.x` are flexible: breaking changes may and probably will happen, each written in the [CHANGELOG](CHANGELOG.md). The API is frozen at `1.0.0`; from then on a breaking change waits for a new major version.

## Install

```
npm install ogc-records-finder
npm install ogc-cql2        # only if you filter with a CQL2 tree
```

Node 20 or later, or a modern browser. ESM only. `ogc-cql2` is an optional peer dependency, loaded only when a filter is used.

## A first look

```ts
import {catalogs, connect, count, search} from "ogc-records-finder";
import {resolveAccess} from "ogc-records-finder/resolver";

const connection = await connect(url);                        // a landing page, or any URL below it
const {catalogs: list} = await catalogs(connection);          // the collections whose items are records
const page = await search(connection, list[0]!, {q: "water", limit: 10}).first();
show(page.numberMatched, page.records.map((r) => r.title), page.curl);
for (const record of page.records) show(resolveAccess(record).options.map((o) => o.kind));
show((await count(connection, list[0]!, {q: "water"})).value);
```

## What it does

| You want to | Use | Read |
|---|---|---|
| Connect to a server, whatever URL you have | `connect` | [concepts](docs/concepts.md) |
| List the catalogs, search, page, count, read one record | `catalogs`, `search`, `count`, `getRecord` | [searching](docs/searching.md) |
| Know what a server really does with a parameter | `probe`, `onUnavailable`, `verify` | [capabilities](docs/capabilities.md) |
| Filter with CQL2, read queryables, sortables, facets | `search({filter})`, `queryables`, `sortables`, `facets` | [filtering](docs/filtering.md) |
| Turn a record's links into ranked options (WMS, WFS, a file...) | `resolveAccess` | [access](docs/access.md) |
| Send credentials safely | `requestHeaders`, `credentialsOrigins` | [authentication](docs/authentication.md) |
| Understand a note or an error | `code` | [troubleshooting](docs/troubleshooting.md) |
| See what we measured on real servers | | [compatibility](docs/compatibility.md) |

## Entry points

| Import | What |
|---|---|
| `ogc-records-finder` | the client |
| `ogc-records-finder/resolver` | the access resolver: pure, offline, no network |
| `ogc-records-finder/profiles` | opt-in profiles for server families (experimental) |
| `ogc-records-finder/testing` | `replayFetch` and `recordFetch`, to test your own code offline |

## Principles

- **Plain data.** Results are JSON you can store, send to a worker or log. Errors and notes are `{code, params}`: no prose to translate.
- **Declared is not verified.** A server's conformance list and what it does can differ (pygeoapi accepts a filter and applies none). Capabilities carry both, and a probe must change the result to count.
- **Nothing hidden.** A tolerance, a local filter, a skipped parameter: each leaves a note, and every page carries the `curl` that reproduces it.
- **Credentials stay home.** Headers go only to the connection's origin and the origins you list.
- **A client library, not a server or a map.** It does not harvest, transact or federate.

## Status and evidence

The library was built against six public servers and two local containers (pygeoapi, pycsw); the recordings and the findings are in this repository
(`spikes/`, `test/fixtures/`). They are small samples from one afternoon, and servers change. See [compatibility](docs/compatibility.md) for what is
covered and what is not. The design and its decisions are in [docs/ARCHITECTURE-draft.md](docs/ARCHITECTURE-draft.md).

## Develop

```
npm install
npm run verify:library      # typecheck, tests, build, lint and publint
npm run docs:check          # typedoc, warnings are errors
npm run test:coverage
npm run testbed:up          # local pygeoapi and pycsw (Docker), see testbed/README.md
npm run test:live           # against public servers; never part of verify
```

## License

MIT
