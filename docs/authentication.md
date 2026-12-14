# Authentication

The library sends no credentials by itself. You give them to `connect` (and to any call that takes the same transport options), and it
decides where they may go.

```ts
import {connect} from "ogc-records-finder";

const connection = await connect(url, {
    requestHeaders: {Authorization: `Bearer ${token}`},
    credentialsOrigins: ["https://auth.example.org"],     // other origins that may receive them
    timeoutMs: 20_000,
});
show(connection.landingUrl);
```

| Option | Meaning |
|---|---|
| `requestHeaders` | Headers added to every request, such as `Authorization`. Sent **only** to the connection's own origin and to `credentialsOrigins`. |
| `credentials` | The `fetch` credentials mode (`"include"` sends cookies). Same origin rule. |
| `credentialsOrigins` | Origins besides the connection's own that may receive the headers and credentials. |
| `proxify` | Rewrites every URL just before it is requested, for a CORS proxy. It runs after the origin rule is decided, so a proxy does not change who gets credentials. |
| `fetch` | The `fetch` to use. Give your own to add retry, logging or a service worker. The library reads no global at import time. |
| `signal`, `timeoutMs` | Cancellation and a timeout (default 30 s, `0` for none). A cancelled request is a normal outcome: test it with `isCancelled(error)`. |

## What the library does with a refusal

| Status | Error `code` | Useful `params` |
|---|---|---|
| 401 | `http.unauthorized` | `scheme` (the first word of `WWW-Authenticate`: `Basic`, `Bearer`...) |
| 403 | `http.forbidden` | the server's own `serverMessage` |
| 429 | `http.rate-limited` | `retryAfterSeconds` when the server sent `Retry-After` |

The library **does not retry** and does not refresh tokens: it tells you what happened and your application decides. A `401`, `403` or `429`
is also never read as a verdict about a capability (`probe` throws it).

## From a browser

- A `next` link on another origin is followed **without** the headers and credentials, and a note (`page.next-foreign-origin`) says so.
- A CORS preflight that does not allow `Authorization` reaches a browser as `network.failed`, not as a status; the library cannot tell it from any
  other network failure. Recognise it by this: the same request without the header works. One of the servers we recorded (pycsw's demo) refuses
  `Authorization` in its preflight, so a bearer token cannot be sent to it from a page.
- Basic and Bearer behave the same way through the library: it only adds the header you give it.

## Not covered

Interactive sign-in (OIDC, OAuth redirects), token refresh and session cookies are the application's job. A vendor that needs more than a header
belongs in a **profile** (`ogc-records-finder/profiles`), chosen by the application.
