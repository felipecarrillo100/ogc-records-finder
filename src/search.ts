// Layer 2: searching a catalog. Paging goes only by the `next` link the server sent, never by offsets we compute.
import type {Catalog} from "./catalogs.js";
import type {Connection} from "./connect.js";
import {transportOf} from "./state.js";
import {getDocument} from "./document.js";
import {RecordsError} from "./errors.js";
import {readLinks, selectLink, resolveHref} from "./links.js";
import {note, type Note} from "./notes.js";
import {countMissing, readRecord, type MissingCounts, type RecordItem} from "./record.js";
import {isUnavailable, probe, skippedNote, unavailableError, type Capability} from "./capabilities.js";
import {filterRecords, filterToText, operatorsOf} from "./filter.js";
import {queryables, readFacetResults, sortables, type FacetResult} from "./schemas.js";
import {applyLocal, localFilterOf, type LocalFilter} from "./local.js";
import {profileOf} from "./state.js";
import {buildSearchUrl, type SearchRequest} from "./request.js";
import type {Cql2Filter} from "ogc-cql2";

/** Where a search stands, as plain JSON: store it, and give it to {@link resume} later (even in another session). */
export interface Cursor {
    /** The URL of the next page, exactly as the server sent it (resolved). */
    url: string;
    /** Records read so far. */
    fetched: number;
    /** Pages read so far. */
    pages: number;
    /** Parameters the server did not honour and that are applied here, on each page, when the caller chose `onUnavailable: "local"`. */
    local?: LocalFilter;
}

/** What the request cost: which parameters the server was asked to apply, and which are applied here. */
export interface RequestPlan {
    /** The parameter names sent to the server. */
    atServer: string[];
    /** Work done in this library after the response. Empty unless the application asked for local work. */
    here: string[];
}

/** A request that was sent. */
export interface SentRequest {
    /** Always `GET` in this release. */
    method: "GET";
    /** The URL, without credentials. */
    url: string;
}

/** Records and pages read so far. */
export interface PageTotals {
    /** Records read, up to and including this page. */
    records: number;
    /** Pages read, up to and including this page. */
    pages: number;
}

/** One page of a search. Plain data. */
export interface Page {
    /** The records of the page. */
    records: RecordItem[];
    /** The `numberMatched` the server reported, when it did. Servers cap or omit it. */
    numberMatched?: number;
    /** True when `numberMatched` is probably a ceiling and not the real total (a server that stops counting at 10 000). */
    numberMatchedIsLowerBound?: boolean;
    /** The `numberReturned` the server reported, or the number of records read. */
    numberReturned: number;
    /** Where to go next, or `null` on the last page. */
    next: Cursor | null;
    /** The request that produced this page. */
    request: SentRequest;
    /** The same request as a `curl` command, without credentials, for people who need to reproduce it. */
    curl: string;
    /** Which parameters were applied at the server and which here. */
    plan: RequestPlan;
    /** How many records of this page have no geometry or no time. */
    missing: MissingCounts;
    /** Records and pages read up to and including this page. */
    totals: PageTotals;
    /** What was tolerated or found while reading the page. */
    notes: Note[];
    /** The facets the server computed for this search, when it returns them with the page (GeoNetwork 5 does). Totals over the whole result, not over the page. */
    facets?: FacetResult[];
}

/** Options of a search. */
export interface SearchOptions {
    /** Cancels the search. */
    signal?: AbortSignal;
    /** Stops after this many records, across pages. */
    maxRecords?: number;
    /** Stops after this many pages. Default 100. */
    maxPages?: number;
    /**
     * What to do with a parameter the server is known not to honour (verified `ignored`, `refused` or `failed`): `"fail"` (default) throws
     * an `unavailable` error; `"skip"` leaves it out and says so in a note; `"local"` leaves it out and applies it to each page read,
     * flagged "this page only" (the server's totals and paging do not change).
     */
    onUnavailable?: "fail" | "skip" | "local";
    /** Probe, before the first request, the parameters of this request whose capability is still untested. Default false: a search never probes unasked. */
    verify?: boolean;
}

/** The result of {@link search}: pages are read one at a time, as the application asks for them. */
export interface SearchResults extends AsyncIterable<Page> {
    /** Reads the first page only. */
    first(): Promise<Page>;
    /** Every record, page after page. */
    records(): AsyncIterable<RecordItem>;
}

