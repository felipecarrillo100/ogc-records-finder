import {describe, expect, it} from "vitest";
import {buildSearchUrl, catalogs, checkBbox, connect, count, countMissing, formatDatetime, getRecord, groupConformance, isRecordsError, landingFromUrl, readRecord,
    readTime, resolveHref, search, selectLink, isRel} from "../src/index.js";
import {replayFetch} from "../src/testing/index.js";
import {jsonEntry, synthetic} from "./helpers.js";

const L = "https://srv.test/api/";
const landing = {title: "T", links: [{rel: "conformance", type: "application/json", href: "conformance"}, {rel: "data", type: "application/json", href: "collections"}]};
const conformsTo = {conformsTo: ["http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/core", "https://www.opengis.net/spec/ogcapi-common-2/1.0/conf/collections"]};

describe("links", () => {
    it("chooses by relation and type, never HTML or XML, and marks a typeless link a guess", () => {
        const links = [{rel: "items", type: "text/html", href: "a"}, {rel: "items", type: "application/geo+json", href: "b"}, {rel: "items", href: "c"}];
        expect(selectLink(links, "items")).toEqual({link: links[1], guess: false});
        expect(selectLink([links[0]!, links[2]!], "items")).toEqual({link: links[2], guess: true});
        expect(selectLink([links[0]!], "items")).toBeUndefined();
    });
    it("matches a relation written as a URI", () => {
        expect(isRel("http://www.opengis.net/def/rel/ogc/1.0/data", "data")).toBe(true);
        expect(isRel("data", "data")).toBe(true);
        expect(isRel(undefined, "data")).toBe(false);
        expect(isRel("metadata", "data")).toBe(false);
    });
    it("resolves relative links and keeps what it cannot resolve", () => {
        expect(resolveHref("collections", "https://a.test/x/")).toBe("https://a.test/x/collections");
        expect(resolveHref("http://[bad", "https://a.test/")).toBe("http://[bad");
    });
});

describe("time", () => {
    it("reads the shapes servers send", () => {
        expect(readTime({date: "2020-05-01"})).toMatchObject({kind: "instant", instant: "2020-05-01", precision: "day"});
        expect(readTime({timestamp: "2020-05-01T10:00:00Z"})).toMatchObject({kind: "instant", precision: "second"});
        expect(readTime({interval: ["2000-01-01", ".."]})).toMatchObject({kind: "interval", start: "2000-01-01", endOpen: true});
        expect(readTime({interval: [null, null]})).toBeNull();
        expect(readTime(null)).toBeNull();
        expect(readTime(undefined)).toBeNull();
        expect(readTime({})).toBeNull();
    });
});

describe("request", () => {
    const items = "https://srv.test/c/items";
    it("builds one query string, encodes, and omits the sign of an ascending sort", () => {
        const r = buildSearchUrl(items, {q: ["water", "a b"], bbox: [1, 2, 3, 4], datetime: {start: "2020-01-01", end: "2020-12-31"}, type: "dataset", sortby: [{property: "title"}, {property: "created", direction: "desc"}], limit: 5, properties: {language: "en"}});
        expect(r.url).toBe("https://srv.test/c/items?q=water,a%20b&bbox=1,2,3,4&datetime=2020-01-01/2020-12-31&type=dataset&language=en&sortby=title,-created&limit=5");
        expect(buildSearchUrl(items).url).toBe(items);
    });
    it("keeps a query already on the URL", () => {
        expect(buildSearchUrl("https://srv.test/c/items?f=json", {limit: 2}).url).toBe("https://srv.test/c/items?f=json&limit=2");
    });
    it("writes open and closed intervals", () => {
        expect(formatDatetime("../2020-12-31")).toBe("../2020-12-31");
        expect(formatDatetime({start: new Date("2020-01-01T00:00:00Z")})).toBe("2020-01-01T00:00:00.000Z/..");
        expect(formatDatetime("2020-05-01T10:00:00Z")).toBe("2020-05-01T10:00:00Z");
    });
    it.each([
        [{limit: 0}], [{limit: 1.5}], [{bbox: [1, 2, 3] as never}], [{bbox: [0, 10, 1, 5] as [number, number, number, number]}], [{bbox: [0, 0, 1, 99] as [number, number, number, number]}],
        [{bbox: [200, 0, 1, 1] as [number, number, number, number]}], [{bbox: [0, 0, 1, NaN] as [number, number, number, number]}],
        [{datetime: "yesterday"}], [{datetime: "2020-12-31/2020-01-01"}], [{datetime: {}}], [{datetime: "a/b/c"}], [{properties: {limit: "1"}}], [{properties: {" ": "x"}}], [{sortby: {property: " "}}],
        [{datetime: {start: new Date("x")}}],
    ])("refuses %j before sending", (bad) => {
        try { buildSearchUrl(items, bad as never); throw new Error("accepted"); } catch (e) { expect(isRecordsError(e) && e.code).toBe("request.invalid"); }
    });
    it("accepts six-number boxes and checks heights", () => {
        expect(checkBbox([0, 0, 0, 1, 1, 1])).toHaveLength(6);
        expect(() => checkBbox([0, 0, 5, 1, 1, 1])).toThrow();
    });
});

