import {describe, expect, it} from "vitest";
import {readLinks, readRecord, resolveHref} from "../src/index.js";
import {classifyLink, groupAccess, relName, resolveAccess, usability, validate, type AccessOption} from "../src/resolver/index.js";

const rec = (links: object[], extra: object = {}) => readRecord({id: "r1", properties: {}, links, ...extra}, "https://srv.test/collections/c/items");
const self = {rel: "self", type: "application/geo+json", href: "https://srv.test/collections/c/items/r1"};

describe("links that are not URLs", () => {
    it("keeps a Windows path or a connection string as sent", () => {
        expect(resolveHref("\\\\SERVER\\C$\\x.shp", "https://a.test/")).toBe("\\\\SERVER\\C$\\x.shp");
        expect(resolveHref("C:\\data\\x.shp", "https://a.test/")).toBe("C:\\data\\x.shp");
        expect(resolveHref("Server=sde; Service=x; User=y", "https://a.test/")).toBe("Server=sde; Service=x; User=y");
        expect(resolveHref("sub/page", "https://a.test/dir/")).toBe("https://a.test/dir/sub/page");
        expect(readLinks([{href: "\\\\S\\x.shp"}], "https://a.test/")[0]!.href).toBe("\\\\S\\x.shp");
    });
});

describe("classifyLink", () => {
    it("trusts a standard relation, then a protocol label, then the URL, then the extension", () => {
        expect(classifyLink({href: "https://a.test/x", rel: "http://www.opengis.net/def/rel/ogc/1.0/tilesets-vector"})).toMatchObject({kind: "ogc-api-tiles", confidence: "explicit", how: {step: "relation"}});
        expect(classifyLink({href: "https://a.test/geoserver/ows", type: "OGC:WMS"})).toMatchObject({kind: "wms", confidence: "labelled", how: {step: "type-label"}});
        expect(classifyLink({href: "https://a.test/ows?SERVICE=WFS&request=GetCapabilities"})).toMatchObject({kind: "wfs", confidence: "inferred"});
        expect(classifyLink({href: "https://a.test/data.tif"})).toMatchObject({kind: "file", format: "geotiff", how: {step: "extension"}});
        expect(classifyLink({href: "https://a.test/page"})).toMatchObject({kind: "web-page", confidence: "assumed", how: {step: "fallback"}});
    });
    it.each([
        ["https://a.test/arcgis/rest/services/P/FeatureServer/0", "arcgis-rest", "FeatureServer"],
        ["https://a.test/arcgis/rest/services/P/StreamServer", "arcgis-rest", "StreamServer"],
        ["https://a.test/collections/x/items", "ogc-api-features", undefined],
        ["https://a.test/collections/x/map", "ogc-api-maps", undefined],
        ["https://a.test/collections/x/coverage", "ogc-api-coverages", undefined],
        ["https://a.test/collections/x/tiles", "ogc-api-tiles", undefined],
        ["https://a.test/api/processes/p1", "ogc-api-processes", undefined],
        ["https://a.test/edr/v1/collections/w", "ogc-api-edr", undefined],
        ["https://a.test/collections/lakes", "ogc-api", undefined],
        ["https://a.test/stac/v1", "stac", undefined],
        ["mqtts://u:p@b.test:8883", "messaging", undefined],
        ["ftp://a.test/x.zip", "file", undefined],
        ["Server=sde; Service=x", "unknown", undefined],
        ["mailto:a@b.test", "unknown", undefined],
    ])("%s is %s", (href, kind, service) => {
        const c = classifyLink({href});
        expect(c.kind).toBe(kind);
        expect(c.service).toBe(service);
    });
    it("reads media types, zips and a WFS download", () => {
        expect(classifyLink({href: "https://a.test/x", type: "application/geo+json"})).toMatchObject({kind: "file", format: "geojson"});
        expect(classifyLink({href: "https://a.test/x", type: "application/zip"})).toMatchObject({kind: "archive", format: "zip"});
        expect(classifyLink({href: "https://a.test/x", type: "application/sentinel1+dir"})).toMatchObject({kind: "directory"});
        expect(classifyLink({href: "https://a.test/wfs?service=WFS&request=GetFeature&outputFormat=csv"})).toMatchObject({kind: "file", format: "csv"});
        expect(classifyLink({href: "https://a.test/r.pdf", type: "text/html"})).toMatchObject({kind: "file", format: "pdf"});
        expect(classifyLink({href: "https://a.test/index.php"})).toMatchObject({kind: "web-page", confidence: "inferred"});
        expect(classifyLink({href: "https://a.test/svc", rel: "service"})).toMatchObject({kind: "unknown", role: "service"});
        expect(relName("http://www.opengis.net/def/rel/ogc/1.0/Data")).toBe("data");
        expect(relName(undefined)).toBe("");
    });
    it("gives a role to what a link is for", () => {
        expect(classifyLink({href: "https://a.test/l.html", rel: "license", type: "text/html"}).role).toBe("license");
        expect(classifyLink({href: "https://a.test/t.png", rel: "thumbnail", type: "image/png"}).role).toBe("preview");
        expect(classifyLink({href: "https://a.test/about", rel: "about", type: "text/html"}).role).toBe("documentation");
        expect(classifyLink({href: "https://a.test/x.csv", rel: "related", type: "text/csv"}).role).toBe("data");
        expect(classifyLink({href: "https://a.test/p/execution", rel: "http://www.opengis.net/def/rel/ogc/1.0/execute"}).role).toBe("process");
    });
});

