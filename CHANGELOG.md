# Changelog

All notable changes to `ogc-records-finder` are written here. Versions `0.x.x` are flexible and may break without notice; the API is frozen from `1.0.0`.

## Unreleased

- Repository, tooling and test bed (Phase 0).
- Transport (Phase 1): `createTransport` with an injected `fetch`, `AbortSignal`, timeouts, `proxify`, and credentials sent only to the connection's origin and an allow-list.
- `RecordsError` (one error type, plain data with `toJSON` and `fromJSON`), its stable codes, `isCancelled`, and `note`. Error bodies are read in the six shapes the field uses; HTML and XML are never shown, only a bounded excerpt.
- `ogc-records-finder/testing`: `replayFetch`, `recordFetch`, `trimBody` and the `Fixture` format, for offline tests of a client.
