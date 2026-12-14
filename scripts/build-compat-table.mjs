// Builds the verdict tables of docs/compatibility.md from the recorded probes (test/fixtures/probes and probes-filter), so the document and the
// recordings cannot disagree: test/compatibility.test.ts rebuilds them and compares. Run `node scripts/build-compat-table.mjs` to print them.
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures");
export const SERVERS = ["pygeoapi", "pycsw", "cubewerx", "geonetwork5", "archub", "wis2gdc", "local-pygeoapi", "local-pycsw"];
export const CORE = ["bbox", "datetime", "q", "type", "ids", "sortby", "limit-cap", "numberMatched"];
export const FILTER = ["filter-text", "cql-like", "cql-in", "cql-null", "cql-casei", "cql-spatial", "cql-temporal"];
const MARK = {worked: "worked", ignored: "**ignored**", refused: "**refused**", failed: "**failed**", untested: "untested"};

const load = (dir, s) => JSON.parse(readFileSync(join(root, dir, `${s}.json`), "utf8")).scenario.verdicts;
export function table(dir, names) {
    const rows = [`| Server | ${names.map((n) => `\`${n}\``).join(" | ")} |`, `|---|${names.map(() => "---").join("|")}|`];
    for (const s of SERVERS) { const v = load(dir, s); rows.push(`| ${s} | ${names.map((n) => MARK[v[n]] ?? "n/a").join(" | ")} |`); }
    return rows.join("\n");
}
export const coreTable = () => table("probes", CORE);
export const filterTable = () => table("probes-filter", FILTER);

if (process.argv[1] === fileURLToPath(import.meta.url)) { console.log(coreTable()); console.log(); console.log(filterTable()); }
