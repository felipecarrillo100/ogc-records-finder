# ogc-records-finder

Read-only OGC API – Records client for web map applications: discover catalogs, search and count records, filter with CQL2, and turn record links into ranked access options, with every server difference reported, not hidden.

> **Status:** under construction, not published. Versions `0.x.x` may break; the API freezes at `1.0.0`. Design: [docs/ARCHITECTURE-draft.md](docs/ARCHITECTURE-draft.md).

## A first look

```ts
import {catalogs, connect, search} from "ogc-records-finder";

const connection = await connect(url);                        // a landing page, or any URL below it
const {catalogs: list} = await catalogs(connection);          // the collections whose items are records
const page = await search(connection, list[0]!, {q: "water", limit: 10}).first();
show(page.numberMatched, page.records.map((r) => r.title), page.curl);
```

See [concepts](docs/concepts.md) and [searching](docs/searching.md).
