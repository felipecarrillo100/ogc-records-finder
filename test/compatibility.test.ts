import {readFileSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {describe, expect, it} from "vitest";

const root = join(import.meta.dirname, "..");
const between = (text: string, name: string): string => {
    const a = text.indexOf(`<!-- compat:${name} -->`), b = text.indexOf(`<!-- /compat:${name} -->`);
    return text.slice(a + `<!-- compat:${name} -->`.length, b).trim();
};

describe("docs/compatibility.md", () => {
    it("its verdict tables are the ones the recorded probes give", async () => {
        const doc = readFileSync(join(root, "docs", "compatibility.md"), "utf8");
        const build = (await import(pathToFileURL(join(root, "scripts", "build-compat-table.mjs")).href)) as {coreTable(): string; filterTable(): string};
        expect(between(doc, "core")).toBe(build.coreTable());
        expect(between(doc, "filter")).toBe(build.filterTable());
    });
});
