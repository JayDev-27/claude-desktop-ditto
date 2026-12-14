import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  workers: 2,
  use: {
    viewport: { width: 1180, height: 780 },
    colorScheme: "dark",
    baseURL: "http://127.0.0.1:1441",
  },
  webServer: {
    command: "npm run dev -- --port 1441 --strictPort --bypass-lock",
    url: "http://127.0.0.1:1441",
    reuseExistingServer: false,
  },
});