describe("record", () => {
    it("keeps the original and reads the standard helpers", () => {
        const json = {id: 7, geometry: {type: "Point", coordinates: [1, 2]}, time: {date: "2020-01-01"}, properties: {title: "T", type: "dataset", keywords: ["a", 3], contacts: [{name: "x"}, "bad"]},
            links: [{href: "r", rel: "self"}, {rel: "x"}]};
        const r = readRecord(json, "https://srv.test/c/items");
        expect(r).toMatchObject({id: "7", title: "T", type: "dataset", keywords: ["a"], contacts: [{name: "x"}]});
        expect(r.links).toEqual([{href: "https://srv.test/c/r", rel: "self"}]);
        expect(r.original).toBe(json);
    });
    it("takes the id from the properties, and counts what is missing", () => {
        const a = readRecord({properties: {identifier: "z"}}, L), b = readRecord({id: "b", geometry: {type: "Point"}}, L), c = readRecord("junk", L);
        expect(a.id).toBe("z"); expect(c.id).toBe("");
        expect(countMissing([a, b, c])).toEqual({geometry: 2, time: 3, both: 2});
    });
});

describe("connect", () => {
    it("tolerates the URL a person pastes", () => {
        expect(landingFromUrl("https://s.test/api/collections")).toEqual({landing: "https://s.test/api/", derived: true});
        expect(landingFromUrl("https://s.test/api/conformance/")).toEqual({landing: "https://s.test/api/", derived: true});
        expect(landingFromUrl("https://s.test/api/collections/a%3Ab/items?limit=3")).toEqual({landing: "https://s.test/api/", derived: true, preselected: "a:b"});
        expect(landingFromUrl("https://s.test/api")).toEqual({landing: "https://s.test/api", derived: false});
        expect(() => landingFromUrl("nope")).toThrow();
    });
    it("groups conformance and ignores http against https and catalog against catalogue", () => {
        const g = groupConformance(["http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/record-core", "https://x/cql2-text", "http://stacspec.org/x", "https://x/sortby", 5]);
        expect(g.records).toHaveLength(1); expect(g.filter).toHaveLength(1); expect(g.stac).toHaveLength(1); expect(g.other.sorting).toHaveLength(1);
        expect(groupConformance(undefined).all).toEqual([]);
    });
    it("reads the landing page and conformance, and detects the kind", async () => {
        const fx = synthetic("s", [jsonEntry(L, landing), jsonEntry(L + "conformance", conformsTo)]);
        const c = await connect(L, {fetch: replayFetch(fx)});
        expect(c.kind).toBe("records"); expect(c.title).toBe("T"); expect(c.notes).toEqual([]);
        expect(Object.keys(c)).not.toContain("transport");
        expect(JSON.parse(JSON.stringify(c))).toEqual(c);
    });
    it("a missing conformance document is a note, not an error; stac and features are detected", async () => {
        const fx = synthetic("s", [jsonEntry(L, {...landing, stac_version: "1.0.0"}), {method: "GET", url: L + "conformance", status: 404, headers: {"content-type": "application/json"}, body: "{}"}]);
        const c = await connect(L, {fetch: replayFetch(fx)});
        expect(c.kind).toBe("stac");
        expect(c.notes.map((n) => n.code)).toEqual(["connect.conformance-unavailable"]);
        const feat = synthetic("s", [jsonEntry(L, {...landing, conformsTo: ["http://www.opengis.net/spec/ogcapi-features-1/1.0/conf/core"]})]);
        expect((await connect(L, {fetch: replayFetch(feat)})).kind).toBe("features");
        const both = synthetic("s", [jsonEntry(L, {...landing, conformsTo: ["http://stacspec.org/x", "http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/core"]})]);
        expect((await connect(L, {fetch: replayFetch(both)})).kind).toBe("both");
        const none = synthetic("s", [jsonEntry(L, {links: [], conformsTo: []})]);
        expect((await connect(L, {fetch: replayFetch(none)})).kind).toBe("unknown");
    });
    it("retries with f=json when the landing page is HTML, and with the other trailing slash on 404", async () => {
        const html = synthetic("s", [{method: "GET", url: L, status: 200, headers: {"content-type": "text/html"}, body: "<html>"}, jsonEntry(L + "?f=json", {...landing, conformsTo: []})]);
        const c = await connect(L, {fetch: replayFetch(html)});
        expect(c.notes[0]).toEqual({code: "connect.format-fallback", params: {document: "landing", url: L + "?f=json"}});
        const slash = synthetic("s", [{method: "GET", url: "https://srv.test/api", status: 404, headers: {}, body: ""}, jsonEntry("https://srv.test/api/", {...landing, conformsTo: []})]);
        expect((await connect("https://srv.test/api", {fetch: replayFetch(slash)})).notes[0]?.code).toBe("connect.trailing-slash");
        await expect(connect(L, {fetch: replayFetch(synthetic("s", []), {onMiss: "404"})})).rejects.toMatchObject({code: "http.not-found"});
    });
    it("follows a jsonLink envelope once and says so", async () => {
        const fx = synthetic("s", [jsonEntry(L, {requestMediaType: {}, jsonLink: L + "?f=json"}), jsonEntry(L + "?f=json", {...landing, conformsTo: []})]);
        const c = await connect(L, {fetch: replayFetch(fx)});
        expect(c.links).toHaveLength(2);
        expect(c.notes.map((n) => n.code)).toContain("document.json-link-followed");
    });
});

