import express, { type Request, type Response, type NextFunction } from "express";
import { basename, join } from "node:path";
import { createHash } from "node:crypto";
import { Store, InputError } from "./storage.ts";
import { readPages } from "./read-file.ts";
import { answer } from "./answers.ts";
import type { Kind, QuestionDraft, Subject } from "../shared/types.ts";

function str(value: unknown, max: number, label: string, required = true) {
  if (value === undefined || value === null) value = "";
  if (typeof value !== "string" || value.trim().length > max || (required && !value.trim()))
    throw new InputError(400, "Enter a valid " + label + " (up to " + max + " characters).");
  return value.trim();
}
function integer(v: unknown, min: number, max: number, label: string) {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw new InputError(400, "Invalid " + label + ".");
  return n;
}
function id(v: unknown) {
  return integer(v, 1, Number.MAX_SAFE_INTEGER, "identifier");
}
function draft(body: Partial<QuestionDraft>, maxPage: number): QuestionDraft {
  return {
    page: integer(body.page, 1, maxPage, "source page"),
    label: str(body.label, 32, "question label", false),
    text: str(body.text, 3000, "question"),
    topic: str(body.topic, 120, "topic"),
    marks:
      body.marks == null || String(body.marks).trim() === ""
        ? null
        : integer(body.marks, 0, 200, "marks"),
    reviewed: integer(body.reviewed, 0, 1, "review status"),
  };
}
export function makeApp(store: Store, key?: string) {
  const app = express();
  app.disable("x-powered-by");
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    // This is a private, single-user process. Restrict browser writes to the same origin.
    const origin = req.get("origin");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && origin) {
      let host = "";
      try {
        host = new URL(origin).host;
      } catch {}
      if (host !== req.get("host")) {
        res.status(403).json({ error: "Use the application’s own tab to make changes." });
        return;
      }
    }
    next();
  });
  app.use("/api", express.json({ limit: "512kb" }));
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.get("/api/subjects", (_req, res) => {
    res.json(
      store.all<Subject>(
        "SELECT id,name,code,demo FROM subjects ORDER BY demo,name COLLATE NOCASE,id",
      ),
    );
  });
  app.post("/api/subjects", (req, res) => {
    res
      .status(201)
      .json(
        store.createSubject(
          str(req.body?.name, 90, "subject name"),
          str(req.body?.code, 20, "course code", false),
        ),
      );
  });
  const base = "/api/subjects/:subject";
  app.get(base, (req, res) => {
    res.json(store.workspace(req.params.subject, Boolean(key)));
  });
  app.post(
    base + "/files",
    express.raw({ type: "application/octet-stream", limit: "20mb" }),
    async (req, res) => {
      const subject = store.subject(String(req.params.subject));
      if (subject.demo) throw new InputError(400, "Create a subject to upload your own materials.");
      if (!Buffer.isBuffer(req.body)) throw new InputError(415, "Choose a PDF or UTF-8 text file.");
      const name = basename(str(req.query.name, 180, "filename").replaceAll("\\", "/"));
      const kind = req.query.kind;
      if (kind !== "paper" && kind !== "notes")
        throw new InputError(400, "Choose notes or past paper.");
      if (!/\.(?:pdf|txt)$/i.test(name))
        throw new InputError(415, "Supported files are PDF and TXT.");
      const pdf = /\.pdf$/i.test(name);
      const year = req.query.year ? integer(req.query.year, 1900, 2200, "paper year") : null;
      const unit = str(req.query.unit, 40, "unit", false);
      const digest = createHash("sha256").update(req.body).digest("hex");
      const old = store.one<{ id: number; kind: Kind }>(
        "SELECT id,kind FROM documents WHERE subject=? AND hash=?",
        subject.id,
        digest,
      );
      if (old && old.kind === kind) {
        res.json({ id: old.id, duplicate: true });
        return;
      }
      const pages = await readPages(req.body, pdf);
      const result = store.importFile(
        subject.id,
        { name, kind, year: kind === "paper" ? year : null, unit, pdf },
        req.body,
        pages,
      );
      res.status(result.duplicate ? 200 : 201).json(result);
    },
  );
  const docRoute = base + "/files/:doc";
  app.get(docRoute + "/original", (req, res) => {
    const d = store.doc(String(req.params.subject), id(req.params.doc));
    res.type(d.pdf ? "application/pdf" : "text/plain");
    res.set("Content-Disposition", "inline; filename*=UTF-8''" + encodeURIComponent(d.name));
    res.sendFile(join(store.uploads, d.hash), { cacheControl: false });
  });
  app.get(docRoute + "/pages/:page", (req, res) => {
    res.json(store.page(String(req.params.subject), id(req.params.doc), id(req.params.page)));
  });
  app.put(docRoute + "/pages/:page", (req, res) => {
    store.correctPage(
      String(req.params.subject),
      id(req.params.doc),
      id(req.params.page),
      str(req.body?.text, 100000, "page text", false),
    );
    res.sendStatus(204);
  });
  app.delete(docRoute, (req, res) => {
    const s = store.subject(String(req.params.subject));
    if (s.demo)
      throw new InputError(
        400,
        "The sample materials are permanent. Manage files in your own subject.",
      );
    store.removeDoc(s.id, id(req.params.doc));
    res.sendStatus(204);
  });
  app.post(docRoute + "/questions", (req, res) => {
    const subject = String(req.params.subject),
      d = store.doc(subject, id(req.params.doc));
    if (d.kind !== "paper") throw new InputError(400, "Questions must belong to a past paper.");
    const q = draft(req.body ?? {}, d.pages);
    const qid = store.transaction(() => {
      const n = store.insertQuestion(d.id, q);
      store.invalidate(subject);
      return n;
    });
    res.status(201).json({ id: qid });
  });
  const qRoute = base + "/questions/:qid";
  function locateQuestion(req: Request) {
    const q = store.one<{ id: number; pages: number }>(
      `SELECT q.id,d.pages FROM questions q JOIN documents d ON d.id=q.docId
      WHERE q.id=? AND d.subject=?`,
      id(req.params.qid),
      String(req.params.subject),
    );
    if (!q) throw new InputError(404, "This question does not belong to this subject.");
    return q;
  }
  app.put(qRoute, (req, res) => {
    const previous = locateQuestion(req),
      q = draft(req.body ?? {}, previous.pages);
    store.transaction(() => {
      store.run(
        "UPDATE questions SET text=?,topic=?,marks=?,reviewed=?,label=?,page=? WHERE id=?",
        q.text,
        q.topic,
        q.marks,
        q.reviewed,
        q.label,
        q.page,
        previous.id,
      );
      store.invalidate(String(req.params.subject));
    });
    res.sendStatus(204);
  });
  app.delete(qRoute, (req, res) => {
    const q = locateQuestion(req);
    store.transaction(() => {
      store.run("DELETE FROM questions WHERE id=?", q.id);
      store.invalidate(String(req.params.subject));
    });
    res.sendStatus(204);
  });
  app.post(base + "/answer", async (req, res) => {
    const subject = String(req.params.subject);
    let text: string,
      topic = "";
    if (req.body?.questionId !== undefined) {
      const q = store.one<{ text: string; topic: string }>(
        "SELECT q.text,q.topic FROM questions q JOIN documents d ON d.id=q.docId WHERE q.id=? AND d.subject=?",
        id(req.body.questionId),
        subject,
      );
      if (!q) throw new InputError(404, "This question does not belong to this subject.");
      text = q.text;
      topic = q.topic;
    } else {
      text = str(req.body?.question, 1000, "revision question");
    }
    res.json(await answer(store, subject, text, topic, req.body?.hosted === true, key));
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Unknown API route." });
  });
  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      err instanceof InputError
        ? err.status
        : err.status === 413
          ? 413
          : err.status === 400
            ? 400
            : 500;
    const message =
      err instanceof InputError
        ? err.message
        : status === 413
          ? "This upload is too large (20 MB per file)."
          : status === 400
            ? "The request could not be read."
            : "The server could not complete this action.";
    if (status === 500) console.error(err);
    res.status(status).json({ error: message });
  });
  return app;
}
