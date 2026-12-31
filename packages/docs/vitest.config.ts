import { defineConfig } from "vitest/config";

// Not the site's own Vite config: its plugins aren't needed to test plain modules.
export default defineConfig({
  test: { include: ["src/**/*.test.ts"] },
});
