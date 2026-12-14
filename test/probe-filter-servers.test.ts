import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it} from "vitest";
import {PROBED_FILTER, catalogs, connect, probe} from "../src/index.js";
import {replayFetch, type Fixture} from "../src/testing/index.js";
import {FIXTURES} from "./helpers.js";

const dir = join(FIXTURES, "probes-filter");
type Probed = Fixture & {scenario: {catalog: string; verdicts: Record<string, string>}};
const fixtures = readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Probed);
const verdict = (server: string, cap: string) => fixtures.find((f) => f.server === server)!.scenario.verdicts[cap];

describe.each(fixtures.map((f) => [f.server, f] as const))("filter probes replayed on %s", (_name, fx) => {
    it("give the verdicts that were recorded, with plain GET requests only", async () => {
        const fetch = replayFetch(fx);
        const conn = await connect(fx.source, {fetch});
        const cat = (await catalogs(conn)).catalogs.find((c) => c.id === fx.scenario.catalog)!;
        const caps = await probe(conn, cat, PROBED_FILTER);
        expect(Object.fromEntries(caps.map((c) => [c.name, c.verified]))).toEqual(fx.scenario.verdicts);
        expect(caps.every((c) => (c.evidence ?? "").length > 0)).toBe(true);
        expect(fetch.calls.every((c) => c.method === "GET")).toBe(true);
    });
});

describe("what the filter probes found (our recordings of 2026-12-13)", () => {
    it("agrees with spike S8 on the local servers", () => {
        for (const s of ["pycsw", "local-pycsw"]) {
            expect(verdict(s, "filter-text")).toBe("worked");
            expect(verdict(s, "cql-like")).toBe("worked");
            expect(verdict(s, "cql-in")).toBe("worked");
            expect(verdict(s, "cql-casei")).toBe("refused");       // 400 CQL evaluator error: 'CASEI'
            expect(verdict(s, "cql-spatial")).toBe("refused");     // both spatial forms give 400
        }
        expect(verdict("local-pygeoapi", "filter-text")).toBe("ignored");     // a valid filter, applied to nothing, answered 200
    });
    it("finds the server that reads a polygon and says nothing of what it does with a property it cannot find", () => {
        expect(verdict("wis2gdc", "cql-spatial")).toBe("worked");             // the polygon form: the rewrite of a box literal exists for it
        expect(verdict("wis2gdc", "filter-text")).toBe("untested");           // nothing matched a value a record has
    });
    it("a probe never sets a verdict from a property it could not match", () => {
        for (const f of fixtures) for (const [cap, v] of Object.entries(f.scenario.verdicts)) if (v === "failed" && cap === "filter-text") expect(f.server).toBeUndefined();
    });
});
