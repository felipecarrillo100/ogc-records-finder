import {defineConfig} from "vitest/config";

export default defineConfig({
    test: {
        include: ["test/**/*.test.ts"],
        coverage: {provider: "v8", include: ["src/**/*.ts"], reporter: ["text-summary"],
            // The floor of `npm run test:coverage`: about two points under what was measured at the end of Phase 1 (95.9 / 86.3 / 97.5 / 96.8).
            // Raised as the library grows; never lowered.
            thresholds: {statements: 93, branches: 84, functions: 95, lines: 94}},
    },
});
