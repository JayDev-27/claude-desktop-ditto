import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "zz-duo.capture.ts",
  use: { colorScheme: "dark", baseURL: "http://127.0.0.1:1441" },
  webServer: { command: "npm run dev -- --port 1441 --strictPort", cwd: "/Users/jatin/Projects/codex-claude-desktop", url: "http://127.0.0.1:1441", reuseExistingServer: true },
});
