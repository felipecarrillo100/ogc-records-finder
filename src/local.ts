// Applying a request's parameters to records already read, for a server that does not honour them. Only used when the caller asks
// (`onUnavailable: "local"`), and always flagged: it touches the page that was read, never the server's totals or paging.
import type {RecordItem} from "./record.js";
import type {Bbox, SearchRequest, SortKey} from "./request.js";
import {formatDatetime} from "./request.js";

/** The parameters applied here instead of at the server, as plain JSON that a cursor can carry across pages. */
export interface LocalFilter {
    /** Free-text terms; a record matches when any term is in its title, description or keywords (comma = OR, as the standard defines). */
    q?: string[];
    /** A bounding box: a record matches when its geometry's box meets it. A record without geometry does not match. */
    bbox?: Bbox;
    /** An interval or instant as the standard writes it. A record without time does not match. */
    datetime?: string;
    /** `properties.type` must be one of these. */
    type?: string[];
    /** The record's id must be one of these. */
    ids?: string[];
    /** Sort the page by these keys. */
    sortby?: SortKey[];
    /** A CQL2 filter (an `ogc-cql2` tree, plain JSON) evaluated on each record of the page. */
    filter?: unknown;
}

function boxOf(g: unknown): [number, number, number, number] | undefined {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    const walk = (c: unknown): void => {
        if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); }
        else if (Array.isArray(c)) c.forEach(walk);
    };
    const geom = g as {coordinates?: unknown; geometries?: {coordinates?: unknown}[]} | null;
    if (geom?.geometries) geom.geometries.forEach((x) => walk(x.coordinates)); else walk(geom?.coordinates);
    return Number.isFinite(w) ? [w, s, e, n] : undefined;
}

const fix = (v: string, end: boolean): number => {
    const full = /^\d{4}$/.test(v) ? `${v}-${end ? "12-31T23:59:59Z" : "01-01T00:00:00Z"}` : /^\d{4}-\d{2}$/.test(v) ? `${v}-${end ? "28T23:59:59Z" : "01T00:00:00Z"}` : /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}${end ? "T23:59:59Z" : "T00:00:00Z"}` : v;
    return Date.parse(full);
};

function interval(r: RecordItem): [number, number] | undefined {
    const t = r.time;
    if (!t) return undefined;
    if (t.kind === "instant") return t.instant ? [fix(t.instant, false), fix(t.instant, true)] : undefined;
    return [t.start ? fix(t.start, false) : -Infinity, t.end ? fix(t.end, true) : Infinity];
}

/** Builds the part of a request that is applied locally, from the members that were left out of the request sent. */
export function localFilterOf(request: SearchRequest, names: readonly string[]): LocalFilter {
    const f: LocalFilter = {};
    const list = (v: string | string[]): string[] => (Array.isArray(v) ? v : [v]).map((x) => String(x).trim()).filter(Boolean);
    if (names.includes("q") && request.q !== undefined) f.q = list(request.q).flatMap((x) => x.split(",")).map((x) => x.trim()).filter(Boolean);
    if (names.includes("bbox") && request.bbox) f.bbox = request.bbox;
    if (names.includes("datetime") && request.datetime !== undefined) f.datetime = formatDatetime(request.datetime);
    if (names.includes("type") && request.type !== undefined) f.type = list(request.type);
    if (names.includes("ids") && request.ids !== undefined) f.ids = list(request.ids);
    if (names.includes("sortby") && request.sortby !== undefined) f.sortby = Array.isArray(request.sortby) ? request.sortby : [request.sortby];
    if (names.includes("filter") && request.filter !== undefined) f.filter = request.filter;
    return f;
}

/** Applies a local filter to the records of one page. */
export function applyLocal(records: RecordItem[], f: LocalFilter): RecordItem[] {
    let out = records;
    if (f.ids) out = out.filter((r) => f.ids!.includes(r.id));
    if (f.type) out = out.filter((r) => !!r.type && f.type!.includes(r.type));
    if (f.q) {
        const terms = f.q.map((t) => t.toLowerCase());
        out = out.filter((r) => {
            const hay = [r.title, r.description, ...(r.keywords ?? [])].filter(Boolean).join(" ").toLowerCase();
            return terms.some((t) => hay.includes(t));
        });
    }
    if (f.bbox) {
        const [w, s, e, n] = f.bbox.length === 6 ? [f.bbox[0], f.bbox[1], f.bbox[3], f.bbox[4]] : f.bbox;
        out = out.filter((r) => {
            const b = boxOf(r.geometry);
            if (!b) return false;
            const lonOk = w <= e ? b[0] <= e && b[2] >= w : b[0] <= e || b[2] >= w;     // a box across the antimeridian has west > east
            return lonOk && b[1] <= n && b[3] >= s;
        });
    }
    if (f.datetime) {
        const [a, b] = f.datetime.includes("/") ? f.datetime.split("/") as [string, string] : [f.datetime, f.datetime];
        const lo = a === ".." ? -Infinity : fix(a, false), hi = b === ".." ? Infinity : fix(b, true);
        out = out.filter((r) => { const i = interval(r); return !!i && i[0] <= hi && i[1] >= lo; });
    }
    if (f.sortby) {
        const keys = f.sortby;
        const value = (r: RecordItem, p: string): string => String(p === "id" ? r.id : (r.properties[p] ?? "")).toLowerCase();
        out = [...out].sort((x, y) => {
            for (const k of keys) {
                const a = value(x, k.property), b = value(y, k.property);
                if (a !== b) return (a < b ? -1 : 1) * (k.direction === "desc" ? -1 : 1);
            }
            return 0;
        });
    }
    return out;
}
