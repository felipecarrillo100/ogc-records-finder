// Layer 5: classifying one link. Pure: the same input always gives the same answer, and nothing is requested.
// The order of trust is in docs/ARCHITECTURE-draft.md section 9.2: a standard relation or media type, a protocol label in
// `type`, the shape of the URL, the extension, and a fallback.
import {mediaType} from "../links.js";
import type {AccessKind, AccessRole, Confidence, Evidence} from "./kinds.js";

/** What classification decided. */
export interface Classification {
    /** What the link leads to. */
    kind: AccessKind;
    /** What it is for. */
    role: AccessRole;
    /** The file format, for `file` and `archive`. */
    format?: string;
    /** The ArcGIS service type, for `arcgis-rest`. */
    service?: string;
    /** What decided it. */
    how: Evidence;
    /** How sure it is. */
    confidence: Confidence;
}

/** The input of {@link classifyLink}: the members of a link that matter. */
export interface LinkInput {
    /** The target. */
    href: string;
    /** The relation, as sent. */
    rel?: string | undefined;
    /** The media type or protocol label, as sent. */
    type?: string | undefined;
    /** The title, as sent. */
    title?: string | undefined;
}

const OGC_SERVICES = ["wms", "wfs", "wmts", "wcs", "csw", "wps", "sos"] as const;
const ARCGIS = /\/(featureserver|mapserver|imageserver|streamserver|vectortileserver|sceneserver|gpserver|geocodeserver|geometryserver|geodataserver)(?=\/|$|\?)/i;
const ARCGIS_NAMES: Record<string, string> = {featureserver: "FeatureServer", mapserver: "MapServer", imageserver: "ImageServer", streamserver: "StreamServer", vectortileserver: "VectorTileServer", sceneserver: "SceneServer", gpserver: "GPServer", geocodeserver: "GeocodeServer", geometryserver: "GeometryServer", geodataserver: "GeoDataServer"};

/** The last segment of a relation, lower case: `http://www.opengis.net/def/rel/ogc/1.0/data` gives `data`. */
export function relName(rel: string | undefined): string {
    if (!rel) return "";
    const r = rel.trim();
    const cut = r.includes("/") ? r.slice(r.lastIndexOf("/") + 1) : r;
    return cut.toLowerCase();
}

const MEDIA_FORMATS: [RegExp, string, AccessKind][] = [
    [/^image\/tiff|geotiff|^application\/x-geotiff/, "geotiff", "file"], [/^image\/png/, "png", "file"], [/^image\/jpe?g/, "jpeg", "file"], [/^image\/gif/, "gif", "file"], [/^image\/webp/, "webp", "file"],
    [/geo\+json|^application\/geojson/, "geojson", "file"], [/^application\/(vnd\.)?(ld\+)?json/, "json", "file"], [/^text\/csv|^application\/csv/, "csv", "file"],
    [/kml/, "kml", "file"], [/gml/, "gml", "file"], [/shapefile|^application\/x-shp/, "shapefile", "file"], [/geopackage|gpkg/, "geopackage", "file"],
    [/^application\/pdf/, "pdf", "file"], [/^application\/zip|x-zip/, "zip", "archive"], [/gzip|x-tar|x-7z|x-rar/, "archive", "archive"],
    [/netcdf|x-netcdf/, "netcdf", "file"], [/^application\/(x-)?hdf5?/, "hdf5", "file"], [/grib/, "grib", "file"], [/bufr/, "bufr", "file"],
    [/^application\/(xml|.*\+xml)$|^text\/xml/, "xml", "file"], [/^application\/octet-stream/, "binary", "file"],
];
const EXT_FORMATS: Record<string, [string, AccessKind]> = {
    tif: ["geotiff", "file"], tiff: ["geotiff", "file"], png: ["png", "file"], jpg: ["jpeg", "file"], jpeg: ["jpeg", "file"], gif: ["gif", "file"], geojson: ["geojson", "file"], json: ["json", "file"],
    csv: ["csv", "file"], kml: ["kml", "file"], kmz: ["kmz", "file"], gml: ["gml", "file"], shp: ["shapefile", "file"], gpkg: ["geopackage", "file"], pdf: ["pdf", "file"], nc: ["netcdf", "file"],
    zip: ["zip", "archive"], gz: ["archive", "archive"], tar: ["archive", "archive"], tgz: ["archive", "archive"], "7z": ["archive", "archive"], xml: ["xml", "file"], txt: ["text", "file"],
};
const PAGE_EXT = new Set(["html", "htm", "php", "aspx", "asp", "jsp", "shtml"]);

function extensionOf(path: string): string | undefined {
    const m = /\.([A-Za-z0-9]{1,5})$/.exec(path);
    return m ? m[1]!.toLowerCase() : undefined;
}

const DOC_RELS = new Set(["about", "help", "describedby", "service-doc", "service-desc", "search", "archives", "stations", "related"]);

