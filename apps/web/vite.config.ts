import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The API has no /api prefix: strip it, so cookies stay same-origin in dev.
  server: {
    proxy: {
      // The MCP endpoint and its OAuth endpoints live at the API's root, not under /api.
      ...Object.fromEntries(
        ["/mcp", "/authorize", "/token", "/register", "/.well-known"].map((p) => [
          p,
          { target: "http://localhost:3000", changeOrigin: true },
        ]),
      ),
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test-polyfills.ts", "./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
