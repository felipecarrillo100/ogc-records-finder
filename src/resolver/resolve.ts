// Layer 5: turning a record's links into access options. Pure and offline: the same record gives the same options, and nothing is requested.
import {mediaType, resolveHref} from "../links.js";
import {note, type Note} from "../notes.js";
import type {RecordItem} from "../record.js";
import {classifyLink, relName} from "./classify.js";
import type {AccessKind, AccessOption, AccessResult, Confidence, ResolveOptions} from "./kinds.js";

/** Relations that describe where a record sits in its server, not how to reach the data. They are skipped when they point at the record's own server. */
const STRUCTURAL = new Set(["self", "root", "parent", "collection", "next", "prev", "previous", "first", "last", "up", "start", "ogc-catalog", "ogc-catalogue", "conformance", "queryables"]);
/** Media types a server uses for another representation of a record. */
const RECORD_TYPES = /geo\+json|^application\/(ld\+)?json|rdf\+xml|^application\/(.*\+)?xml$|^text\/xml|csw|ebrim|atom|rss/;

const CONFIDENCE_ORDER: Record<Confidence, number> = {explicit: 0, labelled: 1, inferred: 2, assumed: 3};
const ROLE_ORDER: Record<string, number> = {service: 0, data: 0, process: 1, documentation: 2, other: 3, preview: 4, license: 5};

function originOf(url: string): string | undefined {
    try {
        return new URL(url).origin;
    } catch {
        return undefined;
    }
}

const PRIVATE_V4 = /^(10\.|127\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/;
function privateHost(host: string): boolean {
    const h = host.toLowerCase().replace(/^\[|\]$/g, "");
    return h === "localhost" || h === "::1" || PRIVATE_V4.test(h) || /\.(local|localdomain|internal|lan|intranet|home|corp)$/.test(h) || (!h.includes(".") && !h.includes(":"));
}

/** The verdict of {@link usability}. */
export interface Usability {
    /** True when a web application can open the link. */
    usable: boolean;
    /** Why not: `scheme-not-http`, `local-path`, `not-a-url`, `private-host` or `mixed-content`. */
    reason?: string;
}

/** Whether a link can be opened by a web application, and why not. */
export function usability(href: string, kind: AccessKind, detail: string, pageOrigin?: string): Usability {
    if (kind === "messaging") return {usable: false, reason: "scheme-not-http"};
    if (detail === "windows-path") return {usable: false, reason: "local-path"};
    if (detail === "not-a-url") return {usable: false, reason: "not-a-url"};
    let u: URL;
    try {
        u = new URL(href);
    } catch {
        return {usable: false, reason: "not-a-url"};
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") return {usable: false, reason: "scheme-not-http"};
    if (privateHost(u.hostname)) return {usable: false, reason: "private-host"};
    if (pageOrigin && u.protocol === "http:" && pageOrigin.toLowerCase().startsWith("https:")) return {usable: false, reason: "mixed-content"};
    return {usable: true};
}

function isRecordAlternate(href: string, rel: string, type: string | undefined, recordId: string): boolean {
    let path = href;
    try {
        path = decodeURIComponent(new URL(href).pathname).replace(/\/+$/, "");
    } catch { /* keep the raw text */ }
    // The record's own address: `.../items/{id}`, whatever the format asked for in the query.
    if (recordId && /\/items\//i.test(path) && path.endsWith(recordId)) return true;
    const mt = mediaType(type);
    return (rel === "canonical" || rel === "alternate") && !!mt && RECORD_TYPES.test(mt);
}

/**
 * Turns a record's links (and, when asked, members of its `properties`) into access options, best first. Structural links are
 * left out and counted; the record's own alternate representations are kept apart. Nothing is deleted for being unusable: an
 * option that a web application cannot open says so in `usable` and `reason`.
 */
export function resolveAccess(record: RecordItem, options: ResolveOptions = {}): AccessResult {
    const home = new Set<string>();
    for (const l of record.links) if (relName(l.rel) === "self") { const o = originOf(l.href); if (o) home.add(o); }
    const found: {option: AccessOption; index: number}[] = [];
    const alternates: AccessOption[] = [];
    let skipped = 0;

    const add = (href: string, rel: string | undefined, type: string | undefined, title: string | undefined, source: AccessOption["source"], index: number) => {
        const r = relName(rel);
        if (STRUCTURAL.has(r)) {
            const o = originOf(href);
            if (home.size === 0 || (o !== undefined && home.has(o))) { skipped++; return; }
        }
        const c = classifyLink({href, rel, type, title});
        const u = usability(href, c.kind, c.how.detail, options.pageOrigin);
        const notes: Note[] = [];
        if (/^[a-z][a-z0-9+.-]*:\/\/[^/@\s]+:[^/@\s]*@/i.test(href)) notes.push(note("access.credentials-in-url"));
        const option: AccessOption = {
            kind: c.kind, role: c.role, href, how: c.how, confidence: c.confidence, usable: u.usable, recordAlternate: isRecordAlternate(href, r, type, record.id), source, notes,
            ...(title ? {title} : {}), ...(c.format ? {format: c.format} : {}), ...(c.service ? {service: c.service} : {}), ...(u.reason ? {reason: u.reason} : {}),
        };
        if (option.recordAlternate) { alternates.push(option); return; }
        found.push({option, index});
    };

    record.links.forEach((l, i) => {
        add(l.href, typeof l.rel === "string" ? l.rel : undefined, typeof l.type === "string" ? l.type : undefined, typeof l.title === "string" && l.title ? l.title : undefined,
            {from: "links", at: i, ...(typeof l.rel === "string" ? {rel: l.rel} : {}), ...(typeof l.type === "string" ? {type: l.type} : {})}, i);
    });
    for (const name of options.propertyUrls ?? []) {
        const v = record.properties[name];
        if (typeof v !== "string" || !v.trim()) continue;
        const label = typeof record.properties.type === "string" ? record.properties.type : undefined;
        const href = resolveHref(v.trim(), "https://invalid.invalid/");
        // A value that is not an absolute URL stays as it is: it is reported as not usable.
        add(/^[a-z][a-z0-9+.-]*:/i.test(v.trim()) ? v.trim() : href, undefined, undefined, label, {from: "properties", at: name}, record.links.length);
    }

    found.sort((a, b) => {
        const u = Number(b.option.usable) - Number(a.option.usable);
        if (u) return u;
        const r = (ROLE_ORDER[a.option.role] ?? 9) - (ROLE_ORDER[b.option.role] ?? 9);
        if (r) return r;
        const c = CONFIDENCE_ORDER[a.option.confidence] - CONFIDENCE_ORDER[b.option.confidence];
        return c || a.index - b.index;
    });
    return {options: found.map((f) => f.option), alternates: options.includeAlternates ? alternates : [], skipped};
}
