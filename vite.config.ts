import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  build: {
    outDir: "dist",
  },
  test: {
    // Two test projects (ADR-0005): the game and table logic in Node, and the
    // Worker and Durable Object in the Workers runtime.
    projects: [
      {
        extends: true,
        test: { name: "game", include: ["src/**/*.test.ts"] },
      },
      {
        plugins: [cloudflareTest({ wrangler: { configPath: "./wrangler.jsonc" } })],
        test: { name: "worker", include: ["worker/**/*.test.ts"] },
      },
    ],
  },
});
