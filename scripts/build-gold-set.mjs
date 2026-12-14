// Builds the resolver's gold set: test/fixtures/gold/links.jsonl.
//
//   node scripts/build-gold-set.mjs <MapEvolution links-corpus.jsonl>
//
// WHAT "GOLD" MEANS HERE. Every row carries an `expect` that a person (the maintainer's reviewer, here: Claude, reading the links)
// decided from what the link really is, NOT from what the resolver outputs. The reviewer rules below are written once per kind of
// link, after reading samples of every group of the corpus (server, rel, type, scheme, service parameter); each rule says which
// links it covers and why. The rows are a stratified sample of each group, not the whole corpus. `label2` is empty: it is for a
// second reviewer's corrections (MapEvolution offered to supply them), and `labelBasis` says "group-reviewed" so nobody reads it as
// an individual hand label of every row. A link the reviewer could not judge gets no `expect` and is left out.
import {createHash} from "node:crypto";
import {readFileSync, readdirSync, writeFileSync, mkdirSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const corpusPath = process.argv[2];
if (!corpusPath) { console.error("usage: node scripts/build-gold-set.mjs <links-corpus.jsonl>"); process.exit(1); }
const PER_GROUP = 5;

const origin = (u) => { try { return new URL(u).origin; } catch { return undefined; } };
const relName = (r) => (r ? (r.includes("/") ? r.slice(r.lastIndexOf("/") + 1) : r).toLowerCase() : "");
const STRUCT = new Set(["self", "root", "parent", "collection", "next", "prev", "first", "last", "up", "ogc-catalog", "conformance", "queryables"]);
const E = (kind, role, extra = {}) => ({kind, role, recordAlternate: false, usable: true, ...extra});

/** The reviewer's judgement of one link. Returns {skipped:true}, an expectation, or null when it could not be judged. */
function review(r, home) {
    const rel = relName(r.rel), type = (r.type ?? "").toLowerCase(), href = r.href ?? "";
    let u; try { u = new URL(href); } catch { u = undefined; }
    const path = u ? decodeURIComponent(u.pathname) : "";
    const q = u ? Object.fromEntries([...u.searchParams].map(([k, v]) => [k.toLowerCase(), v.toLowerCase()])) : {};
    const lastSeg = path.replace(/\/+$/, "");
    // Structure of the record's own server.
    if (STRUCT.has(rel) && (!home || origin(href) === home)) return {skipped: true};
    // Another representation of the record itself: its own address, whatever the format.
    if (/\/items\//i.test(path) && lastSeg.endsWith(r.record) && ["alternate", "canonical", "related", ""].includes(rel)) return E("unknown", "other", {recordAlternate: true, any: true});
    if ((rel === "canonical" || rel === "alternate") && /json|xml/.test(type) && !/html/.test(type)) return E("unknown", "other", {recordAlternate: true, any: true});
    // Not web addresses.
    if (/^(mqtts?|wss?):/i.test(href)) return E("messaging", "service", {usable: false, reason: "scheme-not-http"});
    if (/^\\\\|^[a-z]:\\/i.test(href)) return E("file", "data", {usable: false, reason: "local-path", format: /\.shp$/i.test(href) ? "shapefile" : undefined});
    if (!u) return /^server=/i.test(href) ? E("unknown", rel === "item" ? "service" : "service", {usable: false, reason: "not-a-url"}) : null;
    const host = u.hostname;
    const privateHost = host === "localhost" || /\.(local|internal|lan)$/.test(host) || /^(10|127|192\.168)\./.test(host);
    const usable = !privateHost;
    const base = (kind, role, extra = {}) => E(kind, role, {usable, ...(usable ? {} : {reason: "private-host"}), ...extra});

    // Services named by what they are.
    if (/\/(featureserver|mapserver|imageserver|streamserver|vectortileserver)\b/i.test(path) && !/wmsserver|wfsserver/i.test(path) && !/^ogc:/i.test(r.type ?? "")) return base("arcgis-rest", "service");
    if (/^ogc:wms/i.test(r.type ?? "") || q.service === "wms" && !q.outputformat) return base("wms", "service");
    if (/^(ogc:|inspire )wfs/i.test(r.type ?? "")) return base("wfs", "service");
    if (q.service === "wfs" && q.request === "getfeature" && q.outputformat) return base("file", "data", {format: /csv/.test(q.outputformat) ? "csv" : undefined});
    if (q.service === "wfs") return base("wfs", "service");
    if (q.service === "wcs") return base("wcs", "service");
    if (/\/wms\/?$/i.test(path)) return base("wms", "service");
    if (rel === "ogcapilandingpage") return base("ogc-api", "service");
    if (/\/processes\//.test(path)) return base("ogc-api-processes", "process");
    if (/\/edr\//.test(path)) return base("ogc-api-edr", "service");
    if (/\/collections\/[^/]+\/items\/?$/.test(path) || r.type === "OAFeat") return base("ogc-api-features", "service");
    if (rel === "service" && !type) return base("unknown", "service");
    if (/\/collections\/[^/]+\/?$/.test(path) && rel === "data" && /json|^$/.test(type)) return base("ogc-api", "service");

    // Documents, previews, licences and files.
    const docRel = ["about", "help", "describedby", "service-desc", "search", "archives", "stations", "related"].includes(rel);
    const licRel = ["license", "copyright", "cite-as"].includes(rel);
    const prevRel = ["thumbnail", "preview", "icon", "overlay"].includes(rel);
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(path) ?? [])[1]?.toLowerCase();
    const fileOf = () => (/tiff?/.test(type) || ext === "tif" || ext === "tiff") ? "geotiff" : /png/.test(type) || ext === "png" ? "png" : /jpe?g/.test(type) || ext === "jpg" ? "jpeg" :
        /pdf/.test(type) || ext === "pdf" ? "pdf" : /kml/.test(type) ? "kml" : /csv/.test(type) ? "csv" : /geo\+json/.test(type) ? "geojson" : /json/.test(type) ? "json" : ext === "zip" ? "zip" : ext === "txt" ? "text" : /xml/.test(type) ? "xml" : undefined;
    if (/\+dir$/.test(type)) return base("directory", "data", {format: "product-directory"});
    if (prevRel) return base(/html/.test(type) ? "web-page" : "file", "preview", /html/.test(type) ? {} : {format: fileOf()});
    if (rel === "repositoryitem") return base(/html/.test(type) ? "web-page" : "file", "other", /html/.test(type) ? {} : {format: fileOf()});
    if (licRel) { const f = ext === "pdf" || /pdf/.test(type) ? "pdf" : ext === "txt" ? "text" : undefined; return base(f ? "file" : "web-page", "license", f ? {format: f} : {}); }
    if (ext === "zip" || r.type === "download" && ext === "zip" || r.type === "zip") return base("archive", "data", {format: "zip"});
    if ((rel === "item" || rel === "data" || rel === "") && /tiff/.test(type)) return base("file", "data", {format: "geotiff"});
    if (docRel && ext === "pdf") return base("file", "documentation", {format: "pdf"});
    if (docRel && (type === "text/html" || type === "" || ext === "html" || ext === "aspx")) return base("web-page", "documentation");
    if (docRel && /^(text\/csv|application\/json|application\/vnd\.geo\+json|x-gis\/x-shapefile)$/.test(type) && /opendatasoft/.test(host)) return base("file", "data", {format: /csv/.test(type) ? "csv" : /shapefile/.test(type) ? "shapefile" : /geo/.test(type) ? "geojson" : "json"});
    if (r.type === "website" || r.type === "landingpage" || r.type === "null" || /^www:link/i.test(r.type ?? "")) return base("web-page", "other");
    if ((rel === "canonical" || rel === "data" || rel === "service") && (type === "text/html" || type === "collection" || type === "")) return base("web-page", "other");
    if (rel === "" && ext === "aspx") return base("web-page", "other");
    if (r.type === "image" ) return null;
    return null;    // not judged: the reviewer could not say what it is from what it shows
}

const rows = readFileSync(corpusPath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const selfOf = new Map();                                         // server|record -> origin of its self link
for (const r of rows) if (relName(r.rel) === "self" && r.href) selfOf.set(`${r.server}|${r.record}`, origin(r.href));

// Own recordings: the records of every scenario fixture.
const own = [];
const dir = join(root, "test", "fixtures", "scenarios");
for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const fx = JSON.parse(readFileSync(join(dir, f), "utf8"));
    for (const e of fx.entries) {
        if (e.status !== 200 || !/items\?/.test(e.url)) continue;
        let b; try { b = JSON.parse(e.body); } catch { continue; }
        for (const rec of b.features ?? b.records ?? []) {
            const id = String(rec.id ?? rec.properties?.id ?? "");
            for (const l of rec.links ?? []) own.push({server: "own:" + fx.server, record: id, source: "links", rel: l.rel ?? null, type: l.type ?? l.protocol ?? null, title: l.title ?? null, href: l.href ? new URL(l.href, e.url).toString() : l.href, origin: "own-recording"});
        }
    }
}
const all = [...rows.map((r) => ({...r, origin: "mapevolution-corpus"})), ...own];
for (const r of own) if (relName(r.rel) === "self" && r.href) selfOf.set(`${r.server}|${r.record}`, origin(r.href));

const seen = new Set();
const groups = new Map();
let judged = 0, declined = 0;
for (const r of all) {
    const home = selfOf.get(`${r.server}|${r.record}`);
    const x = review({...r, rel: r.rel ?? ""}, home);
    if (x === null) { declined++; continue; }
    judged++;
    let u; try { u = new URL(r.href); } catch { u = undefined; }
    const key = [r.server, relName(r.rel), (r.type ?? "").slice(0, 30), u?.protocol ?? "-", u ? (u.searchParams.get("service") ?? u.searchParams.get("SERVICE") ?? "") : "", x.kind ?? "", x.role ?? "", x.skipped ? "skip" : "", x.recordAlternate ? "alt" : "", x.reason ?? ""].join("|");
    (groups.get(key) ?? groups.set(key, []).get(key)).push({r, x});
}
const h = (s) => createHash("sha1").update(s).digest("hex");
const chosen = [];
for (const [, list] of groups) {
    list.sort((a, b) => (h(a.r.href + a.r.record) < h(b.r.href + b.r.record) ? -1 : 1));
    // Prefer rows of different records, so one record does not fill a group.
    const picked = []; const recs = new Set();
    for (const it of list) { if (picked.length >= PER_GROUP) break; if (!recs.has(it.r.record)) { picked.push(it); recs.add(it.r.record); } }
    for (const it of list) { if (picked.length >= PER_GROUP) break; if (!picked.includes(it)) picked.push(it); }
    chosen.push(...picked);
}
// A wrapper record needs its own `self` link to know its server; add each record's self row when there is one.
const byRec = new Map();
for (const c of chosen) byRec.set(`${c.r.server}|${c.r.record}`, true);
const extras = [];
for (const r of all) if (relName(r.rel) === "self" && byRec.has(`${r.server}|${r.record}`) && !chosen.some((c) => c.r === r)) extras.push({r, x: {skipped: true}});
const final = [...chosen, ...extras];
const out = final.map(({r, x}, i) => {
    const expect = Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined));
    return JSON.stringify({id: `g${String(i + 1).padStart(4, "0")}`, server: r.server, record: r.record, source: r.source, rel: r.rel ?? null, type: r.type ?? null, title: r.title ?? null, href: r.href,
        origin: r.origin, expect, labelBasis: "group-reviewed", label2: null});
});
mkdirSync(join(root, "test", "fixtures", "gold"), {recursive: true});
writeFileSync(join(root, "test", "fixtures", "gold", "links.jsonl"), out.join("\n") + "\n");
console.log({corpusRows: rows.length, ownRows: own.length, judged, declinedByReviewer: declined, groups: groups.size, goldRows: out.length});
