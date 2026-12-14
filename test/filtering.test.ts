import type {Cql2Filter} from "ogc-cql2";
import {describe, expect, it} from "vitest";
import {PROBED_FILTER, bboxAsPolygon, buildSearchUrl, catalogs, connect, facets, filterToText, isRecordsError, operatorsOf, probe, queryables, search, sortables} from "../src/index.js";
import {BASE, fakeServer, type Behaviour} from "./fake-server.js";

const open = async (b: Behaviour = {}, options: Parameters<typeof connect>[1] = {}) => connect(BASE, {fetch: fakeServer(b), ...options});
const title = (v: string): Cql2Filter => ({op: "=", args: [{property: "title"}, v]});

describe("queryables, sortables and facets", () => {
    it("queryables are read as properties with a kind, and keep the document", async () => {
        const c = await open();
        const q = await queryables(c, "c");
        expect(q.available).toBe(true);
        expect(q.url).toBe(BASE + "collections/c/queryables");
        expect(Object.fromEntries(q.properties.map((p) => [p.name, p.kind]))).toEqual({title: "string", type: "string", description: "string", created: "datetime", geometry: "geometry"});
        expect(q.properties.find((p) => p.name === "type")!.enum).toEqual(["dataset", "service"]);
        expect(q.properties.find((p) => p.name === "geometry")!.role).toBe("primary-geometry");
        expect(q.original).toBeDefined();
        expect(JSON.parse(JSON.stringify(q))).toEqual(q);
    });
    it("a catalog object gives its own link and falls back to the sibling path", async () => {
        const c = await open();
        const cat = (await catalogs(c)).catalogs[0]!;
        expect((await queryables(c, cat)).url).toBe(BASE + "collections/c/queryables");
        const linked = {...cat, links: [{rel: "http://www.opengis.net/def/rel/ogc/1.0/queryables", href: BASE + "collections/c/queryables?f=json"}]};
        expect((await queryables(c, linked)).url).toBe(BASE + "collections/c/queryables?f=json");
    });
    it.each([["404", "schema.absent"], ["xml", "schema.not-json"], ["500", "schema.failed"]] as const)("a %s document is a result with a note, not an error", async (how, code) => {
        const c = await open({documents: {queryables: how, sortables: how, facets: how}});
        for (const read of [queryables, sortables, facets]) {
            const r = await read(c, "c");
            expect(r.available).toBe(false);
            expect(r.notes.map((n) => n.code)).toContain(code);
        }
    });
    it("sortables and facets are absent by default, and present when the server has them", async () => {
        expect((await sortables(await open(), "c")).available).toBe(false);
        const c = await open({documents: {sortables: "json", facets: "json"}});
        expect((await sortables(c, "c")).properties.map((p) => p.name)).toEqual(["title", "created"]);
        const f = await facets(c, "c");
        expect(f.available).toBe(true);
        expect(f.facets.map((x) => [x.id, x.type, x.property, x.bucketCount])).toEqual([["type", "term", "type", 10], ["created", "histogram", "created", 5]]);
        expect(f.facets[1]!.original).toMatchObject({"x-extra": 1});
    });
    it("a document that is not a schema says so, and 401 is thrown", async () => {
        const odd = (async (u: RequestInfo | URL) => {
            const url = String(u);
            if (url.endsWith("/queryables")) return new Response(JSON.stringify(["a"]), {headers: {"content-type": "application/json"}});
            if (url.endsWith("/sortables")) return new Response(JSON.stringify({type: "object"}), {headers: {"content-type": "application/json"}});
            if (url.endsWith("/facets")) return new Response(JSON.stringify({code: "Denied"}), {status: 401, headers: {"content-type": "application/json", "www-authenticate": "Bearer"}});
            return fakeServer()(u);
        }) as typeof fetch;
        const c = await connect(BASE, {fetch: odd});
        expect((await queryables(c, "c")).notes.map((n) => n.code)).toEqual(["schema.not-a-schema"]);
        expect((await sortables(c, "c")).notes.map((n) => n.code)).toEqual(["schema.no-properties"]);
        await expect(facets(c, "c")).rejects.toMatchObject({code: "http.unauthorized"});
    });
});

