import { existsSync } from "node:fs";
import { resolve } from "node:path";
import express from "express";
import { makeApp } from "./app.ts";
import { Store } from "./storage.ts";
import { seedDemo } from "./demo.ts";

if (existsSync(".env")) process.loadEnvFile(".env");
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
const store = new Store(resolve(process.env.DATA_DIR || "data"));
store.pruneUploads();
seedDemo(store);
const app = makeApp(store,process.env.OPENROUTER_API_KEY);
if (process.argv.includes("--production")) {
  const dist = resolve("dist");
  if (!existsSync(resolve(dist,"index.html"))) throw new Error("Run npm run build before npm start.");
  app.use(express.static(dist));
  app.get("/{*path}",(_req,res) => res.sendFile(resolve(dist,"index.html")));
} else {
  const { createServer } = await import("vite");
  const vite = await createServer({server:{middlewareMode:true,hmr:false},appType:"spa"});
  app.use(vite.middlewares);
}
const server = app.listen(port,host,() => console.log("Paper Atlas is ready at http://" + host + ":" + port));
function close() { server.close(() => { store.db.close();process.exit(0); }); }
process.once("SIGINT",close);process.once("SIGTERM",close);
