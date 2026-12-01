import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

export default defineConfig({
  testDir: "tests/browser",
  workers: 1,
  timeout: 45000,
  use: { baseURL: "http://127.0.0.1:4187", browserName: "chromium", screenshot: "only-on-failure" },
  webServer: {
    command: "npm start",
    url: "http://127.0.0.1:4187/api/health",
    reuseExistingServer: false,
    env: {
      DATA_DIR: mkdtempSync(join(tmpdir(), "atlas-browser-")),
      PORT: "4187",
      HOST: "127.0.0.1",
    },
  },
});
