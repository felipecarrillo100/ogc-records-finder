// Generates the seed records of the local test bed, deterministically, for both servers:
//   testbed/data/generated/pygeoapi/records.tinydb   (pygeoapi's TinyDBCatalogue provider)
//   testbed/data/generated/pycsw/<id>.xml            (Dublin Core csw:Record, loaded with pycsw-admin)
// The set is small on purpose and covers what the field showed: records with and without geometry, with and without
// time, ids with a colon or slash, Unicode, long text, and links of every kind a resolver has to tell apart.
// Run: node testbed/data/seed.mjs
import {mkdirSync, writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "generated");
const WORDS = ["water", "forest", "coast", "urban", "river", "soil", "climate", "ocean", "glacier", "traffic"];
const KINDS = ["dataset", "service", "series", "tile", "model"];

const LINKS = {
    wms: {href: "https://maps.example.org/geoserver/wms?service=WMS&request=GetCapabilities", type: "OGC:WMS", title: "Web map service"},
    wfs: {href: "https://maps.example.org/geoserver/wfs?service=WFS&request=GetCapabilities", type: "OGC:WFS", title: "Web feature service"},
    wcs: {href: "https://maps.example.org/wcs?service=WCS&version=1.1.2&request=DescribeCoverage&Identifiers=dem", type: "", title: "Coverage"},
    arcgis: {href: "https://services.example.org/arcgis/rest/services/Parks/FeatureServer", type: "", title: "ArcGIS service"},
    page: {href: "https://data.example.org/dataset/forest-inventory", type: "text/html", title: "Landing page", rel: "canonical"},
    pdf: {href: "https://data.example.org/docs/report.pdf", type: "application/pdf", title: "Report", rel: "describedby"},
    doi: {href: "https://doi.org/10.1234/example", type: "text/html", title: "DOI", rel: "cite-as"},
    geotiff: {href: "https://data.example.org/files/dem.tif", type: "image/tiff; application=geotiff", title: "Elevation", rel: "item"},
    unc: {href: "\\\\FILESERVER\\C$\\Public\\Roads.shp", type: "", title: "Shapefile on a share"},
    mqtt: {href: "mqtts://broker.example.org:8883/data/water", type: "application/json", title: "Live feed", rel: "items"},
    ogcapi: {href: "https://api.example.org/collections/lakes", type: "application/json", title: "OGC API", rel: "data"},
};

const records = [];
const pick = (i, arr) => arr[i % arr.length];
for (let i = 0; i < 36; i++) {
    const w = pick(i, WORDS), w2 = pick(i + 3, WORDS);
    const hasGeom = i % 6 !== 5;                  // one in six has no geometry
    const hasTime = i % 4 !== 3;                  // one in four has no time
    const lon = -10 + (i * 7) % 40, lat = 35 + (i * 5) % 25;
    const id = i % 9 === 2 ? `urn:uuid:rec-${String(i).padStart(3, "0")}` : i % 9 === 4 ? `test/rec-${String(i).padStart(3, "0")}` : `rec-${String(i).padStart(3, "0")}`;
    const linkKeys = [["page"], ["wms", "wfs"], ["geotiff", "doi"], ["arcgis"], ["wcs", "pdf"], ["ogcapi"], ["unc"], ["mqtt", "page"], []][i % 9];
    records.push({
        id,
        title: i === 7 ? `Données côtières: ${w} et ${w2} (été)` : `${w[0].toUpperCase()}${w.slice(1)} and ${w2} survey ${2000 + i}`,
        description: `A ${pick(i, KINDS)} about ${w} and ${w2}. ` + (i === 11 ? "Long text. ".repeat(120) : "Short description."),
        keywords: [w, w2, pick(i, KINDS)],
        type: pick(i, KINDS),
        created: `${2010 + (i % 12)}-0${1 + (i % 9)}-1${i % 9}T10:00:00Z`,
        updated: `${2022 + (i % 4)}-0${1 + (i % 9)}-2${i % 8}T12:00:00Z`,
        geometry: hasGeom ? {type: "Polygon", coordinates: [[[lon, lat], [lon + 2, lat], [lon + 2, lat + 2], [lon, lat + 2], [lon, lat]]]} : null,
        bbox: hasGeom ? [lon, lat, lon + 2, lat + 2] : null,
        time: hasTime ? {interval: [`${2000 + i}-01-01`, i % 5 === 0 ? ".." : `${2001 + i}-12-31`]} : null,
        links: linkKeys.map((k) => LINKS[k]),
    });
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// pygeoapi: TinyDB file, one table, features with a `properties` object (the shape of pygeoapi's own sample)
const tiny = {_default: {}};
records.forEach((r, i) => {
    tiny._default[String(i + 1)] = {
        id: r.id, conformsTo: ["http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/record-core"], type: "Feature",
        time: r.time, geometry: r.geometry,
        properties: {created: r.created, updated: r.updated, type: r.type, title: r.title, description: r.description, keywords: r.keywords, externalId: r.id,
            // pygeoapi's TinyDB provider answers `q` from this property (its own loader adds it); without it `q` finds nothing
            "_metadata-anytext": [r.title, r.description, ...r.keywords].join(" ")},
        links: r.links.map((l) => ({href: l.href, rel: l.rel ?? "item", type: l.type || undefined, title: l.title})),
    };
});
mkdirSync(join(out, "pygeoapi"), {recursive: true});
writeFileSync(join(out, "pygeoapi", "records.tinydb"), JSON.stringify(tiny));

// pycsw: Dublin Core csw:Record files
mkdirSync(join(out, "pycsw"), {recursive: true});
for (const r of records) {
    const refs = r.links.map((l) => `  <dct:references${l.type ? ` scheme="${esc(l.type)}"` : ""}>${esc(l.href)}</dct:references>`).join("\n");
    const box = r.bbox ? `  <ows:BoundingBox crs="urn:x-ogc:def:crs:EPSG:6.11:4326" dimensions="2"><ows:LowerCorner>${r.bbox[1]} ${r.bbox[0]}</ows:LowerCorner><ows:UpperCorner>${r.bbox[3]} ${r.bbox[2]}</ows:UpperCorner></ows:BoundingBox>\n` : "";
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<csw:Record xmlns:csw="http://www.opengis.net/cat/csw/2.0.2" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dct="http://purl.org/dc/terms/" xmlns:ows="http://www.opengis.net/ows">
  <dc:identifier>${esc(r.id)}</dc:identifier>
  <dc:title>${esc(r.title)}</dc:title>
  <dc:type>${esc(r.type)}</dc:type>
${r.keywords.map((k) => `  <dc:subject>${esc(k)}</dc:subject>`).join("\n")}
  <dct:abstract>${esc(r.description)}</dct:abstract>
  <dct:modified>${esc(r.updated)}</dct:modified>
${refs}
${box}</csw:Record>
`;
    writeFileSync(join(out, "pycsw", `${r.id.replace(/[^a-z0-9-]/gi, "_")}.xml`), xml);
}
console.log(`${records.length} records: ${records.filter((r) => !r.geometry).length} without geometry, ${records.filter((r) => !r.time).length} without time`);
