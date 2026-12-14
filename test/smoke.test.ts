import {expect, it} from "vitest";
import {PACKAGE_NAME} from "../src/index.js";

it("the package is wired: it builds, imports and runs under vitest", () => {
    expect(PACKAGE_NAME).toBe("ogc-records-finder");
});
