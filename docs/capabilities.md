# Capabilities, tolerance and profiles

A server's conformance list says what it **declares**. Our recordings show that this is not always what it does: a server can declare
`ids` and ignore it, or accept `sortby` and return the same order. The library keeps the two apart.

## Capabilities

A capability is `{name, declared, verified, evidence, value?}`. `declared` is read from the conformance classes (`true`, or `"unknown"` when
they say nothing either way). `verified` is what a probe or a use showed:

| `verified` | Meaning |
|---|---|
| `worked` | The answer changed the way the parameter says it should. |
| `ignored` | The server answered 200 and the answer did not change: the parameter did nothing. |
| `refused` | The server answered 4xx to the parameter. |
| `failed` | The server answered 5xx, or its answers contradict each other. |
| `untested` | No probe has run, or the catalog gave no value to test with. This is never a verdict. |

Connecting never probes. A probe is lazy (a search asks for one only with `verify: true`) or explicit:

```ts
import {probe, isUnavailable} from "ogc-records-finder";

const capabilities = await probe(connection, catalog, ["bbox", "q", "ids"]);
for (const c of capabilities) show(c.name, c.declared, c.verified, c.evidence);
if (isUnavailable(connection.capabilities.ids)) show("this server does not honour ids");
```

A probe sends plain `GET` requests, reads a small sample of the catalog to build its test values, and asks for the same thing twice (a box
around a record and one on the other side of the Earth, a word of a title and a nonsense word...). A parameter counts as verified only if the
two answers differ. A `5xx` on one test value is tried again with up to three values, because a server may fail on one word and not on another;
a `401`, `403` or `429` is thrown, never read as a verdict. `limit-cap` is the page size a server stops at when asked for 1000.
The results are kept in `connection.capabilities`, so they are plain data that can be stored.

## When a parameter is not available

`search` takes `onUnavailable` in its options (the third argument):

| Value | What happens when a capability is known not to work |
|---|---|
| `"fail"` (default) | The call throws a `RecordsError` with code `unavailable`; `params` say which capability, what the server declared, what was verified and the evidence. |
| `"skip"` | The parameter is left out and the page carries the note `request.parameter-skipped`. |
| `"local"` | The parameter is left out of the request and applied to the page that came back, in the library. The page carries `page.filtered-locally` with the counts before and after. |

Local filtering is **this page only**. Totals (`numberMatched`), paging and `limit` are the server's and are not adjusted; a page may come back
with fewer records than asked. Use it knowingly, for example to refine what a user already sees. It covers `q`, `bbox`, `datetime`, `type`, `ids` and `sortby`.

```ts
import {search} from "ogc-records-finder";

const first = await search(connection, catalogId, {q: "roads", ids: ["a", "b"]}, {onUnavailable: "local", verify: true}).first();
show(first.notes.map((n) => n.code));
```

## Tolerance

Servers send shapes the standard does not describe. The library reads what it has measured, and says so in a note. The list is data
(`TOLERANCES`: symptom, reading, what strict reading does, where it was measured, note code); every entry can be switched off with
`tolerance: false` or narrowed to a list of ids:

```ts
import {connect, TOLERANCES} from "ogc-records-finder";

show(TOLERANCES.map((t) => t.id));
const strict = await connect(url, {tolerance: false});
const some = await connect(url, {tolerance: ["trailing-slash", "itemtype.array"]});
show(strict.tolerance, some.tolerance);
```

An entry is added only from a measurement in our recordings, never from a guess.

## Profiles

A profile is a named, opt-in set of hooks for one server family whose behaviour differs from the standard. It is chosen explicitly (`profile`
in `connect`); the library may suggest one (`suggestProfiles`) but never applies one by itself. A profile can change the request, read a
record, add vendor capabilities (always named `vendor:<name>/...`, otherwise ignored with a note) and give the resolver defaults. Profiles are
in the entry point `ogc-records-finder/profiles`, which the core never imports. The interface is **experimental** until a second profile
uses it. The only profile shipped is `arcgisHub`.

```ts
import {connect} from "ogc-records-finder";
import {arcgisHub, suggestProfiles} from "ogc-records-finder/profiles";

const conn = await connect(url, {profile: arcgisHub});
show(suggestProfiles(conn).map((p) => p.name), conn.profile);
```

## Notes this layer adds

`profile.selected`, `profile.capability-ignored`, `profile.request-changed`, `profile.request-unsupported`, `profile.record-changed`,
`request.parameter-skipped`, `page.filtered-locally`, `page.next-foreign-origin`, `record.date-from-epoch`, `record.date-not-understood`,
`record.time-null-interval`, `record.time-not-understood`, `catalog.item-type-array`, `connect.format-fallback`, `connect.trailing-slash`.
