// Spike 5: depth probes. q semantics, which member `datetime` matches, POST and spatial CQL2, language,
// bbox-crs, caching/validators, single-record fetch. Derived from the standard (Part 1 Table 12, Features Part 3, CQL2).
// Usage: node s5-depth.mjs [server ...]
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RECORDINGS, SERVERS, req } from "./lib.mjs";

const wanted = process.argv.slice(2);
const out = {};
const A = "application/geo+json, application/json;q=0.9";
const feats = (j) => j?.features ?? [];
const q = (u, p) => u + (u.includes("?") ? "&" : "?") + p;
const n = (r) => (r.json ? (r.json.numberMatched ?? feats(r.json).length) : `${r.status}`);
const ids = (r) => feats(r.json).map((f) => f.id);
const overlap = (a, b) => a.filter((x) => b.includes(x)).length;
const enc = encodeURIComponent;

for (const name of Object.keys(SERVERS)) {
  if (wanted.length && !wanted.includes(name)) continue;
  let first, items;
  try {
    first = JSON.parse(await readFile(join(RECORDINGS, name, "r-page-0.json"), "utf8"));
    items = first.url.replace(/[?&]limit=\d+.*$/, "").replace(/\?$/, "");
  } catch { out[name] = { skipped: "no r-page-0 recording" }; continue; }
  const smp = await req(name, "d-sample", `${items}${items.includes("?") ? "&" : "?"}limit=50`, { accept: A });
  const sample = feats(smp.json);
  if (!sample.length) { out[name] = { skipped: "no sample" }; continue; }
  const r = (out[name] = { items });
  const go = (tag, params, o = {}) => req(name, `d-${tag}`, params ? q(items, params) : items, { accept: A, ...o });

  // ---------- q semantics
  const title = (f) => String(f.properties?.title ?? "");
  const words = (t) => t.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
  const withTwo = sample.find((f) => words(title(f)).length >= 2);
  const other = sample.find((f) => f !== withTwo && words(title(f)).length >= 1);
  r.q = {};
  if (withTwo && other) {
    const [w1, w2] = words(title(withTwo)), w3 = words(title(other))[0];
    r.q.words = { w1, w2, w3 };
    const t = async (tag, v) => { const x = await go(`q-${tag}`, `q=${v}&limit=100`); return (r.q[tag] = { n: n(x), status: x.status, hasSource: ids(x).includes(withTwo.id) }); };
    await t("w1", enc(w1));
    await t("w1w2_ordered", enc(`${w1} ${w2}`));
    await t("w2w1_reversed", enc(`${w2} ${w1}`));
    await t("w1_or_w3", enc(`${w1},${w3}`));
    await t("w3", enc(w3));
    await t("phraseQuoted", enc(`"${w1} ${w2}"`));
    await t("plusAsSpace", `${w1}+${w2}`);
    await t("repeatedParam", `${enc(w1)}&q=${enc(w3)}`);
    // field coverage: a word that is in the description and not in title or keywords
    const dword = sample.flatMap((f) => { const d = String(f.properties?.description ?? "").toLowerCase().match(/\p{L}{7,}/gu) ?? []; const hay = (title(f) + " " + (f.properties?.keywords ?? []).join(" ")).toLowerCase(); return d.filter((w) => !hay.includes(w)).slice(0, 1).map((w) => [w, f.id]); })[0];
    if (dword) { const x = await go("q-desc", `q=${enc(dword[0])}&limit=100`); r.q.descriptionOnly = { word: dword[0], n: n(x), foundSource: ids(x).includes(dword[1]) }; }
    const kw = sample.flatMap((f) => (Array.isArray(f.properties?.keywords) ? f.properties.keywords.filter((k) => typeof k === "string" && k.length > 6 && !(title(f) + String(f.properties?.description ?? "")).toLowerCase().includes(k.toLowerCase())).slice(0, 1).map((k) => [k, f.id]) : []))[0];
    if (kw) { const x = await go("q-kw", `q=${enc(kw[0])}&limit=100`); r.q.keywordOnly = { word: kw[0], n: n(x), foundSource: ids(x).includes(kw[1]) }; }
    const acc = words(title(withTwo)).find((w) => /[^\x00-\x7f]/.test(w));
    if (acc) { const plain = acc.normalize("NFD").replace(/\p{M}/gu, ""); const a = await go("q-acc1", `q=${enc(acc)}&limit=100`); const b = await go("q-acc2", `q=${enc(plain)}&limit=100`); r.q.accent = { accented: [acc, n(a)], plain: [plain, n(b)] }; }
  }

  // ---------- datetime: which member does it match? (time, created, updated)
  r.datetime = {};
  const day = (v) => (typeof v === "string" ? v.slice(0, 10) : undefined);
  const byUpdated = sample.find((f) => /^\d{4}-\d{2}-\d{2}/.test(f.properties?.updated ?? ""));
  const byCreated = sample.find((f) => /^\d{4}-\d{2}-\d{2}/.test(f.properties?.created ?? ""));
  const byTime = sample.find((f) => f.time?.interval && f.time.interval.some((x) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}/.test(x)));
  const tryDt = async (tag, rec, from, to) => {
    if (!rec) return;
    const x = await go(`dt-${tag}`, `datetime=${enc(`${from}/${to}`)}&limit=100`);
    r.datetime[tag] = { range: `${from}/${to}`, n: n(x), status: x.status, hasSource: ids(x).includes(rec.id) };
  };
  if (byUpdated) { const d = day(byUpdated.properties.updated); await tryDt("updatedDay", byUpdated, `${d}T00:00:00Z`, `${d}T23:59:59Z`); }
  if (byCreated) { const d = day(byCreated.properties.created); await tryDt("createdDay", byCreated, `${d}T00:00:00Z`, `${d}T23:59:59Z`); }
  if (byTime) {
    const [s0, e0] = byTime.time.interval;
    const s = day(s0) ?? "2000-01-01"; const mid = new Date(Date.parse(s) + 86400000).toISOString().slice(0, 10);
    await tryDt("insideTimeInterval", byTime, `${mid}T00:00:00Z`, `${mid}T00:00:01Z`);
    await tryDt("beforeTimeInterval", byTime, "1000-01-01T00:00:00Z", `${new Date(Date.parse(s) - 86400000 * 365).toISOString().slice(0, 10)}T00:00:00Z`);
  }
  const noTime = await go("dt-notime", `datetime=${enc("1000-01-01T00:00:00Z/3000-01-01T00:00:00Z")}&limit=1`);
  const allN = n(await go("all-n", "limit=1"));
  r.datetime.coversEverything = { n: n(noTime), total: allN };

  // ---------- CQL2: POST, spatial function, LIKE, CASEI, queryable name check
  r.cql2 = {};
  const t0 = title(sample[0]).replace(/'/g, "''");
  const w0 = words(title(sample.find((f) => words(title(f)).length) ?? sample[0]))[0] ?? "a";
  const txt = (tag, expr, lang = "cql2-text") => go(`cql-${tag}`, `filter=${enc(expr)}&filter-lang=${lang}&limit=100`).then((x) => (r.cql2[tag] = { n: n(x), status: x.status }));
  await txt("eq", `title='${t0}'`);
  await txt("like", `title LIKE '%${w0}%'`);
  await txt("casei", `CASEI(title) LIKE CASEI('%${w0.toUpperCase()}%')`);
  await txt("isnull", `description IS NULL`);
  await txt("sIntersectsBbox", `S_INTERSECTS(geometry,BBOX(-180,-90,180,90))`);
  await txt("sIntersectsPoly", `S_INTERSECTS(geometry,POLYGON((-10 40,10 40,10 60,-10 60,-10 40)))`);
  await txt("tAfter", `updated T_AFTER TIMESTAMP('2000-01-01T00:00:00Z')`);
  await txt("and", `title LIKE '%${w0}%' AND title IS NOT NULL`);
  // JSON encoding via GET, and via POST
  const jsonFilter = { op: "like", args: [{ property: "title" }, `%${w0}%`] };
  r.cql2.jsonGet = await go("cql-jsonget", `filter=${enc(JSON.stringify(jsonFilter))}&filter-lang=cql2-json&limit=100`).then((x) => ({ n: n(x), status: x.status }));
  for (const ct of ["application/query-cql-json", "application/json", "application/cql2+json"]) {
    const x = await req(name, `d-cql-post-${ct.split("/")[1]}`, q(items, "limit=100"), { method: "POST", accept: A, headers: { "content-type": ct }, body: JSON.stringify(jsonFilter) });
    r.cql2[`post:${ct}`] = { status: x.status, n: x.json ? n(x) : undefined, ct: (x.headers?.["content-type"] ?? "").split(";")[0] };
  }

  // ---------- language
  r.language = {};
  const base = await go("lang-base", "limit=3");
  const frH = await go("lang-fr-header", "limit=3", { headers: { "accept-language": "fr" } });
  const frQ = await go("lang-fr-q", "limit=3&language=fr");
  const t = (x) => feats(x.json).map((f) => title(f).slice(0, 18)).join("|");
  r.language = { baseEqFrHeader: t(base) === t(frH), baseEqFrParam: t(base) === t(frQ), frParamStatus: frQ.status, contentLanguage: base.headers?.["content-language"] };

  // ---------- bbox-crs
  const crs84 = "http://www.opengis.net/def/crs/OGC/1.3/CRS84";
  const bc = await go("bboxcrs", `bbox=-180,-90,180,90&bbox-crs=${enc(crs84)}&limit=1`);
  const bc2 = await go("bboxcrs-bad", `bbox=0,0,1,1&bbox-crs=${enc("http://example.org/crs/none")}&limit=1`);
  r.bboxCrs = { crs84: { status: bc.status, n: n(bc) }, unknownCrs: { status: bc2.status, n: n(bc2) } };

  // ---------- caching / validators / HEAD / conditional GET on items and on a single record
  const rec0 = sample[0];
  const one = `${items.replace(/\?.*/, "")}/${enc(rec0.id)}`;
  r.http = {};
  for (const [tag, u] of [["items", q(items, "limit=1")], ["record", one]]) {
    const g = await req(name, `d-http-${tag}`, u, { accept: A });
    const h = await req(name, `d-http-${tag}-head`, u, { accept: A, method: "HEAD" });
    const et = g.headers?.etag, lm = g.headers?.["last-modified"];
    let cond;
    if (et) { const c = await req(name, `d-http-${tag}-cond`, u, { accept: A, headers: { "if-none-match": et } }); cond = c.status; }
    else if (lm) { const c = await req(name, `d-http-${tag}-cond`, u, { accept: A, headers: { "if-modified-since": lm } }); cond = c.status; }
    r.http[tag] = { status: g.status, cache: g.headers?.["cache-control"], etag: !!et, lastModified: !!lm, head: h.status, conditional: cond, ms: g.ms, bytes: g.bytes };
  }

  // ---------- single record: ids with special characters, Accept variants
  r.record = {};
  for (const [tag, accept] of [["geojson", "application/geo+json"], ["json", "application/json"], ["html", "text/html"]]) {
    const x = await req(name, `d-rec-${tag}`, one, { accept });
    r.record[tag] = { status: x.status, ct: (x.headers?.["content-type"] ?? "").split(";")[0] };
  }
  r.record.idHasSpecialChars = /[:/ #?]/.test(String(rec0.id));
  const x404 = await req(name, "d-rec-404", `${items.replace(/\?.*/, "")}/zz-not-an-id`, { accept: A });
  r.record.missing = { status: x404.status, ct: (x404.headers?.["content-type"] ?? "").split(";")[0], body: (x404.body ?? "").slice(0, 100).replace(/\s+/g, " ") };
  console.error(`done ${name}`);
}
await writeFile(join(RECORDINGS, "_s5-summary.json"), JSON.stringify(out, null, 1));
console.log("ok");
