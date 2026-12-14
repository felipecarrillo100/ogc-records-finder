// Layer 1: transport. One injected `fetch`, an AbortSignal, timeouts, and a strict rule about where credentials go.
// No globals are read at import time: `fetch` is resolved when a request is made.
import {readBody, MAX_EXCERPT} from "./bodies.js";
import {RecordsError} from "./errors.js";

/** What a {@link Transport} needs. Every field is optional. */
export interface TransportOptions {
    /** The `fetch` to use. Default: the global `fetch`, looked up when a request is made. */
    fetch?: typeof fetch;
    /** Cancels every request of this transport. A cancelled request is a normal outcome ({@link isCancelled}). */
    signal?: AbortSignal;
    /** Milliseconds before a request is abandoned with `timeout`. Default 30 000. Use 0 for none. */
    timeoutMs?: number;
    /**
     * Headers added to requests, such as `Authorization`. **Only sent to the connection's origin and to
     * {@link TransportOptions.credentialsOrigins}**; a `next` link to any other origin goes without them.
     */
    requestHeaders?: Record<string, string>;
    /** The `credentials` mode of `fetch` (`"include"` sends cookies). Same origin rule as `requestHeaders`. */
    credentials?: RequestCredentials;
    /** Origins besides the connection's own that may receive `requestHeaders` and `credentials`, for example `https://auth.example.org`. */
    credentialsOrigins?: string[];
    /** Rewrites every URL just before it is requested, for a CORS proxy. Applied after the origin rule is decided. */
    proxify?: (url: string) => string;
    /** The longest excerpt of an error body kept, in characters. Default 300. */
    maxExcerpt?: number;
}

/** Options of one request. */
export interface RequestOptions {
    /** `GET` by default. */
    method?: "GET" | "HEAD" | "POST";
    /** The `Accept` header. Default `application/geo+json, application/json;q=0.9`. */
    accept?: string;
    /** More headers. They are public headers (such as `Content-Type`); credentials belong in {@link TransportOptions.requestHeaders}. */
    headers?: Record<string, string>;
    /** The body of a `POST`. */
    body?: string;
    /** When true a status outside 200 to 299 is returned, not thrown. Probes use this. */
    allowStatus?: boolean;
    /** Cancels this request (as well as the transport's own signal). */
    signal?: AbortSignal;
}

/** What came back. Plain data. */
export interface TransportResponse {
    /** The URL that was requested. */
    url: string;
    /** The HTTP status. */
    status: number;
    /** The response headers, names in lower case. */
    headers: Record<string, string>;
    /** The body as text. Empty for `HEAD`. */
    text: string;
}

/** A parsed JSON answer, with the response it came from. */
export interface JsonResponse<T> {
    /** The parsed body. */
    data: T;
    /** The response: status, headers and the original text. */
    response: TransportResponse;
}

/** Layer 1: sends requests, reads responses, and turns every failure into a {@link RecordsError}. */
export interface Transport {
    /** The origin the credentials belong to. */
    readonly origin: string;
    /** True when `url` is on an origin that may receive credentials. */
    isCredentialed(url: string): boolean;
    /** Sends a request. Throws a {@link RecordsError} for a network failure, a timeout, a cancellation or (unless `allowStatus`) a status outside 200 to 299. */
    request(url: string, options?: RequestOptions): Promise<TransportResponse>;
    /** Sends a `GET` and returns the parsed JSON. Throws `response.not-json` or `response.invalid-json` when the body is not JSON. */
    json<T = unknown>(url: string, options?: RequestOptions): Promise<JsonResponse<T>>;
}

const DEFAULT_ACCEPT = "application/geo+json, application/json;q=0.9";

/** The origin of a URL, or `undefined` when it is not an absolute URL. */
function originOf(url: string): string | undefined {
    try {
        return new URL(url).origin;
    } catch {
        return undefined;
    }
}

/** A URL without credentials in it (`user:pass@`), for errors and logs. */
function safeUrl(url: string): string {
    try {
        const u = new URL(url);
        u.username = "";
        u.password = "";
        return u.toString();
    } catch {
        return url;
    }
}

function retryAfterSeconds(value: string | undefined): number | undefined {
    if (!value) return undefined;
    if (/^\d+$/.test(value.trim())) return Number(value);
    const at = Date.parse(value);
    return Number.isNaN(at) ? undefined : Math.max(0, Math.round((at - Date.now()) / 1000));
}

/**
 * Makes a transport for one connection. `baseUrl` is the connection's URL: its origin is the one that receives
 * `requestHeaders` and `credentials`.
 */
