import {describe, expect, it} from "vitest";
import {ERROR_CODES, RecordsError, isCancelled, isRecordsError} from "../src/index.js";
import {readBody, plainExcerpt} from "../src/bodies.js";
import {errorFromResponse} from "../src/transport.js";

describe("RecordsError", () => {
    it("is plain data inside: toJSON and fromJSON round-trip, and it survives JSON and structuredClone", () => {
        const e = new RecordsError({code: "http.rate-limited", status: 429, url: "https://x.example/items", params: {status: 429, retryAfterSeconds: 3},
            bodyKind: "problem", problem: {title: "Too many", status: 429, detail: "Slow down"}, excerpt: "hi"});
        const data = e.toJSON();
        expect(RecordsError.fromJSON(JSON.parse(JSON.stringify(data))).toJSON()).toEqual(data);
        expect(RecordsError.fromJSON(structuredClone(data)).toJSON()).toEqual(data);
        expect(isRecordsError(RecordsError.fromJSON(data))).toBe(true);
        expect(e.message).toContain("http.rate-limited");
        expect(e.message).toContain("429");
    });

    it("leaves out what it does not have", () => {
        expect(new RecordsError({code: "aborted"}).toJSON()).toEqual({code: "aborted"});
    });

    it("cancellation is recognised, and only cancellation", () => {
        expect(isCancelled(new RecordsError({code: "aborted"}))).toBe(true);
        expect(isCancelled(Object.assign(new Error("x"), {name: "AbortError"}))).toBe(true);
        expect(isCancelled(new RecordsError({code: "timeout"}))).toBe(false);
        expect(isCancelled(new Error("other"))).toBe(false);
    });

    it("the list of codes is stable and dotted (an application switches on these)", () => {
        expect([...ERROR_CODES]).toEqual(["aborted", "timeout", "network.failed", "http.unauthorized", "http.forbidden", "http.not-found",
            "http.rate-limited", "http.error", "response.not-json", "response.invalid-json", "request.invalid", "unavailable"]);
    });
});

describe("reading error bodies: the six shapes the field uses", () => {
    it("{code, type, description} (pygeoapi)", () => {
        const b = readBody("application/json", '{"code":"InvalidParameterValue","type":"http://x","description":"bbox is wrong"}');
        expect(b).toMatchObject({kind: "json", serverCode: "InvalidParameterValue", serverMessage: "bbox is wrong"});
    });
    it("{code, description} (CubeWerx)", () => {
        expect(readBody("application/json", '{"code":"BadRequest","description":"nope"}')).toMatchObject({serverCode: "BadRequest", serverMessage: "nope"});
    });
    it("problem+json (RFC 9457)", () => {
        const b = readBody("application/problem+json", '{"type":"about:blank","title":"Bad","status":400,"detail":"d"}');
        expect(b).toMatchObject({kind: "problem", problem: {title: "Bad", status: 400, detail: "d"}});
    });
    it("a problem document without the problem content type is still recognised", () => {
        expect(readBody("application/json", '{"title":"Bad","status":400,"detail":"d"}').kind).toBe("problem");
    });
    it("{message, error, statusCode} (a Node server)", () => {
        const b = readBody("application/json", '{"message":"Cannot read x","error":"Internal Server Error","statusCode":500}');
        expect(b).toMatchObject({kind: "json", serverMessage: "Cannot read x"});
    });
    it("{error: {code, message}} (ArcGIS)", () => {
        expect(readBody("application/json", '{"error":{"code":400,"message":"Unable to complete operation."}}'))
            .toMatchObject({serverCode: "400", serverMessage: "Unable to complete operation."});
    });
    it("plain text", () => {
        expect(readBody("text/plain", "Something broke")).toMatchObject({kind: "text", serverMessage: "Something broke"});
    });
    it("HTML is never surfaced as a message: only a bounded, tag-free excerpt", () => {
        const html = "<html><head><style>p{}</style></head><body><h1>Error</h1><script>alert(1)</script><p>Server &amp; down</p></body></html>";
        const b = readBody("text/html", html);
        expect(b.kind).toBe("html");
        expect(b.serverMessage).toBeUndefined();
        expect(b.excerpt).toBe("Error Server & down");
        expect(b.excerpt).not.toContain("<");
        expect(b.excerpt).not.toContain("alert");
    });
    it("an OGC exception report is read from its XML", () => {
        const xml = '<?xml version="1.0"?><ows:ExceptionReport xmlns:ows="http://www.opengis.net/ows/1.1"><ows:Exception exceptionCode="InvalidParameterValue"><ows:ExceptionText>Bad bbox</ows:ExceptionText></ows:Exception></ows:ExceptionReport>';
        expect(readBody("application/xml", xml)).toMatchObject({kind: "xml", serverCode: "InvalidParameterValue", excerpt: "Bad bbox"});
    });
    it("an empty body, and a body that says JSON and is not", () => {
        expect(readBody("application/json", "  ")).toEqual({kind: "empty"});
        expect(readBody("application/json", "{oops").kind).toBe("text");
    });
    it("excerpts are bounded", () => {
        expect(plainExcerpt("x".repeat(1000), 50)).toHaveLength(50);
        expect(plainExcerpt("x".repeat(1000), 50).endsWith("…")).toBe(true);
    });
});

