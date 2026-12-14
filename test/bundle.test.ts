// What a client that imports only the core pulls in. Follows the static imports of src/index.ts: the resolver, the profiles, the test helpers and
// `ogc-cql2` must not be in it (they are separate entry points, or loaded with `import()` only when used).
import {existsSync, readFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {describe, expect, it} from "vitest";

const src = resolve(import.meta.dirname, "..", "src");

function graph(entry: string): {files: Set<string>; packages: Set<string>} {
    const files = new Set<string>(), packages = new Set<string>();
    const visit = (file: string): void => {
        if (files.has(file)) return;
        files.add(file);
        const text = readFileSync(file, "utf8");
        // static imports and re-exports only: `import("...")` is lazy and `import type` is erased, so neither counts
        for (const m of text.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^"'`]*?from\s+"([^"]+)"/gm)) {
            const spec = m[1]!;
            if (spec.startsWith(".")) {
                const ts = resolve(dirname(file), spec.replace(/\.js$/, ".ts"));
                const index = resolve(dirname(file), spec.replace(/\.js$/, ""), "index.ts");
                visit(existsSync(ts) ? ts : index);
            } else packages.add(spec);
        }
        for (const m of text.matchAll(/^\s*import\s+"([^"]+)"/gm)) packages.add(m[1]!);
    };
    visit(entry);
    return {files, packages};
}
const rel = (f: Set<string>) => [...f].map((x) => x.slice(src.length + 1)).sort();

describe("what each entry point pulls in", () => {
    it("the core imports no package at run time, and not the resolver, profiles or testing", () => {
        const {files, packages} = graph(join(src, "index.ts"));
        expect([...packages].filter((p) => !p.startsWith("node:"))).toEqual([]);          // type-only imports are erased and do not count: see the next test
        for (const f of rel(files)) expect(f, f).not.toMatch(/^(resolver|profiles|testing)\//);
    });
    it("`ogc-cql2` is only ever a type in the core's static imports", () => {
        for (const f of graph(join(src, "index.ts")).files) {
            const text = readFileSync(f, "utf8");
            for (const m of text.matchAll(/^\s*import\s+(?!type\b)[^"']*?from\s+"ogc-cql2[^"]*"/gm)) throw new Error(`${f} imports ogc-cql2 at run time: ${m[0]}`);
        }
    });
    it("the resolver is self-contained: it imports the notes, and nothing with a network", () => {
        const {files, packages} = graph(join(src, "resolver", "index.ts"));
        expect([...packages]).toEqual([]);
        for (const f of rel(files)) expect(f, f).not.toMatch(/(^|\/)(transport|connect|search|capabilities)\.ts$/);
    });
});
