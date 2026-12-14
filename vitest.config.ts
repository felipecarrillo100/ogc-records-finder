import {defineConfig} from "vitest/config";

export default defineConfig({
    test: {
        include: ["test/**/*.test.ts"],
        coverage: {provider: "v8", include: ["src/**/*.ts"], reporter: ["text-summary"],
            // The floor of `npm run test:coverage`; raised as the library grows (Phase 1 sets the first real floor).
            thresholds: {statements: 0, branches: 0, functions: 0, lines: 0}},
    },
});
