// Reads the body of a response the way the field sends them. Servers answer errors in at least six shapes
// (spikes/FINDINGS.md): {code, type, description}, {code, description}, problem+json, {message, error, statusCode},
// plain text, and HTML or XML pages. This file turns any of them into one small, safe description.
import type {BodyKind, ProblemDetails} from "./errors.js";

/** @internal What was understood of a response body. */
export interface ReadBody {
    kind: BodyKind;
    /** The parsed JSON, when the body was JSON. */
    json?: unknown;
    problem?: ProblemDetails;
    /** The server's own code, as text (`InvalidParameterValue`, `500`...). */
    serverCode?: string;
    /** The server's own message. Only for JSON and plain text; never for HTML or XML. */
    serverMessage?: string;
    /** A bounded, tag-free excerpt, for HTML, XML and text. */
    excerpt?: string;
}

/** @internal The default bound of an excerpt, in characters. */
export const MAX_EXCERPT = 300;

const asText = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : undefined);

/** @internal Tags removed, entities of the common kinds decoded, whitespace collapsed, bounded. */
export function plainExcerpt(text: string, max = MAX_EXCERPT): string {
    const stripped = text
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
        .replace(/\s+/g, " ").trim();
    return stripped.length > max ? stripped.slice(0, max - 1) + "…" : stripped;
}

function fromObject(o: Record<string, unknown>): {code?: string; message?: string} {
    // {error: {code, message}} (ArcGIS), then the flat shapes
    const inner = o.error && typeof o.error === "object" ? (o.error as Record<string, unknown>) : undefined;
    const code = asText(inner?.code) ?? asText(o.code) ?? (typeof o.error === "string" ? undefined : asText(o.type));
    const message = asText(inner?.message) ?? asText(inner?.description) ?? asText(o.description) ?? asText(o.message)
        ?? asText(o.detail) ?? (typeof o.error === "string" ? asText(o.error) : undefined);
    return {code, message};
}

/**
 * @internal Describes a body. `contentType` is the response's `Content-Type`, if any; `max` bounds excerpts and messages.
 */
export function readBody(contentType: string | undefined, text: string, max = MAX_EXCERPT): ReadBody {
    const ct = (contentType ?? "").toLowerCase();
    const trimmed = text.trim();
    if (!trimmed) return {kind: "empty"};

    const looksJson = ct.includes("json") || trimmed.startsWith("{") || trimmed.startsWith("[");
    if (looksJson) {
        try {
            const json = JSON.parse(trimmed) as unknown;
            const o = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : undefined;
            if (o && (ct.includes("problem+json") || (("title" in o || "detail" in o) && "status" in o && !("features" in o)))) {
                const problem: ProblemDetails = {};
                if (typeof o.type === "string") problem.type = o.type;
                if (typeof o.title === "string") problem.title = o.title;
                if (typeof o.status === "number") problem.status = o.status;
                if (typeof o.detail === "string") problem.detail = o.detail.length > max ? o.detail.slice(0, max - 1) + "…" : o.detail;
                if (typeof o.instance === "string") problem.instance = o.instance;
                return {kind: "problem", json, problem};
            }
            if (o) {
                const {code, message} = fromObject(o);
                return {kind: "json", json, serverCode: code, serverMessage: message && message.length > max ? message.slice(0, max - 1) + "…" : message};
            }
            return {kind: "json", json};
        } catch {
            // says JSON, is not: fall through and describe it as what it looks like
        }
    }
    if (/^\s*<(!doctype\s+html|html)/i.test(trimmed) || ct.includes("html")) return {kind: "html", excerpt: plainExcerpt(trimmed, max)};
    if (trimmed.startsWith("<") || ct.includes("xml")) {
        // OGC exception reports: <ows:Exception exceptionCode="..."><ows:ExceptionText>...</ows:ExceptionText>
        const code = /exceptionCode="([^"]+)"/i.exec(trimmed)?.[1];
        const textOf = /<(?:\w+:)?ExceptionText[^>]*>([\s\S]*?)<\/(?:\w+:)?ExceptionText>/i.exec(trimmed)?.[1];
        return {kind: "xml", serverCode: code, excerpt: plainExcerpt(textOf ?? trimmed, max)};
    }
    return {kind: "text", serverMessage: plainExcerpt(trimmed, max), excerpt: plainExcerpt(trimmed, max)};
}
