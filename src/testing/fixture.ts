// Recorded servers as tests. A fixture is a list of recorded responses, replayed offline by method and URL, so the same
// scenario can run in Node, in a browser and in CI without a network. This file has no Node-only API, so a client can use it
// in its own tests as well.

/** What the recorder cut from a body. */
export interface TrimInfo {
    /** A `features` or `records` array that was shortened. */
    features?: FeatureTrim;
    /** How many long strings were cut. */
    strings?: number;
}

/** A shortened array of features or records. */
export interface FeatureTrim {
    /** How many items the server sent. */
    from: number;
    /** How many are kept. */
    to: number;
}

/** What {@link trimBody} returns. */
export interface TrimResult {
    /** The body, trimmed. */
    body: string;
    /** What was cut. Absent when nothing was. */
    trimmed?: TrimInfo;
}

/** One recorded response. */
export interface FixtureEntry {
    /** The HTTP method. */
    method: string;
    /** The full URL that was requested. */
    url: string;
    /** The HTTP status that came back. `0` records a network failure. */
    status: number;
    /** The response headers worth keeping, names in lower case. */
    headers: Record<string, string>;
    /** The body as text, as it was sent (after any {@link TrimOptions} were applied). */
    body: string;
    /** Set when the recorder cut the body down: what was cut, so a test knows the entry is partial. */
    trimmed?: TrimInfo;
    /** Free text: why this entry is here, or how it was made. */
    comment?: string;
}

/** A set of recorded responses from one server. */
export interface Fixture {
    /** A short name of the server, such as `pygeoapi`. */
    server: string;
    /** Where the responses came from: a URL, or `synthetic` for hand-made ones. */
    source: string;
    /** True for hand-made fixtures. Tests that need real behaviour must not use them. */
    synthetic?: boolean;
    /** When it was recorded, `YYYY-MM-DD`. */
    recordedAt?: string;
    /** The recorded responses. */
    entries: FixtureEntry[];
}

/** How the recorder cuts bodies down so fixtures stay small. */
export interface TrimOptions {
    /** Keep at most this many items of a `features` or `records` array. Default 10. */
    maxFeatures?: number;
    /** Cut any string longer than this. Default 400. */
    maxString?: number;
}

/** The response headers kept in a fixture. Everything else is dropped, so fixtures do not depend on a particular day or machine. */
export const KEPT_HEADERS = ["content-type", "link", "location", "retry-after", "www-authenticate", "access-control-allow-origin",
    "access-control-allow-headers", "access-control-expose-headers", "etag", "last-modified", "content-language", "cache-control"] as const;

/** Lower-cases header names and keeps only the {@link KEPT_HEADERS}. */
export function keptHeaders(headers: Record<string, string>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const h of KEPT_HEADERS) {
        const v = headers[h] ?? headers[h.toLowerCase()];
        if (v !== undefined) out[h] = v;
    }
    return out;
}

/**
 * Cuts a JSON body down: long arrays named `features` or `records`, and long strings. Bodies that are not JSON are returned
 * unchanged. The numbers a server reports (`numberMatched`, `numberReturned`) are never touched: the entry's `trimmed`
 * field says the page is shorter than the server said.
 */
export function trimBody(body: string, options: TrimOptions = {}): TrimResult {
    const maxFeatures = options.maxFeatures ?? 10;
    const maxString = options.maxString ?? 400;
    let json: unknown;
    try {
        json = JSON.parse(body);
    } catch {
        return {body};
    }
    const trimmed: TrimInfo = {};
    let strings = 0;
    const walk = (v: unknown, key?: string): unknown => {
        if (typeof v === "string") {
            if (v.length > maxString) { strings++; return v.slice(0, maxString); }
            return v;
        }
        if (Array.isArray(v)) {
            const items = (key === "features" || key === "records") && v.length > maxFeatures ? v.slice(0, maxFeatures) : v;
            if (items !== v) trimmed.features = {from: v.length, to: items.length};
            return items.map((x) => walk(x));
        }
        if (v && typeof v === "object") {
            const o: Record<string, unknown> = {};
            for (const [k, x] of Object.entries(v)) o[k] = walk(x, k);
            return o;
        }
        return v;
    };
    const out = walk(json);
    if (strings) trimmed.strings = strings;
    const changed = trimmed.features !== undefined || trimmed.strings !== undefined;
    return changed ? {body: JSON.stringify(out), trimmed} : {body};
}
