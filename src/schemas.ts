// Queryables, sortables and facets: documents a catalog may publish next to its records. Each is optional, and the field publishes them in
// several ways (JSON Schema, an XML exception, a 404, a 500). They are read, never required: an absent one is a result, not an error.
import type {Catalog} from "./catalogs.js";
import type {Connection} from "./connect.js";
import {getDocument} from "./document.js";
import {isRecordsError} from "./errors.js";
import {isRel, resolveHref} from "./links.js";
import {note, type Note} from "./notes.js";
import {transportOf} from "./state.js";

/** What a property holds, in one word. Read from the JSON Schema (`type`, `format`, `$ref`) and the OGC roles (`x-ogc-role`). */
export type PropertyKind = "string" | "number" | "integer" | "boolean" | "date" | "datetime" | "geometry" | "array" | "object" | "unknown";

/** A property of a catalog's records that a filter or a sort can use. */
export interface SchemaProperty {
    /** The name, as a filter or `sortby` writes it. */
    name: string;
    /** What it holds. */
    kind: PropertyKind;
    /** The JSON Schema `type` as sent (a string, or an array for a nullable type). */
    type?: string | string[];
    /** The JSON Schema `format` as sent (`date-time`, `uri`, `geometry-any`...). */
    format?: string;
    /** The title. */
    title?: string;
    /** The description. */
    description?: string;
    /** The values the property may have, when the server lists them. */
    enum?: unknown[];
    /** The OGC role (`id`, `primary-geometry`, `primary-instant`...), from `x-ogc-role`. */
    role?: string;
}

/** The result of reading a queryables or a sortables document. */
export interface SchemaDocument {
    /** True when the server answered with a JSON Schema that has properties. */
    available: boolean;
    /** The URL asked, after resolving the catalog's link. */
    url: string;
    /** The properties, in the server's order. Empty when not available. */
    properties: SchemaProperty[];
    /** The title the document gave itself. */
    title?: string;
    /** Why it is not available, or what was tolerated. */
    notes: Note[];
    /** The document as the server sent it, when it was JSON. */
    original?: unknown;
}

