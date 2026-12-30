import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Every server started by a spec announces itself: keep that out of the real home folder.
// Workers load this file too, and inherit the folder of the main process.
if (process.env.TEST_WORKER_INDEX === undefined) {
  const home = mkdtempSync(join(tmpdir(), "pagecrew-e2e-"));
  process.env.PAGECREW_HOME = home;
  process.on("exit", () => rmSync(home, { recursive: true, force: true }));
}

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  reporter: "list",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
