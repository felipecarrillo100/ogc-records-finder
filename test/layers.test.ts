// The layers only look downward (docs/ARCHITECTURE-draft.md section 3), and the resolver is pure: it imports no transport, no
// connection, no search. This reads the imports of the sources, so a change that breaks either is a failing test.
import {readdirSync, readFileSync, statSync} from "node:fs";
import {dirname, join, relative, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {describe, expect, it} from "vitest";

const src = resolve(dirname(fileURLToPath(import.meta.url)), "..", "src");
function files(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : f.endsWith(".ts") ? [join(dir, f)] : []));
}
function importsOf(file: string): string[] {
    const text = readFileSync(file, "utf8");
    return [...text.matchAll(/(?:import|export)[^;]*?from\s+"(\.[^"]+)"/g)].map((m) => relative(src, resolve(dirname(file), m[1]!.replace(/\.js$/, ".ts"))).replace(/\\/g, "/"));
}

describe("layers", () => {
    const all = files(src);
    it("nothing outside the resolver imports it, so a client that does not use it never loads it", () => {
        const offenders = all.filter((f) => !relative(src, f).startsWith("resolver/")).filter((f) => importsOf(f).some((i) => i.startsWith("resolver/")));
        expect(offenders.map((f) => relative(src, f))).toEqual([]);
    });
    it("nothing outside the profiles imports them", () => {
        const offenders = all.filter((f) => !relative(src, f).startsWith("profiles/")).filter((f) => importsOf(f).some((i) => i.startsWith("profiles/")));
        expect(offenders.map((f) => relative(src, f))).toEqual([]);
    });
    it("the resolver is pure: it imports only notes, links and the record's type", () => {
        const allowed = new Set(["notes.ts", "links.ts", "record.ts"]);
        const bad: string[] = [];
        for (const f of all.filter((x) => relative(src, x).startsWith("resolver/"))) {
            for (const i of importsOf(f)) if (!i.startsWith("resolver/") && !allowed.has(i)) bad.push(`${relative(src, f)} imports ${i}`);
        }
        expect(bad).toEqual([]);
    });
    it("the testing helpers do not import the connection, catalogs or search", () => {
        const bad: string[] = [];
        for (const f of all.filter((x) => relative(src, x).startsWith("testing/"))) for (const i of importsOf(f)) if (/^(connect|catalogs|search)\.ts$/.test(i)) bad.push(`${relative(src, f)} imports ${i}`);
        expect(bad).toEqual([]);
    });
});
