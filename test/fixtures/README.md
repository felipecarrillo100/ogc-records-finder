# Fixtures

`servers/<server>.json`: recorded responses of the six public servers of our spikes (2026-12-13), in the format of `ogc-records-finder/testing` (`Fixture`). They are trimmed: at most 8 features per page, strings cut at 300 characters, only the headers in `KEPT_HEADERS`. A trimmed entry says so in its `trimmed` field; the server's own numbers (`numberMatched`, `numberReturned`) are never touched.

These are **real** answers (none is synthetic) chosen for the transport and error tests: discovery documents, one record, a few pages and one example of each kind of refusal. Scenario fixtures for the Records core (Phase 2) are recorded by the library itself, because replay matches the exact URLs a client sends.

Regenerate from the raw recordings:

```
mkdir -p /tmp/rec && tar -xzf spikes/recordings-2026-12-13.tgz -C /tmp/rec
npm run build && node scripts/fixtures-from-spikes.mjs /tmp/rec/recordings
```

Local test-bed fixtures (pygeoapi and pycsw in `testbed/`) are added when the containers have been run.
