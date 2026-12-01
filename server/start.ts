import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import express from "express";
import type { ViteDevServer } from "vite";
import { makeApp } from "./app.ts";
import { Store } from "./storage.ts";
import { seedDemo } from "./demo.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
const store = new Store(resolve(process.env.DATA_DIR || "data"));
store.pruneUploads();
seedDemo(store);
const app = makeApp(store, process.env.OPENROUTER_API_KEY);
const server = createServer(app);
let vite: ViteDevServer | undefined;
if (process.argv.includes("--production")) {
  const dist = resolve("dist");
  if (!existsSync(resolve(dist, "index.html")))
    throw new Error("Run npm run build before npm start.");
  app.use(express.static(dist));
  app.get("/{*path}", (_req, res) => res.sendFile(resolve(dist, "index.html")));
} else {
  const { createServer: createViteServer } = await import("vite");
  vite = await createViteServer({
    server: { middlewareMode: true, hmr: { server } },
    appType: "spa",
  });
  app.use(vite.middlewares);
}
server.listen(port, host, () => {
  const address = server.address();
  console.log(
    "Paper Atlas is ready at http://" +
      host +
      ":" +
      (typeof address === "object" && address ? address.port : port),
  );
});
async function close() {
  await vite?.close();
  server.close(() => {
    store.db.close();
    process.exit(0);
  });
}
process.once("SIGINT", close);
process.once("SIGTERM", close);