describe("writing a filter", () => {
    it("operatorsOf names the capability each operator needs", () => {
        expect(operatorsOf(title("a"))).toEqual(["filter-text"]);
        const all: Cql2Filter = {op: "and", args: [
            {op: "like", args: [{property: "title"}, "a%"]},
            {op: "in", args: [{property: "type"}, ["a", "b"]]},
            {op: "isNull", args: [{property: "description"}]},
            {op: "s_intersects", args: [{property: "geometry"}, {bbox: [0, 0, 1, 1]}]},
            {op: "t_before", args: [{property: "created"}, {timestamp: "2020-01-01T00:00:00Z"}]},
            {op: "=", args: [{op: "casei", args: [{property: "title"}]}, {op: "casei", args: ["x"]}]},
        ]} as Cql2Filter;
        expect(operatorsOf(all).sort()).toEqual(["cql-casei", "cql-in", "cql-like", "cql-null", "cql-spatial", "cql-temporal", "filter-text"]);
    });
    it("a tree is written as CQL2-text, and what cannot be written is refused before sending", async () => {
        expect((await filterToText(title("it's"))).text).toBe("title = 'it''s'");
        const bad = await filterToText({op: "nonsense", args: []} as unknown as Cql2Filter).catch((e) => e);
        expect(isRecordsError(bad) && bad.code === "request.invalid" && bad.params!.field === "filter").toBe(true);
    });
    it("a filter is checked against the queryables when they are given", async () => {
        const c = await open();
        const q = await queryables(c, "c");
        const props = (q.original as {properties: Record<string, object>}).properties;
        await expect(filterToText({op: "=", args: [{property: "nope"}, "x"]}, {queryables: props})).rejects.toMatchObject({code: "request.invalid", params: {reason: "unknown-property"}});
        await expect(filterToText(title("x"), {queryables: props})).resolves.toMatchObject({text: "title = 'x'"});
    });
    it("a box literal is rewritten as a polygon only when asked, and a box with heights is left alone", async () => {
        const f: Cql2Filter = {op: "s_intersects", args: [{property: "geometry"}, {bbox: [1, 2, 3, 4]}]};
        const plain = await filterToText(f);
        expect(plain.text).toContain("BBOX(1");
        const poly = await filterToText(f, {bboxAsPolygon: true});
        expect(poly.text).toBe("S_INTERSECTS(geometry, POLYGON((1 2, 3 2, 3 4, 1 4, 1 2)))");
        expect(poly.notes.map((n) => n.code)).toEqual(["filter.bbox-as-polygon"]);
        expect(bboxAsPolygon("S_INTERSECTS(geometry, BBOX(1,2,0,3,4,5))").changed).toBe(false);
    });
    it("the request builder sends filter text with its language, and refuses both forms at once", () => {
        const u = buildSearchUrl(BASE + "collections/c/items", {filterText: "title = 'a b'", limit: 5});
        expect(u.params).toEqual([["filter", "title%20%3D%20'a%20b'"], ["filter-lang", "cql2-text"], ["limit", "5"]]);
        const code = (f: () => unknown) => { try { f(); } catch (e) { return isRecordsError(e) ? [e.code, e.params!.field, e.params!.reason] : e; } return "no error"; };
        expect(code(() => buildSearchUrl(BASE, {filterText: "  "}))).toEqual(["request.invalid", "filterText", "empty"]);
        expect(code(() => buildSearchUrl(BASE, {filter: true, filterText: "TRUE"}))).toEqual(["request.invalid", "filter", "filter-and-filterText"]);
        expect(code(() => buildSearchUrl(BASE, {filter: [] as unknown as Cql2Filter}))).toEqual(["request.invalid", "filter", "not-a-filter"]);
    });
});

