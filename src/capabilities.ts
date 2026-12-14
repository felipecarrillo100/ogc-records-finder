// Layer 3: capabilities. What a server says it can do (declared) and what it was seen to do (verified).
// A probe sends a request that MUST change the result if the parameter is honoured, and compares. Connecting never probes.
import type {Catalog} from "./catalogs.js";
import type {Connection} from "./connect.js";
import {transportOf} from "./state.js";
import {queryables} from "./schemas.js";
import {getDocument} from "./document.js";
import {isRecordsError, RecordsError} from "./errors.js";
import {note, type Note} from "./notes.js";
import {readRecord, type RecordItem} from "./record.js";
import {buildSearchUrl} from "./request.js";

/** What a probe saw. */
export type Verified = "worked" | "ignored" | "refused" | "failed" | "untested";

/**
 * One thing a server may or may not do. `declared` comes from `conformsTo`; `verified` comes from a probe or from use.
 * `ignored` means the server answered `200` and applied nothing (the commonest surprise); `refused` means a `4xx`; `failed` means a
 * `5xx`, a timeout or an answer that contradicts itself.
 */
export interface Capability {
    /** The capability's name: `bbox`, `datetime`, `q`, `type`, `ids`, `sortby`, `limit-cap`, `numberMatched`... Vendor ones are `vendor:<name>/<capability>`. */
    name: string;
    /** Whether the server's conformance declares it. `"unknown"` when it declares nothing that says either way. */
    declared: boolean | "unknown";
    /** What a probe or a use showed. */
    verified: Verified;
    /** A short, plain statement of what was seen, for a person to read. Not a message to translate. */
    evidence?: string;
    /** A number the probe measured, such as the page size a server caps at (`limit-cap`). */
    value?: number;
}

/** The filter capabilities a probe can verify, each with a paired request: `filter-text` (an equality), then one per group of operators. Not in {@link PROBED}: a search that filters asks for them. */
export const PROBED_FILTER = ["filter-text", "cql-like", "cql-in", "cql-null", "cql-casei", "cql-spatial", "cql-temporal"] as const;

/** The capabilities a probe knows how to verify, in the order they are listed. */
export const PROBED = ["bbox", "datetime", "q", "type", "ids", "sortby", "limit-cap", "numberMatched"] as const;

/** The name of a capability the library knows. A server or profile may add others. */
export type CapabilityName = (typeof PROBED)[number] | (typeof PROBED_FILTER)[number] | "filter-json-post" | "queryables" | "sortables" | "facets" | "property-equality" | "externalIds";

/** True when a capability is known not to work: ignored, refused or failing. `untested` and `worked` are not. */
export function isUnavailable(capability: Capability | undefined): boolean {
    return !!capability && (capability.verified === "ignored" || capability.verified === "refused" || capability.verified === "failed");
}

/** Reads the declared side of every capability from the grouped conformance classes of a connection. */
export function declaredCapabilities(conn: Pick<Connection, "conformance">): Record<string, Capability> {
    const c = conn.conformance;
    const text = c.all.map((x) => x.toLowerCase());
    const has = (re: RegExp): boolean | "unknown" => (text.length === 0 ? "unknown" : text.some((t) => re.test(t)) ? true : "unknown");
    const search = has(/searchable-catalog|record-core|records-1.*core|\/core/);
    const out: Record<string, Capability> = {};
    const add = (name: string, declared: boolean | "unknown") => { out[name] = {name, declared, verified: "untested"}; };
    for (const n of ["bbox", "datetime", "q", "type", "ids", "externalIds", "property-equality"]) add(n, search);
    add("sortby", has(/sort/));
    add("filter-text", has(/cql2-text|\/filter|cql2/));
    add("filter-json-post", has(/cql2-json/));
    add("queryables", has(/queryable/));
    add("sortables", has(/sortable|sort/));
    add("facets", has(/facet/));
    add("limit-cap", "unknown");
    add("numberMatched", "unknown");
    return out;
}

/** Options of {@link probe}. */
export interface ProbeOptions {
    /** Cancels the probe. */
    signal?: AbortSignal;
    /** Probe again even where a result is already known. */
    force?: boolean;
    /** How many records a probe reads at most to build its test values. Default 20. */
    sample?: number;
}