function role(rel: string, kind: AccessKind, format?: string): AccessRole {
    if (["license", "licence", "copyright", "terms-of-service", "cite-as"].includes(rel)) return "license";
    if (["thumbnail", "preview", "icon", "overlay"].includes(rel)) return "preview";
    if (rel === "execute" || kind === "ogc-api-processes") return "process";
    if (rel === "repositoryitem") return "other";
    if (DOC_RELS.has(rel)) {
        if (kind === "web-page" || kind === "unknown") return "documentation";
        if (kind === "file" && (format === "pdf" || format === "text")) return "documentation";
    }
    if (kind === "web-page") return "other";
    if (kind === "file" || kind === "archive" || kind === "directory") return "data";
    return "service";
}

function parse(href: string): URL | undefined {
    try {
        return new URL(href);
    } catch {
        return undefined;
    }
}

/** What a protocol label (`OGC:WMS`, `OGC:WFS-1.0.0-http-get-capabilities`, `INSPIRE WFS`, `OARec`, `OAFeat`, `WWW:DOWNLOAD`) says, if it says a kind. */
function fromLabel(type: string | undefined): {kind: AccessKind; detail: string} | undefined {
    if (!type) return undefined;
    const t = type.trim();
    const m = /^(?:ogc:|inspire\s+|esri:)?(wms|wfs|wmts|wcs|csw|wps|sos)\b/i.exec(t);
    if (m) return {kind: m[1]!.toLowerCase() as AccessKind, detail: t};
    if (/^oafeat$/i.test(t)) return {kind: "ogc-api-features", detail: t};
    if (/^oarec$/i.test(t)) return {kind: "ogc-api-records", detail: t};
    if (/^esri:ags|arcgis/i.test(t)) return {kind: "arcgis-rest", detail: t};
    return undefined;
}

