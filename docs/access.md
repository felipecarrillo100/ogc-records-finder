# Access options

A record is metadata about a resource. Its `links` say where the resource is, but a server's links are a mix: the record's own
address, other representations of the record, a licence, a thumbnail, a web service, a file, a message broker. The **access
resolver** sorts them into **access options**. It is a separate entry point, `ogc-records-finder/resolver`, so an application that
does not need it does not load it. It is pure and offline: the same record gives the same options, and it never requests anything.

```ts
import {resolveAccess} from "ogc-records-finder/resolver";

const {options, skipped} = resolveAccess(record, {pageOrigin: "https://app.example.org"});
for (const o of options) show(o.kind, o.role, o.href, o.confidence, o.usable, o.reason);
```

## An option

| Member | Meaning |
|---|---|
| `kind` | What the link leads to: `wms`, `wfs`, `wmts`, `wcs`, `csw`, `ogc-api-features`, `ogc-api-tiles`, `ogc-api-maps`, `ogc-api-coverages`, `ogc-api-processes`, `ogc-api-edr`, `ogc-api` (a landing page or collection of unknown kind), `stac`, `arcgis-rest`, `file`, `archive`, `directory`, `web-page`, `messaging`, `unknown`. The list is open: treat a value you do not know as `unknown`. |
| `role` | What it is for: `data`, `service`, `process`, `documentation`, `license`, `preview`, `other`. |
| `format`, `service` | For `file` and `archive`: `geotiff`, `geojson`, `csv`, `shapefile`, `kml`, `pdf`, `zip`... For `arcgis-rest`: `FeatureServer`, `MapServer`, `StreamServer`... |
| `how`, `confidence` | The evidence and how sure it is, from `explicit` (a standard relation or media type) through `labelled` (a protocol label such as `OGC:WMS`) and `inferred` (the shape of the URL, the extension) to `assumed` (a fallback: a web page is a valid result). |
| `usable`, `reason` | False when a web application cannot open the link: `scheme-not-http` (a message broker), `local-path` (a Windows share), `not-a-url`, `private-host` (`localhost`, `.local`, private addresses), `mixed-content` (an `http` link from an `https` page; give `pageOrigin`). The option is kept, never deleted. |
| `recordAlternate` | True for another representation of the record itself (its JSON, XML or RDF). Those are kept out of `options`; ask for them with `includeAlternates: true` and they come in `alternates`. |
| `source` | Where it came from: the position in `links`, or the name of a property. |
| `notes` | For example `access.credentials-in-url`. The `href` is never rewritten: a password in a URL stays where the server put it, and the note tells you. |

Options are ordered: usable ones first, then data and services before processes, documentation, other pages, previews and licences, then by
confidence. Structural links (`self`, `root`, `collection`, `next`...) that point at the record's own server are left out and counted
in `skipped`; the same relation pointing at another server is a real link and is kept.

## Properties

Some servers keep the address of the data in a property, not in a link. ArcGIS Hub keeps it in `properties.url`:

```ts
import {resolveAccess} from "ogc-records-finder/resolver";

const {options} = resolveAccess(record, {propertyUrls: ["url"]});
show(options.filter((o) => o.source.from === "properties"));
```

Properties are read only when asked, so nothing surprising is read by default.

## Several records, one service

```ts
import {groupAccess, resolveAccess} from "ogc-records-finder/resolver";

const entries = [record].flatMap((r) => resolveAccess(r).options.map((option) => ({record: r.id, option})));
const {groups, ungrouped} = groupAccess(entries);
show(groups.map((g) => [g.kind, g.base, g.members.length]), ungrouped.length);
```

Usable services of several records that share a kind and an address (ignoring the query, so the layer does not matter) form a group:
an application can offer one "open all". Files and pages are never grouped.

## Checking a link, if you want to

```ts
import {validate} from "ogc-records-finder/resolver";

const check = await validate(option, {fetch, signal: new AbortController().signal});
show(check.reachable, check.status, check.contentType, check.allowOrigin);
```

`validate` sends a `HEAD`, and a one-byte `GET` for a server that refuses `HEAD`. It is never part of search, it sends no credentials,
and the `fetch` is yours. A link that does not answer is a result (`reachable: false`), not an error. `allowOrigin` is the
`Access-Control-Allow-Origin` header when it can be read: a browser needs it to use a cross-origin answer.

## How reliable is it?

The rules were checked against a **gold set** of 984 links in 203 groups, taken from MapEvolution's corpus of the six public servers
and from our own recordings, and reviewed group by group (`test/fixtures/gold/links.jsonl`; `label2` is empty, waiting for a second
reviewer's corrections). Be careful with what that proves: the labels are a reviewer's judgement of what each link is, not a
measurement; the set covers six servers and only what they publish; and the rules were reconciled against it, so it shows the rules are
consistent with the reviewed examples, not that they are right on a server nobody has seen. When the resolver is wrong, the evidence
in `how` shows why, and `kind: "unknown"` or `"web-page"` with `confidence: "assumed"` is the honest answer when nothing says better.
