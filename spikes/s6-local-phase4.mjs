// Spikes S7 to S10 on the local test bed (Phase 4). Plain GET and POST against our own servers, through the proxy.
//   npm run testbed:up && SPIKE_OUT=recordings-local node spikes/s6-local-phase4.mjs > /tmp/s7-s10.json
// S7 auth, rate limits and preflight. S8 filters (GET text, POST JSON, spatial forms). S9 paging past the end. S10 `q` and `datetime` semantics.
import {writeFileSync, mkdirSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, process.env.SPIKE_OUT ?? "recordings-local", "phase4");
mkdirSync(OUT, {recursive: true});
const P = "http://localhost:8080";
const out = {};
let n = 0;

async function call(label, url, {method = "GET", headers = {}, body, accept = "application/json"} = {}) {
    const rec = {label, url, method};
    try {
        const res = await fetch(url, {method, headers: {accept, ...headers}, body, signal: AbortSignal.timeout(20000)});
        const text = await res.text();
        rec.status = res.status;
        rec.headers = Object.fromEntries([...res.headers].filter(([k]) => ["content-type", "www-authenticate", "retry-after", "access-control-allow-headers", "access-control-allow-origin", "access-control-allow-methods", "link"].includes(k)));
        rec.bytes = text.length;
        try { rec.json = JSON.parse(text); } catch { rec.text = text.slice(0, 300); }
    } catch (e) { rec.error = String(e.message ?? e); }
    writeFileSync(join(OUT, `${String(++n).padStart(3, "0")}-${label.replace(/[^a-z0-9]+/gi, "-")}.json`), JSON.stringify(rec, null, 1));
    return rec;
}
const ids = (r) => (r.json?.features ?? r.json?.records ?? []).map((f) => f.id);
const matched = (r) => r.json?.numberMatched;

// ---------- S7: auth, rate limits, preflight (through the proxy behaviours, on pygeoapi)
const s7 = {};
const base = (b) => `${P}/${b}/pygeoapi/`;
s7.basicNone = summarize(await call("basic-none", base("basic")));
s7.basicWrong = summarize(await call("basic-wrong", base("basic"), {headers: {authorization: "Basic d3Jvbmc6d3Jvbmc="}}));
s7.basicRight = summarize(await call("basic-right", base("basic"), {headers: {authorization: "Basic " + Buffer.from("test:secret").toString("base64")}}));
s7.bearerNone = summarize(await call("bearer-none", base("bearer")));
s7.bearerRight = summarize(await call("bearer-right", base("bearer"), {headers: {authorization: "Bearer test-token"}}));
s7.preflightStrict = summarize(await call("preflight-strict", base("cors-strict"), {method: "OPTIONS", headers: {origin: "https://app.test", "access-control-request-method": "GET", "access-control-request-headers": "authorization"}}));
s7.preflightOpen = summarize(await call("preflight-open", base("open"), {method: "OPTIONS", headers: {origin: "https://app.test", "access-control-request-method": "GET", "access-control-request-headers": "authorization"}}));
const rl = [];
for (let i = 0; i < 5; i++) rl.push(summarize(await call(`ratelimit-${i}`, base("ratelimit"))));
s7.rateLimit = rl;
s7.problem = summarize(await call("problem", base("problem")));
s7.htmlError = summarize(await call("html-error", base("html-error")));
out.S7 = s7;
function summarize(r) { return {status: r.status, www: r.headers?.["www-authenticate"], retryAfter: r.headers?.["retry-after"], ct: r.headers?.["content-type"], allowHeaders: r.headers?.["access-control-allow-headers"], allowOrigin: r.headers?.["access-control-allow-origin"], error: r.error, bodyKeys: r.json ? Object.keys(r.json).slice(0, 6) : (r.text ?? "").slice(0, 60)}; }

// ---------- S8: filters on both local servers
const S8 = {};
for (const [name, root, coll] of [["pygeoapi", `${P}/open/pygeoapi`, "seed"], ["pycsw", `${P}/open/pycsw`, "metadata:main"]]) {
    const items = `${root}/collections/${coll}/items`;
    const t = {};
    const get = async (label, qs) => { const r = await call(`${name}-${label}`, `${items}?${qs}`); return {status: r.status, matched: matched(r), n: ids(r).length, msg: r.json?.description ?? r.json?.detail ?? r.json?.title ?? undefined, ct: r.headers?.["content-type"]?.slice(0, 30)}; };
    t.base = await get("base", "limit=3");
    t.textEq = await get("text-eq", "limit=50&filter-lang=cql2-text&filter=" + encodeURIComponent("type = 'dataset'"));
    t.textLike = await get("text-like", "limit=50&filter-lang=cql2-text&filter=" + encodeURIComponent("title LIKE '%urban%'"));
    t.textIn = await get("text-in", "limit=50&filter-lang=cql2-text&filter=" + encodeURIComponent("type IN ('dataset','service')"));
    t.textCasei = await get("text-casei", "limit=50&filter-lang=cql2-text&filter=" + encodeURIComponent("CASEI(title) = CASEI('urban')"));
    t.textBetween = await get("text-between", "limit=50&filter-lang=cql2-text&filter=" + encodeURIComponent("created BETWEEN '2000-01-01' AND '2030-01-01'"));
    t.textIsNull = await get("text-isnull", "limit=50&filter-lang=cql2-text&filter=" + encodeURIComponent("description IS NULL"));
    t.spatialIntersects = await get("text-intersects", "limit=50&filter-lang=cql2-text&filter=" + encodeURIComponent("S_INTERSECTS(geometry, POLYGON((-20 30,40 30,40 70,-20 70,-20 30)))"));
    t.spatialBbox = await get("text-bbox-fn", "limit=50&filter-lang=cql2-text&filter=" + encodeURIComponent("S_INTERSECTS(geometry, BBOX(-20,30,40,70))"));
    t.textBad = await get("text-bad", "limit=5&filter-lang=cql2-text&filter=" + encodeURIComponent("this is ( not cql"));
    t.noLang = await get("no-lang", "limit=50&filter=" + encodeURIComponent("type = 'dataset'"));
    t.jsonInGet = await get("json-in-get", "limit=50&filter-lang=cql2-json&filter=" + encodeURIComponent(JSON.stringify({op: "=", args: [{property: "type"}, "dataset"]})));
    const post = async (label, bodyObj, lang = "application/query-cql-json") => { const r = await call(`${name}-post-${label}`, items + "?limit=50", {method: "POST", headers: {"content-type": lang}, body: JSON.stringify(bodyObj)}); return {status: r.status, matched: matched(r), n: ids(r).length, msg: r.json?.description ?? r.json?.detail ?? undefined}; };
    t.postEq = await post("eq", {op: "=", args: [{property: "type"}, "dataset"]});
    t.postBbox = await post("s-intersects", {op: "s_intersects", args: [{property: "geometry"}, {type: "Polygon", coordinates: [[[-20, 30], [40, 30], [40, 70], [-20, 70], [-20, 30]]]}]});
    t.postBare = await post("bare-cql2-json", {op: "=", args: [{property: "type"}, "dataset"]}, "application/json");
    S8[name] = t;
}
out.S8 = S8;