/** Classifies one link. */
export function classifyLink(link: LinkInput): Classification {
    const rel = relName(link.rel);
    const mt = mediaType(link.type);
    const u = parse(link.href);
    const make = (kind: AccessKind, how: Evidence, confidence: Confidence, extra: {format?: string; service?: string} = {}): Classification =>
        ({kind, role: role(rel, kind, extra.format), how, confidence, ...extra});

    // Not a web address at all: a message broker, a Windows path, a connection string.
    if (u && /^(mqtts?|amqps?|kafka|wss?):$/.test(u.protocol)) return make("messaging", {step: "url-shape", detail: u.protocol.slice(0, -1)}, "inferred");
    if (!u || !/^[a-z][a-z0-9+.-]*:/i.test(link.href) || /^[a-z]:[\\/]/i.test(link.href)) {
        if (/^\\\\|^[a-z]:[\\/]/i.test(link.href)) {
            const ext = extensionOf(link.href);
            const f = ext ? EXT_FORMATS[ext] : undefined;
            return make("file", {step: "url-shape", detail: "windows-path"}, "inferred", f ? {format: f[0]} : {});
        }
        return make("unknown", {step: "fallback", detail: "not-a-url"}, "assumed");
    }
    if (u.protocol !== "http:" && u.protocol !== "https:") {
        if (u.protocol === "ftp:" || u.protocol === "ftps:") return make("file", {step: "url-shape", detail: "ftp"}, "inferred");
        return make("unknown", {step: "url-shape", detail: u.protocol.slice(0, -1)}, "assumed");
    }

    const path = u.pathname;
    const q = new Map<string, string>();
    u.searchParams.forEach((v, k) => q.set(k.toLowerCase(), v));

    // 1. A relation that names the kind.
    const ogcRel = (link.rel ?? "").toLowerCase();
    if (ogcRel.includes("/rel/") && /tilesets-(vector|map|coverage)|\/tiles$/.test(ogcRel)) return make("ogc-api-tiles", {step: "relation", detail: link.rel!}, "explicit");
    if (ogcRel.includes("/rel/") && /\/(map|maps)$/.test(ogcRel)) return make("ogc-api-maps", {step: "relation", detail: link.rel!}, "explicit");
    if (ogcRel.includes("/rel/") && /\/coverage$/.test(ogcRel)) return make("ogc-api-coverages", {step: "relation", detail: link.rel!}, "explicit");
    if (rel === "execute" && ogcRel.includes("/rel/")) return make("ogc-api-processes", {step: "relation", detail: link.rel!}, "explicit");
    if (rel === "ogcapilandingpage") return make("ogc-api", {step: "relation", detail: link.rel!}, "labelled");
    if (rel === "ogc-catalog" || rel === "ogc-catalogue") return make("ogc-api-records", {step: "relation", detail: link.rel!}, "explicit");

    // 2. A protocol label in `type`, then the shape of the URL.
    const label = fromLabel(link.type);
    const svcParam = (q.get("service") ?? "").toLowerCase();
    const request = (q.get("request") ?? "").toLowerCase();
    if (label && label.kind !== "arcgis-rest") return make(label.kind, {step: "type-label", detail: label.detail}, "labelled");
    if ((OGC_SERVICES as readonly string[]).includes(svcParam)) {
        // A WFS GetFeature that asks for a file is a download of that file.
        const of = (q.get("outputformat") ?? "").toLowerCase();
        if (svcParam === "wfs" && request === "getfeature" && of) {
            const f = /csv/.test(of) ? "csv" : /json/.test(of) ? "geojson" : /shape/.test(of) ? "shapefile" : /gml/.test(of) ? "gml" : of;
            return make("file", {step: "url-shape", detail: `service=WFS&request=GetFeature&outputFormat=${of}`}, "inferred", {format: f});
        }
        return make(svcParam as AccessKind, {step: "url-shape", detail: `service=${q.get("service")}`}, "inferred");
    }
    const ags = ARCGIS.exec(path);
    if (ags) {
        const name = ags[1]!.toLowerCase();
        return make("arcgis-rest", {step: "url-shape", detail: ARCGIS_NAMES[name] ?? name}, "inferred", {service: ARCGIS_NAMES[name] ?? name});
    }
    if (/\/(wms|wmsserver)\/?$/i.test(path)) return make("wms", {step: "url-shape", detail: "path ends with wms"}, "inferred");
    if (/\/(wfs|wfsserver)\/?$/i.test(path)) return make("wfs", {step: "url-shape", detail: "path ends with wfs"}, "inferred");
    if (/\/collections\/[^/]+\/items\/?$/i.test(path)) return make("ogc-api-features", {step: "url-shape", detail: "/collections/{id}/items"}, "inferred");
    if (/\/collections\/[^/]+\/tiles(\/|$)/i.test(path)) return make("ogc-api-tiles", {step: "url-shape", detail: "/collections/{id}/tiles"}, "inferred");
    if (/\/collections\/[^/]+\/map(\/|$)/i.test(path)) return make("ogc-api-maps", {step: "url-shape", detail: "/collections/{id}/map"}, "inferred");
    if (/\/collections\/[^/]+\/coverage(\/|$)/i.test(path)) return make("ogc-api-coverages", {step: "url-shape", detail: "/collections/{id}/coverage"}, "inferred");
    if (/\/processes(\/|$)/i.test(path)) return make("ogc-api-processes", {step: "url-shape", detail: "/processes"}, "inferred");
    if (/\/edr(\/|$)/i.test(path)) return make("ogc-api-edr", {step: "url-shape", detail: "/edr"}, "inferred");
    if (/\/collections\/[^/]+\/?$/i.test(path) && (!mt || /json/.test(mt))) {
        const standard = ogcRel.includes("/rel/") && rel === "data";
        return make("ogc-api", {step: standard ? "relation" : "url-shape", detail: standard ? link.rel! : "/collections/{id}"}, standard ? "explicit" : "inferred");
    }
    if (/(^|\/)stac(\/|$)/i.test(path)) return make("stac", {step: "url-shape", detail: "/stac"}, "inferred");
    if (label) return make(label.kind, {step: "type-label", detail: label.detail}, "labelled");

    // 3. A media type that names a format. A web page is a valid answer, and the usual one.
    if (mt && /\+dir$/.test(mt)) return make("directory", {step: "media-type", detail: mt}, "labelled", {format: "product-directory"});
    const ext = extensionOf(path);
    const extFmt = ext ? EXT_FORMATS[ext] : undefined;
    if (mt === "text/html" || mt === "application/xhtml+xml") {
        // Servers often type every link `text/html`; a file extension that is not a page says better.
        if (extFmt && ext !== "json" && ext !== "xml") return make(extFmt[1], {step: "extension", detail: "." + ext}, "inferred", {format: extFmt[0]});
        return make("web-page", {step: "media-type", detail: mt}, "explicit");
    }
    for (const [re, format, kind] of MEDIA_FORMATS) {
        if (mt && re.test(mt)) {
            // The server called an XML document by a generic XML type: an OGC GetCapabilities with no label is still a web service answer.
            return make(kind, {step: "media-type", detail: mt}, "explicit", {format});
        }
    }
    // A bare `service` link is an endpoint whose protocol nothing says.
    if (rel === "service" && !mt) return make("unknown", {step: "relation", detail: link.rel!}, "labelled");
    // 4. The extension, then a fallback.
    if (extFmt) return make(extFmt[1], {step: "extension", detail: "." + ext}, "inferred", {format: extFmt[0]});
    if (ext && PAGE_EXT.has(ext)) return make("web-page", {step: "extension", detail: "." + ext}, "inferred");
    return make("web-page", {step: "fallback", detail: link.type ? `type ${link.type}` : "no type"}, "assumed");
}
