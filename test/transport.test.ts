import {describe, expect, it} from "vitest";
import {RecordsError, createTransport, isCancelled} from "../src/index.js";
import {replayFetch} from "../src/testing/index.js";
import {jsonEntry, synthetic} from "./helpers.js";

const BASE = "https://records.example.org/api";
type Call = {url: string; headers: Record<string, string>; credentials?: RequestCredentials};

/** A fetch that records how it was called and answers with `answer`. */
function spy(answer: () => Response | Promise<Response> = () => new Response("{}", {status: 200, headers: {"content-type": "application/json"}})) {
    const calls: Call[] = [];
    const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const headers: Record<string, string> = {};
        new Headers(init?.headers).forEach((v, k) => { headers[k] = v; });
        calls.push({url: String(input), headers, credentials: init?.credentials});
        return answer();
    }) as typeof fetch;
    return {fn, calls};
}

async function failure(p: Promise<unknown>): Promise<RecordsError> {
    try {
        await p;
    } catch (e) {
        expect(e).toBeInstanceOf(RecordsError);
        return e as RecordsError;
    }
    throw new Error("expected a failure");
}

describe("credentials go only where they belong", () => {
    const options = {requestHeaders: {authorization: "Bearer secret"}, credentials: "include" as const};

    it("sends headers and credentials to the connection's origin", async () => {
        const s = spy();
        await createTransport(BASE, {...options, fetch: s.fn}).request(`${BASE}/collections`);
        expect(s.calls[0]!.headers.authorization).toBe("Bearer secret");
        expect(s.calls[0]!.credentials).toBe("include");
    });
    it("does not send them to another origin, such as a next link that points elsewhere", async () => {
        const s = spy();
        await createTransport(BASE, {...options, fetch: s.fn}).request("https://evil.example.net/items?page=2");
        expect(s.calls[0]!.headers.authorization).toBeUndefined();
        expect(s.calls[0]!.credentials).toBe("omit");
        expect(s.calls[0]!.headers.accept).toBeDefined();
    });
    it("does not send them to the same host on another port or scheme", async () => {
        const s = spy();
        const t = createTransport(BASE, {...options, fetch: s.fn});
        await t.request("http://records.example.org/api/x");
        await t.request("https://records.example.org:8443/api/x");
        expect(s.calls.every((c) => c.headers.authorization === undefined)).toBe(true);
    });
    it("sends them to an origin the application listed", async () => {
        const s = spy();
        const t = createTransport(BASE, {...options, credentialsOrigins: ["https://files.example.org/some/path"], fetch: s.fn});
        await t.request("https://files.example.org/x");
        expect(s.calls[0]!.headers.authorization).toBe("Bearer secret");
        expect(t.isCredentialed("https://files.example.org/y")).toBe(true);
        expect(t.isCredentialed("https://other.example.org/y")).toBe(false);
    });
    it("a URL that is not absolute is refused up front", () => {
        expect(() => createTransport("/relative")).toThrowError(RecordsError);
    });
    it("a password in a URL never reaches an error", async () => {
        const e = await failure(createTransport(BASE, {fetch: replayFetch(synthetic("s", []), {onMiss: "404"})}).request("https://user:pw@records.example.org/api/x"));
        expect(e.url).not.toContain("pw");
    });
});

describe("outcomes", () => {
    it("returns status, lower-case headers and the text", async () => {
        const f = replayFetch(synthetic("s", [{method: "GET", url: `${BASE}/a`, status: 200, headers: {"Content-Type": "text/plain", "X-Thing": "1"}, body: "hello"}]));
        const r = await createTransport(BASE, {fetch: f}).request(`${BASE}/a`);
        expect(r).toMatchObject({status: 200, text: "hello"});
        expect(r.headers["content-type"]).toBe("text/plain");
    });
    it("json() parses JSON and says so when a success is not JSON", async () => {
        const f = replayFetch(synthetic("s", [jsonEntry(`${BASE}/ok`, {a: 1}), jsonEntry(`${BASE}/html`, "<html>hi</html>", 200, "text/html"),
            jsonEntry(`${BASE}/bad`, "{oops", 200, "application/json")]));
        const t = createTransport(BASE, {fetch: f});
        expect((await t.json<{a: number}>(`${BASE}/ok`)).data.a).toBe(1);
        expect((await failure(t.json(`${BASE}/html`))).code).toBe("response.not-json");
        expect((await failure(t.json(`${BASE}/bad`))).code).toBe("response.invalid-json");
    });
    it("throws the error of a failing status, and returns the response with allowStatus", async () => {
        const f = replayFetch(synthetic("s", [jsonEntry(`${BASE}/x`, {code: "Nope", description: "no"}, 500)]));
        const t = createTransport(BASE, {fetch: f});
        const e = await failure(t.request(`${BASE}/x`));
        expect(e).toMatchObject({code: "http.error", status: 500});
        expect(e.params).toMatchObject({serverCode: "Nope", serverMessage: "no"});
        expect((await t.request(`${BASE}/x`, {allowStatus: true})).status).toBe(500);
    });
    it("a network failure is network.failed", async () => {
        const e = await failure(createTransport(BASE, {fetch: (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch}).request(`${BASE}/a`));
        expect(e.code).toBe("network.failed");
    });
    it("proxify rewrites the URL that is requested, not the one in errors", async () => {
        const s = spy();
        await createTransport(BASE, {fetch: s.fn, proxify: (u) => `https://proxy.example/?u=${encodeURIComponent(u)}`}).request(`${BASE}/a`);
        expect(s.calls[0]!.url).toBe(`https://proxy.example/?u=${encodeURIComponent(`${BASE}/a`)}`);
    });
});

describe("cancellation and timeouts", () => {
    const hang = (async (_i: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_res, rej) => {
        init?.signal?.addEventListener("abort", () => rej(new DOMException("aborted", "AbortError")));
    })) as typeof fetch;

    it("a cancelled request is a normal outcome, reported as aborted", async () => {
        const ac = new AbortController();
        const p = createTransport(BASE, {fetch: hang, signal: ac.signal}).request(`${BASE}/a`);
        ac.abort();
        const e = await failure(p);
        expect(e.code).toBe("aborted");
        expect(isCancelled(e)).toBe(true);
    });
    it("a signal that was already aborted never sends", async () => {
        const ac = new AbortController();
        ac.abort();
        const s = spy();
        const e = await failure(createTransport(BASE, {fetch: s.fn}).request(`${BASE}/a`, {signal: ac.signal}));
        expect(e.code).toBe("aborted");
    });
    it("a timeout is timeout, and is not a cancellation", async () => {
        const e = await failure(createTransport(BASE, {fetch: hang, timeoutMs: 20}).request(`${BASE}/a`));
        expect(e.code).toBe("timeout");
        expect(e.params).toMatchObject({timeoutMs: 20});
        expect(isCancelled(e)).toBe(false);
    });
});
