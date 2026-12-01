import test from "node:test";
import assert from "node:assert/strict";
import type { Topic } from "../shared/types.ts";
import { budgets, planSession } from "../shared/session.ts";

test("revision budgets total exactly, retain priority order and reserve closed-book recall", () => {
  const topics: Topic[] = Array.from({ length: 12 }, (_, i) => ({
    name: "Topic " + i,
    score: 100 - 6 * i,
    papers: 1,
    totalPapers: 2,
    averageMarks: 3,
    questions: [],
  }));
  for (const budget of budgets) {
    for (const input of [[topics[0]], topics]) {
      const { blocks, recall } = planSession(input, budget);
      assert.equal(
        blocks.reduce((sum, b) => sum + b.minutes, recall),
        budget,
      );
      assert.ok(recall >= 5);
      assert.ok(blocks.length <= 8);
      assert.deepEqual(
        blocks.map((b) => b.topic),
        input.slice(0, blocks.length),
      );
      assert.ok(
        blocks.every(
          (b, i) =>
            b.minutes >= 5 && b.minutes % 5 === 0 && (!i || blocks[i - 1].minutes >= b.minutes),
        ),
      );
    }
  }
  assert.deepEqual(planSession([], 180), { blocks: [], recall: 0 });
});
