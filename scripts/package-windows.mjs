import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

if (process.platform !== "win32" || process.arch !== "x64") {
  throw new Error("Build this package with 64-bit Node.js on Windows.");
}
const root = fileURLToPath(new URL("../", import.meta.url));
const bundle = mkdtempSync(join(tmpdir(), "Paper Atlas Windows-"));
const shippedNode = join(bundle, "node.exe");
for (const file of ["dist", "server", "shared", "package.json", "package-lock.json", ".env.example"]) {
  cpSync(join(root, file), join(bundle, file), { recursive: true });
}
copyFileSync(join(root, "packaging", "Start-Paper-Atlas.cmd"), join(bundle, "Start-Paper-Atlas.cmd"));
copyFileSync(process.execPath, shippedNode);
const distributionLicense = join(dirname(process.execPath), "LICENSE");
if (existsSync(distributionLicense)) {
  copyFileSync(distributionLicense, join(bundle, "NODE-LICENSE.txt"));
} else {
  const license = await fetch("https://raw.githubusercontent.com/nodejs/node/" + process.version + "/LICENSE");
  if (!license.ok) throw new Error("Could not include the license for the bundled Node.js version.");
  writeFileSync(join(bundle, "NODE-LICENSE.txt"), await license.text());
}
writeFileSync(join(bundle, "Read-me-first.txt"), [
  "Paper Atlas for Windows x64", "", "Extract the entire ZIP to a folder on your computer.",
  "Double-click Start-Paper-Atlas.cmd and open the local address printed in its window.",
  "Keep the window open while studying. Press Ctrl+C in the window to stop the app.",
  "", "Your sources and saved answers are stored in %LOCALAPPDATA%\\PaperAtlas.",
  "To back up your workspace, stop Paper Atlas and copy that entire folder.",
  "Create a subject to import your materials. The built-in OOSD workspace contains sample data.",
  "", "Optional hosted mode: create a .env file next to the launcher with OPENROUTER_API_KEY.",
  "The standard workflow needs no key or internet connection.", ""
].join("\r\n"));
const npmCli = process.env.npm_execpath || join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
const install = spawnSync(process.execPath, [npmCli, "ci", "--omit=dev", "--no-audit", "--no-fund"], {
  cwd: bundle, stdio: "inherit", windowsHide: true
});
if (install.error || install.status !== 0) throw install.error || new Error("Runtime dependency installation failed.");

// Use the executable and dependencies shipped to the student, from a clean workspace.
const data = mkdtempSync(join(tmpdir(), "atlas-package-check-"));
const child = spawn(shippedNode, ["--import", "tsx", "server/start.ts", "--production"], {
  cwd: bundle, env: { ...process.env, HOST: "127.0.0.1", PORT: "0", DATA_DIR: data },
  stdio: ["ignore", "pipe", "inherit"], windowsHide: true
});
const stopped = once(child, "exit");
const timeout = setTimeout(() => child.kill(), 25000);
try {
  let url = "";
  const lines = createInterface({ input: child.stdout });
  for await (const line of lines) {
    const match = line.match(/ready at (http:\/\/127\.0\.0\.1:\d+)/);
    if (match) { url = match[1]; break; }
  }
  assert.ok(url, "Packaged server did not start.");
  const page = await (await fetch(url)).text();
  assert.match(page, /Paper Atlas/);
  const asset = page.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset);
  assert.equal((await fetch(url + asset)).status, 200);
  const subjects = await (await fetch(url + "/api/subjects")).json();
  const sample = subjects.find(s => s.demo === 1);
  assert.ok(sample);
  const response = await fetch(url + "/api/subjects/" + sample.id + "/answer", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question: "What is encapsulation?" })
  });
  const answer = await response.json();
  assert.equal(answer.mode, "extractive");
  assert.equal(answer.points[0].page, 2);
  assert.match(answer.points[0].quote, /encapsulation/i);
  console.log("Portable Windows build started and answered with the expected source page.");
} finally {
  clearTimeout(timeout);
  if (child.exitCode === null && child.signalCode === null) child.kill();
  await stopped;
  rmSync(data, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 });
}
if (process.env.GITHUB_OUTPUT) {
  appendFileSync(process.env.GITHUB_OUTPUT, "directory=" + resolve(bundle) + "\n");
}
console.log("Built " + basename(bundle) + " at " + bundle);
