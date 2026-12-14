// Layer 4: field tolerance. A table of what the library accepts from real servers beyond the strict standard reading, each with a
// measured reason. Entries are data: the connection says which are on, and every one that applies leaves a note.
// docs/ARCHITECTURE-draft.md section 8.

/** One thing the library tolerates. */
export interface ToleranceEntry {
    /** A stable identifier, used to switch it off: `tolerance: ["envelope.json-link"]`. */
    id: string;
    /** What is seen in the field. */
    symptom: string;
    /** What the library does with it. */
    reading: string;
    /** What strict reading does instead. */
    strict: string;
    /** Where it was measured. */
    source: string;
    /** The code of the note left when it applies. */
    note: string;
}

/** Every tolerance, in the order of the architecture. The strict standard reading is `tolerance: false`. */
export const TOLERANCES: readonly ToleranceEntry[] = [
    {id: "envelope.json-link", symptom: "a JSON envelope about the request whose only useful member is `jsonLink`", reading: "the link is followed once", strict: "the envelope is the document: it has no links and nothing is found",
        source: "GeoNetwork 5, spikes/FINDINGS.md", note: "document.json-link-followed"},
    {id: "format.fallback", symptom: "a landing page or document answered as HTML or XML to a JSON request", reading: "the request is repeated with `f=json`", strict: "the error `response.not-json` is raised",
        source: "servers that negotiate by `f=` only", note: "connect.format-fallback"},
    {id: "trailing-slash", symptom: "a landing page that answers only with, or only without, a trailing slash", reading: "the other form is tried after a 404", strict: "the 404 is the answer",
        source: "pygeoapi and others behind proxies", note: "connect.trailing-slash"},
    {id: "itemtype.array", symptom: "`itemType` as an array (`[\"record\", \"feature\"]`) instead of a string", reading: "a collection whose array contains `record` is a catalog", strict: "only the exact string `record` is a catalog",
        source: "GeoNetwork 5, WIS2 GDC", note: "catalog.item-type-array"},
    {id: "time.null-interval", symptom: "`time: {interval: [null, null]}` for a record with no time", reading: "the record has no time", strict: "the record has no time and a note says the value was not understood",
        source: "ArcGIS Hub, pygeoapi", note: "record.time-null-interval"},
    {id: "created.epoch", symptom: "`created` or `updated` as a number of milliseconds or seconds since 1970", reading: "it is written as an RFC 3339 instant", strict: "it is left out and a note says it was not understood",
        source: "ArcGIS Hub", note: "record.date-from-epoch"},
    {id: "next.foreign-origin", symptom: "a `next` link on another origin than the one asked (a server behind a proxy that reports its own host)", reading: "it is followed without credentials", strict: "paging stops and a note says why",
        source: "servers behind proxies", note: "page.next-foreign-origin"},
    {id: "filter.bbox-literal", symptom: "a server that reads a polygon in `S_INTERSECTS` but refuses the `BBOX(...)` literal", reading: "a `BBOX(w, s, e, n)` in the filter text is written as the polygon of the box", strict: "the text is sent as `ogc-cql2` writes it, with `BBOX(...)`",
        source: "WIS2 GDC (S7-S10, spikes/FINDINGS.md); pycsw refuses both forms", note: "filter.bbox-as-polygon"},
];

/** The `tolerance` option: `true` (default) for every entry, `false` for the strict standard reading, or the ids to turn on. */
export type ToleranceSetting = boolean | readonly string[];

/** The ids a setting turns on. Unknown ids are ignored, so a later release can add entries without breaking a stored setting. */
export function enabledTolerances(setting: ToleranceSetting | undefined): string[] {
    if (setting === undefined || setting === true) return TOLERANCES.map((t) => t.id);
    if (setting === false) return [];
    const known = new Set(TOLERANCES.map((t) => t.id));
    return setting.filter((id) => known.has(id));
}
