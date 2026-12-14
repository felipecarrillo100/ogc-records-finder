import {describe, expect, it} from "vitest";
import {createTransport} from "../src/index.js";
import {matchKey, recordFetch, replayFetch, trimBody, type Fixture} from "../src/testing/index.js";
import {jsonEntry, synthetic} from "./helpers.js";

describe("replay", () => {
    it("answers by method and URL, with the query in any order", async () => {
        const f = replayFetch(synthetic("s", [jsonEntry("https://x.example/items?limit=5&bbox=1,2,3,4", {n: 1})]));
        const r = await f("https://x.example/items?bbox=1,2,3,4&limit=5");
        expect(await r.json()).toEqual({n: 1});
    });
    it("is deterministic: the same request, the same answer, and several recorded answers come in order", async () => {
        const f = replayFetch(synthetic("s", [jsonEntry("https://x.example/a", {n: 1}), jsonEntry("https://x.example/a", {n: 2})]));
        const got = [];
        for (let i = 0; i < 3; i++) got.push(await (await f("https://x.example/a")).json());
        expect(got).toEqual([{n: 1}, {n: 2}, {n: 2}]);
    });
    it("a miss names the closest recorded URLs, or answers 404 when asked", async () => {
        const fx = synthetic("s", [jsonEntry("https://x.example/items?limit=5", {})]);
        await expect(replayFetch(fx)("https://x.example/items?limit=6")).rejects.toThrow(/Recorded with the same path[\s\S]*limit=5/);
        expect((await replayFetch(fx, {onMiss: "404"})("https://x.example/nope")).status).toBe(404);
    });
    it("remembers its calls, and a recorded network failure fails like a browser", async () => {
        const f = replayFetch(synthetic("s", [{method: "GET", url: "https://x.example/down", status: 0, headers: {}, body: ""}]));
        await expect(f("https://x.example/down", {headers: {Accept: "x"}})).rejects.toThrow("Failed to fetch");
        expect(f.calls).toEqual([{method: "GET", url: "https://x.example/down", headers: {accept: "x"}}]);
    });
    it("HEAD gets no body", async () => {
        const f = replayFetch(synthetic("s", [{method: "HEAD", url: "https://x.example/a", status: 200, headers: {"content-type": "application/json"}, body: "ignored"}]));
        expect(await (await f("https://x.example/a", {method: "HEAD"})).text()).toBe("");
    });
    it("matchKey lower-cases the host and sorts the query, nothing more", () => {
        expect(matchKey("get", "https://X.Example/Items?b=2&a=1")).toBe("GET https://x.example/Items?a=1&b=2");
    });
});

describe("recording", () => {
    it("records what a real fetch answered, trimmed and with only the kept headers, and passes the real answer on", async () => {
        const features = Array.from({length: 30}, (_, i) => ({id: i, title: "t".repeat(1000)}));
        const real = (async () => new Response(JSON.stringify({numberMatched: 30, numberReturned: 30, features}),
            {status: 200, headers: {"content-type": "application/json", "set-cookie": "a=b", date: "today", link: "<x>; rel=next"}})) as typeof fetch;
        const rec = recordFetch({server: "demo", source: "https://demo.example", fetch: real, maxFeatures: 5, maxString: 50});
        const r = await rec("https://demo.example/items");
        expect((await r.json() as {features: unknown[]}).features).toHaveLength(30);          // the caller sees everything
        const fx = rec.fixture();
        const e = fx.entries[0]!;
        expect(Object.keys(e.headers).sort()).toEqual(["content-type", "link"]);               // no cookie, no date
        const body = JSON.parse(e.body) as {numberMatched: number; numberReturned: number; features: {title: string}[]};
        expect(body.features).toHaveLength(5);
        expect(body.features[0]!.title).toHaveLength(50);
        expect(body.numberMatched).toBe(30);                                                   // the server's numbers are never touched
        expect(e.trimmed?.features).toEqual({from: 30, to: 5});
        expect(fx.recordedAt).toBeUndefined();                                                  // reproducible: no clock unless given
    });
    it("a recording replays to the same answers", async () => {
        const real = (async (u: RequestInfo | URL) => new Response(JSON.stringify({u: String(u)}), {status: 200, headers: {"content-type": "application/json"}})) as typeof fetch;
        const rec = recordFetch({server: "demo", source: "x", fetch: real});
        const t = createTransport("https://demo.example", {fetch: rec});
        const live = await t.json("https://demo.example/a?x=1");
        const fixture: Fixture = JSON.parse(JSON.stringify(rec.fixture())) as Fixture;
        const replayed = await createTransport("https://demo.example", {fetch: replayFetch(fixture)}).json("https://demo.example/a?x=1");
        expect(replayed.data).toEqual(live.data);
    });
    it("records a network failure, and does not record a cancellation", async () => {
        const down = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
        const rec = recordFetch({server: "d", source: "x", fetch: down});
        await expect(rec("https://demo.example/a")).rejects.toThrow();
        expect(rec.fixture().entries[0]).toMatchObject({status: 0});
        const aborted = (async () => { throw new DOMException("a", "AbortError"); }) as typeof fetch;
        const rec2 = recordFetch({server: "d", source: "x", fetch: aborted});
        await expect(rec2("https://demo.example/a")).rejects.toThrow();
        expect(rec2.fixture().entries).toHaveLength(0);
    });
    it("trimBody leaves non-JSON alone and says nothing when nothing was cut", () => {
        expect(trimBody("<html>")).toEqual({body: "<html>"});
        expect(trimBody('{"features":[1,2]}')).toEqual({body: '{"features":[1,2]}'});
    });
});
