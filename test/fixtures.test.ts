// The recorded public servers must stay usable: every fixture loads, replays to what it recorded, and the refusals the
// field really sent are read into sensible errors. If a fixture is regenerated and one of these breaks, the reading
// of real servers has a hole.
import {describe, expect, it} from "vitest";
import {RecordsError, createTransport} from "../src/index.js";
import {replayFetch} from "../src/testing/index.js";
import {allFixtures} from "./helpers.js";

const fixtures = allFixtures();

describe("the recorded servers", () => {
    it("there is one fixture for each public server of the spikes", () => {
        expect(fixtures.map((f) => f.server)).toEqual(["archub", "cubewerx", "geonetwork5", "pycsw", "pygeoapi", "wis2gdc"]);
    });
    it("none is synthetic, and each says where it came from", () => {
        for (const f of fixtures) {
            expect(f.synthetic).toBeUndefined();
            expect(f.source).toMatch(/^https:\/\//);
            expect(f.entries.length).toBeGreaterThan(15);
        }
    });

    for (const f of fixtures) {
        describe(f.server, () => {
            const replay = replayFetch(f);
            const t = createTransport(f.source, {fetch: replay});

            it("replays every entry to the status it recorded", async () => {
                for (const e of f.entries) {
                    const r = await t.request(e.url, {method: e.method as "GET", allowStatus: true});
                    expect(r.status, e.url).toBe(e.status);
                }
            });

            it("reads every refusal it recorded into a RecordsError with a code and, for a body, a bounded description", async () => {
                const refusals = f.entries.filter((e) => e.status >= 400);
                for (const e of refusals) {
                    let err: unknown;
                    try { await t.request(e.url, {method: e.method as "GET"}); } catch (x) { err = x; }
                    expect(err, e.url).toBeInstanceOf(RecordsError);
                    const re = err as RecordsError;
                    expect(re.status).toBe(e.status);
                    expect(re.excerpt === undefined || re.excerpt.length <= 300, e.url).toBe(true);
                    expect(re.excerpt ?? "").not.toMatch(/<[a-z]/i);          // no markup survives in an excerpt
                    expect(JSON.parse(JSON.stringify(re.toJSON()))).toEqual(re.toJSON());
                }
            });

            it("the discovery documents are JSON", async () => {
                const landing = f.entries.find((e) => e.comment === "spike landing-accept");
                expect(landing, "a recorded landing page").toBeDefined();
                const {data} = await t.json<{links?: unknown[]}>(landing!.url);
                expect(Array.isArray(data.links)).toBe(true);
            });
        });
    }
});
