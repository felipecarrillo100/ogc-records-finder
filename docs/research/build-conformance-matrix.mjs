// Builds docs/research/conformance-matrix.md from part1-requirements.json (see extract-requirements.mjs).
// Every statement of the standard becomes a row; the "stance" and "phase" columns say what a *client* does with it.
// The stance rules below are reviewed by hand: change a rule here, rebuild, and the matrix follows.
import {readFileSync, writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const items = JSON.parse(readFileSync(join(here, "part1-requirements.json"), "utf8"));

// stance: sends = we must build this correctly; reads = we rely on / tolerate it in responses; na = constrains servers only
// phase: the plan phase that implements and tests it. First matching prefix wins.
const RULES = [
    ["/record-core-query-parameters/", "sends", "2 (built), 4 (verified per server)", "Request builder; parameters are capabilities, probed in Phase 4"],
    ["/record-core/time-", "reads", "2", "Record `time` read in every measured shape; precision kept"],
    ["/record-core/", "reads", "2", "Record model: lossless original, derived helpers, tolerant reading"],
    ["/record-collection/", "reads", "2", "Catalog (collection) model: extent, itemType, links"],
    ["/records-api/", "reads", "2", "Connect and discovery; resource names by `rel`, not by path"],
    ["/core/", "sends", "2", "Paging by `next` only, `limit`, `bbox`, `datetime` encoding; unknown/invalid parameter behaviour recorded as capability facts"],
    ["/local-resource-catalog", "reads", "2", "Mandatory catalog/record properties read tolerantly"],
    ["/local-resources-catalog", "reads", "2", "Mandatory catalog/record properties read tolerantly"],
    ["/searchable-catalog/", "reads", "2", "Searchable flag from conformance and `search`/`data` links"],
    ["/crawlable-catalog/", "reads", "2 (flag), later (deep crawl)", "Crawlable flag and lazy crawl with depth and count limits"],
    ["/autodiscover", "reads", "2", "Autodiscovery link used when present; never required"],
    ["/sorting/", "sends", "5", "`sortby` from the sortables document, else verified"],
    ["/record-filtering/", "sends", "5", "CQL2 text and JSON encodings; JSON only where a probe proves it (extension for POST)"],
    ["/record-filter/", "sends", "5", "`filter`, `filter-lang`, `filter-crs`; CQL2 via ogc-cql2; operator-level capabilities"],
    ["/filter/", "sends", "5", "Same as record-filter (Features Part 3 referenced)"],
    ["/features-filter/", "sends", "5", "Queryables link and filtering (Features Part 3)"],
    ["/cql-filter", "sends", "5", "CQL2 conformance reading"],
    ["/filtering", "sends", "5", "Filtering conformance reading"],
    ["/json/", "reads", "2", "We read JSON only; response content profiles tolerated"],
    ["/html/", "na", "-", "We never request or parse HTML"],
    ["/oas30/", "na", "-", "We do not read the OpenAPI definition; behaviour is probed, not assumed"],
    ["/query-param-profile/", "na", "later", "`profile` parameter: awareness only"],
];
const rule = (id) => RULES.find(([p]) => id.includes(p)) ?? ["", "review", "?", "No rule matched: review by hand"];
const cell = (s) => s.replace(/\|/g, "\\|");
const short = (s, n = 230) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

const byClass = new Map();
for (const it of items) {
    const parts = it.identifier.split("/").filter(Boolean);       // ["req","record-core","links"]
    const cls = parts[1] ?? "?";
    (byClass.get(cls) ?? byClass.set(cls, []).get(cls)).push(it);
}

const lines = [];
lines.push("# OGC API – Records Part 1 (20-004r1): conformance matrix");
lines.push("");
lines.push("**Source:** the standard's own page, `https://docs.ogc.org/is/20-004r1/20-004r1.html` (extracted by `extract-requirements.mjs`, 2026-12-13). Part 1: submission 2025-01-08, approval 2025-04-07, publication 2025-05-02 (as checked by us and by MapEvolution).");
lines.push("");
lines.push(`**Rows:** ${items.length} normative statements (${items.filter((i) => i.kind === "req").length} requirements, ${items.filter((i) => i.kind === "rec").length} recommendations, ${items.filter((i) => i.kind === "per").length} permissions), grouped by requirements class.`);
lines.push("");
lines.push("**How to read it.** The standard constrains *servers*. For a client, a row means one of three things (column *Stance*): **sends** (our request must be correct), **reads** (we rely on it, and tolerate servers that do not follow it), **na** (a server-only concern). *Phase* is the plan phase that implements and tests it. A requirement is never assumed honoured: servers are probed (Phase 4), because the field disagrees with the standard (spikes/FINDINGS.md).");
lines.push("");
lines.push("**Known inconsistencies in the standard** (found while reading; we match conformance classes by family and prefix, never by one exact URI): conformance class names differ between tables and tests; `itemType` is shown as an array in places but a string cannot validate as one; `q` and `sortby` may move to Features; several class names (`searchable-catalogue` / `searchable-catalog`, `records-api` / `record-api`) are spelled both ways.");
lines.push("");
for (const [cls, rows] of byClass) {
    const r0 = rule(rows[0].identifier);
    lines.push(`## ${cls}`);
    lines.push("");
    lines.push("| Identifier | Kind | Statement (first, shortened) | Stance | Phase | How we handle it |");
    lines.push("|---|---|---|---|---|---|");
    for (const it of rows) {
        const [, stance, phase, how] = rule(it.identifier);
        const first = it.statements[0]?.text ?? "";
        lines.push(`| \`${it.identifier}\` | ${it.kind} | ${cell(short(first))} | ${stance} | ${phase} | ${cell(how)} |`);
    }
    lines.push("");
}
const review = items.filter((i) => rule(i.identifier)[1] === "review");
lines.push(`## Rows with no rule yet (${review.length})`);
lines.push("");
lines.push(review.length ? review.map((i) => `- \`${i.identifier}\``).join("\n") : "None: every statement has a stance.");
writeFileSync(join(here, "conformance-matrix.md"), lines.join("\n") + "\n");
console.log(`${items.length} rows, ${byClass.size} classes, ${review.length} to review`);
