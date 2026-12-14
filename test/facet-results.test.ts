import {readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it} from "vitest";
import {catalogs, connect, readFacetResults, search} from "../src/index.js";
import {replayFetch, type Fixture} from "../src/testing/index.js";
import {FIXTURES} from "./helpers.js";

const scenario = (s: string) => JSON.parse(readFileSync(join(FIXTURES, "scenarios", `${s}.json`), "utf8")) as Fixture & {scenario: {catalog: string; limit: number}};
async function firstPage(server: string) {
    const fx = scenario(server);
    const conn = await connect(fx.source, {fetch: replayFetch(fx)});
    const cat = (await catalogs(conn)).catalogs.find((c) => c.id === fx.scenario.catalog)!;
    return search(conn, cat, {limit: fx.scenario.limit}).first();
}

describe("facet results", () => {
    it("GeoNetwork 5 returns them with the page: terms, histograms and filters, with counts", async () => {
        const page = await firstPage("geonetwork5");
        expect(page.facets!.length).toBeGreaterThan(5);
        const format = page.facets!.find((f) => f.id === "format")!;
        expect(format).toMatchObject({type: "term", property: "format", more: false});
        expect(format.buckets[0]).toEqual({value: "ESRI Shapefile", count: 3});
        const hist = page.facets!.find((f) => f.id === "createDate2")!;
        expect(hist.type).toBe("histogram");
        expect(hist.buckets[0]).toMatchObject({value: "1704067200000", min: "2024-01-01T00:00:00Z", max: "2029-01-01T00:00:00Z", count: 7});
        expect(hist.original).toMatchObject({buckets: expect.any(Array)});         // the server's own members (x-highest-bucket) are kept
        const filter = page.facets!.find((f) => f.type === "filter")!;
        expect(filter.property).toBeUndefined();
        expect(JSON.parse(JSON.stringify(page.facets))).toEqual(page.facets);
    });
    it("servers that compute none give none", async () => {
        for (const s of ["pygeoapi", "cubewerx", "wis2gdc", "archub"]) expect((await firstPage(s)).facets, s).toBeUndefined();
    });
    it("a facet that is not well formed is left out, not guessed", () => {
        expect(readFacetResults(null)).toBeUndefined();
        expect(readFacetResults({facets: []})).toBeUndefined();
        expect(readFacetResults({facets: {a: "x", b: {type: "term"}, c: {type: "term", buckets: [{value: "v"}, {count: 2}, {value: null, count: 1}, {value: 5, count: 2}]}}})).toEqual([
            {id: "c", type: "term", buckets: [{value: "5", count: 2}], original: {type: "term", buckets: [{value: "v"}, {count: 2}, {value: null, count: 1}, {value: 5, count: 2}]}},
        ]);
    });
});
