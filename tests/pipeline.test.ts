import test from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { once } from "node:events";
import { Store } from "../server/storage.ts";
import { makeApp } from "../server/app.ts";
import { readPages } from "../server/read-file.ts";
import { extractQuestions, rankTopics } from "../server/analysis.ts";
import { answer } from "../server/answers.ts";
import { pdfFixture } from "./fixtures.ts";
import type { Question, Workspace } from "../shared/types.ts";

function setup() {
  const directory = mkdtempSync(join(tmpdir(), "paper-atlas-test-"));
  const store = new Store(directory);
  return {
    store,
    cleanup: () => {
      store.db.close();
      rmSync(directory, { recursive: true, force: true });
    },
  };
}
test("question extraction retains printed labels, physical pages, wrapped lines and optional marks", () => {
  const q = extractQuestions([
    {
      page: 1,
      text: "Section A\n1. Define inheritance. [2]\nQ2(a) Explain object identity\nin an object-oriented system. (5 Marks)\n(b) Illustrate polymorphism.",
    },
    {
      page: 2,
      text: "3. How does a queue work?\n4. Write a short note on abstraction. [7]\nQ5 Explain deadlock. [4]",
    },
  ]);
  assert.deepEqual(
    q.map((x) => [x.label, x.page, x.marks]),
    [
      ["1", 1, 2],
      ["2(a)", 1, 5],
      ["2(b)", 1, null],
      ["3", 2, null],
      ["4", 2, 7],
      ["5", 2, 4],
    ],
  );
  assert.equal(q[0].text, "Define inheritance.");
  assert.equal(q[0].topic, "Inheritance");
  assert.ok(q.every((x) => x.reviewed === 0));
  assert.match(q[1].text, /in an object-oriented system/);
});
test("numbered exam instructions apply explicit marks without becoming questions", () => {
  const [a, b, c] = extractQuestions([
    {
      page: 1,
      text: "SECTION A\n1. Attempt all questions in brief. Each question carries 2 marks.\n(a) Define a class.\n(b) What is an object?\nSECTION B\n2. Attempt any three. 3 x 7 = 21\n(a) Explain inheritance.",
    },
  ]);
  assert.deepEqual([a.label, b.label, c.label], ["1(a)", "1(b)", "2(a)"]);
  assert.deepEqual([a.marks, b.marks, c.marks], [2, 2, null]);
});
test("PDF.js preserves page numbers including scans and rejects malformed files", async () => {
  const pages = await readPages(
    pdfFixture([["A private note on encapsulation."], [], ["An example on the third page."]]),
    true,
  );
  assert.deepEqual(
    pages.map((p) => p.page),
    [1, 2, 3],
  );
  assert.match(pages[0].text, /encapsulation/);
  assert.equal(pages[1].text, "");
  assert.match(pages[2].text, /third/);
  await assert.rejects(readPages(Buffer.from("%PDF-1.4\nbroken"), true), /could not be read/);
  await assert.rejects(readPages(Buffer.from([0, 1, 2]), false), /binary/);
});
test("ranking counts each paper once per topic, excludes pending rows and preserves unknown marks", () => {
  const Q = (id: number, docId: number, topic: string, marks: number | null, reviewed = 1) =>
    ({
      id,
      docId,
      topic,
      marks,
      reviewed,
      page: 1,
      label: "",
      text: topic,
      file: "P" + docId,
      year: null,
    }) satisfies Question;
  const ranked = rankTopics(
    [
      Q(1, 1, "Object identity", 5),
      Q(2, 1, "Object identities", 3),
      Q(3, 2, "Object identity", 7),
      Q(4, 1, "Abstraction", null),
      Q(5, 3, "Unverified", 99, 0),
    ],
    3,
  );
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].papers, 2);
  assert.equal(ranked[0].averageMarks, 6);
  assert.equal(ranked[0].score, 75);
  assert.equal(ranked[1].averageMarks, null);
});
test("upload, rename deduplication, review, citation, correction and subject isolation through HTTP", async (t) => {
  const { store, cleanup } = setup();
  const api = makeApp(store);
  const server = api.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    await new Promise<void>((r) => server.close(() => r()));
    cleanup();
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = "http://127.0.0.1:" + address.port + "/api/subjects";
  const call = (path: string, method = "GET", data?: unknown) =>
    fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  const create = async (name: string) =>
    ((await (await call("", "POST", { name })).json()) as { id: string }).id;
  const a = await create("Course A"),
    b = await create("Course B");
  const note = pdfFixture([
    ["Revision handbook"],
    ["Encapsulation groups data and methods inside a class."],
  ]);
  const paper = pdfFixture([["1. Explain encapsulation. [7 marks]"]]);
  const upload = (s: string, file: Buffer, name: string, kind: string) =>
    fetch(base + "/" + s + "/files?" + new URLSearchParams({ name, kind }), {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Uint8Array(file),
    });
  const first = await upload(a, note, "private.pdf", "notes");
  assert.equal(first.status, 201);
  const doc = (await first.json()).id;
  const uploads = await Promise.all([
    upload(a, paper, "paper.pdf", "paper"),
    upload(a, paper, "renamed.pdf", "paper"),
  ]);
  assert.deepEqual(uploads.map((r) => r.status).sort(), [200, 201]);
  assert.equal((await upload(a, paper, "wrong.pdf", "notes")).status, 409);
  let w = (await (await call("/" + a)).json()) as Workspace;
  assert.equal(w.documents.length, 2);
  assert.equal(w.topics.length, 0);
  assert.equal(w.questions.length, 1);
  const q = w.questions[0];
  assert.equal(q.marks, 7);
  assert.equal(
    (await call("/" + a + "/questions/" + q.id, "PUT", { ...q, reviewed: 1 })).status,
    204,
  );
  w = (await (await call("/" + a)).json()) as Workspace;
  assert.equal(w.topics[0].papers, 1);
  const ask = async (s: string, question: string) =>
    await (await call("/" + s + "/answer", "POST", { question })).json();
  const ans = await ask(a, "What is encapsulation?");
  assert.equal(ans.mode, "extractive");
  assert.equal(ans.points[0].page, 2);
  for (const p of ans.points) {
    const src = await (await call("/" + a + "/files/" + p.docId + "/pages/" + p.page)).json();
    assert.ok(src.text.includes(p.quote));
  }
  const original = await call("/" + a + "/files/" + doc + "/original");
  assert.deepEqual(Buffer.from(await original.arrayBuffer()), note);
  assert.ok((await ask(a, "What is encapsulation?")).cached);
  assert.equal((await ask(b, "What is encapsulation?")).mode, "missing");
  assert.equal((await ask(a, "Describe planetary accretion")).mode, "missing");
  assert.equal((await call("/" + b + "/files/" + doc + "/pages/2")).status, 404);
  assert.equal((await call("/" + b + "/questions/" + q.id, "PUT", q)).status, 404);
  assert.equal((await call("/" + a + "/files/" + doc + "/pages/99")).status, 404);
  assert.equal(
    (
      await call("/" + a + "/files/" + doc + "/pages/2", "PUT", {
        text: "A replacement passage about a different topic.",
      })
    ).status,
    204,
  );
  assert.equal((await ask(a, "What is encapsulation?")).mode, "missing");
  const shared = await upload(b, note, "shared.pdf", "notes");
  const second = (await shared.json()).id;
  const hash = store.doc(b, second).hash;
  await call("/" + a + "/files/" + doc, "DELETE");
  assert.ok(existsSync(join(store.uploads, hash)));
  assert.deepEqual(readFileSync(join(store.uploads, hash)), note);
  await call("/" + b + "/files/" + second, "DELETE");
  assert.ok(!existsSync(join(store.uploads, hash)));
  const cross = await fetch(base, {
    method: "POST",
    headers: { origin: "https://other.invalid", "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Unwanted" }),
  });
  assert.equal(cross.status, 403);
});
test("free hosted mode accepts only existing excerpt IDs and recovers from failures or stale sources", async (t) => {
  const { store, cleanup } = setup();
  t.after(cleanup);
  const s = store.createSubject("Demo", "D");
  const text = "Encapsulation places data and behavior inside a class.";
  const d = store.importFile(
    s.id,
    { kind: "notes", name: "notes.txt", pdf: false, year: null, unit: "" },
    Buffer.from(text),
    [{ page: 1, text }],
  );
  const response = (selected: number[]) => async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify({ selected }) } }] });
  assert.equal(
    (await answer(store, s.id, "Question A", "Encapsulation", true, "test", response([99]))).mode,
    "extractive",
  );
  const good = await answer(
    store,
    s.id,
    "Question A",
    "Encapsulation",
    true,
    "test",
    response([1]),
  );
  assert.equal(good.mode, "gemma");
  assert.equal(good.points[0].quote, text);
  assert.equal(
    (await answer(store, s.id, "Question B", "Encapsulation", true, "test", response([]))).mode,
    "missing",
  );
  const rejected = await answer(
    store,
    s.id,
    "Question C",
    "Encapsulation",
    true,
    "test",
    async () => new Response(null, { status: 429 }),
  );
  assert.match(rejected.notice, /unavailable/);
  await assert.rejects(
    answer(store, s.id, "Question D", "Encapsulation", true, "test", async () => {
      store.correctPage(s.id, d.id, 1, "Changed source.");
      return response([1])();
    }),
    /sources changed/,
  );
});
test("retains uploaded documents and cached evidence across a process restart", async () => {
  const directory = mkdtempSync(join(tmpdir(), "atlas-restart-"));
  let store = new Store(directory);
  try {
    const s = store.createSubject("Networks", "CN");
    const text = "Packet switching divides a message into units routed independently.";
    store.importFile(
      s.id,
      { kind: "notes", name: "lesson.txt", pdf: false, year: null, unit: "" },
      Buffer.from(text),
      [{ page: 1, text }],
    );
    await answer(store, s.id, "What is packet switching?", "", false);
    store.db.close();
    store = new Store(directory);
    assert.equal(store.workspace(s.id, false).documents.length, 1);
    assert.ok((await answer(store, s.id, "What is packet switching?", "", false)).cached);
  } finally {
    store.db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
