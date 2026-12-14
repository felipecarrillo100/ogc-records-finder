// CQL2 filters. The tree is `ogc-cql2`'s `Cql2Filter`; it is loaded only when a filter is used, so an application that never filters never
// loads it, and the package is an optional peer dependency. Writing the text, reading which operators a filter uses, and applying a filter
// to records already read (the `local` policy) are here.
import type {Cql2Filter} from "ogc-cql2";
import {RecordsError} from "./errors.js";
import type {Note} from "./notes.js";
import {note} from "./notes.js";
import type {RecordItem} from "./record.js";

/** The capabilities a filter needs: `filter-text` for any filter, and one per group of operators, as measured on real servers. */
export const FILTER_CAPABILITIES = ["filter-text", "cql-like", "cql-in", "cql-null", "cql-casei", "cql-spatial", "cql-temporal"] as const;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function missing(what: string, e: unknown): RecordsError {
    return new RecordsError({code: "request.invalid", params: {field: "filter", reason: "ogc-cql2-missing", module: what, cause: e instanceof Error ? e.message : String(e)}});
}

function fromCql2(e: unknown): RecordsError {
    const x = e as {name?: string; code?: string; path?: string; message?: string; details?: Record<string, unknown>};
    if (x?.name === "Cql2Error") return new RecordsError({code: "request.invalid", params: {field: "filter", reason: x.code ?? "invalid-filter", path: x.path ?? "", message: x.message ?? "", ...(x.details ? {details: x.details} : {})}});
    return e instanceof RecordsError ? e : new RecordsError({code: "request.invalid", params: {field: "filter", reason: "invalid-filter", message: e instanceof Error ? e.message : String(e)}});
}

/** The capabilities a filter needs. Boolean connectors and comparisons need nothing beyond `filter-text`. */
export function operatorsOf(filter: unknown): string[] {
    const out = new Set<string>(["filter-text"]);
    const walk = (n: unknown): void => {
        if (Array.isArray(n)) { n.forEach(walk); return; }
        if (!isObj(n)) return;
        const op = typeof n.op === "string" ? n.op.toLowerCase() : undefined;
        if (op) {
            if (op === "like") out.add("cql-like");
            else if (op === "in") out.add("cql-in");
            else if (op === "isnull") out.add("cql-null");
            else if (op === "casei" || op === "accenti") out.add("cql-casei");
            else if (op.startsWith("s_")) out.add("cql-spatial");
            else if (op.startsWith("t_")) out.add("cql-temporal");
        }
        if (Array.isArray(n.args)) walk(n.args);
    };
    walk(filter);
    return [...out];
}

/** The result of {@link bboxAsPolygon}. */
export interface BoxRewrite {
    /** The filter text, with each `BBOX(w, s, e, n)` written as a polygon. */
    text: string;
    /** True when at least one box was rewritten. */
    changed: boolean;
}

/** `BBOX(w, s, e, n)` written as the polygon of the box: servers that read polygons (WIS2) refuse the box literal. Boxes with heights are left alone. */
export function bboxAsPolygon(text: string): BoxRewrite {
    let changed = false;
    const out = text.replace(/BBOX\(\s*(-?[\d.eE+]+)\s*,\s*(-?[\d.eE+]+)\s*,\s*(-?[\d.eE+]+)\s*,\s*(-?[\d.eE+]+)\s*\)/g, (_m, w: string, s: string, e: string, n: string) => {
        changed = true;
        return `POLYGON((${w} ${s}, ${e} ${s}, ${e} ${n}, ${w} ${n}, ${w} ${s}))`;
    });
    return {text: out, changed};
}

/** Options of {@link filterToText}. */
export interface FilterTextOptions {
    /** Write box literals as polygons (the `filter.bbox-literal` tolerance). */
    bboxAsPolygon?: boolean;
    /** The catalog's queryables, as the `properties` of its document: the filter is checked against them (unknown property, wrong type) before it is sent. */
    queryables?: Record<string, object>;
}

/** The result of {@link filterToText}. */
export interface FilterText {
    /** The CQL2-text to send as `filter`. */
    text: string;
    /** What was done to it (`filter.bbox-as-polygon`). */
    notes: Note[];
}

/** Writes a CQL2 filter as CQL2-text. Refuses what the filter cannot say in text (`request.invalid`), before anything is sent. */
export async function filterToText(filter: Cql2Filter, options: FilterTextOptions = {}): Promise<FilterText> {
    let toText: (f: Cql2Filter) => string;
    try { toText = (await import("ogc-cql2/text")).toText; } catch (e) { throw missing("ogc-cql2/text", e); }
    if (options.queryables) {
        let validate: typeof import("ogc-cql2/validate").validate;
        try { validate = (await import("ogc-cql2/validate")).validate; } catch (e) { throw missing("ogc-cql2/validate", e); }
        const result = validate(filter, {queryables: options.queryables});
        if (!result.valid) throw new RecordsError({code: "request.invalid", params: {field: "filter", reason: result.problems[0]!.code, path: result.problems[0]!.path, message: result.problems[0]!.message, problems: result.problems.length}});
    }
    let text: string;
    try { text = toText(filter); } catch (e) { throw fromCql2(e); }
    const notes: Note[] = [];
    if (options.bboxAsPolygon) {
        const r = bboxAsPolygon(text);
        if (r.changed) { text = r.text; notes.push(note("filter.bbox-as-polygon")); }
    }
    return {text, notes};
}

/** Keeps the records a filter matches. A record the filter cannot decide (a missing property: NULL) is not kept, as a server would not return it. */
export async function filterRecords(records: RecordItem[], filter: Cql2Filter): Promise<RecordItem[]> {
    let evaluate: (f: Cql2Filter, feature: unknown) => boolean | null;
    try { evaluate = (await import("ogc-cql2/evaluate")).evaluate as unknown as typeof evaluate; } catch (e) { throw missing("ogc-cql2/evaluate", e); }
    return records.filter((r) => {
        try { return evaluate(filter, r.original) === true; } catch (e) { throw fromCql2(e); }
    });
}
