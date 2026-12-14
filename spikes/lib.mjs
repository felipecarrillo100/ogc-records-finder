// Shared helpers for our spikes. Plain Node, no dependencies.
// Every request is recorded to spikes/recordings/<server>/<name>.json
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
// SPIKE_OUT lets a run write elsewhere (the local test bed writes to recordings-local).
export const RECORDINGS = process.env.SPIKE_OUT ? join(here, process.env.SPIKE_OUT) : join(here, "recordings");

// Servers come from the official implementations list of opengeospatial/ogcapi-records,
// plus the WIS2 Global Discovery Catalogue. Our own choice, independent of any client's list.
const PUBLIC = {
  pygeoapi: "https://demo.pygeoapi.io/master",
  pycsw: "https://demo.pycsw.org/gisdata",
  cubewerx: "https://test.cubewerx.com/cubewerx/cubeserv/default/ogcapi/catalogues",
  geoportal: "https://gpt.geocloud.com/geoportal2/ogcrecords",
  geonetwork5: "https://geocat-live-next-mvp.geocat.live/catalogue/ogcapi-records",
  archub: "https://hub.arcgis.com/api/search/v1",
  wis2gdc: "https://wis2-gdc.weather.gc.ca",
};

// The local test bed (testbed/): run `npm run testbed:up` first. With SPIKE_LOCAL=1 the spikes target only the local servers,
// and SPIKE_OUT=recordings-local keeps their recordings apart from the public ones.
const LOCAL = {
  // Through the proxy's `open` behaviour: the servers are configured with a placeholder base URL that the proxy swaps, so links work.
  "pygeoapi-local": "http://localhost:8080/open/pygeoapi",
  "pycsw-local": "http://localhost:8080/open/pycsw",
};
export const SERVERS = process.env.SPIKE_LOCAL ? LOCAL : PUBLIC;

const KEEP_HEADERS = [
  "content-type", "content-length", "link", "access-control-allow-origin", "access-control-expose-headers",
  "access-control-allow-headers", "cache-control", "etag", "last-modified", "vary", "server", "location",
  "x-total-count", "retry-after", "content-language",
];

const MAX_BODY = 600_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET (or POST) and record. Never throws: failures are recorded too. */
export async function req(server, name, url, { accept = "application/json", method = "GET", body, headers = {}, timeoutMs = 30000 } = {}) {
  const t0 = performance.now();
  const rec = { server, name, url, method, requestHeaders: { accept, ...headers }, at: new Date().toISOString() };
  try {
    const res = await fetch(url, {
      method,
      redirect: "follow",
      headers: { accept, ...headers },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    rec.status = res.status;
    rec.finalUrl = res.url;
    rec.redirected = res.redirected;
    rec.headers = {};
    for (const h of KEEP_HEADERS) if (res.headers.has(h)) rec.headers[h] = res.headers.get(h);
    rec.bytes = text.length;
    rec.truncated = text.length > MAX_BODY;
    rec.body = text.length > MAX_BODY ? text.slice(0, MAX_BODY) : text;
    try { rec.json = JSON.parse(text); } catch { rec.json = undefined; }
  } catch (e) {
    rec.status = 0;
    rec.error = `${e.name}: ${e.message}`;
  }
  rec.ms = Math.round(performance.now() - t0);
  const dir = join(RECORDINGS, server);
  await mkdir(dir, { recursive: true });
  const { json, ...toSave } = rec;
  await writeFile(join(dir, `${name}.json`), JSON.stringify(toSave, null, 2));
  await sleep(250); // be polite to public servers
  return rec;
}

export const link = (doc, rel) => (doc?.links ?? []).filter((l) => l.rel === rel);
// Choose among links that share a rel: by media type, in the caller's order of preference.
export const pick = (doc, rels_, types = ["application/geo+json", "application/json", "application/schema+json"]) => {
  const all = (Array.isArray(rels_) ? rels_ : [rels_]).flatMap((r) => link(doc, r));
  for (const t of types) { const m = all.find((l) => (l.type ?? "").split(";")[0].trim() === t); if (m) return m; }
  return all.find((l) => !l.type) ?? undefined; // untyped link: usable, but a guess
};
export const rels = (doc) => [...new Set((doc?.links ?? []).map((l) => l.rel ?? "(none)"))];
