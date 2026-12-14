import {defineConfig} from "vitest/config";

export default defineConfig({
    test: {
        include: ["test/**/*.test.ts"],
        coverage: {provider: "v8", include: ["src/**/*.ts"], reporter: ["text-summary"],
            // The floor of `npm run test:coverage`: about two points under what was measured at the end of Phase 2 (96.4 / 88.2 / 98.1 / 98.3).
            // Raised as the library grows; never lowered.
            thresholds: {statements: 94, branches: 87, functions: 96, lines: 96}},
    },
});
