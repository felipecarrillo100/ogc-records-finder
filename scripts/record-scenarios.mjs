// Records one scenario per server with the library itself: connect, catalogs, three pages of five records, one record, a count.
// The fixtures are what the Records core tests replay (test/scenario.test.ts). Public servers: plain GETs only.
//
//   npm run build && node scripts/record-scenarios.mjs [server ...]        (local servers need `npm run testbed:up`)
import {mkdirSync, writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {catalogs, connect, count, getRecord, search} from "../lib/index.js";
import {recordFetch} from "../lib/testing/index.js";

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures", "scenarios");
mkdirSync(out, {recursive: true});
export const SERVERS = {
    pygeoapi: {url: "https://demo.pygeoapi.io/master/"},
    pycsw: {url: "https://demo.pycsw.org/gisdata/"},
    cubewerx: {url: "https://test.cubewerx.com/cubewerx/cubeserv/default/ogcapi/catalogues/"},
    geonetwork5: {url: "https://geocat-live-next-mvp.geocat.live/catalogue/ogcapi-records/"},
    archub: {url: "https://hub.arcgis.com/api/search/v1/"},
    wis2gdc: {url: "https://wis2-gdc.weather.gc.ca/"},
    "local-pygeoapi": {url: "http://localhost:8080/open/pygeoapi/"},
    "local-pycsw": {url: "http://localhost:8080/open/pycsw/"},
};
const wanted = process.argv.slice(2);
for (const [name, {url}] of Object.entries(SERVERS)) {
    if (wanted.length && !wanted.includes(name)) continue;
    const fetch = recordFetch({server: name, source: url, recordedAt: "2026-12-13", maxFeatures: 5, maxString: 600});
    const summary = {};
    try {
        const conn = await connect(url, {fetch});
        const list = await catalogs(conn);
        const catalog = list.catalogs.find((c) => c.searchable) ?? list.catalogs[0];
        if (!catalog) throw new Error("no catalog");
        const pages = [];
        for await (const p of search(conn, catalog, {limit: 5}, {maxPages: 3})) pages.push(p);
        const rec = pages[0]?.records[0];
        if (rec?.id) await getRecord(conn, catalog, rec.id);
        const n = await count(conn, catalog, {});
        Object.assign(summary, {kind: conn.kind, catalog: catalog.id, pages: pages.length, records: pages.reduce((a, p) => a + p.records.length, 0), count: n.value, quality: n.quality});
        const fx = fetch.fixture();
        fx.scenario = {catalog: catalog.id, limit: 5, maxPages: 3, recordId: rec?.id ?? null, ...summary};
        writeFileSync(join(out, `${name}.json`), JSON.stringify(fx, null, 1));
        console.log("ok  ", name, JSON.stringify(summary), fx.entries.length, "calls");
    } catch (e) {
        console.log("FAIL", name, e.code ?? e.message, e.status ?? "");
    }
}
