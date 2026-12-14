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

**Status (Phase 0):** the proxy is verified against a stand-in upstream. The `docker compose` file and the two server configurations are written from the projects' documentation and **not yet verified**: the first start needs checking, and image tags pinned here once they work.
