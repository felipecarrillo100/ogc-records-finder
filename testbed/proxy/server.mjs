// A small reverse proxy in front of the local Records servers. It adds what public demo servers do not offer, so the
// library can be tested against it: authentication, CORS preflight policies, rate limiting, slow and broken responses.
// Plain Node, no dependencies. Each behaviour is selected by the path prefix: /<behaviour>/<server>/... 
//
//   /open/<server>/...        passes through unchanged (CORS open, like the public servers)
//   /basic/<server>/...       needs `Authorization: Basic dGVzdDpzZWNyZXQ=` (test:secret); otherwise 401 + WWW-Authenticate
//   /bearer/<server>/...      needs `Authorization: Bearer test-token`; 401 for missing, 403 for a wrong token
//   /cors-strict/<server>/... preflight does NOT allow the Authorization header (like pycsw's public demo)
//   /ratelimit/<server>/...   every 4th request in a window answers 429 with `Retry-After: 1`
//   /slow/<server>/...        waits 1.5 s before answering
//   /truncated/<server>/...   cuts the body in half (a broken connection)
//   /html-error/<server>/...  answers every request with 500 and an HTML page (the field's worst error body)
//   /problem/<server>/...     answers every request with 500 and `application/problem+json` (RFC 9457)
//   /status                   what the proxy knows: servers, behaviours, counters (for the tests)
//
// The credentials above are test fixtures for a local container, not secrets.
import {createServer, request as httpRequest} from "node:http";

const PORT = Number(process.env.PORT ?? 8080);
const UPSTREAMS = JSON.parse(process.env.UPSTREAMS ?? '{"pygeoapi":"http://127.0.0.1:5000","pycsw":"http://127.0.0.1:8000"}');
const BEHAVIOURS = ["open", "basic", "bearer", "cors-strict", "ratelimit", "slow", "truncated", "html-error", "problem"];
// The upstream servers are configured with a placeholder base URL (see pygeoapi/ and pycsw/). The proxy swaps it for the
// address the client used, in bodies and Link headers, so `next` and every other link keep the client inside the proxy.
const PLACEHOLDERS = JSON.parse(process.env.PLACEHOLDERS ?? '{"pygeoapi":"http://pygeoapi.upstream","pycsw":"http://pycsw.upstream"}');
const BASIC = "Basic " + Buffer.from("test:secret").toString("base64");
const BEARER = "Bearer test-token";
const counters = {};

const send = (res, status, headers, body) => { res.writeHead(status, headers); res.end(body); };
const cors = (strict) => ({
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, HEAD, POST, OPTIONS",
    "access-control-allow-headers": strict ? "content-type, accept" : "content-type, accept, authorization",
    "access-control-expose-headers": "link, retry-after, www-authenticate, content-type",
});

createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://proxy");
    const [, behaviour, server, ...rest] = url.pathname.split("/");
    if (url.pathname === "/status") {
        return send(res, 200, {"content-type": "application/json", ...cors(false)}, JSON.stringify({upstreams: UPSTREAMS, behaviours: BEHAVIOURS, counters}));
    }
    if (!BEHAVIOURS.includes(behaviour) || !UPSTREAMS[server]) {
        return send(res, 404, {"content-type": "application/json", ...cors(false)}, JSON.stringify({code: "NotFound", description: `Use /<behaviour>/<server>/...; behaviours: ${BEHAVIOURS.join(", ")}; servers: ${Object.keys(UPSTREAMS).join(", ")}`}));
    }
    const strict = behaviour === "cors-strict";
    const key = `${behaviour}/${server}`;
    counters[key] = (counters[key] ?? 0) + 1;
    if (req.method === "OPTIONS") return send(res, 204, {...cors(strict), "access-control-max-age": "60"}, "");
    const base = cors(strict);

    if (behaviour === "basic" && req.headers.authorization !== BASIC) {
        return send(res, 401, {...base, "content-type": "application/json", "www-authenticate": 'Basic realm="records-testbed"'}, JSON.stringify({code: "Unauthorized", description: "Authentication is required."}));
    }
    if (behaviour === "bearer") {
        if (!req.headers.authorization) return send(res, 401, {...base, "content-type": "application/json", "www-authenticate": "Bearer"}, JSON.stringify({code: "Unauthorized", description: "A bearer token is required."}));
        if (req.headers.authorization !== BEARER) return send(res, 403, {...base, "content-type": "application/json"}, JSON.stringify({code: "Forbidden", description: "This token may not read this resource."}));
    }
    if (behaviour === "ratelimit" && counters[key] % 4 === 0) {
        return send(res, 429, {...base, "content-type": "application/json", "retry-after": "1"}, JSON.stringify({code: "TooManyRequests", description: "Slow down."}));
    }
    if (behaviour === "html-error") return send(res, 500, {...base, "content-type": "text/html"}, "<html><body><h1>Internal Server Error</h1><p>The server had a problem. Contact the administrator.</p></body></html>");
    if (behaviour === "problem") return send(res, 500, {...base, "content-type": "application/problem+json"}, JSON.stringify({type: "about:blank", title: "Internal Server Error", status: 500, detail: "A problem document, as RFC 9457 defines."}));

    const go = () => {
        const target = new URL(UPSTREAMS[server]);
        const path = "/" + rest.join("/") + url.search;
        const publicBase = `http://${req.headers.host}/${behaviour}/${server}`;
        const swap = (t) => (PLACEHOLDERS[server] ? t.split(PLACEHOLDERS[server]).join(publicBase) : t);
        const up = httpRequest({hostname: target.hostname, port: target.port, path, method: req.method, headers: {...req.headers, host: target.host, "accept-encoding": "identity"}}, (ur) => {
            const chunks = [];
            ur.on("data", (c) => chunks.push(c));
            ur.on("end", () => {
                const headers = {...ur.headers, ...base};
                delete headers["access-control-allow-credentials"];
                let body = Buffer.concat(chunks);
                if (/json|xml|text|html/.test(String(ur.headers["content-type"] ?? ""))) body = Buffer.from(swap(body.toString("utf8")), "utf8");
                if (typeof headers.link === "string") headers.link = swap(headers.link);
                if (typeof headers.location === "string") headers.location = swap(headers.location);
                headers["content-length"] = String(body.length);
                res.writeHead(ur.statusCode ?? 502, headers);
                if (behaviour === "truncated") { res.write(body.subarray(0, Math.floor(body.length / 2)), () => res.destroy()); return; }
                res.end(body);
            });
        });
        up.on("error", (e) => send(res, 502, {...base, "content-type": "application/json"}, JSON.stringify({code: "BadGateway", description: String(e.message)})));
        req.pipe(up);
    };
    if (behaviour === "slow") setTimeout(go, 1500); else go();
}).listen(PORT, () => console.log(`records test bed proxy on :${PORT}, upstreams ${JSON.stringify(UPSTREAMS)}`));
