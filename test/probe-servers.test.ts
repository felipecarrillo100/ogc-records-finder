import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it} from "vitest";
import {catalogs, connect, probe} from "../src/index.js";
import {replayFetch, type Fixture} from "../src/testing/index.js";
import {FIXTURES} from "./helpers.js";

const dir = join(FIXTURES, "probes");
const fixtures = readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Fixture & {scenario: {catalog: string; verdicts: Record<string, string>}});

describe.each(fixtures.map((f) => [f.server, f] as const))("probes replayed on %s", (_name, fx) => {
    it("give the verdicts that were recorded", async () => {
        const fetch = replayFetch(fx);
        const conn = await connect(fx.source, {fetch});
        const cat = (await catalogs(conn)).catalogs.find((c) => c.id === fx.scenario.catalog)!;
        const caps = await probe(conn, cat);
        // limit-cap is judged on the size of the answer to limit=1000, and the recordings are trimmed (100 records at most), so it is the one verdict a replay cannot reproduce.
        const {"limit-cap": _live, ...recorded} = fx.scenario.verdicts;
        const replayed = Object.fromEntries(caps.filter((c) => c.name !== "limit-cap").map((c) => [c.name, c.verified]));
        expect(replayed).toEqual(recorded);
        expect(caps.every((c) => (c.evidence ?? "").length > 0)).toBe(true);
        expect(fetch.calls.every((c) => c.method === "GET")).toBe(true);
    });
});

describe("what the probes found, server by server (our recordings of 2026-12-13)", () => {
    const verdict = (server: string, cap: string) => fixtures.find((f) => f.server === server)!.scenario.verdicts[cap];
    it("agrees with the earlier spikes", () => {
        expect(verdict("pygeoapi", "ids")).toBe("ignored");          // FINDINGS: ids is ignored by pygeoapi
        expect(verdict("local-pygeoapi", "ids")).toBe("ignored");
        expect(verdict("local-pycsw", "ids")).toBe("worked");
        expect(verdict("archub", "ids")).toBe("refused");            // 400: not a queryable
        expect(verdict("wis2gdc", "ids")).toBe("failed");
        expect(verdict("local-pycsw", "datetime")).toBe("untested"); // the seed has no temporal extent
        for (const s of fixtures) expect(["worked", "ignored", "refused", "failed", "untested"]).toContain(s.scenario.verdicts.q);
    });
    it("every server was probed with plain GET requests only", () => {
        for (const f of fixtures) expect(f.entries.every((e) => e.method === "GET")).toBe(true);
    });
});
