import {defineConfig} from "vitest/config";

/** Live tests against public Records servers and the local test bed: `npm run test:live`. Not part of `npm test` or `verify` (network, slow). */
export default defineConfig({
    test: {include: ["live/**/*.live.ts"], testTimeout: 120_000, hookTimeout: 60_000},
});
