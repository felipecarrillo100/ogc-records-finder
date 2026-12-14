// Layer 2: connecting. `connect` takes a URL a person pasted and finds the landing page of a server, reads its conformance, and
// says what kind of API it is. It does not probe behaviour (that is layer 3).
import {declaredCapabilities, type Capability} from "./capabilities.js";
import {getDocument} from "./document.js";
import {RecordsError} from "./errors.js";
import {readLinks, selectLink, type Link} from "./links.js";
import {note, type Note} from "./notes.js";
import type {Profile} from "./profile.js";
import {attachProfile, attachTransport} from "./state.js";
import {enabledTolerances, type ToleranceSetting} from "./tolerance.js";
import {createTransport, type Transport, type TransportOptions} from "./transport.js";

/** What kind of API a landing page describes. */
export type ServerKind = "records" | "features" | "stac" | "both" | "unknown";

/** The conformance classes a server declares, grouped by the standard they belong to. */
export interface ConformanceGroups {
    /** Every declared class, as sent. */
    all: string[];
    /** OGC API – Records classes (`/conf/record-core`, `/conf/searchable-catalog`...). */
    records: string[];
    /** OGC API – Features classes (`/ogcapi-features-1/`...). */
    features: string[];
    /** OGC API – Common classes. */
    common: string[];
    /** CQL2 and filter classes. */
    filter: string[];
    /** Sorting, facets and others we recognise by name, keyed by short name. */
    other: Record<string, string[]>;
    /** Classes of the STAC API. */
    stac: string[];
}

/** Options of {@link connect}: the transport options plus a few connection choices. */
export interface ConnectOptions extends TransportOptions {
    /** Ask for `f=json` when a server answers a landing page with something other than JSON. Default true. */
    formatFallback?: boolean;
    /** What to accept beyond the strict standard reading: `true` (default) for every entry of {@link TOLERANCES}, `false` for none, or a list of ids. */
    tolerance?: ToleranceSetting;
    /** A vendor profile to apply (`ogc-records-finder/profiles`). Detection never selects one: the application does. */
    profile?: Profile;
}

/** An open connection to a server. The data members are plain JSON; the transport is attached out of sight. */
export interface Connection {
    /** The landing page URL that was used. */
    landingUrl: string;
    /** The URL the caller gave, when it was not the landing page. */
    givenUrl?: string;
    /** The server's title, when it has one. */
    title?: string;
    /** The server's description. */
    description?: string;
    /** The links of the landing page, `href` resolved. */
    links: Link[];
    /** The kind of API. */
    kind: ServerKind;
    /** The declared conformance classes. Empty when the server declares none (a note says so). */
    conformance: ConformanceGroups;
    /** A catalog the given URL pointed at (an `items` URL or a catalog URL), to be searched without listing. */
    preselected?: string;
    /** What the server can do: declared by its conformance, and verified by {@link probe}. Keyed by capability name. */
    capabilities: Record<string, Capability>;
    /** The ids of the tolerances that are on for this connection. */
    tolerance: string[];
    /** The name of the profile applied, when one was chosen. */
    profile?: string;
    /** What the library did or found while connecting. */
    notes: Note[];
}

