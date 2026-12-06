import { defineConfig } from "@playwright/test";
import base from "./playwright.config";
// Renders README media from the mocked app: npx playwright test --config playwright.capture.config.ts
export default defineConfig({
  ...base,
  testMatch: "*.capture.ts",
  workers: 1,
  outputDir: "test-results/capture",
  use: {
    ...base.use,
    deviceScaleFactor: 2,
    video: { mode: "on", size: { width: 1180, height: 780 } },
  },
});