interface Read {
    ok: boolean;
    status?: number;
    ids: string[];
    matched?: number;
    records: RecordItem[];
    error?: RecordsError;
}

const words = (rec: RecordItem): string[] => (rec.title ?? "").split(/[^\p{L}]+/u).filter((w) => w.length >= 4);

function geometryBbox(g: unknown): [number, number, number, number] | undefined {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    const walk = (c: unknown): void => {
        if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); }
        else if (Array.isArray(c)) c.forEach(walk);
    };
    const geom = g as {coordinates?: unknown; geometries?: unknown[]} | null;
    if (geom?.geometries) geom.geometries.forEach((x) => walk((x as {coordinates?: unknown}).coordinates)); else walk(geom?.coordinates);
    return Number.isFinite(w) ? [w, s, e, n] : undefined;
}

function timeText(r: RecordItem): string | undefined {
    const t = r.time;
    if (!t) return undefined;
    const fix = (v: string, end: boolean) => (/^\d{4}$/.test(v) ? `${v}-${end ? "12-31" : "01-01"}` : /^\d{4}-\d{2}$/.test(v) ? `${v}-${end ? "28" : "01"}` : v);
    if (t.kind === "instant") return t.instant ? `${fix(t.instant, false)}/${fix(t.instant, true)}` : undefined;
    return `${t.start ? fix(t.start, false) : ".."}/${t.end ? fix(t.end, true) : ".."}`;
}

function same(a: Read, b: Read): boolean {
    return a.matched === b.matched && a.ids.length === b.ids.length && a.ids.every((id, i) => id === b.ids[i]);
}

/**
 * Verifies capabilities of a catalog. Each probe sends a request built from the catalog's own first page that must change the result if
 * the parameter is honoured, and says `worked`, `ignored`, `refused`, `failed` or `untested` (nothing in the catalog to build it from).
 * It stores the results in `connection.capabilities` and returns them. A `401`, `403` or `429` is thrown, not judged: it says nothing about the parameter.
 */
