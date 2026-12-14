import {describe, expect, it} from "vitest";
import {catalogs, connect, count, declaredCapabilities, getRecord, isRecordsError, isUnavailable, probe, search} from "../src/index.js";
import {BASE, fakeServer} from "./fake-server.js";

const open = async (b: Parameters<typeof fakeServer>[0] = {}, options: Parameters<typeof connect>[1] = {}) => {
    const fetch = fakeServer(b);
    const conn = await connect(BASE, {fetch, ...options});
    const cat = (await catalogs(conn)).catalogs[0]!;
    return {conn, cat, fetch};
};
const verdicts = (caps: {name: string; verified: string}[]) => Object.fromEntries(caps.map((c) => [c.name, c.verified]));

describe("declared capabilities", () => {
    it("come from the conformance classes, and are unknown when a server declares nothing", async () => {
        const {conn} = await open();
        expect(conn.capabilities.bbox).toMatchObject({declared: true, verified: "untested"});
        expect(conn.capabilities.sortby).toMatchObject({declared: true});
        expect(conn.capabilities.facets).toMatchObject({declared: "unknown"});
        const none = declaredCapabilities({conformance: {all: [], records: [], features: [], common: [], filter: [], other: {}, stac: []}});
        expect(none.bbox!.declared).toBe("unknown");
        expect(JSON.parse(JSON.stringify(conn.capabilities))).toEqual(conn.capabilities);
    });
});

describe("probe", () => {
    it("says worked for a server that honours everything, with the evidence", async () => {
        const {conn, cat} = await open();
        const out = await probe(conn, cat);
        expect(verdicts(out)).toEqual({bbox: "worked", datetime: "worked", q: "worked", type: "worked", ids: "worked", sortby: "worked", "limit-cap": "untested", numberMatched: "worked"});
        expect(conn.capabilities.q).toMatchObject({verified: "worked", declared: true});
        expect(out.find((c) => c.name === "q")!.evidence).toMatch(/word of a title/);
    });
    it("says ignored when a server answers 200 and applies nothing", async () => {
        const {conn, cat} = await open({honours: ["sortby"]});
        const v = verdicts(await probe(conn, cat));
        expect(v).toMatchObject({bbox: "ignored", datetime: "ignored", q: "ignored", type: "ignored", ids: "ignored", sortby: "worked"});
        expect(isUnavailable(conn.capabilities.bbox)).toBe(true);
        expect(isUnavailable(conn.capabilities.sortby)).toBe(false);
    });
    it("tells refused (4xx) from failed (5xx), and never retries", async () => {
        const {conn, cat, fetch} = await open({refuses: ["bbox"], breaks: ["datetime", "q"]});
        const v = verdicts(await probe(conn, cat, ["bbox", "datetime", "q"]));
        expect(v).toEqual({bbox: "refused", datetime: "failed", q: "failed"});
        expect(conn.capabilities.bbox!.evidence).toMatch(/HTTP 400/);
        const before = fetch.calls.length;
        expect(await probe(conn, cat, ["bbox", "datetime", "q"])).toEqual([]);          // known: not probed again
        expect(fetch.calls.length).toBe(before);
        expect(verdicts(await probe(conn, cat, ["bbox"], {force: true}))).toEqual({bbox: "refused"});
    });
    it("measures a cap on the page size and a missing numberMatched", async () => {
        const {conn, cat} = await open({cap: 5, noMatched: true});
        const v = await probe(conn, cat, ["limit-cap", "numberMatched"]);
        expect(verdicts(v)).toEqual({"limit-cap": "untested", numberMatched: "ignored"});
        const big = await open({cap: 5});
        const w = await probe(big.conn, big.cat, ["limit-cap"]);
        expect(w[0]).toMatchObject({verified: "worked", value: 5});        // asked for 1000 of 12, got 5: a cap
    });
    it("is untested when the catalog has nothing to build a probe from", async () => {
        const {conn, cat} = await open();
        // a catalog of one record without title, time, geometry or type
        const lone = fakeServer();
        const c2 = await connect(BASE, {fetch: (async (u: RequestInfo | URL, i?: RequestInit) => {
            const url = String(u);
            if (url.includes("/items")) return new Response(JSON.stringify({features: [{type: "Feature", id: "x", geometry: null, properties: {}}], numberMatched: 1}), {headers: {"content-type": "application/json"}});
            return lone(u, i);
        }) as typeof fetch});
        const out = await probe(c2, "c", ["bbox", "datetime", "q", "type", "sortby", "ids"]);
        expect(verdicts(out)).toMatchObject({bbox: "untested", datetime: "untested", q: "untested", type: "untested", sortby: "untested"});
        void conn; void cat;
    });
    it("throws on 401, 403 and 429 instead of judging a parameter, and on a cancellation", async () => {
        const {conn, cat} = await open();
        const auth = await connect(BASE, {fetch: (async (u: RequestInfo | URL) => String(u).includes("/items") ? new Response("{}", {status: 401, headers: {"content-type": "application/json"}}) : fakeServer()(u)) as typeof fetch});
        await expect(probe(auth, cat, ["q"])).rejects.toMatchObject({code: "http.unauthorized"});
        const ac = new AbortController(); ac.abort();
        await expect(probe(conn, cat, ["q"], {signal: ac.signal})).rejects.toMatchObject({code: "aborted"});
    });
});