const conn = async (entries: ReturnType<typeof jsonEntry>[]) => {
    const fetch = replayFetch(synthetic("s", [jsonEntry(L, {...landing, conformsTo: conformsTo.conformsTo}), ...entries]));
    return {conn: await connect(L, {fetch}), fetch};
};
const col = (id: string, extra: object = {}) => ({id, title: "C " + id, itemType: "record", links: [{rel: "items", type: "application/geo+json", href: `collections/${id}/items`}], ...extra});

describe("catalogs", () => {
    it("keeps record catalogs, skips features with a note, and follows next", async () => {
        const {conn: c} = await conn([
            jsonEntry(L + "collections", {collections: [col("a"), {id: "f", itemType: "feature"}, {id: "g"}, {title: "no id", itemType: "record"}, col("b", {itemType: ["record", "x"], links: [{rel: "child", href: "z"}]})], links: [{rel: "next", type: "application/json", href: L + "collections?page=2"}]}),
            jsonEntry(L + "collections?page=2", {collections: [col("c")]}),
        ]);
        const r = await catalogs(c);
        expect(r.catalogs.map((x) => x.id)).toEqual(["a", "b", "c"]);
        expect(r.catalogs[1]).toMatchObject({crawlable: true, searchable: true, itemsUrl: L + "collections/b/items"});
        expect(r.notes.map((n) => n.code)).toEqual(["catalog.skipped", "catalog.skipped", "catalog.item-type-array", "catalog.items-link-built"]);
    });
    it("builds the items URL when the server gave no link", async () => {
        const {conn: c} = await conn([jsonEntry(L + "collections", {collections: [{id: "x y", itemType: "record"}]})]);
        const r = await catalogs(c);
        expect(r.catalogs[0]!.itemsUrl).toBe(L + "collections/x%20y/items");
    });
    it("reports a preselected catalog that the server did not list", async () => {
        const {conn: c} = await conn([jsonEntry(L + "collections", {collections: []})]);
        (c as {preselected?: string}).preselected = "p";
        expect((await catalogs(c)).notes).toEqual([{code: "catalog.none-listed", params: {preselected: "p"}}]);
    });
});

const feat = (id: string, geometry: unknown = null) => ({type: "Feature", id, geometry, properties: {title: id}});

