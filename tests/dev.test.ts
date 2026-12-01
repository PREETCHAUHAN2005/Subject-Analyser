import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

test(
  "development entry serves the React interface and API together on loopback",
  { timeout: 30000 },
  async (t) => {
    const directory = mkdtempSync(join(tmpdir(), "atlas-dev-"));
    const child = spawn(process.execPath, ["--import", "tsx", "server/start.ts"], {
      env: { ...process.env, DATA_DIR: directory, PORT: "0", HOST: "127.0.0.1" },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    const stopped = once(child, "exit");
    const timer = setTimeout(() => child.kill(), 22000);
    t.after(async () => {
      clearTimeout(timer);
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await stopped;
      rmSync(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    });
    let error = "";
    child.stderr.on("data", (chunk) => {
      error += chunk.toString();
    });
    const lines = createInterface({ input: child.stdout });
    let url = "";
    for await (const line of lines) {
      const match = line.match(/ready at (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        url = match[1];
        break;
      }
    }
    assert.ok(url, "Dev server did not start: " + error);
    const html = await (await fetch(url)).text();
    assert.match(html, /\/@vite\/client/);
    assert.match(html, /\/client\/main\.tsx/);
    const entry = await fetch(url + "/client/main.tsx");
    assert.equal(entry.status, 200);
    assert.match(await entry.text(), /Paper Atlas/);
    const health = await (await fetch(url + "/api/health")).json();
    assert.equal(health.status, "ok");
  },
);