describe("search against what is known", () => {
    it("fails with unavailable by default, naming the capability, what was declared and what was seen", async () => {
        const {conn, cat} = await open({honours: ["sortby"]});
        await probe(conn, cat, ["q"]);
        try { await search(conn, cat, {q: "water"}).first(); throw new Error("accepted"); } catch (e) {
            expect(isRecordsError(e) && e.code).toBe("unavailable");
            expect((e as {params: Record<string, unknown>}).params).toMatchObject({capability: "q", parameter: "q", declared: true, verified: "ignored"});
        }
    });
    it("skips a parameter with a note, and the page is the server's own", async () => {
        const {conn, cat} = await open({honours: ["sortby"]});
        await probe(conn, cat, ["q"]);
        const page = await search(conn, cat, {q: "water", limit: 12}, {onUnavailable: "skip"}).first();
        expect(page.records).toHaveLength(12);
        expect(page.notes.map((n) => n.code)).toContain("request.parameter-skipped");
        expect(page.plan).toEqual({atServer: ["limit"], here: []});
    });
    it("applies it locally, flags it, and keeps the server's totals", async () => {
        const {conn, cat} = await open({honours: ["sortby"]});
        await probe(conn, cat, ["q", "type"]);
        const page = await search(conn, cat, {q: "water,forest", type: "dataset", limit: 12}, {onUnavailable: "local"}).first();
        expect(page.records.map((r) => r.id)).toEqual(["r00", "r01"].filter((id) => id === "r00"));
        expect(page.plan.here.sort()).toEqual(["q", "type"]);
        expect(page.numberMatched).toBe(12);
        expect(page.notes.find((n) => n.code === "page.filtered-locally")).toMatchObject({params: {before: 12, after: 1}});
    });
    it("applies bbox, datetime, ids and a sort locally", async () => {
        const {conn, cat} = await open({honours: []});
        await probe(conn, cat, ["bbox", "datetime", "ids", "sortby"]);
        const p = await search(conn, cat, {bbox: [-15, 30, 5, 50], datetime: {start: "2000-01-01", end: "2003-12-31"}, ids: ["r00", "r01", "r02", "r09"], sortby: {property: "title", direction: "desc"}, limit: 12}, {onUnavailable: "local"}).first();
        expect(p.records.map((r) => r.id)).toEqual(["r00", "r01", "r02"]);
    });
    it("a cursor carries the local filter to the next page", async () => {
        const {conn, cat} = await open({honours: [], cap: 5});
        await probe(conn, cat, ["q"]);
        const first = await search(conn, cat, {q: "survey", limit: 5}, {onUnavailable: "local"}).first();
        expect(first.next!.local).toEqual({q: ["survey"]});
        const second = await (await import("../src/index.js")).resume(conn, JSON.parse(JSON.stringify(first.next))).first();
        expect(second.plan.here).toEqual(["q"]);
    });
    it("verify: probes what the request needs before the first request, and only that", async () => {
        const {conn, cat, fetch} = await open({honours: ["sortby"]});
        const page = await search(conn, cat, {q: "water"}, {verify: true, onUnavailable: "skip"}).first();
        expect(conn.capabilities.q!.verified).toBe("ignored");
        expect(conn.capabilities.bbox!.verified).toBe("untested");
        expect(page.notes.map((n) => n.code)).toContain("request.parameter-skipped");
        expect(fetch.calls.some((c) => c.includes("bbox="))).toBe(false);
    });
    it("a search never probes unasked, and untested is not blocked", async () => {
        const {conn, cat, fetch} = await open({honours: []});
        const page = await search(conn, cat, {q: "water", limit: 12}).first();
        expect(page.records).toHaveLength(12);              // the server ignored it; nobody knew
        expect(fetch.calls.filter((c) => c.includes("q=zzq")).length).toBe(0);
    });
    it("count and getRecord keep working on a server that ignores things", async () => {
        const {conn, cat} = await open({honours: []});
        expect((await count(conn, cat)).value).toBe(12);
        expect((await getRecord(conn, cat, "r00").catch(() => undefined)) ?? null).toBeNull();
    });
});