describe("the error of a response", () => {
    const res = (status: number, headers: Record<string, string>, text: string) => ({url: "https://x.example/a", status, headers, text});

    it("gives 401, 403, 404 and 429 their own codes, and everything else http.error with the status", () => {
        expect(errorFromResponse(res(401, {}, ""), "GET").code).toBe("http.unauthorized");
        expect(errorFromResponse(res(403, {}, ""), "GET").code).toBe("http.forbidden");
        expect(errorFromResponse(res(404, {}, ""), "GET").code).toBe("http.not-found");
        expect(errorFromResponse(res(429, {}, ""), "GET").code).toBe("http.rate-limited");
        const e = errorFromResponse(res(500, {}, ""), "GET");
        expect(e.code).toBe("http.error");
        expect(e.status).toBe(500);
    });
    it("reports the authentication scheme a 401 asks for", () => {
        expect(errorFromResponse(res(401, {"www-authenticate": 'Basic realm="x"'}, ""), "GET").params).toMatchObject({scheme: "Basic"});
    });
    it("reads Retry-After in seconds and as a date", () => {
        expect(errorFromResponse(res(429, {"retry-after": "7"}, ""), "GET").params).toMatchObject({retryAfterSeconds: 7});
        const soon = new Date(Date.now() + 5000).toUTCString();
        const s = errorFromResponse(res(429, {"retry-after": soon}, ""), "GET").params?.retryAfterSeconds as number;
        expect(s).toBeGreaterThanOrEqual(3);
        expect(s).toBeLessThanOrEqual(6);
    });
    it("keeps a bounded excerpt for an HTML page and none for JSON", () => {
        const html = errorFromResponse(res(500, {"content-type": "text/html"}, "<html><body>" + "boom ".repeat(200) + "</body></html>"), "GET", 100);
        expect(html.bodyKind).toBe("html");
        expect(html.excerpt?.length).toBeLessThanOrEqual(100);
        const j = errorFromResponse(res(400, {"content-type": "application/json"}, '{"code":"X","description":"y"}'), "GET");
        expect(j.excerpt).toBeUndefined();
        expect(j.params).toMatchObject({serverCode: "X", serverMessage: "y"});
    });
    it("carries the problem document", () => {
        const e = errorFromResponse(res(500, {"content-type": "application/problem+json"}, '{"title":"T","status":500,"detail":"D"}'), "GET");
        expect(e.problem).toEqual({title: "T", status: 500, detail: "D"});
        expect(e.message).toContain("D");
    });
});
