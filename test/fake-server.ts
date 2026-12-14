// A small in-memory Records server for tests, with switches for what it honours. Every answer is what a real server could send.
import type {Fixture} from "../src/testing/index.js";

export interface Behaviour {
    /** Parameters the server applies. The others are accepted and ignored (answer 200, nothing changes). */
    honours?: string[];
    /** Parameters answered with a 4xx. */
    refuses?: string[];
    /** Parameters answered with a 500. */
    breaks?: string[];
    /** The most records a page returns. */
    cap?: number;
    /** Leave `numberMatched` out. */
    noMatched?: boolean;
    /** Extra members of the landing page. */
    landing?: Record<string, unknown>;
}

export const BASE = "https://fake.test/api/";
const WORDS = ["water", "forest", "coast", "urban", "river", "soil", "climate", "ocean", "glacier", "traffic", "lake", "desert"];

export const RECORDS = WORDS.map((w, i) => ({
    type: "Feature", id: `r${String(i).padStart(2, "0")}`,
    geometry: i % 5 === 4 ? null : {type: "Point", coordinates: [-10 + i * 5, 35 + i * 2]},
    time: i % 4 === 3 ? null : {date: `${2000 + i}-06-15`},
    properties: {title: `${w[0]!.toUpperCase()}${w.slice(1)} survey`, type: i % 2 ? "service" : "dataset", description: `About ${w}`},
    links: [],
}));

function matches(r: (typeof RECORDS)[number], q: URLSearchParams, honours: Set<string>): boolean {
    if (honours.has("q") && q.get("q")) {
        const terms = q.get("q")!.split(",").map((t) => t.toLowerCase());
        if (!terms.some((t) => r.properties.title.toLowerCase().includes(t))) return false;
    }
    if (honours.has("type") && q.get("type") && r.properties.type !== q.get("type")) return false;
    if (honours.has("ids") && q.get("ids") && !q.get("ids")!.split(",").includes(r.id)) return false;
    if (honours.has("bbox") && q.get("bbox")) {
        const [w, s, e, n] = q.get("bbox")!.split(",").map(Number) as [number, number, number, number];
        const c = r.geometry?.coordinates as number[] | undefined;
        if (!c || c[0]! < w || c[0]! > e || c[1]! < s || c[1]! > n) return false;
    }
    if (honours.has("datetime") && q.get("datetime")) {
        const [a, b] = q.get("datetime")!.split("/");
        const t = r.time?.date;
        if (!t) return false;
        if (a !== ".." && a && t < a) return false;
        if (b !== ".." && b && t > b) return false;
    }
    return true;
}

/** Makes a `fetch` that answers like a Records server with the given behaviour. */
export function fakeServer(behaviour: Behaviour = {}): typeof fetch & {calls: string[]} {
    const honours = new Set(behaviour.honours ?? ["q", "bbox", "datetime", "type", "ids", "sortby"]);
    const calls: string[] = [];
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {status, headers: {"content-type": "application/json"}});
    const fn = (async (input: RequestInfo | URL) => {
        const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
        calls.push(url.pathname + url.search);
        const q = url.searchParams;
        if (url.pathname === "/api/" || url.pathname === "/api") return json({title: "Fake", links: [{rel: "data", type: "application/json", href: "collections"}], conformsTo: ["http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/core", "http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/sorting"], ...behaviour.landing});
        if (url.pathname === "/api/collections") return json({collections: [{id: "c", title: "C", itemType: "record", links: [{rel: "items", type: "application/geo+json", href: BASE + "collections/c/items"}]}]});
        if (url.pathname === "/api/collections/c/items") {
            for (const name of q.keys()) {
                if (behaviour.refuses?.includes(name)) return json({code: "BadRequest", description: `${name} is not supported`}, 400);
                if (behaviour.breaks?.includes(name)) return json({code: "ServerError"}, 500);
            }
            let list = RECORDS.filter((r) => matches(r, q, honours));
            if (honours.has("sortby") && q.get("sortby")) {
                const s = q.get("sortby")!, desc = s.startsWith("-"), prop = s.replace(/^[-+]/, "");
                list = [...list].sort((a, b) => String((a.properties as Record<string, unknown>)[prop] ?? a.id).localeCompare(String((b.properties as Record<string, unknown>)[prop] ?? b.id)) * (desc ? -1 : 1));
            }
            const limit = Math.min(Number(q.get("limit") ?? 10), behaviour.cap ?? 10_000);
            const offset = Number(q.get("offset") ?? 0);
            const page = list.slice(offset, offset + limit);
            const links: object[] = [];
            if (offset + limit < list.length) { const u = new URL(url); u.searchParams.set("offset", String(offset + limit)); u.searchParams.set("limit", String(limit)); links.push({rel: "next", type: "application/geo+json", href: u.toString()}); }
            return json({type: "FeatureCollection", features: page, numberReturned: page.length, ...(behaviour.noMatched ? {} : {numberMatched: list.length}), links});
        }
        return json({code: "NotFound"}, 404);
    }) as typeof fetch & {calls: string[]};
    Object.defineProperty(fn, "calls", {value: calls});
    return fn;
}

export type {Fixture};
