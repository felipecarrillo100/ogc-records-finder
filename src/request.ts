// Layer 2: building a search request. One place builds the query string; no other code appends to a URL by hand.
// Only what the standard defines is sent (Part 1, Record Core Query Parameters). Invalid input is refused before a request goes out.
import type {Cql2Filter} from "ogc-cql2";
import {RecordsError} from "./errors.js";

/** A bounding box: `[west, south, east, north]`, or six numbers with heights. West may be larger than east (a box across the antimeridian). */
export type Bbox = [number, number, number, number] | [number, number, number, number, number, number];

/** A time interval. A missing end is open (`..`). `Date` values are written in UTC. */
export interface TimeInterval {
    /** The start; missing is open. */
    start?: string | Date;
    /** The end; missing is open. */
    end?: string | Date;
}

/** One sort key. Ascending is the default and is sent without a sign. */
export interface SortKey {
    /** The property to sort by. Servers sort by the names in their sortables, which differ from server to server. */
    property: string;
    /** `"asc"` (default) or `"desc"`. */
    direction?: "asc" | "desc";
}

/** What to look for. Every member is optional; every member is a parameter the standard defines. */
export interface SearchRequest {
    /** Free text. Several terms are sent as a comma list (OR). Beyond one word, servers differ: see the findings. */
    q?: string | string[];
    /** An area. */
    bbox?: Bbox;
    /** An instant (`2020-05-01T10:00:00Z`, `2020-05-01`), an interval as text (`2020-01-01/2020-12-31`, `../2020-12-31`), or a {@link TimeInterval}. */
    datetime?: string | TimeInterval;
    /** The kind of resource (`properties.type`). */
    type?: string | string[];
    /** Record identifiers. Servers differ in how they honour it. */
    ids?: string | string[];
    /** Identifiers in other systems. Servers differ in how they honour it. */
    externalIds?: string | string[];
    /** Equality on a property, such as `{language: "en"}`. */
    properties?: Record<string, string | number | boolean>;
    /** A CQL2 filter as a tree of `ogc-cql2` (a `Cql2Filter`). It is written as CQL2-text and sent with `filter-lang=cql2-text`. Needs the optional `ogc-cql2` package. */
    filter?: Cql2Filter;
    /** A CQL2-text filter you wrote yourself. It is sent as is with `filter-lang=cql2-text`. Do not combine it with `filter`. */
    filterText?: string;
    /** Sort keys. */
    sortby?: SortKey | SortKey[];
    /** The page size. A positive integer; servers may return fewer. */
    limit?: number;
}

/** A search request turned into a URL. */
export interface BuiltRequest {
    /** The full URL. */
    url: string;
    /** The parameters in it, in order, as name and value. */
    params: [string, string][];
}

const RESERVED = new Set(["q", "bbox", "bbox-crs", "datetime", "type", "ids", "externalids", "sortby", "limit", "offset", "f", "filter", "filter-lang", "filter-crs", "crs", "next", "token"]);
const INSTANT = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2}))?$/;

const invalid = (field: string, reason: string, value?: unknown): RecordsError =>
    new RecordsError({code: "request.invalid", params: {field, reason, ...(value !== undefined ? {value: typeof value === "object" ? JSON.stringify(value) : value} : {})}});

const list = (v: string | string[]): string[] => (Array.isArray(v) ? v : [v]).map((x) => String(x).trim()).filter(Boolean);
const enc = (s: string): string => encodeURIComponent(s);

function instant(v: string | Date, field: string): string {
    if (v instanceof Date) {
        if (Number.isNaN(v.getTime())) throw invalid(field, "invalid-date", String(v));
        return v.toISOString();
    }
    const s = v.trim();
    if (!INSTANT.test(s)) throw invalid(field, "not-rfc3339", v);
    return s;
}

/** Writes a `datetime` value the way the standard defines it, and refuses anything that is not one. */
export function formatDatetime(value: string | TimeInterval): string {
    if (typeof value !== "string") {
        const start = value.start === undefined ? ".." : instant(value.start, "datetime.start");
        const end = value.end === undefined ? ".." : instant(value.end, "datetime.end");
        if (start === ".." && end === "..") throw invalid("datetime", "empty-interval");
        if (start !== ".." && end !== ".." && Date.parse(start) > Date.parse(end)) throw invalid("datetime", "start-after-end", `${start}/${end}`);
        return `${start}/${end}`;
    }
    const s = value.trim();
    if (!s.includes("/")) return instant(s, "datetime");
    const parts = s.split("/");
    if (parts.length !== 2) throw invalid("datetime", "not-an-interval", value);
    const [a, b] = parts as [string, string];
    return formatDatetime({...(a === ".." || a === "" ? {} : {start: a}), ...(b === ".." || b === "" ? {} : {end: b})});
}

