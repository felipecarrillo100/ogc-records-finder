// Extracts every requirement, recommendation and permission of OGC API – Records Part 1 (20-004r1) from the
// standard's own HTML page, so the conformance matrix is built from the source and can be rebuilt when it changes.
// Usage: node docs/research/extract-requirements.mjs <path to 20-004r1.html> > docs/research/part1-requirements.json
// (the page: https://docs.ogc.org/is/20-004r1/20-004r1.html)
import {readFileSync} from "node:fs";

const html = readFileSync(process.argv[2], "utf8");
const text = (h) => h.replace(/<br\s*\/?>/g, " ").replace(/<pre[\s\S]*?<\/pre>/g, " [code block] ").replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();

const out = [];
const tableRe = /<table id="((?:req|rec|per)_[^"]+)" class="modspec"[\s\S]*?<\/table>/g;
for (const m of html.matchAll(tableRe)) {
    const t = m[0];
    const title = text((t.match(/<a class="header"[^>]*>([\s\S]*?)<\/a>/) ?? [])[1] ?? "");
    const rows = [...t.matchAll(/<tr><th[^>]*scope="row">([\s\S]*?)<\/th><td[^>]*>([\s\S]*?)<\/td><\/tr>/g)].map((r) => [text(r[1]), text(r[2])]);
    const get = (k) => rows.find(([a]) => a === k)?.[1] ?? "";
    out.push({
        kind: m[1].slice(0, 3), anchor: m[1], title, identifier: get("Identifier"), includedIn: get("Included in"),
        statements: rows.filter(([a]) => /^[A-Z]$/.test(a)).map(([a, b]) => ({label: a, text: b})),
    });
}
console.log(JSON.stringify(out, null, 1));
