import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Store } from "../server/storage.ts";
import { readPages } from "../server/read-file.ts";
import { answer } from "../server/answers.ts";
import { pdfFixture } from "./fixtures.ts";

const cases = [
  {
    subject: "Object-oriented design",
    topics: ["Encapsulation", "Polymorphism", "Inheritance", "Object identity", "Abstraction"],
    expected: [
      "Encapsulation groups data and behavior inside a class.",
      "Polymorphism dispatches the same operation to different implementations.",
      "Inheritance lets a child class reuse behavior from its parent.",
      "Object identity distinguishes separate instances even when their values are equal.",
      "Abstraction presents essential features while hiding implementation details.",
    ],
  },
  {
    subject: "Database systems",
    topics: ["Normalization", "Atomicity", "Indexing", "Deadlock", "Sharding"],
    expected: [
      "Normalization separates relations to reduce repeated data.",
      "Atomicity makes a transaction complete in full or leave no changes.",
      "Indexing builds a lookup structure that speeds retrieval of matching records.",
      "Deadlock occurs when transactions wait on one another in a cycle.",
      "Sharding distributes different rows of a dataset across machines.",
    ],
  },
];
for (const suite of cases) {
  test(
    suite.subject + ": five original golden questions, source pages and an unseen-paper comparison",
    async (t) => {
      const dir = mkdtempSync(join(tmpdir(), "atlas-eval-"));
      const store = new Store(dir);
      t.after(() => {
        store.db.close();
        rmSync(dir, { recursive: true, force: true });
      });
      const subject = store.createSubject(suite.subject, "EVAL").id;
      const notes = pdfFixture(suite.expected.map((sentence) => [sentence]));
      const n = store.importFile(
        subject,
        { name: "Independent fixture notes.pdf", kind: "notes", pdf: true, year: null, unit: "" },
        notes,
        await readPages(notes, true),
      );
      for (const [year, indices] of [
        [2023, [0, 1, 2, 3, 4]],
        [2024, [0, 1, 2]],
        [2025, [0, 1, 3]],
      ] as const) {
        const bytes = pdfFixture([
          indices.map(
            (index, i) =>
              String(i + 1) +
              ". Explain " +
              suite.topics[index].toLowerCase() +
              ". [" +
              (index + 2) +
              " marks]",
          ),
        ]);
        store.importFile(
          subject,
          { name: year + ".pdf", kind: "paper", pdf: true, year, unit: "" },
          bytes,
          await readPages(bytes, true),
          true,
        );
      }
      const result = store.workspace(subject, false);
      assert.equal(result.questions.length, 11);
      for (const [i, topic] of suite.topics.entries()) {
        const item = result.topics.find((x) => x.name === topic);
        assert.ok(item);
        assert.equal(item.papers, [3, 3, 2, 2, 1][i]);
        assert.ok(
          item.questions.every(
            (q) =>
              q.text === "Explain " + topic.toLowerCase() + "." &&
              q.marks === i + 2 &&
              q.page === 1,
          ),
        );
        const a = await answer(store, subject, item.questions[0].text, topic, false);
        assert.equal(a.mode, "extractive");
        assert.deepEqual(
          a.points.map((p) => [p.docId, p.page, p.quote]),
          [[n.id, i + 1, suite.expected[i]]],
        );
        const source = store.page(subject, a.points[0].docId, a.points[0].page);
        assert.ok(source.text.includes(a.points[0].quote));
      }
      // The newer paper is independently held out. Neither its content nor its marks enter the training workspace.
      const hidden = pdfFixture([
        [
          "1. Define " + suite.topics[0].toLowerCase() + ". [4]",
          "2. Explain " + suite.topics[2].toLowerCase() + ". [6]",
        ],
      ]);
      const unseen = (await readPages(hidden, true))[0].text.toLowerCase();
      const score = (names: string[]) =>
        names.filter((name) => unseen.includes(name.toLowerCase())).length / names.length;
      const baseline = [...result.topics].sort(
        (a, b) => b.papers - a.papers || a.name.localeCompare(b.name),
      );
      const ranked = score(result.topics.slice(0, 2).map((t) => t.name));
      const frequent = score(baseline.slice(0, 2).map((t) => t.name));
      t.diagnostic(
        "Synthetic held-out precision@2: ranked=" +
          ranked +
          ", frequency=" +
          frequent +
          "; 5/5 exact source pages.",
      );
      assert.equal(result.totalPapers, 3);
      assert.equal(ranked, 0.5);
      assert.equal(frequent, 0.5);
    },
  );
}
