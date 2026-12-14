# Spike S11: `ogc-cql2` size and runtime check

**Date:** 2026-12-13. **Package:** `ogc-cql2` 1.7.2 (MIT, no dependencies, `sideEffects: false`, ESM, `engines.node >=22`).

## Bundle sizes (each whole subpath, minified, browser, esbuild, gzip -9)

| Subpath | Raw | Gzipped |
|---|---|---|
| `ogc-cql2/text` | 32.2 KB | 9.9 KB |
| `ogc-cql2/validate` | 28.1 KB | 8.4 KB |
| `ogc-cql2/parse` | 42.2 KB | 12.6 KB |
| `ogc-cql2/evaluate` | 54.5 KB | 18.5 KB |
| `ogc-cql2/sql` | 183.1 KB | 63.4 KB |

MapEvolution measured 10.8 / 9.0 / 13.7 / 20.1 / 66.2 KB gzipped on the same version, with a different bundler: the same picture. We need `/text` and perhaps `/validate`: about 10 to 18 KB gzipped, with `/sql` never imported.

## Serialiser output (measured)

- `toText({op:"s_intersects", args:[{property:"geometry"}, {bbox:[1,2,3,4]}]})` gives `S_INTERSECTS(geometry, BBOX(1, 2, 3, 4))`.
- A nested `and`/`=`/`like` tree gives `(type = 'dataset') AND (title LIKE '%water%')`.

The `BBOX(...)` form is what WIS2 rejects (it accepts `S_INTERSECTS` with a polygon). It is a tolerance entry for Phase 4, not a reason to avoid the dependency.

## Node 20

`engines.node` says `>=22`. Only Node 24 was available on this machine, so Node 20 was **not** run here. The CI matrix (Node 20 and 22) runs the verify scripts on every PR and will show it. If Node 20 cannot import the package, we either raise our `engines` or keep `ogc-cql2` imports lazy; decide on the evidence.