// ---------- S9: paging
const S9 = {};
for (const [name, root, coll] of [["pygeoapi", `${P}/open/pygeoapi`, "seed"], ["pycsw", `${P}/open/pycsw`, "metadata:main"]]) {
    const items = `${root}/collections/${coll}/items`;
    const t = {};
    const page = async (label, qs) => { const r = await call(`${name}-page-${label}`, `${items}?${qs}`); const nx = (r.json?.links ?? []).find((l) => l.rel === "next"); return {status: r.status, n: ids(r).length, matched: matched(r), next: nx?.href, nextType: nx?.type, msg: r.json?.description ?? r.json?.detail ?? undefined}; };
    t.first = await page("first", "limit=10");
    t.last = await page("last", "limit=10&offset=30");
    t.beyond = await page("beyond", "limit=10&offset=36");
    t.farBeyond = await page("far", "limit=10&offset=100000");
    t.negative = await page("negative", "limit=10&offset=-1");
    t.hugeLimit = await page("huge", "limit=100000");
    t.limit1000 = await page("1000", "limit=1000");
    // follow every next from limit=7 and check the walk ends and covers the catalog without duplicates
    const seen = []; let url = `${items}?limit=7`, steps = 0, loop = false;
    const urls = new Set();
    while (url && steps < 20) { if (urls.has(url)) { loop = true; break; } urls.add(url); const r = await call(`${name}-walk-${steps}`, url); seen.push(...ids(r)); const nx = (r.json?.links ?? []).find((l) => l.rel === "next"); url = nx?.href; steps++; }
    t.walk = {steps, total: seen.length, unique: new Set(seen).size, loop};
    t.nextIsAbsolute = t.first.next ? /^https?:/.test(t.first.next) : null;
    S9[name] = t;
}
out.S9 = S9;

// ---------- S10: q and datetime
const S10 = {};
for (const [name, root, coll] of [["pygeoapi", `${P}/open/pygeoapi`, "seed"], ["pycsw", `${P}/open/pycsw`, "metadata:main"]]) {
    const items = `${root}/collections/${coll}/items`;
    const t = {};
    const q = async (label, qs) => { const r = await call(`${name}-q-${label}`, `${items}?${qs}`); return {status: r.status, matched: matched(r), n: ids(r).length, first: ids(r)[0]}; };
    t.none = await q("none", "limit=50");
    t.water = await q("water", "q=water&limit=50");
    t.forest = await q("forest", "q=forest&limit=50");
    t.waterOrForest = await q("or", "q=water,forest&limit=50");
    t.waterAndForest = await q("and", "q=" + encodeURIComponent("water forest") + "&limit=50");
    t.phrase = await q("phrase", "q=" + encodeURIComponent('"water and urban"') + "&limit=50");
    t.case = await q("case", "q=WATER&limit=50");
    t.partial = await q("partial", "q=wat&limit=50");
    t.nonsense = await q("nonsense", "q=zzzqqqxxx&limit=50");
    t.inTitle = await q("title-word", "q=survey&limit=50");
    const dt = async (label, v) => { const r = await call(`${name}-dt-${label}`, `${items}?datetime=${encodeURIComponent(v)}&limit=50`); return {status: r.status, matched: matched(r), n: ids(r).length, msg: r.json?.description ?? r.json?.detail ?? undefined}; };
    t.dtAll = await dt("all", "1900-01-01/2100-01-01");
    t.dt2000 = await dt("2000", "2000-01-01/2000-12-31");
    t.dt2010 = await dt("2010", "2010-01-01/2012-12-31");
    t.dtOpenEnd = await dt("open-end", "2005-01-01/..");
    t.dtOpenStart = await dt("open-start", "../2002-01-01");
    t.dtInstant = await dt("instant", "2000-06-15T00:00:00Z");
    t.dtBad = await dt("bad", "yesterday");
    t.dtFuture = await dt("future", "2090-01-01/2099-01-01");
    S10[name] = t;
}
out.S10 = S10;
console.log(JSON.stringify(out, null, 1));