const MAX_NUMBER_MATCHED = 10_000;
const ACCEPT = "application/geo+json, application/json;q=0.9";
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** A `curl` command for a URL, with no credentials in it. */
export function curlFor(url: string): string {
    return `curl -H 'Accept: ${ACCEPT}' '${url.replace(/'/g, "'\\''")}'`;
}

function itemsUrlOf(connection: Connection, catalog: Catalog | string, notes: Note[]): string {
    if (typeof catalog !== "string") return catalog.itemsUrl;
    const base = connection.landingUrl.endsWith("/") ? connection.landingUrl : connection.landingUrl + "/";
    const url = resolveHref(`collections/${encodeURIComponent(catalog)}/items`, base);
    notes.push(note("catalog.items-link-built", {catalog, url}));
    return url;
}

/** The array of records in a response: `features` (GeoJSON) or `records` (or the name in `recordsArrayName`). */
function recordsOf(doc: Record<string, unknown>, notes: Note[]): unknown[] {
    const named = typeof doc.recordsArrayName === "string" ? doc.recordsArrayName : undefined;
    for (const name of [named, "features", "records"]) {
        if (name && Array.isArray(doc[name])) {
            if (name === "records" && named === undefined) notes.push(note("page.records-array-records"));
            return doc[name] as unknown[];
        }
    }
    notes.push(note("page.no-records-array"));
    return [];
}

async function readPage(connection: Connection, url: string, params: string[], cursor: Cursor, signal: AbortSignal | undefined, extra: Note[]): Promise<Page> {
    const t = transportOf(connection);
    const tol = connection.tolerance;
    const notes: Note[] = [...extra];
    const {data, response} = await getDocument<unknown>(t, url, {...(signal ? {signal} : {}), accept: ACCEPT}, notes, tol.includes("envelope.json-link"));
    if (!isObj(data)) throw new RecordsError({code: "response.invalid-json", url: response.url, status: response.status, params: {reason: "not-an-object"}});
    let records = recordsOf(data, notes).map((r) => readRecord(r, url, tol));
    const profile = profileOf(connection);
    if (profile?.read) {
        let changed = 0;
        records = records.map((r) => { const x = profile.read!(r, connection); if (x) changed++; return x ?? r; });
        if (changed) notes.push(note("profile.record-changed", {profile: profile.name, count: changed}));
    }
    for (const r of records) if (!r.id) notes.push(note("record.without-id"));
    const matched = typeof data.numberMatched === "number" && Number.isFinite(data.numberMatched) ? data.numberMatched : undefined;
    const returned = typeof data.numberReturned === "number" ? data.numberReturned : records.length;
    const read = records.length;
    const here: string[] = [];
    if (cursor.local && Object.keys(cursor.local).length) {
        records = applyLocal(records, cursor.local);
        if (cursor.local.filter !== undefined) records = await filterRecords(records, cursor.local.filter as Cql2Filter);
        here.push(...Object.keys(cursor.local));
        notes.push(note("page.filtered-locally", {applied: here, before: read, after: records.length}));
    }
    const links = readLinks(data.links, url);
    const nextLink = selectLink(links, "next");
    let next: Cursor | null = null;
    const totals = {records: cursor.fetched + records.length, pages: cursor.pages + 1};
    if (nextLink) {
        const foreign = !t.isCredentialed(nextLink.link.href);
        if (foreign) notes.push(note("page.next-foreign-origin", {origin: safeOrigin(nextLink.link.href), followed: tol.includes("next.foreign-origin")}));
        if (nextLink.guess) notes.push(note("page.next-type-guessed"));
        if (!foreign || tol.includes("next.foreign-origin")) next = {url: nextLink.link.href, fetched: totals.records, pages: totals.pages, ...(cursor.local ? {local: cursor.local} : {})};
    }
    if (matched !== undefined && matched === MAX_NUMBER_MATCHED) notes.push(note("page.matched-capped", {cap: MAX_NUMBER_MATCHED}));
    return {
        records, numberReturned: returned, next, request: {method: "GET", url: response.url}, curl: curlFor(response.url),
        plan: {atServer: params, here}, missing: countMissing(records), totals, notes,
        ...(readFacetResults(data) ? {facets: readFacetResults(data)!} : {}),
        ...(matched !== undefined ? {numberMatched: matched} : {}),
        ...(matched === MAX_NUMBER_MATCHED ? {numberMatchedIsLowerBound: true} : {}),
    };
}

function safeOrigin(url: string): string {
    try { return new URL(url).origin; } catch { return url; }
}

interface Prepared {
    url: string;
    params: string[];
    local?: LocalFilter;
    notes: Note[];
}

