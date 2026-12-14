// Links: how a server names its resources, and how we choose among links that share a relation.
// Servers advertise several links with the same `rel` and different media types (spikes/FINDINGS.md §3): one for JSON, one
// for HTML, one for XML. A link is chosen by relation **and** type, never by relation alone.

/** A link, as a server sent it. Unknown members are kept. */
export interface Link {
    /** The target. Absolute once resolved with {@link readLinks}; as sent otherwise. */
    href: string;
    /** The relation type: a registered name (`next`, `items`) or a URI (`http://www.opengis.net/def/rel/ogc/1.0/data`). */
    rel?: string;
    /** The media type of the target, as the server said it. */
    type?: string;
    /** A human-readable title. */
    title?: string;
    /** The language of the target. */
    hreflang?: string;
    /** True when `href` is a URI template. */
    templated?: boolean;
    /** Any other member the server sent. */
    [member: string]: unknown;
}

/** The media types a client reads, in order of preference. */
export const JSON_TYPES: readonly string[] = ["application/geo+json", "application/json"];

/** The media type without its parameters, in lower case: `application/json; charset=utf-8` becomes `application/json`. */
export function mediaType(type: string | undefined): string | undefined {
    return type ? type.split(";")[0]!.trim().toLowerCase() : undefined;
}

/** Resolves `href` against `base`. Returns `href` unchanged when it cannot be resolved, or when it is plainly not a URL reference (a Windows path, a connection string). */
export function resolveHref(href: string, base: string): string {
    // A Windows path (`\\server\share\x.shp`, `C:\data\x.shp`) or a connection string (`Server=x; Service=y`) is not a relative reference:
    // resolving it would invent an address the record never had. It is kept as sent.
    if (/^\\|^[a-z]:[\\/]/i.test(href) || /^[A-Za-z][\w ]*=[^/]*;/.test(href)) return href;
    try {
        return new URL(href, base).toString();
    } catch {
        return href;
    }
}

/** True when `rel` is the relation `name`, whether a server wrote it as `name` or as a URI that ends in `/name` (`http://www.opengis.net/def/rel/ogc/1.0/data`). */
export function isRel(rel: string | undefined, name: string): boolean {
    if (!rel) return false;
    const r = rel.trim().toLowerCase();
    const n = name.toLowerCase();
    return r === n || r.endsWith("/" + n);
}

/** Reads the `links` of a document: only objects with a text `href`, each with its `href` resolved against `base`. */
export function readLinks(value: unknown, base: string): Link[] {
    if (!Array.isArray(value)) return [];
    const out: Link[] = [];
    for (const l of value) {
        if (!l || typeof l !== "object") continue;
        const o = l as Record<string, unknown>;
        if (typeof o.href !== "string" || !o.href) continue;
        out.push({...o, href: resolveHref(o.href, base)} as Link);
    }
    return out;
}

/** A chosen link, and whether choosing it was a guess. */
export interface SelectedLink {
    /** The link. */
    link: Link;
    /** True when the link has no `type`: it is usable, but we do not know it is JSON. */
    guess: boolean;
}

/**
 * Chooses the link with relation `rel` whose type is the most preferred. `preference` lists media types, best first (default:
 * GeoJSON, then JSON). A link without a `type` comes after every typed match and is marked a guess. A link of any other type
 * (HTML, XML) is never chosen.
 */
export function selectLink(links: readonly Link[], rel: string, preference: readonly string[] = JSON_TYPES): SelectedLink | undefined {
    let best: {link: Link; rank: number} | undefined;
    for (const link of links) {
        if (!isRel(link.rel, rel)) continue;
        const t = mediaType(typeof link.type === "string" ? link.type : undefined);
        const rank = t === undefined ? preference.length : preference.indexOf(t);
        if (rank < 0) continue;
        if (!best || rank < best.rank) best = {link, rank};
    }
    return best ? {link: best.link, guess: mediaType(typeof best.link.type === "string" ? best.link.type : undefined) === undefined} : undefined;
}

/** Every link with relation `rel`, in the order the server sent them. */
export function findLinks(links: readonly Link[], rel: string): Link[] {
    return links.filter((l) => isRel(l.rel, rel));
}