describe("usability", () => {
    it.each([
        ["https://a.test/x", "file", "", undefined, true, undefined],
        ["mqtts://b.test", "messaging", "mqtts", undefined, false, "scheme-not-http"],
        ["\\\\S\\x.shp", "file", "windows-path", undefined, false, "local-path"],
        ["Server=x", "unknown", "not-a-url", undefined, false, "not-a-url"],
        ["ftp://a.test/x", "file", "ftp", undefined, false, "scheme-not-http"],
        ["http://localhost/x", "arcgis-rest", "", undefined, false, "private-host"],
        ["https://srv.gem.local/x", "wms", "", undefined, false, "private-host"],
        ["http://192.168.1.4/x", "wms", "", undefined, false, "private-host"],
        ["http://intranet/x", "wms", "", undefined, false, "private-host"],
        ["http://a.test/x", "wms", "", "https://app.test", false, "mixed-content"],
        ["http://a.test/x", "wms", "", "http://app.test", true, undefined],
        ["not a url", "file", "", undefined, false, "not-a-url"],
    ])("%s", (href, kind, detail, pageOrigin, usable, reason) => {
        const u = usability(href, kind as never, detail, pageOrigin);
        expect(u.usable).toBe(usable);
        expect(u.reason).toBe(reason);
    });
});

describe("resolveAccess", () => {
    it("skips structure, keeps record alternates apart, orders by usefulness and never rewrites an href", () => {
        const r = rec([self, {rel: "collection", href: "https://srv.test/collections/c"},
            {rel: "alternate", type: "application/xml", href: "https://srv.test/collections/c/items/r1?f=xml"},
            {rel: "canonical", type: "text/html", href: "https://docs.test/r1"},
            {href: "https://maps.test/wms?", type: "OGC:WMS", title: "Map"}, {href: "mqtts://b.test:1883", rel: "items"},
            {rel: "license", href: "https://l.test/l", type: "text/html"}, {href: "https://f.test/d.tif", rel: "item", type: "image/tiff"}]);
        const out = resolveAccess(r);
        expect(out.skipped).toBe(2);
        expect(out.alternates).toEqual([]);
        expect(out.options.map((o) => o.kind)).toEqual(["file", "wms", "web-page", "web-page", "messaging"]);
        expect(out.options.map((o) => o.role)).toEqual(["data", "service", "other", "license", "service"]);
        expect(out.options.find((o) => o.kind === "wms")!.href).toBe("https://maps.test/wms?");
        expect(out.options.at(-1)).toMatchObject({usable: false, reason: "scheme-not-http"});
        const withAlt = resolveAccess(r, {includeAlternates: true});
        expect(withAlt.alternates).toHaveLength(1);
        expect(withAlt.alternates[0]).toMatchObject({recordAlternate: true});
        expect(JSON.parse(JSON.stringify(out))).toEqual(out);
    });
    it("is pure: the same record gives the same options", () => {
        const r = rec([self, {href: "https://maps.test/wms?", type: "OGC:WMS"}]);
        expect(resolveAccess(r)).toEqual(resolveAccess(r));
    });
    it("a structural link to another origin is data, not structure", () => {
        const out = resolveAccess(rec([self, {rel: "collection", type: "application/json", href: "https://other.test/collections/x/items/"}]));
        expect(out.skipped).toBe(1);            // only the record's own `self`
        expect(out.options[0]).toMatchObject({kind: "ogc-api-features"});
    });
    it("without a self link every structural relation is skipped", () => {
        expect(resolveAccess(rec([{rel: "root", href: "https://x.test/"}])).skipped).toBe(1);
    });
    it("reads properties only when asked (ArcGIS Hub keeps its URL there)", () => {
        const r = readRecord({id: "h1", properties: {type: "Stream Service", url: "https://s.test/arcgis/rest/services/X/StreamServer"}, links: []}, "https://hub.test/items");
        expect(resolveAccess(r).options).toEqual([]);
        const out = resolveAccess(r, {propertyUrls: ["url", "missing"]});
        expect(out.options).toHaveLength(1);
        expect(out.options[0]).toMatchObject({kind: "arcgis-rest", service: "StreamServer", source: {from: "properties", at: "url"}, title: "Stream Service"});
    });
    it("notes a password in the URL and never prints it elsewhere", () => {
        const out = resolveAccess(rec([{href: "mqtts://everyone:everyone@b.test:8883", rel: "items"}]));
        expect(out.options[0]!.notes).toEqual([{code: "access.credentials-in-url"}]);
    });
    it("marks http links from an https page as mixed content", () => {
        expect(resolveAccess(rec([{href: "http://m.test/wms?", type: "OGC:WMS"}]), {pageOrigin: "https://app.test"}).options[0]).toMatchObject({usable: false, reason: "mixed-content"});
    });
    it("a record alternate is recognised by its address, and not an attachment under it", () => {
        const items = "https://srv.test/collections/c/items/r1";
        const out = resolveAccess(rec([self, {rel: "alternate", href: items + "?f=json"}, {rel: "repositoryItem", type: "application/pdf", href: items + "/repositoryItems/9"}]), {includeAlternates: true});
        expect(out.alternates).toHaveLength(1);
        expect(out.options[0]).toMatchObject({kind: "file", format: "pdf", role: "other"});
    });
});

