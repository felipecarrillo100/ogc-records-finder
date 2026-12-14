// The API surface: what `ogc-records-finder` and `ogc-records-finder/testing` export, and the fields and members of every interface,
// class and object type among them. Compared with a committed list (api/ogc-records-finder.api.txt), so a change to the surface is a
// diff someone makes on purpose: UPDATE_API=1 npx vitest run test/api-surface.test.ts rewrites the list. Until 1.0.0 the list may
// change in any release; from 1.0.0 it is frozen (docs/ARCHITECTURE-draft.md, D17).
import {existsSync, readFileSync, writeFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import ts from "typescript";
import {expect, it} from "vitest";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENTRIES: [string, string][] = [["ogc-records-finder", "src/index.ts"], ["ogc-records-finder/resolver", "src/resolver/index.ts"], ["ogc-records-finder/profiles", "src/profiles/index.ts"], ["ogc-records-finder/testing", "src/testing/index.ts"]];

function surface(): string {
    const program = ts.createProgram(ENTRIES.map(([, file]) => join(root, file)), {target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler, strict: true, noEmit: true, skipLibCheck: true, types: []});
    const checker = program.getTypeChecker();
    const lines: string[] = [];
    const ours = (s: ts.Symbol) => (s.declarations ?? []).some((d) => d.getSourceFile().fileName.startsWith(join(root, "src")));
    const internal = (s: ts.Symbol) => (s.declarations ?? []).some((d) => ts.getJSDocTags(d).some((t) => t.tagName.text === "internal"));
    const hidden = (s: ts.Symbol) => s.name.startsWith("_") || internal(s)
        || (s.declarations ?? []).some((d) => (ts.getCombinedModifierFlags(d as ts.Declaration) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) !== 0);
    const byName = (a: ts.Symbol, b: ts.Symbol) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const [name, file] of ENTRIES) {
        const module = checker.getSymbolAtLocation(program.getSourceFile(join(root, file))!)!;
        const exports = checker.getExportsOfModule(module).sort(byName);
        const resolved = exports.map((e) => [e, e.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(e) : e] as const).filter(([, target]) => !internal(target));
        lines.push(`## ${name}`);
        for (const [e, target] of resolved) {
            const value = (target.flags & ts.SymbolFlags.Value) !== 0;
            lines.push(`${value ? (target.flags & ts.SymbolFlags.Class ? "class" : target.flags & ts.SymbolFlags.Function ? "function" : "const") : "type"} ${e.name}`);
        }
        lines.push("");
        for (const [e, target] of resolved) {
            if (!(target.flags & (ts.SymbolFlags.Class | ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias))) continue;
            const type = checker.getDeclaredTypeOfSymbol(target);
            if (type.isUnion()) continue;
            const members = checker.getPropertiesOfType(type).filter(ours).filter((p) => !hidden(p));
            const statics = target.flags & ts.SymbolFlags.Class
                ? checker.getPropertiesOfType(checker.getTypeOfSymbol(target)).filter(ours).filter((p) => p.name !== "prototype" && !hidden(p)) : [];
            if (!members.length && !statics.length) continue;
            lines.push(`### ${e.name}`);
            for (const p of statics.sort(byName)) lines.push(`static ${p.name}`);
            for (const p of members.sort(byName)) lines.push(`${p.name}${p.flags & ts.SymbolFlags.Optional ? "?" : ""}`);
            lines.push("");
        }
    }
    return lines.join("\n");
}

it("the API surface is what api/ogc-records-finder.api.txt says", () => {
    const file = join(root, "api/ogc-records-finder.api.txt");
    const now = surface();
    if (process.env.UPDATE_API || !existsSync(file)) writeFileSync(file, now);
    expect(now.split("\n")).toEqual(readFileSync(file, "utf8").split("\n"));
}, 120_000);