export async function probe(connection: Connection, catalog: Catalog | string, names: readonly string[] = PROBED, options: ProbeOptions = {}): Promise<Capability[]> {
    const t = transportOf(connection);
    const itemsUrl = typeof catalog === "string"
        ? new URL(`collections/${encodeURIComponent(catalog)}/items`, connection.landingUrl.endsWith("/") ? connection.landingUrl : connection.landingUrl + "/").toString() : catalog.itemsUrl;
    const sample = options.sample ?? 20;
    const notes: Note[] = [];
    const read = async (q: Parameters<typeof buildSearchUrl>[1]): Promise<Read> => {
        const url = buildSearchUrl(itemsUrl, q).url;
        try {
            const {data, response} = await getDocument<unknown>(t, url, {...(options.signal ? {signal: options.signal} : {})}, notes, connection.tolerance.includes("envelope.json-link"));
            const doc = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
            const arr = (Array.isArray(doc.features) ? doc.features : Array.isArray(doc.records) ? doc.records : []) as unknown[];
            const records = arr.map((x) => readRecord(x, response.url));
            return {ok: true, status: response.status, records, ids: records.map((r) => r.id), ...(typeof doc.numberMatched === "number" ? {matched: doc.numberMatched} : {})};
        } catch (e) {
            if (!isRecordsError(e) || e.code === "aborted" || e.status === 401 || e.status === 403 || e.status === 429) throw e;
            return {ok: false, ids: [], records: [], error: e, ...(e.status !== undefined ? {status: e.status} : {})};
        }
    };
    const verdictOfError = (r: Read): {verified: Verified; evidence: string} =>
        r.status !== undefined && r.status >= 400 && r.status < 500 ? {verified: "refused", evidence: `HTTP ${r.status}`} : {verified: "failed", evidence: r.status ? `HTTP ${r.status}` : `no answer (${r.error?.code ?? "unknown"})`};

    const results: Capability[] = [];
    const known = connection.capabilities;
    const wanted = names.filter((n) => options.force || !known[n] || known[n]!.verified === "untested");
    if (wanted.length === 0) return results;
    const base = await read({limit: sample});
    if (!base.ok) throw base.error!;
    const put = (name: string, verified: Verified, evidence: string, value?: number) => {
        const prev = known[name] ?? {name, declared: "unknown" as const, verified: "untested" as const};
        const cap: Capability = {name, declared: prev.declared, verified, evidence, ...(value !== undefined ? {value} : {})};
        known[name] = cap;
        results.push(cap);
    };

    /** Judges a parameter with a test value that must include `rec`, and a value that must exclude everything it matches in the base. */
    type Q = Parameters<typeof buildSearchUrl>[1];
    /** Tries up to three test values: one value can break a server (a `5xx` on one word) without the parameter being broken. A `4xx` is about the parameter and ends it. */
    const judgeAny = async (name: string, candidates: {rec: RecordItem; near: Q}[], far: Q, what: string, soft = false) => {
        if (candidates.length === 0) return put(name, "untested", `no record in the first ${sample} gave a value to test ${what}`);
        let last: Read | undefined;
        for (const c of candidates.slice(0, 3)) {
            const r = await read({...c.near, limit: 100});
            if (r.ok || (r.status !== undefined && r.status < 500)) return judge(name, c.rec, c.near, far, what, soft);
            last = r;
        }
        const v = verdictOfError(last!);
        return put(name, v.verified, `${what}: ${v.evidence} for ${Math.min(3, candidates.length)} different values`);
    };
    const judge = async (name: string, rec: RecordItem | undefined, near: Q | undefined, far: Q, what: string, soft = false) => {
        if (!rec || !near) return put(name, "untested", `no record in the first ${sample} gave a value to test ${what}`);
        const n = await read({...near, limit: 100});
        if (!n.ok) { const v = verdictOfError(n); return put(name, v.verified, `${what}: ${v.evidence}`); }
        // A filter that matches nothing for a value a record has says more about the property (its name, how it is indexed) than about the server: not a verdict.
        if (soft && n.ids.length === 0) return put(name, "untested", `${what}: nothing matched a value the record has; the property may not be filterable this way here`);
        const f = await read({...far, limit: 100});
        if (!f.ok) { const v = verdictOfError(f); return put(name, v.verified, `${what}: ${v.evidence}`); }
        const wide = await read({limit: 100});
        if (same(f, wide) && same(n, wide) && wide.ids.length > 1) return put(name, "ignored", `${what}: the answer did not change (${wide.matched ?? wide.ids.length} records)`);
        if (n.ids.includes(rec.id) && !f.ids.includes(rec.id) && (f.matched ?? f.ids.length) < (wide.matched ?? wide.ids.length)) return put(name, "worked", `${what}: ${n.matched ?? n.ids.length} near, ${f.matched ?? f.ids.length} far, of ${wide.matched ?? wide.ids.length}`);
        return put(name, "failed", `${what}: inconsistent (near ${n.matched ?? n.ids.length}, far ${f.matched ?? f.ids.length}, includes the record: ${n.ids.includes(rec.id)})`);
    };

    const lit = (v: string): string => `'${v.replace(/'/g, "''")}'`;
    const ring = (b: [number, number, number, number]): string => `POLYGON((${b[0]} ${b[1]}, ${b[2]} ${b[1]}, ${b[2]} ${b[3]}, ${b[0]} ${b[3]}, ${b[0]} ${b[1]}))`;
    /** A filter probe asks for a value one record has and for one nobody has, with the operator under test. */
    const probeFilter = async (name: string): Promise<void> => {
        // The property is a string one the catalog's queryables list (when it has them) and the records carry: `title` where it exists.
        const doc = await queryables(connection, catalog, options.signal ? {signal: options.signal} : {}).catch(() => undefined);
        const listed = doc?.available ? new Set(doc.properties.filter((p) => p.kind === "string").map((p) => p.name)) : undefined;
        const valueOf = (r: RecordItem, prop: string): string | undefined => {
            const o = r.original as {properties?: Record<string, unknown>} | null;
            const v = prop === "title" ? r.title : o?.properties?.[prop];
            return typeof v === "string" && v.length > 3 && !/[\r\n]/.test(v) ? v : undefined;
        };
        const candidates = ["title", ...(listed ? [...listed].filter((p) => p !== "title") : [])].filter((p) => !listed || listed.has(p));
        const prop = candidates.find((p) => base.records.some((r) => valueOf(r, p) !== undefined)) ?? "title";
        const holders = base.records.filter((r) => valueOf(r, prop) !== undefined);
        const withTitle = (make: (v: string) => {near: string; far: string}) => holders.map((r) => ({rec: r, near: {filterText: make(valueOf(r, prop)!).near}, far: {filterText: make(valueOf(r, prop)!).far}}));
        const run = async (cands: {rec: RecordItem; near: Q; far: Q}[], what: string) => {
            if (cands.length === 0) return put(name, "untested", `no record in the first ${sample} gave a value to test ${what}`);
            await judgeAny(name, cands.map((c) => ({rec: c.rec, near: c.near})), cands[0]!.far, `${what} (property ${prop})`, true);
        };
        if (name === "filter-text") await run(withTitle((v) => ({near: `${prop} = ${lit(v)}`, far: `${prop} = 'zzqxzqxz'`})), "a filter on the value of a record and on a nonsense one");
        else if (name === "cql-like") await run(withTitle((v) => ({near: `${prop} LIKE ${lit(v.slice(0, 3) + "%")}`, far: `${prop} LIKE 'zzqx%'`})), "LIKE on the start of a value and on a nonsense start");
        else if (name === "cql-in") await run(withTitle((v) => ({near: `${prop} IN (${lit(v)}, 'zzqxzqxz')`, far: `${prop} IN ('zzqxzqxz', 'zzqxzqxy')`})), "IN with a value and without");
        else if (name === "cql-null") await run(withTitle(() => ({near: `${prop} IS NOT NULL`, far: `${prop} IS NULL`})), "IS NOT NULL and IS NULL");
        else if (name === "cql-casei") await run(withTitle((v) => ({near: `CASEI(${prop}) = CASEI(${lit(v.toUpperCase())})`, far: `CASEI(${prop}) = CASEI('ZZQXZQXZ')`})), "CASEI on a value in capitals and on a nonsense one");
        else if (name === "cql-spatial") {
            const rec = base.records.find((r) => r.geometry && geometryBbox(r.geometry));
            const b = rec ? geometryBbox(rec.geometry)! : undefined;
            if (!rec || !b) return put(name, "untested", `no record in the first ${sample} has a geometry to test S_INTERSECTS`);
            const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
            const ax = cx > 0 ? cx - 180 : cx + 180, ay = -cy;
            const near: [number, number, number, number] = [Math.max(-180, b[0] - 0.001), Math.max(-90, b[1] - 0.001), Math.min(180, b[2] + 0.001), Math.min(90, b[3] + 0.001)];
            const far: [number, number, number, number] = [Math.max(-180, ax - 0.5), Math.max(-90, ay - 0.5), Math.min(180, ax + 0.5), Math.min(90, ay + 0.5)];
            await judge(name, rec, {filterText: `S_INTERSECTS(geometry, ${ring(near)})`}, {filterText: `S_INTERSECTS(geometry, ${ring(far)})`}, "S_INTERSECTS with a polygon around a record and one at the antipode");
        } else if (name === "cql-temporal") {
            const rec = base.records.find((r) => r.created && /^\d{4}-\d{2}-\d{2}/.test(r.created));
            if (!rec) return put(name, "untested", `no record in the first ${sample} has a created date to compare`);
            const day = /^\d{4}-\d{2}-\d{2}$/.test(rec.created!);
            const at = day ? `DATE(${lit(rec.created!)})` : `TIMESTAMP(${lit(rec.created!)})`;
            const late = day ? "DATE('2999-01-01')" : "TIMESTAMP('2999-01-01T00:00:00Z')";
            await judge(name, rec, {filterText: `created <= ${at}`}, {filterText: `created >= ${late}`}, "created compared with its own value and with the year 2999");
        }
    };

    for (const name of wanted) {
        if (name === "bbox") {
            const rec = base.records.find((r) => r.geometry && geometryBbox(r.geometry));
            const b = rec ? geometryBbox(rec.geometry)! : undefined;
            const pad = 0.001;
            const near = b ? {bbox: [Math.max(-180, b[0] - pad), Math.max(-90, b[1] - pad), Math.min(180, b[2] + pad), Math.min(90, b[3] + pad)] as [number, number, number, number]} : undefined;
            const cx = b ? (b[0] + b[2]) / 2 : 0, cy = b ? (b[1] + b[3]) / 2 : 0;
            const ax = cx > 0 ? cx - 180 : cx + 180, ay = -cy;
            await judge(name, rec, near, {bbox: [Math.max(-180, ax - 0.5), Math.max(-90, ay - 0.5), Math.min(180, ax + 0.5), Math.min(90, ay + 0.5)]}, "a box around a record and one at the antipode");
        } else if (name === "datetime") {
            const rec = base.records.find((r) => timeText(r));
            await judge(name, rec, rec ? {datetime: timeText(rec)!} : undefined, {datetime: "2200-01-01/2200-01-02"}, "an interval around a record and one in 2200");
        } else if (name === "q") {
            const cands = base.records.filter((r) => words(r).length).map((r) => ({rec: r, near: {q: words(r)[0]!}}));
            await judgeAny(name, cands, {q: "zzqxzqxz"}, "a word of a title and a nonsense word");
        } else if (name === "type") {
            const cands = base.records.filter((r) => r.type).map((r) => ({rec: r, near: {type: r.type!}}));
            await judgeAny(name, cands, {type: "zzqxzqxz"}, "the type of a record and a nonsense type");
        } else if (name === "ids") {
            const rec = base.records.find((r) => r.id);
            if (!rec) { put(name, "untested", "no record to take an id from"); continue; }
            const one = await read({ids: rec.id, limit: 100});
            if (!one.ok) { const v = verdictOfError(one); put(name, v.verified, v.evidence); continue; }
            if (one.ids.length === 1 && one.ids[0] === rec.id) put(name, "worked", "one id returned exactly that record");
            else if (same(one, base) || one.ids.length > 1) put(name, "ignored", `ids=<one id> returned ${one.matched ?? one.ids.length} records`);
            else put(name, "failed", `ids=<one id> returned ${one.ids.length} records, not the one asked`);
        } else if (name === "sortby") {
            const titled = base.records.filter((r) => r.title);
            if (new Set(titled.map((r) => r.title)).size < 2) { put(name, "untested", "fewer than two different titles to sort"); continue; }
            // An error says `title` may not be a sortable name here, not that sorting is off: the sortables document names the right ones (a later release).
            const asc = await read({sortby: {property: "title"}, limit: sample});
            if (!asc.ok) { put(name, "untested", `sortby=title answered ${verdictOfError(asc).evidence}; title may not be sortable on this server`); continue; }
            const desc = await read({sortby: {property: "title", direction: "desc"}, limit: sample});
            if (!desc.ok) { put(name, "untested", `sortby=-title answered ${verdictOfError(desc).evidence}; title may not be sortable on this server`); continue; }
            if (asc.ids[0] !== desc.ids[0]) put(name, "worked", "ascending and descending give different first records");
            else put(name, "ignored", "ascending and descending give the same first record");
        } else if ((PROBED_FILTER as readonly string[]).includes(name)) {
            await probeFilter(name);
        } else if (name === "limit-cap") {
            const big = await read({limit: 1000});
            if (!big.ok) { const v = verdictOfError(big); put(name, v.verified, `limit=1000: ${v.evidence}`); continue; }
            if (big.ids.length < 1000 && big.matched !== undefined && big.matched > big.ids.length) put(name, "worked", `limit=1000 returned ${big.ids.length}`, big.ids.length);
            else put(name, "untested", big.matched === undefined ? "no numberMatched to compare with" : `the catalog has ${big.matched} records, fewer than the limit asked`);
        } else if (name === "numberMatched") {
            if (base.matched !== undefined) put(name, "worked", `numberMatched ${base.matched}`);
            else put(name, "ignored", "the server sends no numberMatched");
        }
    }
    void notes;
    return results;
}

/** Makes the error of an unavailable capability. */
export function unavailableError(capability: Capability, parameter?: string): RecordsError {
    return new RecordsError({code: "unavailable", params: {capability: capability.name, ...(parameter ? {parameter} : {}), declared: capability.declared, verified: capability.verified, ...(capability.evidence ? {evidence: capability.evidence} : {})}});
}

/** A note that a parameter was left out of a request because its capability is unavailable. */
export function skippedNote(capability: Capability): Note {
    return note("request.parameter-skipped", {capability: capability.name, verified: capability.verified});
}
