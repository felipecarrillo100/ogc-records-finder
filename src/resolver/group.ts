import type {AccessKind, AccessOption} from "./kinds.js";

/** An option and the record it came from. */
export interface AccessEntry {
    /** The record's id. */
    record: string;
    /** The option. */
    option: AccessOption;
}

/** Options of several records that reach the same service, differing only in the layer or item asked for. */
export interface AccessGroup {
    /** The kind they share. */
    kind: AccessKind;
    /** The service's address without query or fragment: the group's key together with `kind`. */
    base: string;
    /** The members, in the order given. */
    members: AccessEntry[];
}

/** What {@link groupAccess} returns. */
export interface Grouped {
    /** Services reached by more than one record, or by one record more than once. */
    groups: AccessGroup[];
    /** Everything else: single services, files, pages. */
    ungrouped: AccessEntry[];
}

const SERVICE_KINDS = new Set<AccessKind>(["wms", "wfs", "wmts", "wcs", "csw", "wps", "sos", "arcgis-rest", "ogc-api", "ogc-api-features", "ogc-api-tiles", "ogc-api-maps", "ogc-api-coverages", "ogc-api-edr", "stac"]);

function baseOf(href: string): string | undefined {
    try {
        const u = new URL(href);
        return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}`;
    } catch {
        return undefined;
    }
}

/**
 * Groups the usable service options of several records by kind and base address, so an application can offer one "open all" for
 * records that share a service. Files and pages are never grouped. The order of the entries is kept.
 */
export function groupAccess(entries: readonly AccessEntry[]): Grouped {
    const byKey = new Map<string, AccessGroup>();
    const keep: AccessEntry[] = [];
    for (const e of entries) {
        const base = e.option.usable && SERVICE_KINDS.has(e.option.kind) ? baseOf(e.option.href) : undefined;
        if (!base) { keep.push(e); continue; }
        const key = `${e.option.kind} ${base}`;
        const g = byKey.get(key);
        if (g) g.members.push(e); else byKey.set(key, {kind: e.option.kind, base, members: [e]});
    }
    const groups = [...byKey.values()].filter((g) => g.members.length > 1);
    const single = [...byKey.values()].filter((g) => g.members.length === 1).flatMap((g) => g.members);
    return {groups, ungrouped: [...keep, ...single]};
}