describe("searching with a filter", () => {
    it("a tree is sent as text and the server applies it", async () => {
        const c = await open();
        const page = await search(c, "c", {filter: title("Water survey")}).first();
        expect(page.records.map((r) => r.title)).toEqual(["Water survey"]);
        expect(page.request.url).toContain("filter=title%20%3D%20%27Water%20survey%27");
        expect(page.request.url).toContain("filter-lang=cql2-text");
        expect(page.plan.atServer).toContain("filter");
    });
    it("verify reads the queryables and refuses a property the catalog does not have", async () => {
        const c = await open();
        const fn = fakeServer();
        const c2 = await connect(BASE, {fetch: fn});
        await expect(search(c2, "c", {filter: {op: "=", args: [{property: "nope"}, "x"]}}, {verify: true}).first()).rejects.toMatchObject({code: "request.invalid", params: {reason: "unknown-property"}});
        expect(fn.calls.some((x) => x.includes("filter="))).toBe(false);          // no probe, no search: the queryables were enough
        void c;
    });
    it("verify probes the operators the filter uses, once", async () => {
        const fn = fakeServer();
        const c = await connect(BASE, {fetch: fn});
        const f: Cql2Filter = {op: "like", args: [{property: "title"}, "W%"]};
        const page = await search(c, "c", {filter: f}, {verify: true}).first();
        expect(page.records.map((r) => r.title)).toEqual(["Water survey"]);
        expect(c.capabilities["filter-text"]!.verified).toBe("worked");
        expect(c.capabilities["cql-like"]!.verified).toBe("worked");
        const before = fn.calls.length;
        await search(c, "c", {filter: f}, {verify: true}).first();
        expect(fn.calls.length - before).toBeLessThan(before);        // the verdicts are kept: no new probes
    });
    it("a server that ignores filter is found out, and the policy decides", async () => {
        const b: Behaviour = {honours: ["q", "bbox", "datetime", "type", "ids", "sortby"]};
        const c = await open(b);
        const f = title("Water survey");
        await expect(search(c, "c", {filter: f}, {verify: true}).first()).rejects.toMatchObject({code: "unavailable", params: {capability: "filter-text", parameter: "filter", verified: "ignored"}});
        const skipped = await search(c, "c", {filter: f, limit: 100}, {onUnavailable: "skip"}).first();
        expect(skipped.records).toHaveLength(12);
        expect(skipped.notes.map((n) => n.code)).toContain("request.parameter-skipped");
        const local = await search(c, "c", {filter: f, limit: 100}, {onUnavailable: "local"}).first();
        expect(local.records.map((r) => r.title)).toEqual(["Water survey"]);
        const note = local.notes.find((n) => n.code === "page.filtered-locally")!;
        expect(note.params).toMatchObject({before: 12, after: 1});
        expect(local.plan.here).toContain("filter");
        expect(local.numberMatched).toBe(12);                         // the server's total is not adjusted
        await expect(search(c, "c", {filterText: "title = 'Water survey'"}, {onUnavailable: "local"}).first()).rejects.toMatchObject({code: "unavailable", params: {parameter: "filterText"}});
    });
    it("a local filter survives paging, because the cursor carries it", async () => {
        const c = await open({honours: ["q"], cap: 5});
        await probe(c, "c", ["filter-text"]);
        const pages: string[][] = [];
        for await (const p of search(c, "c", {filter: {op: "like", args: [{property: "title"}, "%o%"]}, limit: 5}, {onUnavailable: "local"})) pages.push(p.records.map((r) => r.title ?? ""));
        expect(pages.length).toBeGreaterThan(1);
        for (const t of pages.flat()) expect(t.toLowerCase()).toContain("o");
    });
    it("a box literal goes out as a polygon with the tolerance and as BBOX without", async () => {
        const f: Cql2Filter = {op: "s_intersects", args: [{property: "geometry"}, {bbox: [-20, 30, 50, 70]}]};
        const on = await search(await open(), "c", {filter: f}).first();
        expect(decodeURIComponent(on.request.url)).toContain("POLYGON((-20 30");
        expect(on.notes.map((n) => n.code)).toContain("filter.bbox-as-polygon");
        const off = await search(await open({}, {tolerance: false}), "c", {filter: f}).first();
        expect(decodeURIComponent(off.request.url)).toContain("BBOX(-20");
    });
    it("sortables say what sortby may use, and replace the sortby probe", async () => {
        const fn = fakeServer({documents: {sortables: "json"}});
        const c = await connect(BASE, {fetch: fn});
        await expect(search(c, "c", {sortby: {property: "description"}}, {verify: true}).first()).rejects.toMatchObject({code: "request.invalid", params: {field: "sortby", reason: "not-sortable", value: "description"}});
        const page = await search(c, "c", {sortby: {property: "title", direction: "desc"}}, {verify: true}).first();
        expect(page.notes.map((n) => n.code)).toContain("search.sortby-from-sortables");
        expect(page.records[0]!.title).toBe("Water survey");
        expect(c.capabilities.sortby?.verified ?? "untested").toBe("untested");   // nothing probed it: the sortables document answered
    });
    it("without a sortables document sortby is probed", async () => {
        const c = await open();
        const page = await search(c, "c", {sortby: {property: "title"}}, {verify: true}).first();
        expect(c.capabilities.sortby!.verified).toBe("worked");
        expect(page.notes.map((n) => n.code)).toContain("schema.absent");
    });
});

