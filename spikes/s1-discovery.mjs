// Spike 1: discovery. For each server: landing page, conformance, collections, the record catalogs,
// one page of items, one single record, queryables, sortables, facets.
// Derived from the standard's resource model (Part 1 Table 1/5), not from any client's probe list.
// Usage: node s1-discovery.mjs [server ...]
import { SERVERS, req, link, rels, pick } from "./lib.mjs";

const wanted = process.argv.slice(2);
const summary = {};

const abs = (base, href) => { try { return new URL(href, base).href; } catch { return undefined; } };

for (const [name, base] of Object.entries(SERVERS)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const s = (summary[name] = { base });

  // 1. Landing page, content negotiation with Accept only (the standard's mechanism)
  const landing = await req(name, "landing-accept", base, { accept: "application/json" });
  s.landing = { status: landing.status, ms: landing.ms, ct: landing.headers?.["content-type"], isJson: !!landing.json, cors: landing.headers?.["access-control-allow-origin"], err: landing.error };
  let L = landing;
  if (!landing.json) { // retry with f=json, record that we had to
    const sep = base.includes("?") ? "&" : "?";
    L = await req(name, "landing-f", `${base}${sep}f=json`, { accept: "*/*" });
    s.landing.neededF = true;
    s.landing.fStatus = L.status; s.landing.fIsJson = !!L.json;
  }
  if (!L.json) { s.fatal = "no JSON landing page"; continue; }
  s.landing.rels = rels(L.json);
  s.landing.title = L.json.title;
  s.landing.ogcCatalogLink = link(L.json, "http://www.opengis.net/def/rel/ogc/1.0/ogc-catalog").map((l) => l.href);

  // 2. Conformance via link, else /conformance
  const cl = [...link(L.json, "conformance"), ...link(L.json, "http://www.opengis.net/def/rel/ogc/1.0/conformance")];
  const confUrl = cl[0] ? abs(base, cl[0].href) : `${base.replace(/\/$/, "")}/conformance`;
  s.conformanceViaLink = !!cl[0];
  const C = await req(name, "conformance", confUrl);
  s.conformance = { status: C.status, ms: C.ms, count: C.json?.conformsTo?.length };
  const classes = C.json?.conformsTo ?? [];
  s.records1 = classes.filter((c) => /ogcapi-records-1/.test(c)).map((c) => c.split("/").slice(-2).join("/"));
  s.otherFamilies = [...new Set(classes.map((c) => c.replace(/^https?:\/\/www\.opengis\.net\/spec\//, "").split("/")[0]))];

  // 3. Collections via data link, else /collections
  const dl = [pick(L.json, ["data", "http://www.opengis.net/def/rel/ogc/1.0/data"])].filter(Boolean);
  s.dataLinkTypes = [...link(L.json, "data"), ...link(L.json, "http://www.opengis.net/def/rel/ogc/1.0/data")].map((l) => l.type);
  const colUrl = dl[0] ? abs(base, dl[0].href) : `${base.replace(/\/$/, "")}/collections`;
  s.collectionsViaLink = !!dl[0];
  let K = await req(name, "collections", colUrl);
  s.collections = { status: K.status, ms: K.ms, ct: K.headers?.["content-type"], isJson: !!K.json };
  if (!K.json) {
    K = await req(name, "collections-f", `${colUrl}${colUrl.includes("?") ? "&" : "?"}f=json`, { accept: "*/*" });
    s.collections.neededF = true; s.collections.fIsJson = !!K.json;
  }
  const cols = K.json?.collections ?? [];
  s.collections.count = cols.length;
  s.collections.itemTypes = Object.fromEntries(cols.reduce((m, c) => m.set(String(c.itemType), (m.get(String(c.itemType)) ?? 0) + 1), new Map()));
  s.collections.next = link(K.json, "next").length > 0;

  // 4. The record catalogs: itemType "record" (string or array), else a collection with items link and type catalog
  const isRecord = (c) => c.itemType === "record" || (Array.isArray(c.itemType) && c.itemType.includes("record"));
  let cats = cols.filter(isRecord);
  s.recordCatalogs = cats.map((c) => c.id);
  if (!cats.length && L.json) { // single-catalog servers where the landing page is the catalog
    s.noItemTypeRecord = true;
  }
  const cat = cats[0] ?? cols[0];
  if (!cat) { continue; }
  s.catalogUsed = cat.id;
  s.catalogShape = { type: cat.type, itemType: cat.itemType, keys: Object.keys(cat).slice(0, 30) };

  // 5. Catalog document itself
  const selfRel = link(cat, "self")[0];
  const catUrl = selfRel ? abs(colUrl, selfRel.href) : `${colUrl.split("?")[0].replace(/\/$/, "")}/${encodeURIComponent(cat.id)}`;
  const CD = await req(name, "catalog", catUrl);
  const cdoc = CD.json ?? cat;
  s.catalogDoc = { status: CD.status, rels: rels(cdoc), sameAsListed: CD.json ? undefined : "not fetched" };

  // 6. Items
  const itemsLinks = [pick(cdoc, "items") ?? pick(cat, "items")].filter(Boolean);
  s.itemsLinkTypes = [...link(cdoc, "items"), ...link(cat, "items")].map((l) => l.type);
  const itemsUrl = itemsLinks[0] ? abs(catUrl, itemsLinks[0].href) : `${catUrl.split("?")[0].replace(/\/$/, "")}/items`;
  s.itemsViaLink = !!itemsLinks[0];
  const sepI = (u) => (u.includes("?") ? "&" : "?");
  let I = await req(name, "items-geojson", `${itemsUrl}${sepI(itemsUrl)}limit=3`, { accept: "application/geo+json" });
  s.items = { status: I.status, ms: I.ms, ct: I.headers?.["content-type"], isJson: !!I.json };
  if (!I.json) {
    I = await req(name, "items-json", `${itemsUrl}${sepI(itemsUrl)}limit=3`, { accept: "application/json" });
    s.items.fallbackAcceptJson = { status: I.status, ct: I.headers?.["content-type"], isJson: !!I.json };
  }
  const doc = I.json;
  if (doc) {
    s.items.keys = Object.keys(doc);
    s.items.type = doc.type;
    s.items.numberMatched = doc.numberMatched;
    s.items.numberReturned = doc.numberReturned;
    s.items.timeStamp = doc.timeStamp;
    const arr = doc.features ?? doc.records ?? doc.items;
    s.items.arrayName = doc.features ? "features" : doc.records ? "records" : doc.items ? "items" : undefined;
    s.items.count = arr?.length;
    s.items.rels = rels(doc);
    s.items.next = link(doc, "next").map((l) => ({ href: l.href, type: l.type }));
    const rec = arr?.[0];
    if (rec) {
      s.record = {
        keys: Object.keys(rec),
        type: rec.type, idType: typeof rec.id, hasGeometry: rec.geometry != null, geometryType: rec.geometry?.type,
        time: rec.time, propKeys: Object.keys(rec.properties ?? {}).slice(0, 40),
        linkRels: rels(rec), conformsTo: rec.conformsTo,
      };
      // 7. single record: via self link, else items/{id}
      const sl = link(rec, "self")[0];
      const one = sl ? abs(itemsUrl, sl.href) : `${itemsUrl.replace(/\?.*/, "").replace(/\/$/, "")}/${encodeURIComponent(rec.id)}`;
      const R = await req(name, "record", one, { accept: "application/geo+json" });
      s.singleRecord = { status: R.status, ct: R.headers?.["content-type"], viaSelf: !!sl, isJson: !!R.json, sameId: R.json?.id === rec.id };
      if (R.json && !s.singleRecord.sameId) s.singleRecord.gotId = R.json?.id;
    }
  }

  // 8. queryables / sortables / facets: by link rel first, then by conventional path
  const relOf = (rel) => [...link(cdoc, rel), ...link(cat, rel)];
  for (const [what, relUri, conv] of [
    ["queryables", "http://www.opengis.net/def/rel/ogc/1.0/queryables", "queryables"],
    ["sortables", "http://www.opengis.net/def/rel/ogc/1.0/sortables", "sortables"],
    ["facets", "http://www.opengis.net/def/rel/ogc/1.0/facets", "facets"],
  ]) {
    const byLink = [pick({ links: [...relOf(relUri), ...relOf(what)] }, [relUri, what])].filter(Boolean);
    const url = byLink[0] ? abs(catUrl, byLink[0].href) : `${catUrl.split("?")[0].replace(/\/$/, "")}/${conv}`;
    const Q = await req(name, what, url, { accept: "application/schema+json, application/json;q=0.9" });
    const p = Q.json?.properties;
    s[what] = {
      viaLink: !!byLink[0], status: Q.status, ct: Q.headers?.["content-type"],
      schema: Q.json?.$schema, id: Q.json?.$id ? "present" : undefined,
      props: p ? Object.keys(p).length : undefined, additionalProperties: Q.json?.additionalProperties,
      sample: p ? Object.entries(p).slice(0, 8).map(([k, v]) => `${k}:${v?.type ?? v?.format ?? v?.$ref ?? "?"}`) : undefined,
      topKeys: Q.json && !p ? Object.keys(Q.json).slice(0, 8) : undefined,
    };
  }
}

console.log(JSON.stringify(summary, null, 1));