/** Groups declared conformance classes by the standard they belong to. Matching ignores `http` against `https` and `catalog` against `catalogue`. */
export function groupConformance(classes: unknown): ConformanceGroups {
    const all = Array.isArray(classes) ? classes.filter((c): c is string => typeof c === "string") : [];
    const g: ConformanceGroups = {all, records: [], features: [], common: [], filter: [], other: {}, stac: []};
    for (const raw of all) {
        const c = raw.replace(/^https?:\/\//i, "").toLowerCase().replace(/catalogue/g, "catalog");
        if (/ogcapi-records/.test(c)) g.records.push(raw);
        else if (/ogcapi-features/.test(c)) g.features.push(raw);
        else if (/ogcapi-common/.test(c)) g.common.push(raw);
        else if (/(^|\/)(cql2|filter)|cql2/.test(c)) g.filter.push(raw);
        else if (/stac/.test(c)) g.stac.push(raw);
        else if (/sort/.test(c)) (g.other.sorting ??= []).push(raw);
        else if (/facet/.test(c)) (g.other.facets ??= []).push(raw);
        else if (/queryable/.test(c)) (g.other.queryables ??= []).push(raw);
    }
    return g;
}

function detectKind(landing: Record<string, unknown>, conf: ConformanceGroups): ServerKind {
    const stac = conf.stac.length > 0 || typeof landing.stac_version === "string" || typeof landing.type === "string" && landing.type.toLowerCase() === "catalog";
    const records = conf.records.length > 0;
    const features = conf.features.length > 0;
    if (stac && (records || features)) return "both";
    if (stac) return "stac";
    if (records) return "records";
    if (features) return "features";
    return "unknown";
}

/** What {@link landingFromUrl} worked out. */
export interface LandingParts {
    /** The landing page URL. */
    landing: string;
    /** True when the URL given was below the landing page and the landing page was derived from it. */
    derived: boolean;
    /** The catalog the URL pointed at, when it pointed at one. */
    preselected?: string;
}

/**
 * Works out the landing page URL from a URL a person gave. Accepted: the landing page itself (with or without a trailing slash),
 * `/collections`, `/conformance`, a catalog (`/collections/{id}`) and its `items`. A catalog URL is returned as `preselected`.
 */
export function landingFromUrl(url: string): LandingParts {
    let u: URL;
    try {
        u = new URL(url);
    } catch {
        throw new RecordsError({code: "request.invalid", params: {field: "url", reason: "not-absolute-url"}, url});
    }
    u.hash = "";
    const path = u.pathname.replace(/\/+$/, "");
    const m = /^(.*?)\/collections\/([^/]+)(?:\/items(?:\/[^/]+)?)?$/.exec(path);
    if (m) {
        const base = new URL(u.toString());
        base.pathname = (m[1] || "") + "/";
        base.search = "";
        return {landing: base.toString(), derived: true, preselected: decodeURIComponent(m[2]!)};
    }
    const tail = /^(.*?)\/(collections|conformance|queryables)$/.exec(path);
    if (tail) {
        const base = new URL(u.toString());
        base.pathname = (tail[1] || "") + "/";
        base.search = "";
        return {landing: base.toString(), derived: true};
    }
    return {landing: u.toString(), derived: false};
}

async function getJson(t: Transport, url: string, opts: ConnectOptions, notes: Note[], what: string, tol: readonly string[]): Promise<{data: unknown; url: string}> {
    try {
        const r = await getDocument(t, url, {}, notes, tol.includes("envelope.json-link"));
        return {data: r.data, url: r.response.url === url || !r.response.url ? url : r.response.url};
    } catch (e) {
        const retry = opts.formatFallback !== false && tol.includes("format.fallback") && e instanceof RecordsError && (e.code === "response.not-json" || e.code === "response.invalid-json");
        if (!retry) throw e;
        const u = new URL(url);
        u.searchParams.set("f", "json");
        const r = await getDocument(t, u.toString(), {}, notes, tol.includes("envelope.json-link"));
        notes.push(note("connect.format-fallback", {document: what, url: u.toString()}));
        return {data: r.data, url: u.toString()};
    }
}

/**
 * Connects to a server. `url` may be the landing page or a URL below it (see {@link landingFromUrl}). Throws a
 * {@link RecordsError} when the landing page cannot be read. A missing or unreadable conformance document is a note, not an error.
 */
export async function connect(url: string, options: ConnectOptions = {}): Promise<Connection> {
    const {landing, derived, preselected} = landingFromUrl(url);
    const transport = createTransport(landing, options);
    const notes: Note[] = [];
    const tol = enabledTolerances(options.tolerance);
    let got: {data: unknown; url: string};
    try {
        got = await getJson(transport, landing, options, notes, "landing", tol);
    } catch (e) {
        // Some servers answer only one of `/x` and `/x/`.
        if (e instanceof RecordsError && e.code === "http.not-found" && tol.includes("trailing-slash")) {
            const alt = landing.endsWith("/") ? landing.slice(0, -1) : landing + "/";
            got = await getJson(transport, alt, options, notes, "landing", tol);
            notes.push(note("connect.trailing-slash", {used: alt}));
        } else throw e;
    }
    const doc = (got.data && typeof got.data === "object" && !Array.isArray(got.data) ? got.data : {}) as Record<string, unknown>;
    const links = readLinks(doc.links, got.url);
    if (derived) notes.push(note("connect.landing-derived", {given: url, landing: got.url}));

    let classes: unknown = doc.conformsTo;
    if (!Array.isArray(classes)) {
        const link = selectLink(links, "conformance");
        const target = link?.link.href ?? new URL("conformance", got.url.endsWith("/") ? got.url : got.url + "/").toString();
        try {
            const c = await getJson(transport, target, options, notes, "conformance", tol);
            const cd = c.data as Record<string, unknown> | undefined;
            classes = Array.isArray(cd?.conformsTo) ? cd!.conformsTo : undefined;
            if (!classes) notes.push(note("connect.conformance-empty", {url: target}));
        } catch (e) {
            if (e instanceof RecordsError && (e.code === "aborted" || e.code === "timeout")) throw e;
            notes.push(note("connect.conformance-unavailable", {url: target, code: e instanceof RecordsError ? e.code : "unknown", status: e instanceof RecordsError ? e.status : undefined}));
        }
    }
    const conformance = groupConformance(classes);
    if (conformance.all.length === 0 && !notes.some((n) => n.code.startsWith("connect.conformance"))) notes.push(note("connect.conformance-empty"));

    const conn: Connection = {
        landingUrl: got.url, kind: detectKind(doc, conformance), conformance, links, notes, capabilities: declaredCapabilities({conformance}), tolerance: tol,
        ...(derived ? {givenUrl: url} : {}),
        ...(typeof doc.title === "string" ? {title: doc.title} : {}),
        ...(typeof doc.description === "string" ? {description: doc.description} : {}),
        ...(preselected ? {preselected} : {}),
    };
    attachTransport(conn, transport);
    if (options.profile) {
        const p = options.profile;
        attachProfile(conn, p);
        conn.profile = p.name;
        notes.push(note("profile.selected", {profile: p.name}));
        for (const [name, cap] of Object.entries(p.capabilities?.(conn) ?? {})) {
            if (name.startsWith(`vendor:${p.name}/`)) conn.capabilities[name] = {...cap, name};
            else notes.push(note("profile.capability-ignored", {profile: p.name, capability: name}));
        }
    }
    return conn;
}
