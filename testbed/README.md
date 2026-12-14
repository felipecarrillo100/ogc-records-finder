# Local test bed

Real Records servers we run ourselves, for behaviour no public demo offers: authentication, rate limits, CORS preflight policies, slow and broken responses, and a seed catalog we control. The proxy sits in front, so one set of ports covers every behaviour.

```
npm run testbed:seed     # regenerate the seed records (committed, so this is only needed after editing data/seed.mjs)
npm run testbed:up       # docker compose up -d
npm run testbed:down
```

| Address | What |
|---|---|
| `http://localhost:8080/<behaviour>/<server>/` | through the proxy; `<server>` is `pygeoapi` or `pycsw` |
| `http://localhost:5001/`, `http://localhost:8001/` | the servers directly |
| `http://localhost:8080/status` | what the proxy knows |

Behaviours (`proxy/server.mjs`): `open`, `basic` (`test:secret`), `bearer` (`test-token`), `cors-strict`, `ratelimit`, `slow`, `truncated`, `html-error`, `problem`. The credentials are fixtures for a local container, not secrets.

The proxy runs on its own (`PORT=8080 node testbed/proxy/server.mjs`, with `UPSTREAMS` and `PLACEHOLDERS`), which is how its behaviours are tested without Docker.

**Status:** verified on 2026-12-13 with Docker 29.6.1 on Apple silicon. The images are pinned by digest in `docker-compose.yml`: pygeoapi (built 2026-12-12, TinyDB 3.15.2) and pycsw (3.0 development, built 2026-12-12, SQLAlchemy 1.4.54; amd64 only, so it runs emulated on Apple silicon and starts in about 10 seconds). Findings: `docs/research/s6-local-servers.md`.

Things the first start taught us, kept here so nobody rediscovers them:
- pygeoapi opens its TinyDB file for **writing**, so it gets a copy in a volume (`pygeoapi-data`), never the committed seed file.
- pygeoapi's `q` searches the property `_metadata-anytext` (its own loader adds it); the seed adds it, or `q` finds nothing.
- The pycsw tools live in `/venv/bin/`, and its SQLite volume must be writable by the image's own user (the loader runs as root and opens the permissions).
- Both servers are configured with a placeholder base URL (`http://pygeoapi.upstream`, `http://pycsw.upstream`); **always reach them through the proxy**, whose `open` behaviour swaps the placeholder for the real address. Directly (ports 5001 and 8001) their links point at the placeholder.
- pycsw's `datetime` filter finds nothing on the seed: the seed is Dublin Core, which has no temporal extent. Loading ISO 19139 records would be needed to test it.
