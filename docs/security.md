# Security

What the library does, and does not do, with what it reads and sends.

## What it sends

- **Credentials go only to the connection's origin and to the origins you list** (`credentialsOrigins`). A `next` link or a link in a record
  that points elsewhere is requested without them. This is checked on scheme, host and port.
- **Only `GET`** is sent by `connect`, `catalogs`, `search`, `count`, `getRecord`, `probe` and the document readers. The resolver's `validate`
  sends `HEAD` (or a minimal `GET`) with **your** `fetch` and no credentials. The standard's own POST filtering is not sent.
- **Requests carry no hidden identity.** The library sets no `User-Agent`, no cookies and no referrer of its own.
- **No telemetry.** Nothing is sent anywhere except the requests you ask for.

## What it reads

- **A server's JSON is data, never code.** Nothing from a response is evaluated or inserted into a document by the library.
- **HTML and XML bodies are never surfaced.** An error with such a body carries a bounded, tag-free excerpt (300 characters by default) and a
  `bodyKind`. The excerpt is for a developer: do not render it as HTML.
- **The server's message is not trusted.** `params.serverMessage` is the server's own words. Show your own text, chosen from the error `code`.
- **Links are not followed blindly.** The library follows `next` (with the origin rule), one `jsonLink` envelope (once), and the catalog and
  conformance links of the landing page. It never follows a record's own links; the resolver only classifies them.
- **A URL with credentials in it is flagged.** The resolver keeps the `href` as the server wrote it and adds `access.credentials-in-url`; your
  application should not show or store such a URL.

## What it does not do

- It does not check TLS (that is the `fetch` it runs on), does not sandbox what a link leads to, and does not decide whether a service is safe to open.
- `validate` tells you whether a link answers; it is not a safety check.
- Logs, `curl` strings and error `url` fields are built **without** credentials. A `curl` is for a developer to reproduce a request; it will not contain your token.

## Reporting a problem

Open an issue at <https://github.com/felipecarrillo100/ogc-records-finder/issues>. For a vulnerability, say so in the title and leave out details that
would help an attacker until it is acknowledged.
