import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // The first WebGL draw in a file is slow in CI. It has taken 6 seconds,
    // past Vitest's default limit of 5.
    testTimeout: 30_000,
  },
});
