import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // Switch to jsdom (and add React Testing Library) with the first component test.
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.mts"],
  },
});
