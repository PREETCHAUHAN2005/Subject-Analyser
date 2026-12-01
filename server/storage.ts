import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync, existsSync, writeFileSync, renameSync, unlinkSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type {
  Kind,
  Material,
  Page,
  Question,
  QuestionDraft,
  Subject,
  Workspace,
} from "../shared/types.ts";
import { extractQuestions, passages, rankTopics } from "./analysis.ts";

export class InputError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export class Store {
  db: DatabaseSync;
  uploads: string;
  constructor(directory: string) {
    mkdirSync(directory, { recursive: true });
    this.uploads = resolve(directory, "uploads");
    mkdirSync(this.uploads, { recursive: true });
    this.db = new DatabaseSync(join(directory, "atlas.sqlite"), { timeout: 5000 });
    this.db.exec(`
      PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS subjects(
        id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL, demo INTEGER DEFAULT 0, revision INTEGER DEFAULT 0);
      CREATE UNIQUE INDEX IF NOT EXISTS single_sample ON subjects(demo) WHERE demo=1;
      CREATE TABLE IF NOT EXISTS documents(
        id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
        name TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('notes','paper')), hash TEXT NOT NULL,
        year INTEGER, unit TEXT NOT NULL, pages INTEGER NOT NULL, pdf INTEGER NOT NULL, UNIQUE(subject,hash));
      CREATE TABLE IF NOT EXISTS pages(
        docId INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, page INTEGER NOT NULL, text TEXT NOT NULL,
        PRIMARY KEY(docId,page));
      CREATE VIRTUAL TABLE IF NOT EXISTS chunks USING fts5(text, subject UNINDEXED, docId UNINDEXED, page UNINDEXED, tokenize='porter unicode61');
      CREATE TABLE IF NOT EXISTS questions(
        id INTEGER PRIMARY KEY AUTOINCREMENT, docId INTEGER NOT NULL, page INTEGER NOT NULL, label TEXT NOT NULL,
        text TEXT NOT NULL, topic TEXT NOT NULL, marks INTEGER, reviewed INTEGER NOT NULL,
        FOREIGN KEY(docId,page) REFERENCES pages(docId,page) ON DELETE CASCADE);
      CREATE INDEX IF NOT EXISTS questions_by_doc ON questions(docId);
      CREATE TABLE IF NOT EXISTS answers(
        subject TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE, cacheKey TEXT NOT NULL, value TEXT NOT NULL,
        PRIMARY KEY(subject,cacheKey));
    `);
  }
  all<T>(sql: string, ...args: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...args) as unknown as T[];
  }
  one<T>(sql: string, ...args: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...args) as unknown as T | undefined;
  }
  run(sql: string, ...args: SQLInputValue[]) {
    return this.db.prepare(sql).run(...args);
  }
  transaction<T>(work: () => T): T {
    if (this.db.isTransaction) return work();
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }
  subject(id: string) {
    const s = this.one<Subject & { revision: number }>("SELECT * FROM subjects WHERE id=?", id);
    if (!s) throw new InputError(404, "This subject could not be found.");
    return s;
  }
  createSubject(name: string, code: string, demo = 0) {
    const id = randomUUID();
    this.run("INSERT INTO subjects(id,name,code,demo) VALUES(?,?,?,?)", id, name, code, demo);
    return this.subject(id);
  }
  doc(id: string, docId: number) {
    const doc = this.one<Material & { hash: string }>(
      "SELECT * FROM documents WHERE subject=? AND id=?",
      id,
      docId,
    );
    if (!doc) throw new InputError(404, "This file is not in this subject.");
    return doc;
  }
  page(id: string, docId: number, page: number) {
    this.doc(id, docId);
    const p = this.one<Page>("SELECT page,text FROM pages WHERE docId=? AND page=?", docId, page);
    if (!p) throw new InputError(404, "This source page could not be found.");
    return p;
  }
  workspace(id: string, hosted: boolean): Workspace {
    const subject = this.subject(id);
    const documents = this.all<Material>(
      `SELECT d.id,d.name,d.kind,d.year,d.unit,d.pages,d.pdf,
      (SELECT count(*) FROM pages p WHERE p.docId=d.id AND length(trim(p.text))>=18) textPages,
      (SELECT count(*) FROM questions q WHERE q.docId=d.id) questionCount
      FROM documents d WHERE d.subject=? ORDER BY d.id DESC`,
      id,
    );
    const questions = this.all<Question>(
      `SELECT q.*, d.name file, d.year FROM questions q JOIN documents d ON d.id=q.docId
      WHERE d.subject=? ORDER BY d.year DESC,d.id DESC,q.page,q.id`,
      id,
    );
    const totalPapers = documents.filter((d) => d.kind === "paper").length;
    return {
      subject,
      documents,
      questions,
      totalPapers,
      reviewed: questions.filter((q) => q.reviewed).length,
      topics: rankTopics(questions, totalPapers),
      hosted,
      revision: subject.revision,
    };
  }
  invalidate(id: string) {
    this.run("UPDATE subjects SET revision=revision+1 WHERE id=?", id);
    this.run("DELETE FROM answers WHERE subject=?", id);
  }
  indexPage(subject: string, docId: number, p: Page) {
    for (const chunk of passages(p.text))
      this.run(
        "INSERT INTO chunks(text,subject,docId,page) VALUES(?,?,?,?)",
        chunk,
        subject,
        docId,
        p.page,
      );
  }
  insertQuestion(docId: number, q: QuestionDraft) {
    return Number(
      this.run(
        "INSERT INTO questions(docId,page,label,text,topic,marks,reviewed) VALUES(?,?,?,?,?,?,?)",
        docId,
        q.page,
        q.label,
        q.text,
        q.topic,
        q.marks,
        q.reviewed,
      ).lastInsertRowid,
    );
  }
  importFile(
    subject: string,
    file: { name: string; kind: Kind; year: number | null; unit: string; pdf: boolean },
    bytes: Buffer,
    pages: Page[],
    reviewed = false,
  ) {
    const hash = createHash("sha256").update(bytes).digest("hex");
    const draft = file.kind === "paper" ? extractQuestions(pages) : [];
    const target = join(this.uploads, hash);
    return this.transaction(() => {
      const old = this.one<{ id: number; kind: Kind }>(
        "SELECT id,kind FROM documents WHERE subject=? AND hash=?",
        subject,
        hash,
      );
      if (old) {
        if (old.kind !== file.kind)
          throw new InputError(
            409,
            "These bytes are already filed as " +
              old.kind +
              ". Remove the existing file before changing its type.",
          );
        return { id: old.id, duplicate: true };
      }
      const docId = Number(
        this.run(
          "INSERT INTO documents(subject,name,kind,hash,year,unit,pages,pdf) VALUES(?,?,?,?,?,?,?,?)",
          subject,
          file.name,
          file.kind,
          hash,
          file.year,
          file.unit,
          pages.length,
          Number(file.pdf),
        ).lastInsertRowid,
      );
      for (const p of pages) {
        this.run("INSERT INTO pages VALUES(?,?,?)", docId, p.page, p.text);
        if (file.kind === "notes") this.indexPage(subject, docId, p);
      }
      for (const q of draft) this.insertQuestion(docId, { ...q, reviewed: Number(reviewed) });
      this.invalidate(subject);
      if (!existsSync(target)) {
        const temp = join(this.uploads, "." + randomUUID() + ".part");
        try {
          writeFileSync(temp, bytes, { flag: "wx", mode: 0o600 });
          renameSync(temp, target);
        } finally {
          if (existsSync(temp)) unlinkSync(temp);
        }
      }
      return { id: docId, duplicate: false };
    });
  }
  correctPage(subject: string, docId: number, page: number, text: string) {
    this.transaction(() => {
      const doc = this.doc(subject, docId);
      this.page(subject, docId, page);
      this.run("UPDATE pages SET text=? WHERE docId=? AND page=?", text, docId, page);
      if (doc.kind === "notes") {
        this.run("DELETE FROM chunks WHERE subject=? AND docId=? AND page=?", subject, docId, page);
        this.indexPage(subject, docId, { page, text });
      }
      this.invalidate(subject);
    });
  }
  removeDoc(subject: string, docId: number) {
    this.transaction(() => {
      const doc = this.doc(subject, docId);
      this.run("DELETE FROM chunks WHERE subject=? AND docId=?", subject, docId);
      this.run("DELETE FROM documents WHERE subject=? AND id=?", subject, docId);
      this.invalidate(subject);
      return doc;
    });
    this.pruneUploads();
  }
  pruneUploads() {
    // A committed row always has a file. Collect unreferenced blobs under the same DB write lock used on import.
    this.transaction(() => {
      const live = new Set(
        this.all<{ hash: string }>("SELECT DISTINCT hash FROM documents").map((d) => d.hash),
      );
      for (const name of readdirSync(this.uploads)) {
        if (/^(?:[a-f0-9]{64}|\.[a-f0-9-]+\.part)$/.test(name) && !live.has(name))
          unlinkSync(join(this.uploads, name));
      }
    });
  }
}