describe("groupAccess", () => {
    const opt = (href: string, kind: AccessOption["kind"] = "wms", usable = true): AccessOption => ({kind, role: "service", href, how: {step: "fallback", detail: ""}, confidence: "inferred", usable, recordAlternate: false, source: {from: "links", at: 0}, notes: []});
    it("groups records that share a service, whatever the layer in the query", () => {
        const g = groupAccess([{record: "a", option: opt("https://m.test/wms?layers=a")}, {record: "b", option: opt("https://M.test/wms/?layers=b")}, {record: "c", option: opt("https://m.test/wfs?x", "wfs")},
            {record: "d", option: opt("https://f.test/x.tif", "file")}, {record: "e", option: opt("http://localhost/wms", "wms", false)}]);
        expect(g.groups).toHaveLength(1);
        expect(g.groups[0]).toMatchObject({kind: "wms", base: "https://m.test/wms"});
        expect(g.groups[0]!.members.map((m) => m.record)).toEqual(["a", "b"]);
        expect(g.ungrouped.map((m) => m.record).sort()).toEqual(["c", "d", "e"]);
        expect(groupAccess([{record: "x", option: opt("not a url")}]).ungrouped).toHaveLength(1);
    });
});

describe("validate", () => {
    const opt: AccessOption = {kind: "file", role: "data", href: "https://f.test/x", how: {step: "fallback", detail: ""}, confidence: "assumed", usable: true, recordAlternate: false, source: {from: "links", at: 0}, notes: []};
    const res = (status: number, headers: Record<string, string> = {}) => new Response(status === 204 ? null : "x", {status, headers});
    it("uses HEAD and reports what it saw", async () => {
        const calls: string[] = [];
        const v = await validate(opt, {fetch: (async (_u: unknown, init?: RequestInit) => { calls.push(init!.method!); return res(200, {"content-type": "image/tiff", "content-length": "99", "access-control-allow-origin": "*"}); }) as typeof fetch});
        expect(v).toMatchObject({reachable: true, status: 200, contentType: "image/tiff", contentLength: 99, allowOrigin: "*", method: "HEAD"});
        expect(calls).toEqual(["HEAD"]);
    });
    it("falls back to a one-byte GET when HEAD is refused or fails", async () => {
        const seen: [string, string | undefined][] = [];
        const f = (async (_u: unknown, init?: RequestInit) => { seen.push([init!.method!, (init!.headers as Record<string, string> | undefined)?.range]); return init!.method === "HEAD" ? res(405) : res(206); }) as typeof fetch;
        const v = await validate(opt, {fetch: f});
        expect(v).toMatchObject({reachable: true, status: 206, method: "GET"});
        expect(seen).toEqual([["HEAD", undefined], ["GET", "bytes=0-0"]]);
        expect(v.notes[0]).toEqual({code: "validate.head-refused", params: {status: 405}});
        const boom = (async (_u: unknown, init?: RequestInit) => { throw new TypeError(init!.method === "HEAD" ? "x" : "Failed to fetch"); }) as typeof fetch;
        const bad = await validate(opt, {fetch: boom});
        expect(bad.reachable).toBe(false);
        expect(bad.notes.map((n) => n.code)).toEqual(["validate.head-failed", "validate.network-failed"]);
    });
    it("a 404 is an answer, not an error; an unusable option is not requested; a cancellation throws", async () => {
        const f404 = (async () => res(404)) as typeof fetch;
        expect(await validate(opt, {fetch: f404})).toMatchObject({reachable: false, status: 404});
        let called = false;
        const v = await validate({...opt, usable: false, reason: "private-host"}, {fetch: (async () => { called = true; return res(200); }) as typeof fetch});
        expect(v.reachable).toBe(false); expect(called).toBe(false);
        const abort = (async () => { throw new DOMException("x", "AbortError"); }) as typeof fetch;
        await expect(validate(opt, {fetch: abort})).rejects.toMatchObject({name: "AbortError"});
        await expect(validate(opt, {fetch: (async (_u: unknown, init?: RequestInit) => { if (init!.method === "HEAD") return res(405); throw new DOMException("x", "AbortError"); }) as typeof fetch})).rejects.toMatchObject({name: "AbortError"});
    });
});