/** An options bag for the readers of this module. */
export interface SchemaOptions {
    /** Cancels the request. */
    signal?: AbortSignal;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function urlOf(connection: Connection, catalog: Catalog | string, last: string): string {
    if (typeof catalog !== "string") {
        const link = catalog.links.find((l) => isRel(l.rel, last));
        if (link) return link.href;
        return `${catalog.itemsUrl.replace(/[?#].*$/, "").replace(/\/items\/?$/, "")}/${last}`;
    }
    const base = connection.landingUrl.endsWith("/") ? connection.landingUrl : connection.landingUrl + "/";
    return resolveHref(`collections/${encodeURIComponent(catalog)}/${last}`, base);
}

function kindOf(p: Record<string, unknown>): PropertyKind {
    const format = typeof p.format === "string" ? p.format : "";
    const role = typeof p["x-ogc-role"] === "string" ? p["x-ogc-role"] : "";
    const ref = typeof p.$ref === "string" ? p.$ref : "";
    if (role === "primary-geometry" || /^geometry/.test(format) || /geojson|geometry/i.test(ref)) return "geometry";
    if (format === "date-time" || role === "primary-instant") return "datetime";
    if (format === "date") return "date";
    const type = Array.isArray(p.type) ? p.type.find((t) => t !== "null") : p.type;
    if (type === "string" || type === "number" || type === "integer" || type === "boolean" || type === "array" || type === "object") return type;
    return "unknown";
}

/** Reads the `properties` of a JSON Schema document. A property that is not an object is read as unknown. */
export function readSchemaProperties(doc: Record<string, unknown>): SchemaProperty[] {
    const props = isObj(doc.properties) ? doc.properties : {};
    return Object.entries(props).map(([name, raw]) => {
        const p = isObj(raw) ? raw : {};
        return {
            name, kind: kindOf(p),
            ...(typeof p.type === "string" || Array.isArray(p.type) ? {type: p.type as string | string[]} : {}),
            ...(typeof p.format === "string" ? {format: p.format} : {}),
            ...(typeof p.title === "string" ? {title: p.title} : {}),
            ...(typeof p.description === "string" ? {description: p.description} : {}),
            ...(Array.isArray(p.enum) ? {enum: p.enum} : {}),
            ...(typeof p["x-ogc-role"] === "string" ? {role: p["x-ogc-role"] as string} : {}),
        };
    });
}

async function readSchema(connection: Connection, url: string, what: string, options: SchemaOptions): Promise<SchemaDocument> {
    const notes: Note[] = [];
    const gone = (code: string, params: Record<string, unknown> = {}): SchemaDocument => ({available: false, url, properties: [], notes: [...notes, note(code, {document: what, ...params})]});
    try {
        const {data} = await getDocument<unknown>(transportOf(connection), url, {...(options.signal ? {signal: options.signal} : {})}, notes, connection.tolerance.includes("envelope.json-link"));
        if (!isObj(data)) return gone("schema.not-a-schema");
        const properties = readSchemaProperties(data);
        if (!properties.length) return {...gone("schema.no-properties"), original: data};
        return {available: true, url, properties, notes, original: data, ...(typeof data.title === "string" ? {title: data.title} : {})};
    } catch (e) {
        if (!isRecordsError(e)) throw e;
        if (e.code === "aborted" || e.status === 401 || e.status === 403 || e.status === 429) throw e;
        if (e.status === 404) return gone("schema.absent");
        if (e.code === "response.not-json") return gone("schema.not-json", {bodyKind: e.bodyKind ?? "unknown"});
        if (e.status !== undefined && e.status >= 500) return gone("schema.failed", {status: e.status});
        if (e.status !== undefined && e.status >= 400) return gone("schema.refused", {status: e.status});
        throw e;
    }
}

/**
 * Reads a catalog's queryables: the properties a filter may use. The document is a JSON Schema; a server that has none (404), answers with
 * XML or HTML, or fails (5xx), gives `available: false` with a note, not an error. A `401`, `403` or `429` is thrown.
 */
export function queryables(connection: Connection, catalog: Catalog | string, options: SchemaOptions = {}): Promise<SchemaDocument> {
    return readSchema(connection, urlOf(connection, catalog, "queryables"), "queryables", options);
}

/**
 * Reads a catalog's sortables: the properties `sortby` may use. Servers that have none are the common case; then `sortby` is something to
 * verify with {@link probe}, not to assume.
 */
export function sortables(connection: Connection, catalog: Catalog | string, options: SchemaOptions = {}): Promise<SchemaDocument> {
    return readSchema(connection, urlOf(connection, catalog, "sortables"), "sortables", options);
}

/** A facet a catalog can compute (Part 2, a draft): which property, and what kind of grouping. */
export interface FacetDefinition {
    /** The facet's name. */
    id: string;
    /** `term`, `histogram`, `filter`, or what the server calls it. */
    type: string;
    /** The property it groups by. */
    property?: string;
    /** How many groups it returns at most. */
    bucketCount?: number;
    /** What the groups are sorted by (`count`, `value`). */
    sortedBy?: string;
    /** The facet as the server sent it, with its own `x-` members. */
    original: unknown;
}

/** One group of a facet result: a value (or a range) and how many records fall in it. */
export interface FacetBucket {
    /** The value as the server sent it: a term, a number written as text, a range label. */
    value: string;
    /** How many records are in the group. */
    count: number;
    /** The start of a range (histogram buckets), as sent. */
    min?: string;
    /** The end of a range, as sent. */
    max?: string;
}

/** A facet computed for one search, as returned with the page (OGC API Records Part 2, a draft). */
export interface FacetResult {
    /** The facet's name. */
    id: string;
    /** `term`, `histogram`, `filter`, or what the server calls it. */
    type: string;
    /** The property it groups by, when the server says. */
    property?: string;
    /** The groups, in the server's order. */
    buckets: FacetBucket[];
    /** True when the server says there are more groups than it returned. */
    more?: boolean;
    /** The facet as the server sent it, with its own `x-` members. */
    original: unknown;
}

/**
 * Reads the `facets` member of a search answer. Servers that do not compute facets have none, and then this is `undefined`. A facet that is
 * not an object, or has no buckets array, is left out. The members it does not know stay in `original`.
 */
export function readFacetResults(doc: unknown): FacetResult[] | undefined {
    const list = isObj(doc) && isObj(doc.facets) ? doc.facets : undefined;
    if (!list) return undefined;
    const out: FacetResult[] = [];
    for (const [id, raw] of Object.entries(list)) {
        if (!isObj(raw) || !Array.isArray(raw.buckets)) continue;
        const buckets: FacetBucket[] = [];
        for (const b of raw.buckets) {
            if (!isObj(b) || (typeof b.count !== "number") || b.value === undefined || b.value === null) continue;
            buckets.push({value: String(b.value), count: b.count, ...(b.min !== undefined ? {min: String(b.min)} : {}), ...(b.max !== undefined ? {max: String(b.max)} : {})});
        }
        out.push({
            id, type: typeof raw.type === "string" ? raw.type : "unknown", buckets, original: raw,
            ...(typeof raw.property === "string" ? {property: raw.property} : {}),
            ...(typeof raw.more === "boolean" ? {more: raw.more} : {}),
        });
    }
    return out.length ? out : undefined;
}

/** The result of {@link facets}. */
export interface FacetList {
    /** True when the server answered with a facets document that lists at least one facet. */
    available: boolean;
    /** The URL asked. */
    url: string;
    /** The facets it can compute. These are definitions: no values. */
    facets: FacetDefinition[];
    /** Why it is not available. */
    notes: Note[];
}

/**
 * Reads the facets a catalog says it can compute (OGC API Records Part 2, a draft): the definitions. The values come with a search, as
 * `page.facets`, on the servers that compute them (GeoNetwork 5 does, by default). A server without the document gives `available: false`.
 */
export async function facets(connection: Connection, catalog: Catalog | string, options: SchemaOptions = {}): Promise<FacetList> {
    const url = urlOf(connection, catalog, "facets");
    const notes: Note[] = [];
    const gone = (code: string, params: Record<string, unknown> = {}): FacetList => ({available: false, url, facets: [], notes: [...notes, note(code, {document: "facets", ...params})]});
    try {
        const {data} = await getDocument<unknown>(transportOf(connection), url, {...(options.signal ? {signal: options.signal} : {}), accept: "application/json, application/facets+json;q=0.9"}, notes, connection.tolerance.includes("envelope.json-link"));
        const list = isObj(data) && isObj(data.facets) ? data.facets : undefined;
        if (!list) return gone("schema.no-facets");
        const out = Object.entries(list).map(([id, raw]): FacetDefinition => {
            const f = isObj(raw) ? raw : {};
            return {
                id, type: typeof f.type === "string" ? f.type : "unknown", original: raw,
                ...(typeof f.property === "string" ? {property: f.property} : {}),
                ...(typeof f.bucketCount === "number" ? {bucketCount: f.bucketCount} : {}),
                ...(typeof f.sortedBy === "string" ? {sortedBy: f.sortedBy} : {}),
            };
        });
        return out.length ? {available: true, url, facets: out, notes} : gone("schema.no-facets");
    } catch (e) {
        if (!isRecordsError(e) || e.code === "aborted" || e.status === 401 || e.status === 403 || e.status === 429) throw e;
        if (e.status === 404) return gone("schema.absent");
        if (e.code === "response.not-json") return gone("schema.not-json", {bodyKind: e.bodyKind ?? "unknown"});
        if (e.status !== undefined && e.status >= 500) return gone("schema.failed", {status: e.status});
        if (e.status !== undefined && e.status >= 400) return gone("schema.refused", {status: e.status});
        throw e;
    }
}