export function createTransport(baseUrl: string, options: TransportOptions = {}): Transport {
    const origin = originOf(baseUrl);
    if (!origin) throw new RecordsError({code: "request.invalid", params: {reason: "not-absolute-url", field: "url"}, url: baseUrl});
    const allowed = new Set([origin, ...(options.credentialsOrigins ?? []).map((o) => originOf(o) ?? o)]);
    const timeoutMs = options.timeoutMs ?? 30_000;
    const maxExcerpt = options.maxExcerpt ?? MAX_EXCERPT;

    const isCredentialed = (url: string): boolean => {
        const o = originOf(url);
        return o !== undefined && allowed.has(o);
    };

    async function request(url: string, opts: RequestOptions = {}): Promise<TransportResponse> {
        const method = opts.method ?? "GET";
        const shown = safeUrl(url);
        const credentialed = isCredentialed(url);
        const headers: Record<string, string> = {accept: opts.accept ?? DEFAULT_ACCEPT, ...(opts.headers ?? {})};
        if (credentialed && options.requestHeaders) Object.assign(headers, options.requestHeaders);

        // One controller for the caller's signals and the timeout, so a timeout and a cancellation can be told apart.
        const controller = new AbortController();
        let timedOut = false;
        const sources = [options.signal, opts.signal].filter((s): s is AbortSignal => !!s);
        const onAbort = () => controller.abort();
        for (const s of sources) {
            if (s.aborted) controller.abort(); else s.addEventListener("abort", onAbort, {once: true});
        }
        const timer = timeoutMs > 0 ? setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs) : undefined;

        try {
            if (controller.signal.aborted) throw new RecordsError({code: "aborted", params: {method}, url: shown});   // cancelled before it was sent: nothing goes out
            const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
            const target = options.proxify ? options.proxify(url) : url;
            const init: RequestInit = {method, headers, signal: controller.signal, credentials: credentialed ? options.credentials : "omit"};
            if (opts.body !== undefined) init.body = opts.body;
            let res: Response;
            let text = "";
            try {
                res = await doFetch(target, init);
                text = method === "HEAD" ? "" : await res.text();
            } catch (e) {
                if (timedOut) throw new RecordsError({code: "timeout", params: {timeoutMs, method}, url: shown});
                if (controller.signal.aborted || (e instanceof Error && e.name === "AbortError")) throw new RecordsError({code: "aborted", params: {method}, url: shown});
                throw new RecordsError({code: "network.failed", params: {method, reason: e instanceof Error ? e.message : String(e)}, url: shown});
            }
            const outHeaders: Record<string, string> = {};
            res.headers.forEach((v, k) => { outHeaders[k.toLowerCase()] = v; });
            const out: TransportResponse = {url: shown, status: res.status, headers: outHeaders, text};
            if (res.status >= 200 && res.status < 300) return out;
            if (opts.allowStatus) return out;
            throw errorFromResponse(out, method, maxExcerpt);
        } finally {
            if (timer) clearTimeout(timer);
            for (const s of sources) s.removeEventListener("abort", onAbort);
        }
    }

    async function json<T = unknown>(url: string, opts: RequestOptions = {}): Promise<JsonResponse<T>> {
        const response = await request(url, opts);
        const body = readBody(response.headers["content-type"], response.text, maxExcerpt);
        if (body.kind === "json" || body.kind === "problem") return {data: body.json as T, response};
        const says = (response.headers["content-type"] ?? "").toLowerCase().includes("json");
        throw new RecordsError({
            code: says ? "response.invalid-json" : "response.not-json", status: response.status, url: response.url,
            params: {contentType: response.headers["content-type"]}, bodyKind: body.kind, excerpt: body.excerpt ?? body.serverMessage,
        });
    }

    return {origin, isCredentialed, request, json};
}

/** @internal Builds the error of a response whose status is not a success. */
export function errorFromResponse(res: TransportResponse, method: string, maxExcerpt = MAX_EXCERPT): RecordsError {
    const body = readBody(res.headers["content-type"], res.text, maxExcerpt);
    const params: Record<string, unknown> = {status: res.status, method};
    if (body.serverCode) params.serverCode = body.serverCode;
    if (body.serverMessage) params.serverMessage = body.serverMessage;
    const code = res.status === 401 ? "http.unauthorized" : res.status === 403 ? "http.forbidden" : res.status === 404 ? "http.not-found"
        : res.status === 429 ? "http.rate-limited" : "http.error";
    if (res.status === 401) {
        const scheme = res.headers["www-authenticate"]?.trim().split(/\s+/)[0];
        if (scheme) params.scheme = scheme;
    }
    if (res.status === 429) {
        const seconds = retryAfterSeconds(res.headers["retry-after"]);
        if (seconds !== undefined) params.retryAfterSeconds = seconds;
    }
    return new RecordsError({
        code, status: res.status, url: res.url, params, bodyKind: body.kind,
        ...(body.problem ? {problem: body.problem} : {}),
        // HTML, XML and text keep a bounded excerpt; JSON bodies are summarised in params
        ...(body.excerpt !== undefined && body.kind !== "json" && body.kind !== "problem" ? {excerpt: body.excerpt} : {}),
    });
}
