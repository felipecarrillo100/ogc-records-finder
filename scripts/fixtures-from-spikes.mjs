// Turns the raw recordings of our spikes (spikes/recordings-2026-12-13.tgz) into small replay fixtures:
// test/fixtures/servers/<server>.json, in the format of `ogc-records-finder/testing`.
//
//   mkdir -p /tmp/rec && tar -xzf spikes/recordings-2026-12-13.tgz -C /tmp/rec
//   npm run build && node scripts/fixtures-from-spikes.mjs /tmp/rec/recordings
//
// Only the discovery documents, one record, a few pages, and one example of each kind of refusal are kept: what the
// transport and error tests need. Scenario fixtures for the Records core are re-recorded by the library itself in Phase 2,
// because replay matches the exact URLs a client sends.
import {mkdirSync, readFileSync, readdirSync, writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {keptHeaders, trimBody} from "../lib/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const src = process.argv[2];
if (!src) { console.error("usage: node scripts/fixtures-from-spikes.mjs <recordings dir>"); process.exit(1); }
const out = join(here, "..", "test", "fixtures", "servers");
mkdirSync(out, {recursive: true});

const KEEP = new Set(["landing-accept", "conformance", "collections", "catalog", "items-geojson", "queryables", "sortables", "facets", "record",
    "p-base", "p-limit-1", "p-limit-0", "p-limit--1", "p-bbox-invalid", "p-dt-invalid", "p-single-x", "p-unknown", "p-sort-bad", "p-filter-bad",
    "p-beyond", "p-acc-html", "d-rec-404", "r-page-0", "r-page-1", "r-page-2", "r-page-3"]);
const SOURCES = {
    pygeoapi: "https://demo.pygeoapi.io/master", pycsw: "https://demo.pycsw.org/gisdata",
    cubewerx: "https://test.cubewerx.com/cubewerx/cubeserv/default/ogcapi/catalogues",
    geonetwork5: "https://geocat-live-next-mvp.geocat.live/catalogue/ogcapi-records",
    archub: "https://hub.arcgis.com/api/search/v1", wis2gdc: "https://wis2-gdc.weather.gc.ca",
};

for (const server of Object.keys(SOURCES)) {
    const entries = [];
    for (const f of readdirSync(join(src, server)).sort()) {
        const name = f.replace(/\.json$/, "");
        if (!KEEP.has(name)) continue;
        const r = JSON.parse(readFileSync(join(src, server, f), "utf8"));
        if (!r.status || r.body === undefined) continue;
        let {body, trimmed} = trimBody(r.body, {maxFeatures: 8, maxString: 300});
        let comment = `spike ${name}`;
        if (body.length > 20_000 && !trimmed) { body = body.slice(0, 2000); comment += " (body cut to 2000 characters)"; trimmed = {strings: 1}; }
        entries.push({method: r.method ?? "GET", url: r.url, status: r.status, headers: keptHeaders(r.headers ?? {}), body, ...(trimmed ? {trimmed} : {}), comment});
    }
    const fixture = {server, source: SOURCES[server], recordedAt: "2026-12-13", entries};
    const text = JSON.stringify(fixture, null, 1);
    writeFileSync(join(out, `${server}.json`), text + "\n");
    console.log(server.padEnd(12), String(entries.length).padStart(3), "entries", String(Math.round(text.length / 1024)).padStart(5), "KB");
}
