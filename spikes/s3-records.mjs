// Spike 3: record shapes. Pages through up to ~200 records per server (following `next` only) and
// measures the shapes of the members the standard defines: id, time, geometry, properties.*, links.
// Usage: node s3-records.mjs [server ...]
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RECORDINGS, SERVERS, req } from "./lib.mjs";

const wanted = process.argv.slice(2);
const out = {};
const A = "application/geo+json, application/json;q=0.9";
const kind = (v) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
const bump = (m, k) => m.set(k, (m.get(k) ?? 0) + 1);
const obj = (m) => Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12));
const dateShape = (v) => {
  if (v === null || v === undefined) return String(v);
  if (typeof v === "number") return "epoch-number";
  if (typeof v !== "string") return kind(v);
  if (/^\d{4}$/.test(v)) return "YYYY";
  if (/^\d{4}-\d{2}$/.test(v)) return "YYYY-MM";
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return "YYYY-MM-DD";
  if (/^\d{4}-\d{2}-\d{2}Z$/.test(v)) return "date+Z";
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/.test(v)) return "date-time";
  if (/^\d{4}-\d{2}-\d{2}T[\d:.]+$/.test(v)) return "date-time-no-zone";
  if (v === "..") return "..";
  return "other";
};
const hrefKind = (h) => {
  if (typeof h !== "string" || !h) return "empty";
  if (/^\\\\/.test(h)) return "UNC";
  const m = h.match(/^([a-z][a-z0-9+.-]*):/i);
  if (!m) return "relative";
  const s = m[1].toLowerCase();
  if (s === "http" || s === "https") {
    try { const u = new URL(h); if (/\.local$|^localhost$|^10\.|^192\.168\./.test(u.hostname)) return `${s}-private-host`; } catch { return "http-invalid"; }
    return s;
  }
  return s;
};

for (const name of Object.keys(SERVERS)) {
  if (wanted.length && !wanted.includes(name)) continue;
  let rec;
  for (const f of ["items-geojson", "items-json"]) {
    try { rec = JSON.parse(await readFile(join(RECORDINGS, name, `${f}.json`), "utf8")); if (rec.status === 200) break; } catch {}
  }
  if (!rec || rec.status !== 200) { out[name] = { skipped: "no items recording" }; continue; }
  const items = rec.url.replace(/[?&]limit=3.*$/, "").replace(/\?$/, "");
  let url = `${items}${items.includes("?") ? "&" : "?"}limit=100`;
  const st = {
    n: 0, ids: new Map(), time: new Map(), timeKeys: new Map(), created: new Map(), updated: new Map(), geometry: new Map(),
    top: new Map(), props: new Map(), type: new Map(), lang: new Map(), formats: new Map(), themes: new Map(), contacts: new Map(),
    license: new Map(), keywords: new Map(), title: new Map(), description: new Map(),
    linkRel: new Map(), linkType: new Map(), linkScheme: new Map(), linkNoRel: 0, links: 0, recWithLinks: 0, recSelf: 0, recAnyAccess: 0,
    linkTypeLabel: new Map(), vendor: new Map(), conformsTo: new Map(),
  };
  for (let page = 0; page < 6 && st.n < 200 && url; page++) {
    const x = await req(name, `r-page-${page}`, url, { accept: A });
    if (!x.json) { st.stop = `page ${page}: status ${x.status}`; break; }
    const fs = x.json.features ?? [];
    for (const f of fs) {
      st.n++;
      bump(st.ids, kind(f.id));
      for (const k of Object.keys(f)) bump(st.top, k);
      bump(st.time, f.time === undefined ? "absent" : f.time === null ? "null" : "object");
      if (f.time && typeof f.time === "object") {
        for (const k of Object.keys(f.time)) bump(st.timeKeys, k);
        const iv = f.time.interval;
        if (iv) bump(st.time, `interval:${iv.map(dateShape).join("|")}`);
        if (f.time.date) bump(st.time, `date:${dateShape(f.time.date)}`);
        if (f.time.timestamp) bump(st.time, `timestamp:${dateShape(f.time.timestamp)}`);
      }
      bump(st.geometry, f.geometry ? f.geometry.type : "null");
      const p = f.properties ?? {};
      for (const k of Object.keys(p)) bump(st.props, k);
      bump(st.created, dateShape(p.created));
      bump(st.updated, dateShape(p.updated));
      bump(st.type, typeof p.type === "string" ? p.type.slice(0, 40) : kind(p.type));
      bump(st.lang, p.language === undefined ? "absent" : typeof p.language === "object" && p.language ? `object:${Object.keys(p.language).join(",")}` : kind(p.language));
      bump(st.formats, p.formats === undefined ? "absent" : Array.isArray(p.formats) ? `array<${[...new Set(p.formats.map((v) => kind(v)))].join(",")}>` : kind(p.formats));
      bump(st.themes, p.themes === undefined ? "absent" : Array.isArray(p.themes) ? `array<${[...new Set(p.themes.map((t) => (t && typeof t === "object" ? `{${Object.keys(t).join(",")}}` : kind(t))))].join(",")}>` : kind(p.themes));
      bump(st.contacts, p.contacts === undefined ? "absent" : Array.isArray(p.contacts) ? "array" : kind(p.contacts));
      bump(st.license, p.license === undefined ? "absent" : kind(p.license));
      bump(st.keywords, p.keywords === undefined ? "absent" : Array.isArray(p.keywords) ? `array<${[...new Set(p.keywords.map(kind))].join(",")}>` : kind(p.keywords));
      bump(st.title, typeof p.title === "string" ? "string" : kind(p.title));
      bump(st.description, typeof p.description === "string" ? "string" : kind(p.description));
      for (const k of Object.keys(p)) if (/^[a-zA-Z0-9]+[:_]/.test(k) || /^(s1|wmo|geoNetwork|resource|link|thumb)/i.test(k)) bump(st.vendor, k.slice(0, 30));
      for (const c of f.conformsTo ?? []) bump(st.conformsTo, c.replace(/^https?:\/\//, "").slice(0, 70));
      const ls = f.links ?? [];
      if (ls.length) st.recWithLinks++;
      if (ls.some((l) => l.rel === "self")) st.recSelf++;
      for (const l of ls) {
        st.links++;
        if (!l.rel) st.linkNoRel++;
        bump(st.linkRel, l.rel ?? "(none)");
        bump(st.linkType, l.type ? String(l.type).split(";")[0] : "(none)");
        bump(st.linkScheme, hrefKind(l.href));
        if (/^(OGC|WWW|ESRI|DB|FILE|GLG|UKST)[:A-Za-z]/.test(String(l.type ?? ""))) bump(st.linkTypeLabel, l.type);
      }
    }
    const nx = (x.json.links ?? []).find((l) => l.rel === "next");
    url = nx ? new URL(nx.href, x.finalUrl ?? url).href : undefined;
  }
  const r = (out[name] = {});
  for (const [k, v] of Object.entries(st)) r[k] = v instanceof Map ? obj(v) : v;
  console.error(`done ${name} n=${st.n}`);
}
await writeFile(join(RECORDINGS, "_s3-summary.json"), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1).slice(0, 200));
