/**
 * The codes of {@link RecordsError}. They are stable and dotted; an application can switch on them and translate them.
 *
 * - `aborted`: the caller cancelled the request. A normal outcome, not a failure (see {@link isCancelled}).
 * - `timeout`: the request took longer than `timeoutMs`.
 * - `network.failed`: no response came back (a refused connection, a DNS failure, or, in a browser, a blocked cross-origin read).
 * - `http.unauthorized`, `http.forbidden`, `http.not-found`, `http.rate-limited`: statuses 401, 403, 404 and 429.
 * - `http.error`: any other status outside 200 to 299.
 * - `response.not-json`: a success status, but the body is not JSON (HTML, XML or text).
 * - `response.invalid-json`: the body says it is JSON and does not parse.
 * - `request.invalid`: the request was refused before it was sent, because an input is not valid.
 * - `unavailable`: a parameter the request needs is not honoured by this server (ignored, refused or failing), and the caller asked to fail. `params` has `capability`, `declared`, `verified` and `evidence`.
 */
export const ERROR_CODES = [
    "aborted", "timeout", "network.failed",
    "http.unauthorized", "http.forbidden", "http.not-found", "http.rate-limited", "http.error",
    "response.not-json", "response.invalid-json", "request.invalid", "unavailable",
] as const;

/** One of the {@link ERROR_CODES}. Later versions may add codes; handle unknown ones as a general failure. */
export type ErrorCode = (typeof ERROR_CODES)[number];

/** What kind of body an error response had. HTML and XML bodies are never shown, only summarised in `excerpt`. */
export type BodyKind = "json" | "problem" | "text" | "html" | "xml" | "empty";

/** An RFC 9457 problem document (`application/problem+json`), as the server sent it. */
export interface ProblemDetails {
    /** A URI that identifies the problem type. */
    type?: string;
    /** A short summary of the problem type. */
    title?: string;
    /** The HTTP status the server put in the document. */
    status?: number;
    /** An explanation specific to this occurrence. */
    detail?: string;
    /** A URI that identifies this occurrence. */
    instance?: string;
}

/** The plain-data form of a {@link RecordsError}: what `toJSON` returns and `fromJSON` reads. */
export interface RecordsErrorData {
    /** The stable code. */
    code: ErrorCode;
    /** Values for the application's message: `status`, `method`, `serverCode`, `serverMessage`, `retryAfterSeconds`, `scheme`... */
    params?: Record<string, unknown>;
    /** The HTTP status, when a response came back. */
    status?: number;
    /** The URL that was requested, without credentials. */
    url?: string;
    /** The problem document, when the body was `application/problem+json`. */
    problem?: ProblemDetails;
    /** A short, safe, tag-free excerpt of the body, bounded in length. Present for HTML, XML and text bodies. */
    excerpt?: string;
    /** What kind of body the response had. */
    bodyKind?: BodyKind;
}

/**
 * The one error this library throws. It is plain data inside: `toJSON` and {@link RecordsError.fromJSON} round-trip it, so
 * it survives `structuredClone`, a worker, or a backend. The `message` is for developers; show your users text of your own
 * from the `code` and `params`.
 */
export class RecordsError extends Error implements RecordsErrorData {
    /** The stable code. */
    readonly code: ErrorCode;
    /** Values for the application's message. */
    readonly params?: Record<string, unknown>;
    /** The HTTP status, when a response came back. */
    readonly status?: number;
    /** The URL that was requested. */
    readonly url?: string;
    /** The problem document, when the body was `application/problem+json`. */
    readonly problem?: ProblemDetails;
    /** A short, safe excerpt of the body. */
    readonly excerpt?: string;
    /** What kind of body the response had. */
    readonly bodyKind?: BodyKind;

    /** Makes an error from its plain-data form. */
    constructor(data: RecordsErrorData) {
        super(describe(data));
        this.name = "RecordsError";
        this.code = data.code;
        if (data.params) this.params = data.params;
        if (data.status !== undefined) this.status = data.status;
        if (data.url !== undefined) this.url = data.url;
        if (data.problem) this.problem = data.problem;
        if (data.excerpt !== undefined) this.excerpt = data.excerpt;
        if (data.bodyKind) this.bodyKind = data.bodyKind;
    }

    /** The plain-data form: JSON-safe, and the input of {@link RecordsError.fromJSON}. */
    toJSON(): RecordsErrorData {
        const out: RecordsErrorData = {code: this.code};
        if (this.params) out.params = this.params;
        if (this.status !== undefined) out.status = this.status;
        if (this.url !== undefined) out.url = this.url;
        if (this.problem) out.problem = this.problem;
        if (this.excerpt !== undefined) out.excerpt = this.excerpt;
        if (this.bodyKind) out.bodyKind = this.bodyKind;
        return out;
    }

    /** Rebuilds an error from {@link RecordsError.toJSON}. */
    static fromJSON(data: RecordsErrorData): RecordsError {
        return new RecordsError(data);
    }
}

function describe(d: RecordsErrorData): string {
    const where = d.url ? ` (${d.url})` : "";
    const what = d.status !== undefined ? ` status ${d.status}` : "";
    const detail = d.problem?.detail ?? (typeof d.params?.serverMessage === "string" ? d.params.serverMessage : undefined);
    return `${d.code}${what}${where}${detail ? `: ${detail}` : ""}`;
}

/** True when `error` is a {@link RecordsError}. */
export function isRecordsError(error: unknown): error is RecordsError {
    return error instanceof RecordsError;
}

/** True when the request ended because the caller cancelled it. That is a normal outcome: do not report it as a failure. */
export function isCancelled(error: unknown): boolean {
    return (isRecordsError(error) && error.code === "aborted") || (error instanceof Error && error.name === "AbortError");
}