/** Checks a bounding box: four or six finite numbers, latitudes in range and south not above north. */
export function checkBbox(bbox: Bbox): Bbox {
    if (!Array.isArray(bbox) || (bbox.length !== 4 && bbox.length !== 6)) throw invalid("bbox", "needs-4-or-6-numbers", bbox);
    if (!bbox.every((n) => typeof n === "number" && Number.isFinite(n))) throw invalid("bbox", "not-finite-numbers", bbox);
    const six = bbox.length === 6;
    const [west, south, east, north] = six ? [bbox[0], bbox[1], bbox[3], bbox[4]] : [bbox[0], bbox[1], bbox[2], bbox[3]];
    if (west < -180 || west > 180 || east < -180 || east > 180) throw invalid("bbox", "longitude-out-of-range", bbox);
    if (south < -90 || south > 90 || north < -90 || north > 90) throw invalid("bbox", "latitude-out-of-range", bbox);
    if (south > north) throw invalid("bbox", "south-above-north", bbox);
    if (six && bbox[2] > bbox[5]) throw invalid("bbox", "min-height-above-max", bbox);
    return bbox;
}

/**
 * Builds the URL of a search from the URL of a catalog's items and a request. Lists are comma-separated, `+` is encoded,
 * descending sorts carry a `-`, and an ascending sort carries no sign (some servers fail on `+`, none fails without it).
 * Throws a {@link RecordsError} with code `request.invalid` before anything is sent when an input is not valid.
 */
export function buildSearchUrl(itemsUrl: string, request: SearchRequest = {}): BuiltRequest {
    const params: [string, string][] = [];
    if (request.q !== undefined) {
        const terms = list(request.q);
        if (terms.length) params.push(["q", terms.map(enc).join(",")]);
    }
    if (request.bbox !== undefined) params.push(["bbox", checkBbox(request.bbox).map(String).join(",")]);
    if (request.datetime !== undefined) params.push(["datetime", enc(formatDatetime(request.datetime)).replace(/%2F/g, "/").replace(/%3A/g, ":")]);
    for (const name of ["type", "ids", "externalIds"] as const) {
        const v = request[name];
        if (v !== undefined) {
            const items = list(v);
            if (items.length) params.push([name, items.map(enc).join(",")]);
        }
    }
    if (request.properties) {
        for (const [k, v] of Object.entries(request.properties)) {
            if (!k.trim() || RESERVED.has(k.toLowerCase())) throw invalid("properties", "reserved-or-empty-name", k);
            params.push([enc(k), enc(String(v))]);
        }
    }
    if (request.filter !== undefined && request.filterText !== undefined) throw invalid("filter", "filter-and-filterText");
    if (request.filter !== undefined && !(typeof request.filter === "boolean" || (typeof request.filter === "object" && request.filter !== null && !Array.isArray(request.filter)))) throw invalid("filter", "not-a-filter", request.filter);
    if (request.filterText !== undefined) {
        if (typeof request.filterText !== "string" || !request.filterText.trim()) throw invalid("filterText", "empty");
        params.push(["filter", enc(request.filterText)], ["filter-lang", "cql2-text"]);
    }
    if (request.sortby !== undefined) {
        const keys = Array.isArray(request.sortby) ? request.sortby : [request.sortby];
        const parts = keys.map((k) => {
            if (!k.property.trim()) throw invalid("sortby", "empty-property");
            return (k.direction === "desc" ? "-" : "") + enc(k.property);
        });
        if (parts.length) params.push(["sortby", parts.join(",")]);
    }
    if (request.limit !== undefined) {
        if (!Number.isInteger(request.limit) || request.limit < 1) throw invalid("limit", "not-a-positive-integer", request.limit);
        params.push(["limit", String(request.limit)]);
    }
    const base = itemsUrl.replace(/[?#].*$/, "");
    const existing = itemsUrl.includes("?") ? itemsUrl.slice(itemsUrl.indexOf("?") + 1).replace(/#.*$/, "") : "";
    const query = [existing, ...params.map(([k, v]) => `${k}=${v}`)].filter(Boolean).join("&");
    return {url: query ? `${base}?${query}` : base, params};
}