describe("operator probes", () => {
    it("tell worked from ignored for every group of operators", async () => {
        const good = await open();
        const caps = await probe(good, "c", PROBED_FILTER);
        expect(Object.fromEntries(caps.map((c) => [c.name, c.verified]))).toEqual({
            "filter-text": "worked", "cql-like": "worked", "cql-in": "worked", "cql-null": "worked", "cql-casei": "worked", "cql-spatial": "worked", "cql-temporal": "worked",
        });
        const deaf = await open({honours: ["q"]});
        const none = await probe(deaf, "c", PROBED_FILTER);
        expect(new Set(none.map((c) => c.verified))).toEqual(new Set(["ignored"]));
    });
    it("a server that refuses an operator is `refused`, and one that breaks is `failed`", async () => {
        const fn = fakeServer();
        const refusing = (async (u: RequestInfo | URL, i?: RequestInit) => {
            const url = decodeURIComponent(String(u));
            if (url.includes("CASEI")) return new Response(JSON.stringify({code: "BadRequest", description: "CQL evaluator error: 'CASEI'"}), {status: 400, headers: {"content-type": "application/json"}});
            if (url.includes("S_INTERSECTS")) return new Response("boom", {status: 500, headers: {"content-type": "text/plain"}});
            return fn(u, i);
        }) as typeof fetch;
        const c = await connect(BASE, {fetch: refusing});
        const caps = Object.fromEntries((await probe(c, "c", PROBED_FILTER)).map((x) => [x.name, x.verified]));
        expect(caps["cql-casei"]).toBe("refused");
        expect(caps["cql-spatial"]).toBe("failed");
        expect(caps["cql-like"]).toBe("worked");
    });
    it("are untested when the catalog has nothing to build them from", async () => {
        const bare = (async (u: RequestInfo | URL) => {
            const url = String(u);
            if (url.includes("/items")) return new Response(JSON.stringify({type: "FeatureCollection", features: [{type: "Feature", id: "a", geometry: null, properties: {}}], numberMatched: 1}), {headers: {"content-type": "application/json"}});
            return fakeServer()(u);
        }) as typeof fetch;
        const c = await connect(BASE, {fetch: bare});
        const caps = await probe(c, "c", PROBED_FILTER);
        expect(new Set(caps.map((x) => x.verified))).toEqual(new Set(["untested"]));
    });
});
