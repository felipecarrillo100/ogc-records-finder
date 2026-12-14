// Records the capability probes of every server of the scenario list: test/fixtures/probes/<server>.json (requests and answers) and the
// verdicts they gave. The tests replay the requests and check the verdicts, so a change to a probe is a visible diff.
//   npm run build && node scripts/record-probes.mjs [server ...]      (FILTER=1 for the CQL2 filter probes)       (local servers need `npm run testbed:up`)
import {mkdirSync, writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {PROBED_FILTER, catalogs, connect, probe} from "../lib/index.js";
import {recordFetch} from "../lib/testing/index.js";
import {SERVERS} from "./servers.mjs";

const FILTER = process.env.FILTER === "1";      // FILTER=1 records the filter probes (test/fixtures/probes-filter) instead of the core ones
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "test", "fixtures", FILTER ? "probes-filter" : "probes");
mkdirSync(out, {recursive: true});
const wanted = process.argv.slice(2);
for (const [name, {url}] of Object.entries(SERVERS)) {
    if (wanted.length && !wanted.includes(name)) continue;
    const fetch = recordFetch({server: name, source: url, recordedAt: "2026-12-13", maxFeatures: 100, maxString: 400});
    try {
        const conn = await connect(url, {fetch});
        const cat = (await catalogs(conn)).catalogs.find((c) => c.searchable) ?? (await catalogs(conn)).catalogs[0];
        const caps = await probe(conn, cat, FILTER ? PROBED_FILTER : undefined);
        const fx = fetch.fixture();
        fx.scenario = {catalog: cat.id, verdicts: Object.fromEntries(caps.map((c) => [c.name, c.verified]))};
        writeFileSync(join(out, `${name}.json`), JSON.stringify(fx, null, 1));
        console.log("ok  ", name, JSON.stringify(fx.scenario.verdicts));
    } catch (e) {
        console.log("FAIL", name, e.code ?? e.message, e.status ?? "", e.params?.serverMessage ?? "");
    }
}
