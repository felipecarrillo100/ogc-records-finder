// Spike 2: query parameters of the standard, per server.
// Each probe is built from the server's own first page and must CHANGE the result if honoured,
// so "worked" can be told from "ignored". Parameters come from Part 1 Table 12, Sorting, Filtering and Features.
// Usage: node s2-parameters.mjs [server ...]
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RECORDINGS, SERVERS, req } from "./lib.mjs";

const wanted = process.argv.slice(2);
const out = {};

const bounds = (g) => {
  const pts = [];
  const walk = (c) => (typeof c[0] === "number" ? pts.push(c) : c.forEach(walk));
  if (g?.coordinates) walk(g.coordinates);
  if (g?.geometries) g.geometries.forEach((x) => walk(x.coordinates ?? []));
  if (!pts.length) return undefined;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const hit = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
const feats = (j) => j?.features ?? j?.records ?? j?.items ?? [];
const sum = (r) => ({
  status: r.status, ms: r.ms,
  matched: r.json?.numberMatched, returned: r.json?.numberReturned ?? (r.json ? feats(r.json).length : undefined),
  ct: (r.headers?.["content-type"] ?? "").split(";")[0],
  err: r.status >= 400 || r.status === 0 ? (r.error ?? errShape(r)) : undefined,
});
const errShape = (r) => {
  const j = r.json;
  if (j) return `json:${Object.keys(j).slice(0, 4).join(",")}`;
  return (r.headers?.["content-type"] ?? "").includes("html") ? "html" : `text:${(r.body ?? "").slice(0, 40).replace(/\s+/g, " ")}`;
};
const q = (url, params) => url + (url.includes("?") ? "&" : "?") + params;
const total = (r) => r.json?.numberMatched ?? r.json?.numberReturned ?? feats(r.json).length;

for (const name of Object.keys(SERVERS)) {
  if (wanted.length && !wanted.includes(name)) continue;
  let rec;
  for (const f of ["items-geojson", "items-json"]) {
    try { rec = JSON.parse(await readFile(join(RECORDINGS, name, `${f}.json`), "utf8")); if (rec.status === 200) break; } catch {}
  }
  if (!rec || rec.status !== 200) { out[name] = { skipped: "no items recording" }; continue; }
  const items = rec.url.replace(/[?&]limit=3.*$/, "").replace(/\?$/, "");
  const r = (out[name] = { items });
  const A = "application/geo+json, application/json;q=0.9";
  const go = (tag, params, o = {}) => req(name, `p-${tag}`, params === "" ? items : q(items, params), { accept: A, ...o });

  // Baseline page of 20: the sample all later probes are derived from
  const base = await go("base", "limit=20");
  if (!base.json) { r.skipped = `baseline not JSON (${sum(base).ct})`; continue; }
  const sample = feats(base.json);
  r.baseline = sum(base);
  r.sample = sample.length;
  const allTotal = total(base);

  // ---- limit
  r.limit = {};
  for (const v of ["1", "5", "50", "100", "1000", "10000", "0", "-1", "abc"]) r.limit[v] = sum(await go(`limit-${v}`, `limit=${v}`));

  // ---- bbox: a box around a record, an excluding box, the whole world, invalid
  const withGeom = sample.find((f) => bounds(f.geometry));
  r.bbox = {};
  if (withGeom) {
    const b = bounds(withGeom.geometry);
    const around = [b[0] - 0.01, b[1] - 0.01, b[2] + 0.01, b[3] + 0.01];
    const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const far = [c[0] > 0 ? -170 : 170, c[1] > 0 ? -80 : 80, c[0] > 0 ? -169 : 171, c[1] > 0 ? -79 : 81];
    const run = async (tag, box, check) => {
      const x = await go(`bbox-${tag}`, `bbox=${box.join(",")}&limit=50`);
      const s = sum(x);
      if (x.json) {
        const gs = feats(x.json).map((f) => bounds(f.geometry)).filter(Boolean);
        s.outside = check ? gs.filter((g) => !hit(g, box)).length : undefined;
        s.containsProbe = feats(x.json).some((f) => f.id === withGeom.id);
      }
      return s;
    };
    r.bbox.around = await run("around", around, true);
    r.bbox.excluding = await run("far", far, true);
    r.bbox.world = await run("world", [-180, -90, 180, 90], false);
  } else r.bbox.note = "no sample record has geometry";
  r.bbox.invalid3 = sum(await go("bbox-invalid", "bbox=1,2,3"));
  r.bbox.invalidText = sum(await go("bbox-text", "bbox=a,b,c,d"));

  // ---- datetime
  r.datetime = {};
  const dt = async (tag, v) => (r.datetime[tag] = sum(await go(`dt-${tag}`, `datetime=${encodeURIComponent(v)}&limit=20`)));
  await dt("wide", "1900-01-01T00:00:00Z/2100-01-01T00:00:00Z");
  await dt("future", "2200-01-01T00:00:00Z/2200-12-31T00:00:00Z");
  await dt("past", "1000-01-01T00:00:00Z/1000-12-31T00:00:00Z");
  await dt("instant", "2020-06-01T00:00:00Z");
  await dt("openEnd", "2020-01-01T00:00:00Z/..");
  await dt("dateOnly", "2020-01-01/2020-12-31");
  await dt("invalid", "not-a-date");

  // ---- q: a word taken from a record, a nonsense word, OR, ordered AND
  const text = (f) => `${f.properties?.title ?? ""} ${f.properties?.description ?? ""}`;
  const words = sample.flatMap((f) => text(f).toLowerCase().match(/[a-z]{6,}/g) ?? []);
  const word = words.sort((a, b) => b.length - a.length)[0];
  r.q = { word };
  if (word) {
    const run = async (tag, v) => {
      const x = await go(`q-${tag}`, `q=${encodeURIComponent(v)}&limit=20`);
      const s = sum(x);
      if (x.json) {
        const fs = feats(x.json);
        s.containing = fs.filter((f) => JSON.stringify(f).toLowerCase().includes(String(v).split(/[ ,]/)[0].toLowerCase())).length;
      }
      return (r.q[tag] = s);
    };
    await run("word", word);
    await run("nonsense", "zzqxjvwk");
    await run("wordOrNonsense", `${word},zzqxjvwk`);
    await run("upper", word.toUpperCase());
    await run("empty", "");
  }

  // ---- type, ids, property equality
  r.type = {}; r.ids = {}; r.prop = {};
  const typeVal = sample.map((f) => f.properties?.type).find((t) => typeof t === "string");
  r.type.value = typeVal;
  if (typeVal) {
    r.type.match = sum(await go("type", `type=${encodeURIComponent(typeVal)}&limit=20`));
    r.type.nonsense = sum(await go("type-x", "type=zzqxjvwk&limit=20"));
  }
  const id1 = sample[0]?.id, id2 = sample[1]?.id;
  if (id1 !== undefined) {
    r.ids.one = sum(await go("ids-1", `ids=${encodeURIComponent(id1)}`));
    if (id2 !== undefined) r.ids.two = sum(await go("ids-2", `ids=${encodeURIComponent(id1)},${encodeURIComponent(id2)}`));
    r.ids.unknown = sum(await go("ids-x", "ids=zz-not-an-id"));
    r.ids.singleFetch = sum(await req(name, "p-single", `${items.replace(/\?.*/, "")}/${encodeURIComponent(id1)}`, { accept: A }));
    r.ids.singleMissing = sum(await req(name, "p-single-x", `${items.replace(/\?.*/, "")}/zz-not-an-id`, { accept: A }));
  }
  const title = sample.map((f) => f.properties?.title).find((t) => typeof t === "string" && t.length > 3 && !/[&#"']/.test(t));
  if (title) r.prop.title = sum(await go("prop-title", `title=${encodeURIComponent(title)}&limit=20`));

  // ---- sortby: ascending, descending, plus encodings, invalid property; ordering verified on the returned titles
  r.sortby = {};
  const ord = (x) => {
    const raw = feats(x.json).map((f) => String(f.properties?.title ?? ""));
    if (raw.length < 3) return "n/a";
    const test = (t, cmp) => t.every((v, i) => i === 0 || cmp(t[i - 1], v));
    const lo = raw.map((v) => v.toLowerCase());
    const le = (a, b) => a <= b, ge = (a, b) => a >= b;
    if (test(raw, le)) return "asc(bytes)"; if (test(raw, ge)) return "desc(bytes)";
    if (test(lo, le)) return "asc(case-insens.)"; if (test(lo, ge)) return "desc(case-insens.)";
    return "unsorted";
  };
  for (const [tag, v] of [["title", "title"], ["minusTitle", "-title"], ["plusEnc", "%2Btitle"], ["plusRaw", "+title"], ["bad", "zzqxnope"]]) {
    const x = await go(`sort-${tag}`, `sortby=${v}&limit=20`);
    r.sortby[tag] = { ...sum(x), order: x.json ? ord(x) : undefined };
  }

  // ---- filter (Features Part 3 / CQL2)
  r.filter = {};
  if (title) {
    const lit = title.replace(/'/g, "''");
    const f1 = await go("filter-text", `filter=${encodeURIComponent(`title='${lit}'`)}&filter-lang=cql2-text&limit=20`);
    r.filter.textEq = sum(f1);
    r.filter.textEqNoLang = sum(await go("filter-nolang", `filter=${encodeURIComponent(`title='${lit}'`)}&limit=20`));
    r.filter.json = sum(await go("filter-json", `filter=${encodeURIComponent(JSON.stringify({ op: "=", args: [{ property: "title" }, title] }))}&filter-lang=cql2-json&limit=20`));
  }
  r.filter.invalid = sum(await go("filter-bad", `filter=${encodeURIComponent("((( nonsense")}&filter-lang=cql2-text&limit=20`));
  r.filter.badLang = sum(await go("filter-badlang", `filter=${encodeURIComponent("title='x'")}&filter-lang=nope&limit=20`));
  r.filter.unknownProp = sum(await go("filter-unkprop", `filter=${encodeURIComponent("zzqxnope='x'")}&filter-lang=cql2-text&limit=20`));

  // ---- unknown parameter
  r.unknownParam = sum(await go("unknown", "zzqxunknown=1&limit=5"));

  // ---- Accept / f negotiation on the items URL
  r.accept = {};
  for (const [tag, accept, f] of [["geojson", "application/geo+json", ""], ["json", "application/json", ""], ["any", "*/*", ""], ["none", "", ""], ["fjson", "*/*", "f=json"], ["fgeojson", "*/*", "f=geojson"], ["html", "text/html", ""]]) {
    const x = await req(name, `p-acc-${tag}`, q(items, `limit=1${f ? `&${f}` : ""}`), { accept: accept || "*/*", headers: accept ? {} : {} });
    r.accept[tag] = { status: x.status, ct: (x.headers?.["content-type"] ?? "").split(";")[0] };
  }

  // ---- paging: follow next three times, check overlap, absolute/relative, behaviour at the end
  const pg = { hops: [] };
  let url = q(items, "limit=7"), seen = new Set(), dup = 0;
  for (let i = 0; i < 4 && url; i++) {
    const x = await req(name, `p-page-${i}`, url, { accept: A });
    if (!x.json) { pg.hops.push({ status: x.status }); break; }
    const ids = feats(x.json).map((f) => f.id);
    ids.forEach((id) => (seen.has(id) ? dup++ : seen.add(id)));
    const nx = (x.json.links ?? []).filter((l) => l.rel === "next");
    pg.hops.push({ returned: ids.length, matched: x.json.numberMatched, nextTypes: nx.map((l) => l.type), nextRelative: nx[0] ? !/^https?:/.test(nx[0].href) : undefined, nextMethod: nx[0]?.method, nextBody: nx[0]?.body ? "yes" : undefined, hasPrev: (x.json.links ?? []).some((l) => ["prev", "previous"].includes(l.rel)) });
    url = nx[0] ? new URL(nx[0].href, x.finalUrl ?? url).href : undefined;
  }
  pg.duplicates = dup;
  r.paging = pg;
  // Last page: ask for a page beyond the end
  if (allTotal && allTotal < 100000) {
    const far = await go("beyond", `limit=10&offset=${allTotal + 50}`);
    r.paging.beyondEnd = { ...sum(far), hasNext: (far.json?.links ?? []).some((l) => l.rel === "next") };
  }
  // ---- CORS: simple request from another origin
  const cors = await req(name, "p-cors", q(items, "limit=1"), { accept: A, headers: { origin: "https://example.org" } });
  r.cors = { acao: cors.headers?.["access-control-allow-origin"], expose: cors.headers?.["access-control-expose-headers"], vary: cors.headers?.vary };
  const pre = await req(name, "p-preflight", q(items, "limit=1"), { method: "OPTIONS", headers: { origin: "https://example.org", "access-control-request-method": "GET", "access-control-request-headers": "authorization,accept" } });
  r.preflight = { status: pre.status, acao: pre.headers?.["access-control-allow-origin"], allowHeaders: pre.headers?.["access-control-allow-headers"] };

  console.error(`done ${name}`);
}
await writeFile(join(RECORDINGS, "_s2-summary.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
