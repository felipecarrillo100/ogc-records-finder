// Layer 2: the record model. A record mirrors the standard (Part 1, Record Core); the original JSON is always kept next to
// a few derived helpers, which are never a replacement for it.
import {readLinks, type Link} from "./links.js";
import {note, type Note} from "./notes.js";
import {readTime, type RecordTime} from "./time.js";

/** A GeoJSON geometry, or a geometry-like object as a server sent it. The library never invents or changes one. */
export interface RecordGeometry {
    /** The GeoJSON geometry type, such as `Point` or `Polygon`. */
    type: string;
    /** The coordinates, as sent. */
    coordinates?: unknown;
    /** The members of a `GeometryCollection`. */
    geometries?: unknown[];
    /** Any other member the server sent. */
    [member: string]: unknown;
}

/** A person or organisation that can be contacted about a resource, as the standard's `contacts` describe them. */
export type Contact = Record<string, unknown>;

/** A record of a catalog: metadata about a resource (a dataset, a service, a model...). */
export interface RecordItem {
    /** The identifier, as text (a number is turned into its text). Empty only when the server sent none; a note says so. */
    id: string;
    /** The record's geometry, or `null` when it has none. No geometry is a normal result. */
    geometry: RecordGeometry | null;
    /** The record's time, or `null` when it says none. See {@link RecordTime}. */
    time: RecordTime | null;
    /** The `properties` member, as sent. Empty when the server sent none. */
    properties: Record<string, unknown>;
    /** The record's links, each `href` resolved against the page the record came from. */
    links: Link[];
    /** `linkTemplates`, as sent. */
    linkTemplates?: unknown[];
    /** `conformsTo`, as sent. */
    conformsTo?: string[];
    /** The record's `bbox` member, when the server sent one. */
    bbox?: number[];
    /** The title, from `properties.title`. */
    title?: string;
    /** The description, from `properties.description`. */
    description?: string;
    /** The kind of resource the record describes, from `properties.type`. */
    type?: string;
    /** When the record was created, from `properties.created`, as written. */
    created?: string;
    /** When the record was last changed, from `properties.updated`, as written. */
    updated?: string;
    /** Keywords, from `properties.keywords`. */
    keywords?: string[];
    /** Themes, from `properties.themes`, as sent. */
    themes?: unknown[];
    /** The language of the record's texts, from `properties.language`, as sent (a string or a language object). */
    language?: unknown;
    /** The licence, from `properties.license`. */
    license?: string;
    /** Contacts, from `properties.contacts`. */
    contacts?: Contact[];
    /** Identifiers in other systems, from `properties.externalIds`, as sent. */
    externalIds?: unknown[];
    /** The formats the resource can be had in, from `properties.formats`, as sent. */
    formats?: unknown[];
    /** What the library tolerated or did not understand while reading this record. Absent when nothing. */
    notes?: Note[];
    /** The record exactly as the server sent it. */
    original: unknown;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);
const textList = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined);

/**
 * Reads one record. `base` is the URL of the page it came from, against which link targets are resolved. A malformed member is
 * left out of the helpers (it stays in `original`); nothing here throws.
 */
export function readRecord(json: unknown, base: string, tolerance?: readonly string[]): RecordItem {
    const tol = tolerance ?? ["time.null-interval", "created.epoch"];
    const notes: Note[] = [];
    const o = isObject(json) ? json : {};
    const props = isObject(o.properties) ? o.properties : {};
    const rawId = o.id ?? props.id ?? props.identifier;
    const links = readLinks(o.links, base);
    const geometry = isObject(o.geometry) && typeof o.geometry.type === "string" ? (o.geometry as RecordGeometry) : null;
    const r: RecordItem = {
        id: typeof rawId === "string" ? rawId : typeof rawId === "number" ? String(rawId) : "",
        geometry, time: readTime(o.time), properties: props, links, original: json,
    };
    if (Array.isArray(o.linkTemplates)) r.linkTemplates = o.linkTemplates;
    const conforms = textList(o.conformsTo);
    if (conforms) r.conformsTo = conforms;
    if (Array.isArray(o.bbox) && o.bbox.every((n) => typeof n === "number")) r.bbox = o.bbox as number[];
    const title = text(props.title), description = text(props.description), type = text(props.type);
    if (title) r.title = title;
    if (description) r.description = description;
    if (type) r.type = type;
    const date = (name: "created" | "updated"): string | undefined => {
        const v = props[name];
        if (typeof v === "number" && Number.isFinite(v)) {
            if (!tol.includes("created.epoch")) { notes.push(note("record.date-not-understood", {member: name})); return undefined; }
            const ms = v < 1e11 ? v * 1000 : v;
            notes.push(note("record.date-from-epoch", {member: name}));
            return new Date(ms).toISOString();
        }
        return text(v);
    };
    const created = date("created"), updated = date("updated");
    if (created) r.created = created;
    if (updated) r.updated = updated;
    const tm = o.time;
    if (isObject(tm) && Array.isArray(tm.interval) && tm.interval.length === 2 && tm.interval[0] === null && tm.interval[1] === null) {
        notes.push(note(tol.includes("time.null-interval") ? "record.time-null-interval" : "record.time-not-understood"));
    }
    if (notes.length) r.notes = notes;
    const keywords = textList(props.keywords);
    if (keywords) r.keywords = keywords;
    if (Array.isArray(props.themes)) r.themes = props.themes;
    if (props.language !== undefined && props.language !== null) r.language = props.language;
    const license = text(props.license);
    if (license) r.license = license;
    if (Array.isArray(props.contacts)) r.contacts = props.contacts.filter(isObject);
    if (Array.isArray(props.externalIds)) r.externalIds = props.externalIds;
    if (Array.isArray(props.formats)) r.formats = props.formats;
    return r;
}

/** How many records of a page lack a geometry, a time, or both. A record with neither is a normal result. */
export interface MissingCounts {
    /** Records without a geometry. */
    geometry: number;
    /** Records without a time. */
    time: number;
    /** Records with neither. */
    both: number;
}

/** Counts the records that lack a geometry and a time. */
export function countMissing(records: readonly RecordItem[]): MissingCounts {
    const m: MissingCounts = {geometry: 0, time: 0, both: 0};
    for (const r of records) {
        const g = r.geometry === null, t = r.time === null;
        if (g) m.geometry++;
        if (t) m.time++;
        if (g && t) m.both++;
    }
    return m;
}
