import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    // `server-only` throws outside the react-server condition; neutralize it in unit tests.
    alias: { "server-only": path.resolve(__dirname, "tests/server-only-stub.ts") },
  },
  test: {
    environment: "node",
    // cold imports (mammoth, PGlite WASM) can exceed 5s on a busy machine
    testTimeout: 20_000,
    include: ["src/**/*.test.{ts,tsx}", "tests/db/**/*.test.ts"],
    setupFiles: ["./vitest.setup.ts"],
  },
});
