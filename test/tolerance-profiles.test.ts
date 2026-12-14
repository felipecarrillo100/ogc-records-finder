import {describe, expect, it} from "vitest";
import {TOLERANCES, catalogs, connect, enabledTolerances, profileResolveDefaults, readRecord, search, type Profile} from "../src/index.js";
import {arcgisHub, profiles, suggestProfiles} from "../src/profiles/index.js";
import {replayFetch} from "../src/testing/index.js";
import {resolveAccess} from "../src/resolver/index.js";
import {BASE, fakeServer} from "./fake-server.js";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import type {Fixture} from "../src/testing/index.js";
import {FIXTURES, jsonEntry, synthetic} from "./helpers.js";

const loadFixture = (server: string): Fixture => JSON.parse(readFileSync(join(FIXTURES, "scenarios", `${server}.json`), "utf8"));

describe("tolerance table", () => {
    it("is data: each entry says what it sees, what it does, what strict does, where it was measured, and its note", () => {
        for (const t of TOLERANCES) {
            expect(Object.keys(t).sort()).toEqual(["id", "note", "reading", "source", "strict", "symptom"]);
            expect(t.source.length).toBeGreaterThan(5);
        }
        expect(new Set(TOLERANCES.map((t) => t.id)).size).toBe(TOLERANCES.length);
    });
    it("is read from the setting: true is all, false is none, a list is those that exist", () => {
        expect(enabledTolerances(undefined)).toHaveLength(TOLERANCES.length);
        expect(enabledTolerances(true)).toHaveLength(TOLERANCES.length);
        expect(enabledTolerances(false)).toEqual([]);
        expect(enabledTolerances(["trailing-slash", "nope"])).toEqual(["trailing-slash"]);
    });
});

describe("what strict reading changes", () => {
    const L = "https://srv.test/api/";
    it("the jsonLink envelope is followed with tolerance and is the (empty) document without it", async () => {
        const fx = synthetic("s", [jsonEntry(L, {jsonLink: L + "?f=json"}), jsonEntry(L + "?f=json", {links: [{rel: "data", href: "collections"}], conformsTo: []})]);
        const on = await connect(L, {fetch: replayFetch(fx)});
        expect(on.links).toHaveLength(1);
        const off = await connect(L, {fetch: replayFetch(fx), tolerance: false});
        expect(off.links).toEqual([]);
        expect(off.tolerance).toEqual([]);
    });
    it("a landing page that is HTML is an error without format.fallback, and a 404 on the slash stays a 404 without trailing-slash", async () => {
        const html = synthetic("s", [{method: "GET", url: L, status: 200, headers: {"content-type": "text/html"}, body: "<html>"}, jsonEntry(L + "?f=json", {conformsTo: []})]);
        await expect(connect(L, {fetch: replayFetch(html), tolerance: ["envelope.json-link"]})).rejects.toMatchObject({code: "response.not-json"});
        const slash = synthetic("s", [{method: "GET", url: "https://srv.test/api", status: 404, headers: {}, body: ""}, jsonEntry(L, {conformsTo: []})]);
        await expect(connect("https://srv.test/api", {fetch: replayFetch(slash), tolerance: false})).rejects.toMatchObject({code: "http.not-found"});
    });
    it("itemType as an array is a catalog only with itemtype.array", async () => {
        const fx = synthetic("s", [jsonEntry(L, {links: [{rel: "data", href: "collections"}], conformsTo: []}), jsonEntry(L + "collections", {collections: [{id: "a", itemType: ["record", "feature"]}, {id: "b", itemType: "record"}]})]);
        const on = await connect(L, {fetch: replayFetch(fx)});
        expect((await catalogs(on)).catalogs.map((c) => c.id)).toEqual(["a", "b"]);
        const off = await connect(L, {fetch: replayFetch(fx), tolerance: ["envelope.json-link"]});
        const r = await catalogs(off);
        expect(r.catalogs.map((c) => c.id)).toEqual(["b"]);
        expect(r.notes.map((n) => n.code)).toContain("catalog.skipped");
    });
    it("a record's time [null, null] and an epoch date are read with tolerance and reported as not understood without", () => {
        const json = {id: "r", time: {interval: [null, null]}, properties: {created: 946684800000, updated: 946684800}};
        const on = readRecord(json, "https://a.test/", ["time.null-interval", "created.epoch"]);
        expect(on.time).toBeNull();
        expect(on.created).toBe("2000-01-01T00:00:00.000Z");
        expect(on.updated).toBe("2000-01-01T00:00:00.000Z");
        expect(on.notes!.map((n) => n.code)).toEqual(["record.date-from-epoch", "record.date-from-epoch", "record.time-null-interval"]);
        const off = readRecord(json, "https://a.test/", []);
        expect(off.created).toBeUndefined();
        expect(off.notes!.map((n) => n.code)).toEqual(["record.date-not-understood", "record.date-not-understood", "record.time-not-understood"]);
    });
    it("a next link on another origin is followed with next.foreign-origin and ends the paging without", async () => {
        const items = BASE + "collections/c/items";
        const mk = () => {
            const real = fakeServer();
            return (async (u: RequestInfo | URL, i?: RequestInit) => {
                const url = String(u);
                if (url.startsWith(items) && !url.includes("offset")) {
                    const r = await real(u, i);
                    const body = await r.json();
                    body.links = [{rel: "next", type: "application/geo+json", href: "https://other.test/api/collections/c/items?offset=5&limit=5"}];
                    return new Response(JSON.stringify(body), {headers: {"content-type": "application/json"}});
                }
                if (url.startsWith("https://other.test")) return new Response(JSON.stringify({features: [], links: []}), {headers: {"content-type": "application/json"}});
                return real(u, i);
            }) as typeof fetch;
        };
        const on = await connect(BASE, {fetch: mk()});
        const first = await search(on, "c", {limit: 5}).first();
        expect(first.next).not.toBeNull();
        expect(first.notes.find((n) => n.code === "page.next-foreign-origin")!.params).toMatchObject({followed: true});
        const off = await connect(BASE, {fetch: mk(), tolerance: false});
        const strict = await search(off, "c", {limit: 5}).first();
        expect(strict.next).toBeNull();
        expect(strict.notes.find((n) => n.code === "page.next-foreign-origin")!.params).toMatchObject({followed: false});
    });
});

