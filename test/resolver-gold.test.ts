import {readFileSync} from "node:fs";
import {join} from "node:path";
import {describe, expect, it} from "vitest";
import {readRecord} from "../src/index.js";
import {resolveAccess} from "../src/resolver/index.js";
import type {AccessOption} from "../src/resolver/index.js";
import {FIXTURES} from "./helpers.js";

interface Gold {
    id: string; server: string; record: string; source: string; rel: string | null; type: string | null; title: string | null; href: string; origin: string;
    expect: {skipped?: boolean; kind?: string; role?: string; format?: string; usable?: boolean; reason?: string; recordAlternate?: boolean; any?: boolean};
    labelBasis: string; label2: unknown;
}
export const gold: Gold[] = readFileSync(join(FIXTURES, "gold", "links.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

/** Resolves every record of the gold set and returns, per row, what the resolver said. */
export function resolveGold(): {row: Gold; option: AccessOption | undefined; skipped: boolean}[] {
    const byRecord = new Map<string, Gold[]>();
    for (const g of gold) (byRecord.get(`${g.server}|${g.record}`) ?? byRecord.set(`${g.server}|${g.record}`, []).get(`${g.server}|${g.record}`)!).push(g);
    const out: {row: Gold; option: AccessOption | undefined; skipped: boolean}[] = [];
    for (const rows of byRecord.values()) {
        const links = rows.filter((r) => r.source === "links");
        const props = rows.filter((r) => r.source !== "links");
        const json = {id: rows[0]!.record, properties: {...(props[0] ? {url: props[0].href, type: props[0].title ?? undefined} : {})},
            links: links.map((r) => ({href: r.href, ...(r.rel ? {rel: r.rel} : {}), ...(r.type ? {type: r.type} : {}), ...(r.title ? {title: r.title} : {})}))};
        const rec = readRecord(json, "https://page.invalid/");
        const res = resolveAccess(rec, {propertyUrls: ["url"], includeAlternates: true});
        const all = [...res.options, ...res.alternates];
        links.forEach((row, i) => {
            const option = all.find((o) => o.source.from === "links" && o.source.at === i);
            out.push({row, option, skipped: !option});
        });
        for (const row of props) out.push({row, option: all.find((o) => o.source.from === "properties"), skipped: false});
    }
    return out;
}

describe("the gold set", () => {
    it("is large and honest about how it was labelled", () => {
        expect(gold.length).toBeGreaterThan(500);
        expect(new Set(gold.map((g) => g.server)).size).toBeGreaterThanOrEqual(8);
        expect(gold.every((g) => g.labelBasis === "group-reviewed" && g.label2 === null)).toBe(true);
        expect(new Set(gold.map((g) => g.origin))).toEqual(new Set(["mapevolution-corpus", "own-recording"]));
    });

    it("the resolver gives every row the labelled answer", () => {
        const wrong: string[] = [];
        for (const {row, option, skipped} of resolveGold()) {
            const e = row.expect;
            const where = `${row.id} ${row.server} rel=${row.rel} type=${row.type} ${row.href.slice(0, 90)}`;
            if (e.skipped) { if (!skipped) wrong.push(`${where}: should be skipped, got ${option?.kind}`); continue; }
            if (!option) { wrong.push(`${where}: skipped, expected ${e.kind}`); continue; }
            if (e.recordAlternate !== undefined && option.recordAlternate !== e.recordAlternate) wrong.push(`${where}: recordAlternate ${option.recordAlternate}, expected ${e.recordAlternate}`);
            if (e.any) continue;
            if (option.kind !== e.kind) wrong.push(`${where}: kind ${option.kind}, expected ${e.kind}`);
            else if (option.role !== e.role) wrong.push(`${where}: role ${option.role}, expected ${e.role}`);
            else if (e.format && option.format !== e.format) wrong.push(`${where}: format ${option.format}, expected ${e.format}`);
            else if (e.usable !== undefined && option.usable !== e.usable) wrong.push(`${where}: usable ${option.usable}, expected ${e.usable}`);
            else if (e.reason && option.reason !== e.reason) wrong.push(`${where}: reason ${option.reason}, expected ${e.reason}`);
        }
        expect(wrong).toEqual([]);
    });
});
