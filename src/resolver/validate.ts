import {note, type Note} from "../notes.js";
import type {AccessOption} from "./kinds.js";

/** What {@link validate} found out about a link. */
export interface Validation {
    /** True when the server answered with a success status (or a redirect that ends in one). */
    reachable: boolean;
    /** The HTTP status, when an answer came back. */
    status?: number;
    /** The `Content-Type` of the answer. */
    contentType?: string;
    /** The `Content-Length` of the answer, in bytes. */
    contentLength?: number;
    /** The `Access-Control-Allow-Origin` header, when the answer exposes it. A browser needs it to read a cross-origin answer. */
    allowOrigin?: string;
    /** The method that gave the answer. */
    method: "HEAD" | "GET";
    /** What was found or tolerated. */
    notes: Note[];
}

/** What {@link validate} needs. */
export interface ValidateOptions {
    /** The `fetch` to use. The application owns it, so it owns the credentials and the privacy. Default: the global `fetch`. */
    fetch?: typeof fetch;
    /** Cancels the check. */
    signal?: AbortSignal;
}

/**
 * Checks that an option can be reached: a `HEAD` request, and a one-byte `GET` for a server that does not answer `HEAD`. It is
 * never part of search, it sends no credentials, and it never throws for a failed request: that is the answer (`reachable: false`).
 * It only throws for a cancellation, as an `AbortError`.
 */
export async function validate(option: AccessOption, options: ValidateOptions = {}): Promise<Validation> {
    const f = options.fetch ?? globalThis.fetch.bind(globalThis);
    const notes: Note[] = [];
    const call = async (method: "HEAD" | "GET"): Promise<Response> =>
        f(option.href, {method, credentials: "omit", redirect: "follow", ...(options.signal ? {signal: options.signal} : {}), ...(method === "GET" ? {headers: {range: "bytes=0-0"}} : {})});
    const read = (res: Response, method: "HEAD" | "GET"): Validation => {
        const len = Number(res.headers.get("content-length"));
        const ao = res.headers.get("access-control-allow-origin");
        return {reachable: res.ok, status: res.status, method, notes,
            ...(res.headers.get("content-type") ? {contentType: res.headers.get("content-type")!} : {}),
            ...(Number.isFinite(len) && res.headers.get("content-length") ? {contentLength: len} : {}),
            ...(ao ? {allowOrigin: ao} : {})};
    };
    if (!option.usable) return {reachable: false, method: "HEAD", notes: [note("validate.not-usable", {reason: option.reason})]};
    try {
        const head = await call("HEAD");
        if (head.status !== 405 && head.status !== 501 && head.status !== 403 && head.status !== 404) return read(head, "HEAD");
        notes.push(note("validate.head-refused", {status: head.status}));
    } catch (e) {
        if (e instanceof Error && e.name === "AbortError") throw e;
        notes.push(note("validate.head-failed"));
    }
    try {
        return read(await call("GET"), "GET");
    } catch (e) {
        if (e instanceof Error && e.name === "AbortError") throw e;
        notes.push(note("validate.network-failed", {reason: e instanceof Error ? e.message : String(e)}));
        return {reachable: false, method: "GET", notes};
    }
}
