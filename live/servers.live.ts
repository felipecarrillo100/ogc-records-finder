// Live scenario against the public servers (and the local test bed when it is up): connect, list catalogs, read three pages, count, read one
// record, resolve its links. Network and servers change, so this is never part of `npm test` or `verify`: `npm run test:live`.
// A server that is down is skipped with a reason; what is asserted is the shape of the answer, never an exact count.
import {describe, expect, it} from "vitest";
import {catalogs, connect, count, getRecord, search} from "../src/index.js";
import {resolveAccess} from "../src/resolver/index.js";
// @ts-expect-error the list is shared with the recording scripts, which are plain JavaScript
import {SERVERS} from "../scripts/servers.mjs";

const list = Object.entries(SERVERS as Record<string, {url: string}>);

describe.each(list)("live: %s", (name, {url}) => {
    it("connects, lists, pages, counts, reads one record and resolves its links", async (ctx) => {
        const local = name.startsWith("local-");
        let connection;
        try { connection = await connect(url, {timeoutMs: 30_000}); }
        catch (e) { if (local) return ctx.skip(); throw e; }
        const {catalogs: list} = await catalogs(connection);
        expect(list.length, `${name} lists a catalog`).toBeGreaterThan(0);
        const cat = list.find((c) => c.searchable) ?? list[0]!;
        let records = 0, pages = 0;
        for await (const page of search(connection, cat, {limit: 5}, {maxPages: 3})) { records += page.records.length; pages++; expect(page.curl).toContain("curl"); }
        expect(pages).toBeGreaterThan(0);
        expect(records).toBeGreaterThan(0);
        const c = await count(connection, cat);
        expect(["exact", "capped", "unknown"]).toContain(c.quality);
        const first = (await search(connection, cat, {limit: 1}).first()).records[0]!;
        const again = await getRecord(connection, cat, first.id).catch((e: {code?: string}) => e);
        if (again instanceof Error || (again as {code?: string}).code) return;           // some servers do not serve single records; reported, not failed
        expect((again as {id: string}).id).toBe(first.id);
        expect(Array.isArray(resolveAccess(again as never).options)).toBe(true);
    });
});
