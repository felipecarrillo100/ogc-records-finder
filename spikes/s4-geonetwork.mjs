// Spike 4 (focused): why does GeoNetwork 5 return 0 for a bbox around one of its own records? And sortables use.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { RECORDINGS, req } from "./lib.mjs";
const rec = JSON.parse(await readFile(join(RECORDINGS, "geonetwork5", "items-geojson.json"), "utf8"));
const items0 = rec.url.replace(/[?&]limit=3.*$/, ""); const sepq = items0.includes("?") ? "&" : "?";
const A = "application/geo+json";
const f = (j) => j?.features ?? [];
const first = await req("geonetwork5", "g-first", `${items0}${sepq}limit=5`, { accept: A });
const g = f(first.json).find((x) => x.geometry);
console.log("record geometry:", JSON.stringify(g?.geometry).slice(0, 200), "total:", first.json?.numberMatched);
const bb = (arr) => arr.join(",");
const tests = {
  world: "-180,-90,180,90", europe: "-30,30,50,75", belgium: "2.5,49.4,6.5,51.6",
  tight: (() => { const xs=[], ys=[]; const w=(c)=>typeof c[0]==="number"?(xs.push(c[0]),ys.push(c[1])):c.forEach(w); w(g.geometry.coordinates); return `${Math.min(...xs)},${Math.min(...ys)},${Math.max(...xs)},${Math.max(...ys)}`; })(),
};
for (const [k, v] of Object.entries(tests)) {
  for (const sep of ["bbox"]) {
    const r = await req("geonetwork5", `g-bbox-${k}`, `${items0}${sepq}${sep}=${v}&limit=5`, { accept: A });
    console.log(k, v, "→", r.status, r.json?.numberMatched, r.json?.numberReturned);
  }
}
const r6 = await req("geonetwork5", "g-bbox-crs", `${items0}${sepq}bbox=${tests.europe}&bbox-crs=http://www.opengis.net/def/crs/OGC/1.3/CRS84&limit=5`, { accept: A });
console.log("bbox+crs84", r6.status, r6.json?.numberMatched);
const r7 = await req("geonetwork5", "g-bbox-lonlat-swapped", `${items0}${sepq}bbox=30,-30,75,50&limit=5`, { accept: A });
console.log("swapped europe", r7.status, r7.json?.numberMatched);
// own sortables
for (const v of ["resourceTitleObject", "-resourceTitleObject", "relevance", "-popularity", "id"]) {
  const r = await req("geonetwork5", `g-sort-${v}`, `${items0}${sepq}sortby=${encodeURIComponent(v)}&limit=5`, { accept: A });
  const t = f(r.json).map((x) => (x.properties?.title ?? "").slice(0, 20));
  console.log("sortby", v, r.status, t.join(" | "));
}
