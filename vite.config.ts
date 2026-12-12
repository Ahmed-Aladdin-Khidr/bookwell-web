import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  base: "/app/",
  // The pinned SDK is already portable ESM; avoid stale prebundled Git exports.
  optimizeDeps: { exclude: ["@aladdin/bookwell-contract/client"] },
  test: { environment: "jsdom", setupFiles: ["./src/test/setup.ts"] },
  build: { sourcemap: false },
});
