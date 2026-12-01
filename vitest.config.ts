import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/**/*.test.ts", "puzzles/**/check.test.ts"],
    environment: "node",
    passWithNoTests: true,
    // Some factory tests start real child processes; give them room on a busy machine.
    testTimeout: 20_000,
  },
});
