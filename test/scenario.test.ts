import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it} from "vitest";
import {catalogs, connect, count, getRecord, resume, search} from "../src/index.js";
import {replayFetch, type Fixture} from "../src/testing/index.js";
import {FIXTURES} from "./helpers.js";

const dir = join(FIXTURES, "scenarios");
const fixtures = readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Fixture & {scenario: Record<string, unknown>});

describe.each(fixtures.map((f) => [f.server, f] as const))("scenario on %s", (_name, fx) => {
    it("connect → catalogs → three pages → one record → count, offline", async () => {
        const fetch = replayFetch(fx);
        const conn = await connect(fx.source, {fetch});
        expect(conn.kind).toBe(fx.scenario.kind);
        const list = await catalogs(conn);
        const catalog = list.catalogs.find((c) => c.id === fx.scenario.catalog)!;
        expect(catalog).toBeTruthy();
        const pages = [];
        for await (const p of search(conn, catalog, {limit: 5}, {maxPages: 3})) pages.push(p);
        expect(pages).toHaveLength(fx.scenario.pages as number);
        expect(pages.reduce((a, p) => a + p.records.length, 0)).toBe(fx.scenario.records);
        for (const p of pages) {
            expect(p.curl.startsWith("curl ")).toBe(true);
            expect(p.plan.atServer).toContain("limit");
            expect(p.missing.geometry).toBeGreaterThanOrEqual(0);
            expect(JSON.parse(JSON.stringify(p))).toEqual(p);          // plain data
        }
        if (fx.scenario.recordId) {
            const r = await getRecord(conn, catalog, fx.scenario.recordId as string);
            expect(r.id).toBe(fx.scenario.recordId);
        }
        const n = await count(conn, catalog, {});
        expect(n.value).toBe(fx.scenario.count);
        expect(n.quality).toBe(fx.scenario.quality);
        expect(fetch.calls.every((c) => c.method === "GET")).toBe(true);
    });

    it("a cursor taken after page one resumes at page two", async () => {
        const fetch = replayFetch(fx);
        const conn = await connect(fx.source, {fetch});
        const catalog = (await catalogs(conn)).catalogs.find((c) => c.id === fx.scenario.catalog)!;
        const results = search(conn, catalog, {limit: 5}, {maxPages: 3});
        const first = await results.first();
        expect(first.next).not.toBeNull();
        const cursor = JSON.parse(JSON.stringify(first.next));
        const second = await resume(conn, cursor, {maxPages: 1}).first();
        expect(second.totals.pages).toBe(2);
        expect(second.records[0]?.id).not.toBe(first.records[0]?.id);
    });
});
