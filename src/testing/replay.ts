import {keptHeaders, trimBody, type Fixture, type FixtureEntry, type TrimOptions} from "./fixture.js";

/** A request a {@link ReplayFetch} received. */
export interface RecordedCall {
    /** The HTTP method, in upper case. */
    method: string;
    /** The URL as it was asked for. */
    url: string;
    /** The request headers, names in lower case. */
    headers: Record<string, string>;
}

/** A `fetch` that answers from fixtures. It also remembers what it was asked. */
export interface ReplayFetch {
    /** The `fetch` function: pass it as the `fetch` option of the library. */
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
    /** The requests received so far, in order: `{method, url, headers}`. */
    readonly calls: RecordedCall[];
}

/** What to do when a request has no recorded answer. */
export interface ReplayOptions {
    /** `"error"` (default) rejects with a message that names the closest recorded URLs; `"404"` answers 404, like a server would. */
    onMiss?: "error" | "404";
}

/** URL form used to match: host in lower case, query parameters sorted, so `?a=1&b=2` matches `?b=2&a=1`. Nothing else is changed. */
export function matchKey(method: string, url: string): string {
    try {
        const u = new URL(url);
        const params: [string, string][] = [];
        u.searchParams.forEach((v, k) => params.push([k, v]));
        params.sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : x > y ? 1 : 0) : a < b ? -1 : 1));
        const q = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
        return `${method.toUpperCase()} ${u.protocol}//${u.host.toLowerCase()}${u.pathname}${q ? "?" + q : ""}`;
    } catch {
        return `${method.toUpperCase()} ${url}`;
    }
}

/**
 * Makes a `fetch` that replays fixtures. Matching is by method and URL (query parameters in any order). The same request
 * asked twice gets the recorded answer each time; if one URL was recorded several times, the answers come in recorded order
 * and the last one repeats.
 */
export function replayFetch(fixtures: Fixture | Fixture[], options: ReplayOptions = {}): ReplayFetch {
    const list = Array.isArray(fixtures) ? fixtures : [fixtures];
    const byKey = new Map<string, FixtureEntry[]>();
    for (const f of list) for (const e of f.entries) {
        const k = matchKey(e.method, e.url);
        const bucket = byKey.get(k);
        if (bucket) bucket.push(e); else byKey.set(k, [e]);
    }
    const seen = new Map<string, number>();
    const calls: RecordedCall[] = [];

    const fn = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const method = (init?.method ?? "GET").toUpperCase();
        const headers: Record<string, string> = {};
        new Headers(init?.headers).forEach((v, k) => { headers[k.toLowerCase()] = v; });
        calls.push({method, url, headers});
        if (init?.signal?.aborted) throw new DOMException("The operation was aborted.", "AbortError");
        const key = matchKey(method, url);
        const bucket = byKey.get(key);
        if (!bucket) {
            if (options.onMiss === "404") return new Response('{"code":"NotFound"}', {status: 404, headers: {"content-type": "application/json"}});
            const path = key.split("?")[0] ?? key;
            const near = [...byKey.keys()].filter((k) => k.startsWith(path)).slice(0, 5);
            throw new TypeError(`replayFetch: no recorded answer for ${key}` + (near.length ? `. Recorded with the same path:\n  ${near.join("\n  ")}` : ""));
        }
        const n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        const e = bucket[Math.min(n, bucket.length - 1)]!;
        if (e.status === 0) throw new TypeError("Failed to fetch");
        const noBody = e.status === 204 || e.status === 304 || method === "HEAD";
        return new Response(noBody ? null : e.body, {status: e.status, headers: e.headers});
    }) as ReplayFetch;
    Object.defineProperty(fn, "calls", {value: calls, enumerable: true});
    return fn;
}

/** A `fetch` that passes requests to a real one and records the answers. */
export interface RecordingFetch {
    /** The `fetch` function: pass it as the `fetch` option of the library. */
    (input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
    /** The fixture of everything recorded so far. */
    fixture(): Fixture;
}

/** What {@link recordFetch} needs. */
export interface RecordOptions extends TrimOptions {
    /** A short name of the server. */
    server: string;
    /** Where it comes from: its URL. */
    source: string;
    /** The real `fetch`. Default: the global one. */
    fetch?: typeof fetch;
    /** Today, `YYYY-MM-DD`. Left out of the fixture when not given, so a recording is reproducible. */
    recordedAt?: string;
}

/**
 * Wraps a real `fetch` and records every answer, trimmed and with only the `KEPT_HEADERS`. The answers are passed on
 * untrimmed, so the library sees the real thing while the fixture stays small.
 */
export function recordFetch(options: RecordOptions): RecordingFetch {
    const real = options.fetch ?? globalThis.fetch.bind(globalThis);
    const entries: FixtureEntry[] = [];
    const fn = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const method = (init?.method ?? "GET").toUpperCase();
        let res: Response;
        try {
            res = await real(input, init);
        } catch (e) {
            if (!(e instanceof Error && e.name === "AbortError")) entries.push({method, url, status: 0, headers: {}, body: ""});
            throw e;
        }
        const text = method === "HEAD" ? "" : await res.clone().text();
        const headers: Record<string, string> = {};
        res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
        const {body, trimmed} = trimBody(text, options);
        entries.push({method, url, status: res.status, headers: keptHeaders(headers), body, ...(trimmed ? {trimmed} : {})});
        return res;
    }) as RecordingFetch;
    fn.fixture = () => ({server: options.server, source: options.source, ...(options.recordedAt ? {recordedAt: options.recordedAt} : {}), entries: [...entries]});
    return fn;
}
