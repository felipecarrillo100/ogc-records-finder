// Layer 2: catalogs. A Records server lists its catalogs as collections whose `itemType` is `record`.
import type {Connection} from "./connect.js";
import {transportOf} from "./state.js";
import {getDocument} from "./document.js";
import {RecordsError} from "./errors.js";
import {findLinks, isRel, readLinks, resolveHref, selectLink, type Link} from "./links.js";
import {note, type Note} from "./notes.js";
import type {JsonResponse} from "./transport.js";

/** A catalog of records: a collection whose items are records. */
export interface Catalog {
    /** The identifier used in URLs. */
    id: string;
    /** The title, or the id when the server sent none. */
    title: string;
    /** The description. */
    description?: string;
    /** The `itemType` as sent (a string, or the first of an array). */
    itemType?: string;
    /** The extent, as sent. */
    extent?: unknown;
    /** Keywords. */
    keywords?: string[];
    /** The links, `href` resolved. */
    links: Link[];
    /** The URL of its records (`items`), chosen by relation and type. Built from the id when the server gave no link (a note says so). */
    itemsUrl: string;
    /** True when it has an `items` link or the URL was built: it can be searched. */
    searchable: boolean;
    /** True when it has `child` or `item` links to other catalogs or resources: it can be crawled. */
    crawlable: boolean;
    /** The collection as the server sent it. */
    original: unknown;
}

/** The result of {@link catalogs}. */
export interface CatalogList {
    /** The record catalogs found. */
    catalogs: Catalog[];
    /** What was skipped or tolerated. */
    notes: Note[];
}

/** Options of {@link catalogs}. */
export interface CatalogsOptions {
    /** Stops following `next` links after this many pages. Default 20. */
    maxPages?: number;
    /** Cancels the request. */
    signal?: AbortSignal;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function typesOf(v: unknown): string[] {
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : typeof v === "string" ? [v] : [];
}

/** Reads one collection as a catalog. `base` is the URL it came from. */
export function readCatalog(json: unknown, base: string, notes: Note[], landing: string = base): Catalog | undefined {
    if (!isObj(json) || typeof json.id !== "string" || !json.id) return undefined;
    const id = json.id;
    const links = readLinks(json.links, base);
    const sel = selectLink(links, "items");
    let itemsUrl: string;
    if (sel) itemsUrl = sel.link.href;
    else {
        itemsUrl = resolveHref(`collections/${encodeURIComponent(id)}/items`, landing.endsWith("/") ? landing : landing + "/");
        notes.push(note("catalog.items-link-built", {catalog: id, url: itemsUrl}));
    }
    const types = typesOf(json.itemType);
    return {
        id, title: typeof json.title === "string" && json.title ? json.title : id, links, itemsUrl,
        ...(typeof json.description === "string" ? {description: json.description} : {}),
        ...(types.length ? {itemType: types.includes("record") ? "record" : types[0]!} : {}),
        ...(json.extent !== undefined ? {extent: json.extent} : {}),
        ...(Array.isArray(json.keywords) ? {keywords: json.keywords.filter((k): k is string => typeof k === "string")} : {}),
        searchable: true,
        crawlable: links.some((l) => isRel(l.rel, "child") || isRel(l.rel, "item")),
        original: json,
    };
}

/**
 * Lists the record catalogs of a server. Only collections whose `itemType` is `record` are returned (an array that contains
 * `record` counts); feature collections are skipped with a note, never reported as catalogs.
 */
export async function catalogs(connection: Connection, options: CatalogsOptions = {}): Promise<CatalogList> {
    const t = transportOf(connection);
    const notes: Note[] = [];
    const tol = connection.tolerance;
    const data = findLinks(connection.links, "data");
    const sel = selectLink(connection.links, "data") ?? selectLink(connection.links, "collections");
    let url: string | undefined = sel?.link.href ?? data[0]?.href ?? new URL("collections", connection.landingUrl.endsWith("/") ? connection.landingUrl : connection.landingUrl + "/").toString();
    const out: Catalog[] = [];
    const seen = new Set<string>();
    const maxPages = options.maxPages ?? 20;
    for (let page = 0; url && page < maxPages; page++) {
        if (seen.has(url)) break;
        seen.add(url);
        const got: JsonResponse<unknown> = await getDocument<unknown>(t, url, options.signal ? {signal: options.signal} : {}, notes, tol.includes("envelope.json-link"));
        const doc: unknown = got.data;
        const docUrl: string = got.response.url;
        const list = isObj(doc) && Array.isArray(doc.collections) ? doc.collections : Array.isArray(doc) ? doc : [];
        for (const c of list) {
            const types = isObj(c) ? typesOf(c.itemType) : [];
            const isRecord = tol.includes("itemtype.array") ? types.includes("record") : isObj(c) && c.itemType === "record";
            if (isRecord && types.length > 1) notes.push(note("catalog.item-type-array", {catalog: (c as {id?: unknown}).id}));
            if (!isRecord) {
                if (isObj(c) && typeof c.id === "string") notes.push(note("catalog.skipped", {catalog: c.id, itemType: types[0] ?? null}));
                continue;
            }
            const cat = readCatalog(c, docUrl, notes, connection.landingUrl);
            if (cat) out.push(cat);
        }
        const next: Link | undefined = isObj(doc) ? selectLink(readLinks(doc.links, docUrl), "next")?.link : undefined;
        url = next && t.isCredentialed(next.href) ? next.href : undefined;
    }
    if (out.length === 0 && connection.preselected) notes.push(note("catalog.none-listed", {preselected: connection.preselected}));
    return {catalogs: out, notes};
}

/** Reads one catalog by id (`/collections/{id}`), for a server whose catalog list is large or not offered. */
export async function getCatalog(connection: Connection, id: string, options: {signal?: AbortSignal} = {}): Promise<Catalog> {
    const t = transportOf(connection);
    const base = connection.landingUrl.endsWith("/") ? connection.landingUrl : connection.landingUrl + "/";
    const url = new URL(`collections/${encodeURIComponent(id)}`, base).toString();
    const {data} = await getDocument<unknown>(t, url, options.signal ? {signal: options.signal} : {}, [], connection.tolerance.includes("envelope.json-link"));
    const cat = readCatalog(isObj(data) && data.id === undefined ? {...data, id} : data, url, [], connection.landingUrl);
    if (!cat) throw new RecordsError({code: "response.invalid-json", url, params: {reason: "not-a-collection"}});
    return cat;
}