describe("profiles", () => {
    it("every hook is applied by the core and every effect is a note", async () => {
        const log: string[] = [];
        const p: Profile = {
            name: "test", description: "exercises every hook",
            detect: () => true,
            request: (r) => { log.push("request"); return {...r, url: r.url + (r.url.includes("?") ? "&" : "?") + "vendor=1"}; },
            read: (rec) => { log.push("read"); return {...rec, title: "changed"}; },
            capabilities: () => ({"vendor:test/thing": {name: "vendor:test/thing", declared: true, verified: "untested"}, "not-namespaced": {name: "not-namespaced", declared: true, verified: "untested"}}),
            resolve: {propertyUrls: ["url"]},
        };
        const conn = await connect(BASE, {fetch: fakeServer(), profile: p});
        expect(conn.profile).toBe("test");
        expect(conn.capabilities["vendor:test/thing"]).toMatchObject({declared: true});
        expect(conn.capabilities["not-namespaced"]).toBeUndefined();
        expect(conn.notes.map((n) => n.code)).toEqual(expect.arrayContaining(["profile.selected", "profile.capability-ignored"]));
        const page = await search(conn, "c", {limit: 3}).first();
        expect(page.request.url).toContain("vendor=1");
        expect(page.records.every((r) => r.title === "changed")).toBe(true);
        expect(page.notes.map((n) => n.code)).toEqual(expect.arrayContaining(["profile.request-changed", "profile.record-changed"]));
        expect(profileResolveDefaults(conn)).toEqual({propertyUrls: ["url"]});
        expect(JSON.parse(JSON.stringify(conn))).toEqual(conn);       // the profile object is not part of the data
    });
    it("a hook that returns nothing changes nothing, and a POST request is reported as unsupported", async () => {
        const quiet = await connect(BASE, {fetch: fakeServer(), profile: {name: "quiet", request: () => undefined, read: () => undefined}});
        const page = await search(quiet, "c", {limit: 3}).first();
        expect(page.notes.map((n) => n.code)).not.toContain("profile.request-changed");
        const post = await connect(BASE, {fetch: fakeServer(), profile: {name: "post", request: (r) => ({...r, method: "POST" as const})}});
        expect((await search(post, "c", {limit: 3}).first()).notes.map((n) => n.code)).toContain("profile.request-unsupported");
        expect(profileResolveDefaults(await connect(BASE, {fetch: fakeServer()}))).toEqual({});
    });
    it("no profile is chosen by detection: it only suggests", async () => {
        const fx = loadFixture("archub");
        const conn = await connect("https://hub.arcgis.com/api/search/v1/", {fetch: replayFetch(fx)});
        expect(conn.profile).toBeUndefined();
        expect(suggestProfiles(conn).map((p) => p.name)).toEqual(["arcgis-hub"]);
        expect(suggestProfiles(await connect(BASE, {fetch: fakeServer()}))).toEqual([]);
        expect(suggestProfiles(conn, [{name: "broken", detect: () => { throw new Error("x"); }}])).toEqual([]);
        expect(profiles).toContain(arcgisHub);
    });
    it("the ArcGIS Hub profile gives the resolver the properties URL, and the standard path is not weakened", async () => {
        const fx = loadFixture("archub");
        const conn = await connect("https://hub.arcgis.com/api/search/v1/", {fetch: replayFetch(fx), profile: arcgisHub});
        expect(conn.capabilities["vendor:arcgis-hub/properties-url"]).toBeDefined();
        expect(conn.capabilities.bbox).toBeDefined();
        const rec = readRecord({id: "h", properties: {type: "Stream Service", url: "https://s.test/arcgis/rest/services/X/StreamServer"}, links: []}, "https://hub.test/items");
        expect(resolveAccess(rec, profileResolveDefaults(conn)).options[0]).toMatchObject({kind: "arcgis-rest", service: "StreamServer"});
    });
});
