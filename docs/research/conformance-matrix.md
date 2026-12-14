# OGC API – Records Part 1 (20-004r1): conformance matrix

**Source:** the standard's own page, `https://docs.ogc.org/is/20-004r1/20-004r1.html` (extracted by `extract-requirements.mjs`, 2026-12-13). Part 1: submission 2025-01-08, approval 2025-04-07, publication 2025-05-02 (as checked by us and by MapEvolution).

**Rows:** 157 normative statements (95 requirements, 37 recommendations, 25 permissions), grouped by requirements class.

**How to read it.** The standard constrains *servers*. For a client, a row means one of three things (column *Stance*): **sends** (our request must be correct), **reads** (we rely on it, and tolerate servers that do not follow it), **na** (a server-only concern). *Phase* is the plan phase that implements and tests it. A requirement is never assumed honoured: servers are probed (Phase 4), because the field disagrees with the standard (spikes/FINDINGS.md).

**Known inconsistencies in the standard** (found while reading; we match conformance classes by family and prefix, never by one exact URI): conformance class names differ between tables and tests; `itemType` is shown as an array in places but a string cannot validate as one; `q` and `sortby` may move to Features; several class names (`searchable-catalogue` / `searchable-catalog`, `records-api` / `record-api`) are spelled both ways.