function results(connection: Connection, prepare: () => Promise<Prepared>, start: Cursor, options: SearchOptions): SearchResults {
    async function* pages(): AsyncGenerator<Page> {
        const maxPages = options.maxPages ?? 100;
        const seen = new Set<string>();
        const first = await prepare();
        let url: string | undefined = first.url;
        let cursor: Cursor = {...start, ...(first.local && Object.keys(first.local).length ? {local: first.local} : {})};
        let extra: Note[] = first.notes;
        while (url) {
            if (seen.has(url)) return;      // a server whose `next` points back at a page already read must not loop us
            seen.add(url);
            const page = await readPage(connection, url, first.params, cursor, options.signal, extra);
            extra = [];
            yield page;
            if (options.maxRecords !== undefined && page.totals.records >= options.maxRecords) return;
            if (page.totals.pages >= (start.pages + maxPages)) return;
            if (page.numberReturned === 0 && page.next) return;     // an empty page with a `next` is a server that never ends
            url = page.next?.url;
            if (page.next) cursor = page.next;
        }
    }
    return {
        [Symbol.asyncIterator]: () => pages(),
        async first() {
            const r = await pages().next();
            if (r.done) throw new RecordsError({code: "response.invalid-json", params: {reason: "no-page"}});
            return r.value;
        },
        async *records() { for await (const p of pages()) for (const r of p.records) yield r; },
    };
}

/** The capability that decides each member of a request. */
const CAPABILITY_OF: Record<string, string> = {q: "q", bbox: "bbox", datetime: "datetime", type: "type", ids: "ids", sortby: "sortby"};

/**
 * Searches a catalog. The request is built in one place ({@link buildSearchUrl}) and refused before sending when invalid.
 * Pages are read lazily: iterate the result, or call `first()`. A parameter the connection knows the server does not honour is handled
 * by `options.onUnavailable` (see {@link SearchOptions}); a search never probes unless `options.verify` is set.
 */
export function search(connection: Connection, catalog: Catalog | string, request: SearchRequest = {}, options: SearchOptions = {}): SearchResults {
    const itemsNotes: Note[] = [];
    const itemsUrl = itemsUrlOf(connection, catalog, itemsNotes);
    buildSearchUrl(itemsUrl, request);                       // invalid input throws here, before anything else
    const prepare = async (): Promise<Prepared> => {
        const notes: Note[] = [];
        const wanted = Object.keys(CAPABILITY_OF).filter((k) => (request as Record<string, unknown>)[k] !== undefined);
        const filterNeeds = request.filter !== undefined ? operatorsOf(request.filter) : request.filterText !== undefined ? ["filter-text"] : [];
        let queryablesOf: Record<string, object> | undefined;
        if (options.verify) {
            const untested = wanted.map((k) => CAPABILITY_OF[k]!).filter((c) => (connection.capabilities[c]?.verified ?? "untested") === "untested");
            if (request.sortby !== undefined) {
                // The sortables document, when the server publishes one, says what `sortby` may use; a probe is the fallback.
                const doc = await sortables(connection, catalog, options.signal ? {signal: options.signal} : {});
                if (doc.available) {
                    const keys = Array.isArray(request.sortby) ? request.sortby : [request.sortby];
                    const bad = keys.find((k) => !doc.properties.some((p) => p.name === k.property));
                    if (bad) throw new RecordsError({code: "request.invalid", params: {field: "sortby", reason: "not-sortable", value: bad.property, sortables: doc.properties.map((p) => p.name).join(",")}});
                    notes.push(note("search.sortby-from-sortables", {count: doc.properties.length}));
                    untested.splice(0, untested.length, ...untested.filter((c) => c !== "sortby"));
                } else notes.push(...doc.notes);
            }
            if (request.filter !== undefined) {
                // The filter is checked against the catalog's queryables before any probe, so a filter that cannot be right costs no request of its own.
                const q = await queryables(connection, catalog, options.signal ? {signal: options.signal} : {});
                if (q.available && isObj(q.original) && isObj(q.original.properties)) { queryablesOf = q.original.properties as Record<string, object>; await filterToText(request.filter, {queryables: queryablesOf}); }
                else notes.push(...q.notes);
            }
            for (const c of filterNeeds) if ((connection.capabilities[c]?.verified ?? "untested") === "untested") untested.push(c);
            if (untested.length) await probe(connection, catalog, [...new Set(untested)], options.signal ? {signal: options.signal} : {});
        }
        const policy = options.onUnavailable ?? "fail";
        const blocked: {member: string; cap: Capability}[] = [];
        for (const k of wanted) { const cap = connection.capabilities[CAPABILITY_OF[k]!]; if (isUnavailable(cap)) blocked.push({member: k, cap: cap!}); }
        const filterCap = filterNeeds.map((c) => connection.capabilities[c]).find((c) => isUnavailable(c));
        if (filterCap) blocked.push({member: request.filter !== undefined ? "filter" : "filterText", cap: filterCap});
        let sent: SearchRequest = request;
        let local: LocalFilter | undefined;
        if (blocked.length) {
            if (policy === "fail") throw unavailableError(blocked[0]!.cap, blocked[0]!.member);
            if (policy === "local" && blocked.some((b) => b.member === "filterText")) throw unavailableError(blocked.find((b) => b.member === "filterText")!.cap, "filterText");   // text is not evaluated here: use the tree
            const names = blocked.map((b) => b.member);
            sent = Object.fromEntries(Object.entries(request).filter(([k]) => !names.includes(k))) as SearchRequest;
            for (const b of blocked) notes.push(skippedNote(b.cap));
            if (policy === "local") local = localFilterOf(request, names);
        }
        if (sent.filter !== undefined) {
            const {filter, ...rest} = sent;
            const written = await filterToText(filter, {bboxAsPolygon: connection.tolerance.includes("filter.bbox-literal"), ...(queryablesOf ? {queryables: queryablesOf} : {})});
            notes.push(...written.notes);
            sent = {...rest, filterText: written.text};
        }
        let built = buildSearchUrl(itemsUrl, sent);
        const profile = profileOf(connection);
        if (profile?.request) {
            const changed = profile.request({url: built.url, method: "GET"}, connection);
            if (changed && changed.method === "GET" && changed.url !== built.url) {
                notes.push(note("profile.request-changed", {profile: profile.name}));
                built = {url: changed.url, params: built.params};
            } else if (changed && changed.method !== "GET") notes.push(note("profile.request-unsupported", {profile: profile.name, method: changed.method}));
        }
        return {url: built.url, params: built.params.map(([k]) => k), notes: [...itemsNotes, ...notes], ...(local ? {local} : {})};
    };
    return results(connection, prepare, {url: itemsUrl, fetched: 0, pages: 0}, options);
}

