import {readdirSync, readFileSync} from "node:fs";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import type {Fixture} from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
/** Where the fixtures live. */
export const FIXTURES = resolve(here, "fixtures");
/** The directory of the recorded public-server fixtures. */
export const SERVER_FIXTURES = join(FIXTURES, "servers");

/** Loads one recorded-server fixture by name (`pygeoapi`, `pycsw`...). */
export function loadFixture(server: string): Fixture {
    return JSON.parse(readFileSync(join(SERVER_FIXTURES, `${server}.json`), "utf8")) as Fixture;
}

/** Every recorded-server fixture. */
export function allFixtures(): Fixture[] {
    return readdirSync(SERVER_FIXTURES).filter((f) => f.endsWith(".json")).sort().map((f) => loadFixture(f.replace(/\.json$/, "")));
}

/** A hand-made fixture. Always labelled synthetic. */
export function synthetic(server: string, entries: Fixture["entries"]): Fixture {
    return {server, source: "synthetic", synthetic: true, entries};
}

/** A JSON answer for {@link synthetic}. */
export function jsonEntry(url: string, body: unknown, status = 200, contentType = "application/json"): Fixture["entries"][number] {
    return {method: "GET", url, status, headers: {"content-type": contentType}, body: typeof body === "string" ? body : JSON.stringify(body)};
}