describe("search", () => {
    const items = L + "collections/a/items";
    it("pages by next only, stops at maxRecords, and never loops", async () => {
        const {conn: c, fetch} = await conn([
            jsonEntry(items + "?limit=2", {features: [feat("1"), feat("2", {type: "Point", coordinates: [0, 0]})], numberMatched: 5, numberReturned: 2, links: [{rel: "next", type: "application/geo+json", href: items + "?limit=2&offset=2"}]}),
            jsonEntry(items + "?limit=2&offset=2", {features: [feat("3"), feat("4")], numberMatched: 5, links: [{rel: "next", href: items + "?limit=2"}]}),
        ]);
        const pages = [];
        for await (const p of search(c, "a", {limit: 2})) pages.push(p);
        expect(pages).toHaveLength(2);
        expect(pages[0]).toMatchObject({numberMatched: 5, numberReturned: 2, missing: {geometry: 1, time: 2, both: 1}, totals: {records: 2, pages: 1}});
        expect(fetch.calls.map((x) => x.url)).toEqual([L, items + "?limit=2", items + "?limit=2&offset=2"]);
        const ids: string[] = [];
        for await (const r of search(c, "a", {limit: 2}, {maxRecords: 3}).records()) ids.push(r.id);
        expect(ids).toEqual(["1", "2", "3", "4"]);
    });
    it("reads a records array, caps numberMatched, notes a next on another origin, and stops on an empty page with a next", async () => {
        const {conn: c} = await conn([
            jsonEntry(items, {records: [{id: "1"}], numberMatched: 10000, links: [{rel: "next", href: "https://other.test/x"}]}),
            jsonEntry("https://other.test/x", {records: [], links: [{rel: "next", href: "https://other.test/y"}]}),
        ]);
        const pages = [];
        for await (const p of search(c, "a")) pages.push(p);
        expect(pages).toHaveLength(2);
        expect(pages[0]).toMatchObject({numberMatchedIsLowerBound: true});
        expect(pages[0]!.notes.map((n) => n.code)).toEqual(expect.arrayContaining(["page.records-array-records", "page.matched-capped", "page.next-foreign-origin"]));
        expect(pages[1]!.records).toEqual([]);
    });
    it("notes a record without an id", async () => {
        const {conn: c} = await conn([jsonEntry(items, {records: [{properties: {title: "x"}}]})]);
        expect((await search(c, "a").first()).notes.map((n) => n.code)).toContain("record.without-id");
    });
    it("reads the array named by recordsArrayName and notes a page with no array", async () => {
        const {conn: c} = await conn([jsonEntry(items, {recordsArrayName: "hits", hits: [{id: "1"}]}), jsonEntry(items + "?limit=3", {nothing: true})]);
        expect((await search(c, "a").first()).records).toHaveLength(1);
        expect((await search(c, "a", {limit: 3}).first()).notes.map((n) => n.code)).toContain("page.no-records-array");
    });
    it("refuses an invalid request before any request is sent, and rejects a body that is not an object", async () => {
        const {conn: c, fetch} = await conn([jsonEntry(items, [1, 2])]);
        const before = fetch.calls.length;
        expect(() => search(c, "a", {limit: -1})).toThrow(/request|invalid/i);
        expect(fetch.calls.length).toBe(before);
        await expect(search(c, "a").first()).rejects.toMatchObject({code: "response.invalid-json"});
    });
    it("counts with limit=1, never limit=0, and says when the number is capped or missing", async () => {
        const {conn: c, fetch} = await conn([jsonEntry(items + "?limit=1", {features: [feat("1")], numberMatched: 36}), jsonEntry(items + "?q=x&limit=1", {features: [], numberMatched: 10000}), jsonEntry(items + "?q=y&limit=1", {features: []})]);
        expect(await count(c, "a")).toMatchObject({value: 36, quality: "exact"});
        expect(await count(c, "a", {q: "x"})).toMatchObject({value: 10000, quality: "capped"});
        expect(await count(c, "a", {q: "y"})).toMatchObject({quality: "unknown"});
        expect(fetch.calls.some((x) => /limit=0/.test(x.url))).toBe(false);
    });
    it("reads one record with the id percent-encoded", async () => {
        const {conn: c, fetch} = await conn([jsonEntry(items + "/urn%3Ax%2Fy", feat("urn:x/y"))]);
        expect((await getRecord(c, "a", "urn:x/y")).id).toBe("urn:x/y");
        expect(fetch.calls.at(-1)!.url).toBe(items + "/urn%3Ax%2Fy");
        await expect(getRecord(c, "a", "")).rejects.toMatchObject({code: "request.invalid"});
    });
});
