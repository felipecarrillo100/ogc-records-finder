// Reading a JSON document of a server. One field-observed tolerance lives here: some servers answer the requested media type with a
// small JSON *envelope* about the request and point at the real document in `jsonLink` (spikes/FINDINGS.md, GeoNetwork 5).
import {note, type Note} from "./notes.js";
import type {JsonResponse, RequestOptions, Transport} from "./transport.js";

const REAL_MEMBERS = ["links", "collections", "features", "records", "conformsTo", "queryables", "properties", "type", "id"];

/** Reads a JSON document. Follows a `jsonLink` once (when `tolerant`, the `envelope.json-link` tolerance) when the answer is an envelope without any of the document's own members. */
export async function getDocument<T = unknown>(transport: Transport, url: string, options: RequestOptions, notes: Note[], tolerant = true): Promise<JsonResponse<T>> {
    const first = await transport.json<T>(url, options);
    if (!tolerant) return first;
    const d = first.data as unknown;
    if (d && typeof d === "object" && !Array.isArray(d)) {
        const o = d as Record<string, unknown>;
        if (typeof o.jsonLink === "string" && !REAL_MEMBERS.some((m) => m in o)) {
            const target = new URL(o.jsonLink, url).toString();
            notes.push(note("document.json-link-followed", {url, target}));
            return transport.json<T>(target, options);
        }
    }
    return first;
}
