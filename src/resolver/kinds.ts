// Layer 5: the vocabulary of the access resolver. Small, open and built on standards; a client must tolerate values it does not know.
import type {Note} from "../notes.js";

/**
 * What a link leads to. The list is open: a later release may add kinds, so treat an unknown value as `"unknown"`.
 * `file` and `archive` carry a `format`; `arcgis-rest` carries a `service`.
 */
export type AccessKind =
    | "ogc-api" | "ogc-api-features" | "ogc-api-tiles" | "ogc-api-maps" | "ogc-api-coverages" | "ogc-api-records" | "ogc-api-processes" | "ogc-api-edr"
    | "wms" | "wfs" | "wmts" | "wcs" | "csw" | "wps" | "sos"
    | "stac"
    | "arcgis-rest"
    | "file" | "archive" | "directory"
    | "web-page" | "messaging" | "unknown";

/** What a link is for: the data or a service to reach it, a process, documentation, a licence, a preview image, or something else. */
export type AccessRole = "data" | "service" | "process" | "documentation" | "license" | "preview" | "other";

/** How sure the classification is, from most to least: a standard relation or media type, a protocol label, the shape of the URL, a fallback. */
export type Confidence = "explicit" | "labelled" | "inferred" | "assumed";

/** The evidence a classification rests on, in the order the resolver trusts it. */
export type EvidenceStep = "relation" | "media-type" | "type-label" | "url-shape" | "extension" | "record-property" | "fallback";

/** The evidence for a classification. */
export interface Evidence {
    /** What kind of evidence decided it. */
    step: EvidenceStep;
    /** The value that decided it, for example `OGC:WMS` or `service=WFS`. */
    detail: string;
}

/** Where an option came from in the record. */
export interface AccessSource {
    /** `links` (the record's `links`) or `properties` (a member of `properties`, read only when asked). */
    from: "links" | "properties";
    /** The position in `links`, or the name of the property. */
    at: number | string;
    /** The link's `rel`, as sent. */
    rel?: string;
    /** The link's `type`, as sent. */
    type?: string;
}

/** One way to reach what a record describes. Plain data. */
export interface AccessOption {
    /** What the link leads to. */
    kind: AccessKind;
    /** What it is for. */
    role: AccessRole;
    /** The target, exactly as the record has it (resolved against the page when relative). It is never rewritten. */
    href: string;
    /** The link's title, when it had one. */
    title?: string;
    /** For `file` and `archive`: `geotiff`, `geojson`, `csv`, `shapefile`, `kml`, `pdf`, `zip`... For `directory`: `product-directory`. */
    format?: string;
    /** For `arcgis-rest`: `FeatureServer`, `MapServer`, `ImageServer`, `StreamServer`, `VectorTileServer`... */
    service?: string;
    /** What decided the classification. */
    how: Evidence;
    /** How sure it is. */
    confidence: Confidence;
    /** False when the link cannot be opened by a web application (a Windows path, a message broker, a private host), with the `reason`. The option is kept, never deleted. */
    usable: boolean;
    /** Why `usable` is false: `scheme-not-http`, `local-path`, `not-a-url`, `private-host`, `mixed-content`. */
    reason?: string;
    /** True when the link is another representation of the record itself (its JSON, RDF or XML), not of the data. */
    recordAlternate: boolean;
    /** Where it came from. */
    source: AccessSource;
    /** Things worth telling the user. */
    notes: Note[];
}

/** What {@link resolveAccess} returns. */
export interface AccessResult {
    /** The ways to reach the data, best first. */
    options: AccessOption[];
    /** Other representations of the record itself. Empty unless asked for. */
    alternates: AccessOption[];
    /** How many of the record's links were left out as structure (`self`, `root`, `collection`, `next`...). */
    skipped: number;
}

/** What to resolve and what to assume. */
export interface ResolveOptions {
    /** Also read these members of `properties` as links (ArcGIS Hub keeps its service URL in `properties.url`). Default: none. */
    propertyUrls?: string[];
    /** The origin of the page the application runs on. A plain `http` link from an `https` page is then marked unusable (`mixed-content`). */
    pageOrigin?: string;
    /** Return the record's own alternates in `alternates`. Default false: they are counted nowhere and never compete with data. */
    includeAlternates?: boolean;
}