## record-core

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/record-core/mandatory-properties-record` | req | Each record in a response SHALL contain all the mandatory properties listed in Table 8. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/per/record-core/common-mark` | per | For any description member in a record, CommonMark MAY be used for a rich text representation. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/per/record-core/additional-properties-record` | per | Each record in a response MAY contain zero or more of the optional properties listed in Table 8 and Table 9. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/extensions` | rec | If the core record is extended with additional properties, the requirements of the extension SHOULD be formally published. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/type` | rec | A record SHOULD include the type property to indicate the nature or genre of the resource that the record is describing. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/per/record-core/type` | per | The list of codes that can occur in records of a catalog for the property type MAY use vocabularies found in the OGC Definitions server. A subset of common examples can be found in Annex C. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/record-title` | rec | A record SHOULD include the title property to provide a human-readable name for the resource that the record describes and also to provide a target of possible text searches of the catalog. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/record-description` | rec | A record SHOULD include the description property to provide a free-text description of the resource that the record describes. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/per/record-core/geometry` | per | Specific communities of interest and/or use cases MAY alter this obligation and make the geometry property mandatory. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/time` | rec | A record SHOULD include a time property that indicates the temporal aspect of the resource that the record describes. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/req/record-core/time-instant` | req | If the time object in a record includes a date member, the value SHALL conform to RFC 3339 (Date and Time on the Internet: Timestamps) and match the production rule full-date. | reads | 2 | Record `time` read in every measured shape; precision kept |
| `/per/record-core/temporal-comparison` | per | date and timestamp are different datatypes and when attempting to compare them, a server MAY either return an error or it MAY cast the value(s) to compatible data types for comparison. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/req/record-core/time-interval` | req | If the time object in a record includes an interval member, each array i.e., SHALL be a string that is a double-dot (“..”) or conforms to RFC 3339 (Date and Time on the Internet: Timestamps) and match one of the following product… | reads | 2 | Record `time` read in every measured shape; precision kept |
| `/req/record-core/time-instant-interval` | req | If the time object in a record includes both a date and a timestamp member, the full-date parts SHALL be identical. | reads | 2 | Record `time` read in every measured shape; precision kept |
| `/req/record-core/time-zone` | req | Timestamps in the time member in a record SHALL use UTC (“Z”) as the time zone. | reads | 2 | Record `time` read in every measured shape; precision kept |
| `/rec/record-core/keywords-themes` | rec | Implementations SHOULD use the keywords property to provide free-form terms or tags associated with the resource(s) described by the current record. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/format` | rec | The value of the mediaType property should be taken from the list of IANA media types. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/langs` | rec | The language used to express text values in a record SHOULD be specified using the language property of the record. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/resource-langs` | rec | If there are one or more languages associated with the resource that a catalog record describes, those languages SHOULD be listed in the record using the resourceLanguages property. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/req/record-core/contact` | req | If the contacts property is present and the logo property is included in the contact object then the link relation SHALL be icon and the media type SHALL be an image media type. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/contact` | rec | A contact country property SHOULD use ISO 3166-1 notation. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/req/record-core/license` | req | If the resource is being made available under a common license then a SPDX license identifier SHALL be used as the value of the license property. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/req/record-core/links` | req | Each record SHALL, if it is a member of a catalog, include a link (relation: collection) pointing to the catalog of which this record is a member. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/links` | rec | Each record SHOULD include one or more links (relation: describes) pointing to the resource(s) that this record describes. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/links-type` | rec | If there is a cannonical URI for the value of the type property of a record, a link (relation: type) to that canonical URI SHOULD be included in the links section of the record. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/links_iana` | rec | Links relations for links in the links or linkTermplates sections SHOULD be taked from the official IANA Link Relation Types registry. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/associations_relate` | rec | Implementations SHOULD use links in the links sections to represent associations to other internal or external resources related to the current record or the resource the record is describing. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/associations-templated` | rec | If access to the resource(s) requires or would be facilitated by additional context (e.g., a bounding box) then templated links SHOULD be used. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/req/record-core/templated-link` | req | A templated link SHALL be defined by the following schema fragment: [code block] | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/templated-link` | rec | A dictionary of substitution variable definitions SHOULD be defined for templated links. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/req/record-core/templated-link-header` | req | A templated link that appears in a HTTP header SHALL be encoded according to The Link-Template HTTP Header Field specification. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/catalog-title` | rec | A catalog SHOULD include the title property. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/rec/record-core/catalog-description` | rec | A catalog SHOULD include the description property. | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |
| `/req/record-core/default-mediatype` | req | If the JSON conformance class is advertised, then the default media type for record content SHALL be GeoJSON (i.e., application/geo+json) and (as per /req/json/record-content”) the record content SHALL include a link (href=”http:… | reads | 2 | Record model: lossless original, derived helpers, tolerant reading |

## record-collection

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/record-collection/mandatory-properties-collection` | req | A catalog SHALL include all the mandatory properties listed in Table 11. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/per/record-collection/common-mark` | per | For any description member in a catalog, CommonMark MAY be used for a rich text representation. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/per/record-collection/additional-properties` | per | A catalog MAY contain zero or more of the optional properties listed in Table 11. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/itemType` | req | If a catalog homogeneously references or contains records then, its itemType property SHALL be a string with the fixed value of record. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/rec/record-collection/keywords-themes` | rec | Implementations SHOULD use the keywords property to provide free-form terms or tags associated with this catalog. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/rec/record-collection/langs` | rec | The language used to express text values in a catalog SHOULD be specified using the language property. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/rec/record-collection/record-langs` | rec | The languages in which the records of the catalog can be represented SHOULD be listed using the resourceLanguages property. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/contact` | req | See requirement /req/record-core/contact. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/license` | req | See requirement /req/record-core/license. Replace all instances of the term resource with the term catalog. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/per/record-collection/records` | per | The records of a catalog MAY be: accessed individually via one or more links in the catalog’s links section, accessed via an API whose access endpoint is identified by a link in the catalog’s links section, accessed from an array… | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/per/record-collection/record-access-modes` | per | A catalog MAY simultaneously include all three of the aforementioned access modes. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/links-record` | req | A link (relation: item) SHALL be included in the links section of the catalog for each individually referenced record that is a member of this catalog. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/links-records` | req | A link (relation: items) SHALL be included in the links section of the catalog pointing to an endpoint for accessing the records of this catalog via an API. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/records` | req | Records encoded in-line in the catalog SHALL be encoded using an array property named records. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/per/record-collection/records-array-name` | per | The name of the in-line records array property in the catalog (default: records) MAY be changed to something else. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/records-array-name` | req | If the name of the in-line records array property in the catalog is changed to something other than records then that name SHALL be indicated in the catalog using a property named recordsArrayName. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/per/record-collection/catalogs` | per | A catalog MAY include zero or more references to other related catalogs. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/links-catalog-related` | req | A catalog referencing another related catalog in an unorganized set of catalogs SHALL include a link (relation: related) pointing to the related catalog. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/links-catalog-series` | req | A catalog referencing another catalog in a series of related catalogs SHALL include a link (relation: next) pointing to the next related catalog in the series. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/rec/record-collection/links-catalog-series` | rec | A catalog referencing another catalog in a series of related catalogs SHOULD include a link (relation: prev or previous) pointing to the previous related catalog in the series. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/links-catalog-hierarchy` | req | A catalog referencing sub-ordinate catalogs SHALL include a link (relation: child) pointing to each immediate sub-ordinate catalog in the hierarchy. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/rec/record-collection/links-catalog-hierarchy` | rec | A child catalog SHOULD include a link (relation: parent) pointing to its immediate parent catalog in the hierarchy. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/links` | req | The catalog SHALL include a link (relation: self) that points to itself. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/per/record-collection/links` | per | The links in the links section of a catalog may be typed (i.e., include the type member) to allow for the possibility of alternate representations for each record and/or subordinate catalog. | reads | 2 | Catalog (collection) model: extent, itemType, links |
| `/req/record-collection/default-mediatype` | req | If the JSON conformance class is advertised, then the default media type for catalog content SHALL be JSON (i.e., application/ogc-catalog+json). | reads | 2 | Catalog (collection) model: extent, itemType, links |

## record-core-query-parameters

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/record-core-query-parameters/bbox` | req | A searchable endpoint SHALL support the Bounding Box Search (bbox) parameter as defined in the OGC API — Features — Part 1: Core Standard. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/datetime` | req | A searchable endpoint SHALL support a Temporal Searching (datetime) parameter as defined in the OGC API — Features — Part 1: Core Standard. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/limit` | req | A searchable endpoint SHALL support a Paging (limit) parameter as defined in the OGC API — Features — Part 1: Core Standard. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/q-definition` | req | A searchable endpoint SHALL support the Text Search (q) parameter for the operation. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/rec/record-core-query-parameters/param-q` | rec | The q operator SHOULD, at least, be applied to the following core properties: title description keywords | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/q-response` | req | If a single search term is specified, then only records that contain that search term in one or more of the searched text fields SHALL be in the result set. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/type-definition` | req | A searchable endpoint SHALL support the search by Type (type) parameter for the operation. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/rec/record-core-query-parameters/param-type-definition` | rec | The definition of the type parameter SHOULD be extended to enumerate the list of known record or resource types. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/type-response` | req | Only records whose type, as indicated by the value of the type core queryable, is equal to one of the listed values specified using the type parameter SHALL be in the result set. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/ids-definition` | req | A Records API implementation SHALL support the query by Ids (ids) parameter for the operation. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/ids-response` | req | Only records whose identifier match one of the identifiers specified using ids parameter SHALL be in the results set. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/externalIds-definition` | req | A searchable endpoint SHALL support search by External Identifiers (externalIds) parameter for the operation. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/req/record-core-query-parameters/externalIds-response` | req | Only records that have an external identifier that matches one of the values listed using the externalIds parameter SHALL be in the result set. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |
| `/rec/record-core-query-parameters/additional-query-parameters` | rec | If any additional property (see additional record properties) is expected to be useful for applications using at a searchable catalog endpoint, a parameter with the name of that property SHOULD be supported. | sends | 2 (built), 4 (verified per server) | Request builder; parameters are capabilities, probed in Phase 4 |

