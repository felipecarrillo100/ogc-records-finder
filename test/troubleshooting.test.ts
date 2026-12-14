import {readFileSync, readdirSync, statSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it} from "vitest";
import {ERROR_CODES, TOLERANCES} from "../src/index.js";

const root = join(import.meta.dirname, "..");
const doc = readFileSync(join(root, "docs", "troubleshooting.md"), "utf8");

function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? sources(join(dir, f)) : f.endsWith(".ts") ? [join(dir, f)] : []));
}
const noteCodes = (): string[] => {
    const found = new Set<string>();
    for (const f of sources(join(root, "src"))) {
        const text = readFileSync(f, "utf8");
        for (const m of text.matchAll(/\bnote\(\s*"([a-z][a-z.\-]*)"/g)) found.add(m[1]!);
        for (const m of text.matchAll(/\bgone\(\s*"([a-z][a-z.\-]*)"/g)) found.add(m[1]!);
    }
    return [...found].sort();
};

describe("docs/troubleshooting.md", () => {
    it("lists every error code", () => {
        for (const code of ERROR_CODES) expect(doc, code).toContain(`| \`${code}\` |`);
    });
    it("lists every note code the source can produce", () => {
        const codes = noteCodes();
        expect(codes.length).toBeGreaterThan(35);
        for (const code of codes) expect(doc, code).toContain(`| \`${code}\` |`);
    });
    it("lists the note of every tolerance", () => {
        for (const t of TOLERANCES) expect(doc, t.note).toContain(`\`${t.note}\``);
    });
    it("does not list a code that no longer exists", () => {
        // Some notes are chosen by a condition (`cond ? "a" : "b"`), so any string literal of the library that looks like a code counts as known.
        const literals = new Set<string>();
        for (const f of sources(join(root, "src"))) for (const m of readFileSync(f, "utf8").matchAll(/"((?:record|connect|page|catalog|document|filter|search|request|profile|schema|validate|access)\.[a-z][a-z\-]*)"/g)) literals.add(m[1]!);
        const known = new Set<string>([...noteCodes(), ...literals, ...ERROR_CODES]);
        const listed = [...doc.matchAll(/^\| `([a-z][a-z.\-]*)` \|/gm)].map((m) => m[1]!).filter((c) => c !== "code");
        for (const code of listed) expect(known.has(code), code).toBe(true);
    });
});