/** Continues a search from a {@link Cursor}, which may come from an earlier session. A cursor keeps the parameters that are applied locally. */
export function resume(connection: Connection, cursor: Cursor, options: SearchOptions = {}): SearchResults {
    return results(connection, async () => ({url: cursor.url, params: [], notes: []}), cursor, options);
}

/** How a number of matching records was learned. */
export interface Count {
    /** The count, when the server reported one. */
    value?: number;
    /** `exact` when reported and below any cap; `capped` when it is a ceiling; `unknown` when the server reported none. */
    quality: "exact" | "capped" | "unknown";
    /** The request that was sent (`limit=1`; `limit=0` is never sent, servers answer it in four different ways). */
    request: SentRequest;
    /** Notes. */
    notes: Note[];
}

/** Counts the records that match a request by reading one page of one record and the server's own `numberMatched`. */
export async function count(connection: Connection, catalog: Catalog | string, request: SearchRequest = {}, options: {signal?: AbortSignal} = {}): Promise<Count> {
    const page = await search(connection, catalog, {...request, limit: 1}, options).first();
    const quality = page.numberMatched === undefined ? "unknown" : page.numberMatchedIsLowerBound ? "capped" : "exact";
    return {quality, request: page.request, notes: page.notes, ...(page.numberMatched !== undefined ? {value: page.numberMatched} : {})};
}

/** Reads one record by id (`items/{id}`). The id is percent-encoded, so ids with a colon or slash work. */
export async function getRecord(connection: Connection, catalog: Catalog | string, id: string, options: {signal?: AbortSignal} = {}): Promise<RecordItem> {
    if (!id) throw new RecordsError({code: "request.invalid", params: {field: "id", reason: "empty"}});
    const notes: Note[] = [];
    const items = itemsUrlOf(connection, catalog, notes).replace(/[?#].*$/, "").replace(/\/+$/, "");
    const url = `${items}/${encodeURIComponent(id)}`;
    const {data} = await getDocument<unknown>(transportOf(connection), url, {...(options.signal ? {signal: options.signal} : {}), accept: ACCEPT}, notes);
    if (!isObj(data)) throw new RecordsError({code: "response.invalid-json", url, params: {reason: "not-an-object"}});
    return readRecord(data, url);
}