## records-api

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/records-api/features-api` | req | Implementations of this requirements class SHALL implement the Core requirements class of OGC API — Features — Part 1: Core. | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/req/records-api/resource-name-mapping` | req | Each reference to features or feature in the narrative text of OGC API — Features — Part 1: Core Standard SHALL be replaced by the terms records or record when interpreting an OGC API — Features — Part 1: Core requirement for the… | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/rec/records-api/html` | rec | To support browsing the catalog and its records with a web browser and to enable search engines to crawl and index the catalog, implementations SHOULD consider supporting a HTML encoding. | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/rec/records-api/json` | rec | If the records can be represented for the intended use in GeoJSON, implementations SHOULD consider supporting GeoJSON as an encoding for records and catalogs (i.e., record collections). | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/req/records-api/catalog-response` | req | For an operation that selects a collection object, the body of the response SHALL contain a description of the catalog based upon the following schema fragment which extends the collection.yaml schema defined in the OGC API — Fea… | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/req/records-api/catalogs-response` | req | For an operation that selects a list of collection objects, only collections where the itemType property (JSONPath: $.collections[*].itemType) is a string with the value record SHALL be considered to be catalogs. | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/req/records-api/records-op` | req | For every catalog identified in the collections response (path: /collections), the server SHALL support the HTTP GET operation at the path /collections/{collectionId}/items. | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/req/records-api/mandatory-params` | req | An implementation of the Records API SHALL support the parameters listed in Table 12 at the /collections/{collectionId}/items endpoint. | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/per/records-api/query-params` | per | Any combination of query parameters from the Table of Query Parameters and any additional query parameters MAY be specified on the operation for the purpose of selecting a subset of catalog records (i.e., filtering). | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/req/records-api/query-params` | req | Only records satisfying all the predicates specified by the included query parameters and additional query parameters SHALL be in the result set. | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/req/records-api/record-op` | req | For every record in a catalog the server SHALL support the HTTP GET operation at the /collection/{collectionId}/items/{recordId} path. | reads | 2 | Connect and discovery; resource names by `rel`, not by path |
| `/req/records-api/record-response` | req | The body of the response SHALL contain a record based on the following schema: [code block] | reads | 2 | Connect and discovery; resource names by `rel`, not by path |

## sorting

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/sorting/sortby-param` | req | At the searchable catalog endpoint, the operation SHALL support a parameter sortby with the following characteristics (using an OpenAPI Specification 3.0 fragment): [code block] | sends | 5 | `sortby` from the sortables document, else verified |
| `/req/sorting/sortby-response` | req | If the sortby parameter is specified, then the records in a response SHALL be ordered by the keys and sort directions (i.e., ascending or descending) specified. | sends | 5 | `sortby` from the sortables document, else verified |
| `/req/sorting/get-sortables-op` | req | For every catalog, the server SHALL support the HTTP GET operation at the sortables endpoint and the media type application/schema+json. | sends | 5 | `sortby` from the sortables document, else verified |
| `/req/sorting/get-sortables-success` | req | A successful execution of the operation SHALL be reported as a response with a HTTP status code 200. | sends | 5 | `sortby` from the sortables document, else verified |
| `/per/sorting/synthetic` | per | The response MAY include properties that do not actually exist in the information model of the record but are somehow derived or synthesized by the system. | sends | 5 | `sortby` from the sortables document, else verified |
| `/rec/sorting/sortables-schema` | rec | Each property SHOULD have a human readable title (title) and where necessary a description (description). | sends | 5 | `sortby` from the sortables document, else verified |
| `/req/sorting/defaultSortOrder-definition` | req | The information model of a catalog SHALL include the defaultSortOrder member with the following characteristics (using an OpenAPI Specification 3.0 fragment): [code block] | sends | 5 | `sortby` from the sortables document, else verified |

## features-filter

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/features-filter/filter-param` | req | The HTTP GET operation SHALL support the filter parameter as defined in Parameter filter. | sends | 5 | Queryables link and filtering (Features Part 3) |
| `/req/features-filter/filtering/queryables-link` | req | Implementations of this requirements class SHALL, in the links section of the local resources endpoint, include a link (relation: http://www.opengis.net/def/rel/ogc/1.0/queryables). | sends | 5 | Queryables link and filtering (Features Part 3) |

## record-filter

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/record-filter/filter-lang-param` | req | The HTTP GET operation SHALL support the filter-lang parameter as defined in Parameter filter-lang. | sends | 5 | `filter`, `filter-lang`, `filter-crs`; CQL2 via ogc-cql2; operator-level capabilities |
| `/req/record-filter/filter-crs-param` | req | The HTTP GET operation SHALL support the filter-crs parameter as defined in Parameter filter-crs. | sends | 5 | `filter`, `filter-lang`, `filter-crs`; CQL2 via ogc-cql2; operator-level capabilities |
| `/req/record-filter/response` | req | A filter expression SHALL be evaluated for each record of a collection. | sends | 5 | `filter`, `filter-lang`, `filter-crs`; CQL2 via ogc-cql2; operator-level capabilities |

## record-filtering

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/rec/record-filtering/cql2-text-encoding` | rec | If a filter expression can be represented for its intended use as text, servers SHOULD consider supporting the CQL text encoding. | sends | 5 | CQL2 text and JSON encodings; JSON only where a probe proves it (extension for POST) |
| `/rec/record-filtering/cql2-JSON-encoding` | rec | If a filter expression can be represented for its intended use as JSON, servers SHOULD consider supporting the CQL JSON encoding. | sends | 5 | CQL2 text and JSON encodings; JSON only where a probe proves it (extension for POST) |

## autodiscovery

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/autodiscovery/links` | req | A web page SHALL include one or more links (relation: http://www.opengis.net/def/rel/ogc/1.0/ogc-catalog) that point to a crawlable catalog, searchable catalogs or local resource catalog associated with the page. | reads | 2 | Autodiscovery link used when present; never required |

## json

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/json/conformance` | req | The conformsTo array SHALL contain the value http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/json. | reads | 2 | We read JSON only; response content profiles tolerated |
| `/req/json/record-response` | req | 200-responses of the server SHALL support the following media type: application/geo+json for resources that include record content. | reads | 2 | We read JSON only; response content profiles tolerated |
| `/req/json/record-content` | req | Every 200-response with the media type application/geo+json SHALL be a GeoJSON FeatureCollection Object for records, and a GeoJSON Feature Object for a single record. | reads | 2 | We read JSON only; response content profiles tolerated |
| `/req/json/record-content-profile` | req | Every 200-response with the media type application/geo+json SHALL be a GeoJSON FeatureCollection Object for records, and a GeoJSON Feature Object for a single record. | reads | 2 | We read JSON only; response content profiles tolerated |
| `/rec/json/header-profile-link` | rec | A server SHOULD include a profile link (href: http://www.opengis.net/def/profile/OGC/0/ogc-catalog, relation: profile) in the response HTTP headers (see RFC 6906, The ‘profile’ Link Relation Type). | reads | 2 | We read JSON only; response content profiles tolerated |
| `/per/json/time` | per | In the GeoJSON encoding of a record, the time member is a top-level field. Since some popular GeoJSON tools only manipulate record properties encoded in the properties section of a GeoJSON record, implementations MAY duplicate th… | reads | 2 | We read JSON only; response content profiles tolerated |
| `/req/json/collection-response` | req | 200-responses of the server SHALL support the following media type: application/ogc-catalog+json for catalog or record collection resources. | reads | 2 | We read JSON only; response content profiles tolerated |
| `/req/json/catalog-content` | req | The schema of all responses with the media type application/ogc-catalog+json SHALL validate against the OpenAPI 3.0 schema document catalog.yaml. | reads | 2 | We read JSON only; response content profiles tolerated |
| `/req/json/catalog-content-profile` | req | The schema of all responses with the media type application/json SHALL validate against the OpenAPI 3.0 schema document catalog.yaml. | reads | 2 | We read JSON only; response content profiles tolerated |

## html

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/html/conformance` | req | The conformsTo array SHALL contain the value http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/html. | na | - | We never request or parse HTML |
| `/req/html/definition` | req | Every 200 response of an operation of the server SHALL support the media type text/html. | na | - | We never request or parse HTML |
| `/req/html/content` | req | Every 200 response of the server with the media type text/html SHALL be a HTML 5 document that includes the following information in the HTML body: All information identified in the schemas of the Response Object in the HTML &#x3… | na | - | We never request or parse HTML |
| `/rec/html/schema-org` | rec | A 200 response with the media type text/html, SHOULD include Schema.org annotations. | na | - | We never request or parse HTML |

## oas30

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/oas30/oas-common` | req | The API implementation SHALL demonstrate conformance to the OpenAPI 3.0 requirements class of the OGC API — Feature — Part 1: Core Standard. | na | - | We do not read the OpenAPI definition; behaviour is probed, not assumed |
| `/req/oas30/conformance` | req | The conformsTo array found in the conformance path (path: /conformance) SHALL contain the value http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/oas30. | na | - | We do not read the OpenAPI definition; behaviour is probed, not assumed |

## crawlable-catalog

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/crawlable-catalog/record` | req | A record SHALL be created for each resource to be made discoverable. | reads | 2 (flag), later (deep crawl) | Crawlable flag and lazy crawl with depth and count limits |
| `/req/crawlable-catalog/record-location` | req | The record file SHALL be placed in a web-accessible location. | reads | 2 (flag), later (deep crawl) | Crawlable flag and lazy crawl with depth and count limits |
| `/rec/crawlable-catalog/record-file-name` | rec | The name of the record file SHOULD be {id}.json where {id} is the identifier of the record. | reads | 2 (flag), later (deep crawl) | Crawlable flag and lazy crawl with depth and count limits |
| `/rec/crawlable-catalog/record-file-location` | rec | The record file SHOULD be located close to the resource(s) that the record describes. | reads | 2 (flag), later (deep crawl) | Crawlable flag and lazy crawl with depth and count limits |
| `/req/crawlable-catalog/catalog` | req | A collection of related records, called a catalog, SHALL be described by a Record Collection object. | reads | 2 (flag), later (deep crawl) | Crawlable flag and lazy crawl with depth and count limits |
| `/req/crawlable-catalog/location` | req | The catalog SHALL be placed in a web-accessible location. | reads | 2 (flag), later (deep crawl) | Crawlable flag and lazy crawl with depth and count limits |
| `/req/crawlable-catalog/conformance` | req | The conformsTo array found in the catalog SHALL contain the value http://www.opengis.net/spec/ogcapi-records-1/1.0/conf/crawlable-catalog. | reads | 2 (flag), later (deep crawl) | Crawlable flag and lazy crawl with depth and count limits |

## searchable-catalog

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/searchable-catalog/common` | req | See http://www.opengis.net/spec/ogcapi-records-1/1.0/req/records-api | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/per/searchable-catalog/additional-conformance` | per | See http://www.opengis.net/spec/ogcapi-records-1/1.0/req/oas30 | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/req/searchable-catalog/conformance` | req | A server’s conformance declaration SHALL be retrieved from the /conformance endpoint as defined in the Declaration of conformance classes clause of the OGC API — Features — Part 1: Core Standard. | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/req/searchable-catalog/mandatory-catalog-properties` | req | The information model describing a searchable catalog SHALL contain all the mandatory properties listed in Table 11. | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/per/searchable-catalog/additional-catalog-properties` | per | A catalog object MAY include zero or more of the optional properties listed in Table 11. | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/req/searchable-catalog/mandatory-record-properties` | req | Each record accessibles via a searchable catalog SHALL include all the mandatory properties listed in Table 8 and Table 9. | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/per/searchable-catalog/additional-record-properties` | per | Each record accessible via a searchable catalog MAY include zero or more of the optional properties listed in Table 8 and Table 9. | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/req/searchable-catalog/filtering` | req | See http://www.opengis.net/spec/ogcapi-records-1/1.0/req/filtering | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/req/searchable-catalog/filtering-conformance` | req | A server’s conformance declaration SHALL be retrieved from the /conformance endpoint as defined in the Declaration of conformance classes clause of the OGC API — Features — Part 1: Core Standard. | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/req/searchable-catalog/mandatory-queryables` | req | The list of queryables SHALL include all the mandatory properties listed in Table 8 and Table 9. | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/per/searchable-catalog/filtering/additional-queryables` | per | Zero or more of the optional properties listed in Table 8 and Table 9, | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/req/searchable-catalog/sorting` | req | See http://www.opengis.net/spec/ogcapi-records-1/1.0/req/sorting | reads | 2 | Searchable flag from conformance and `search`/`data` links |
| `/req/searchable-catalog/sorting-conformance` | req | A server’s conformance declaration SHALL be retrieved from the /conformance endpoint as defined in the Declaration of conformance classes clause of the OGC API — Features — Part 1: Core Standard. | reads | 2 | Searchable flag from conformance and `search`/`data` links |

## local-resources-catalog

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/local-resources-catalog/common` | req | See http://www.opengis.net/spec/ogcapi-records-1/1.0/req/record-core | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resources-catalog/conformance` | req | A server’s conformance declaration SHALL be retrieved from the /conformance endpoint as defined in the Declaration of conformance classes clause of the OGC API — Features — Part 1: Core Standard. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resources-catalog/mandatory-catalog-properties` | req | The information model of the local resources catalog SHALL contain all the mandatory properties listed in Table 11. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/per/local-resources-catalog/additional-catalog-properties` | per | See Table 15 contains a list of recommended additional properties that MAY be added to the information model of a local resources catalog. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/per/local-resources-catalog/other-catalog-properties` | per | A local resources catalog MAY contain any number of other additional properties not listed in Table 11 and Table 15. The meaning of these other additional properties is not specified in this document. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resources-catalog/mandatory-record-properties` | req | Each record accessible via the local resource catalog SHALL contain all the mandatory properties listed in Table 8 and Table 9. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/per/local-resources-catalog/additional-record-properties` | per | See Table 15 table contains a list of recommended additional properties that MAY be added to the information model of a local resources i.e., to enhance its searchability. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/per/local-resources-catalog/other-record-properties` | per | Each local resources i.e., MAY contain any number of other additional properties not listed in Table 8, Table 9 and Table 15. The meaning of these other additional properties is not specified in this document. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resources-catalog/discovery` | req | The links section of a server’s landing page SHALL include one link (relation: http://www.opengis.net/def/rel/ogc/1.0/ogc-catalog) for each API endpoint (e.g., /collections) that has been instrumented to be a local resources cata… | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resources-catalog/query-parameters` | req | The server SHALL, at the local resources endpoint, implement one or more of the Record Core Query Parameters as required to satisfy the server’s search requirements. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resources-catalog/response` | req | A successful execution of the operation SHALL be reported as a response with a HTTP status code 200. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resources-catalog/filtering` | req | See http://www.opengis.net/spec/ogcapi-records-1/1.0/req/filtering | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resources-catalog/sorting-conformance` | req | A server’s conformance declaration SHALL be retrieved from the /conformance endpoint as defined in the Declaration of conformance classes clause of the OGC API — Features — Part 1: Core Standard. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resources-catalog/sorting` | req | See http://www.opengis.net/spec/ogcapi-records-1/1.0/req/sorting | reads | 2 | Mandatory catalog/record properties read tolerantly |

## local-resource-catalog

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/local-resource-catalog/query-parameters/conformance` | req | A server’s conformance declaration SHALL be retrieved from the /conformance endpoint as defined in the Declaration of conformance classes clause of the OGC API — Features — Part 1: Core Standard. | reads | 2 | Mandatory catalog/record properties read tolerantly |
| `/req/local-resource-catalog/filtering-conformance` | req | A server’s conformance declaration SHALL be retrieved from the /conformance endpoint as defined in the Declaration of conformance classes clause of the OGC API — Features — Part 1: Core Standard. | reads | 2 | Mandatory catalog/record properties read tolerantly |

## query-param-profile

| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |
|---|---|---|---|---|---|
| `/req/query-param-profile/definition` | req | A Records API implementation SHALL support the Profile (profile) parameter for the GET operation. | na | later | `profile` parameter: awareness only |
| `/per/query-param-profile/default` | per | The server MAY specify a default value for the query parameter “profile”. | na | later | `profile` parameter: awareness only |
| `/per/query-param-profile/profiles-of-media-type` | per | For any media type that can represent a resource, the server MAY support only a subset of the profiles offered for the resource. | na | later | `profile` parameter: awareness only |
| `/rec/query-param-profile/negotiation` | rec | If the server supports one or more of the requested profile(s) for the media type and resource, these profiles SHOULD be used for the response. | na | later | `profile` parameter: awareness only |
| `/req/query-param-profile/response` | req | The query parameter is not required, that is, omitting the parameter in a request SHALL not result in an error. | na | later | `profile` parameter: awareness only |
| `/rec/query-param-profile/link-header` | rec | The response SHOULD include links to the selected profile(s) in the HTTP response headers. | na | later | `profile` parameter: awareness only |

## Rows with no rule yet (0)

None: every statement has a stance.
