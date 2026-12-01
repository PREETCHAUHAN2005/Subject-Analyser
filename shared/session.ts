import type { Topic } from "./types.ts";

export const budgets = [30, 60, 120, 180] as const;
export type Minutes = (typeof budgets)[number];

export function planSession(topics: Topic[], duration: Minutes) {
  if (!topics.length) return { blocks: [], recall: 0 };
  const blocksOfFive = duration / 5;
  const recallBlocks = Math.max(1, Math.round(blocksOfFive / 10));
  const studyBlocks = blocksOfFive - recallBlocks;
  const count = Math.min(topics.length, 8, Math.max(1, Math.floor(studyBlocks / 3)));
  const leaders = topics.slice(0, count);
  const weight = leaders.reduce((sum, topic) => sum + Math.max(1, topic.score), 0);
  // Every selected topic gets a base block. Largest remainders distribute the final five-minute blocks.
  const shares = leaders.map((topic, index) => {
    const exact = ((studyBlocks - count) * Math.max(1, topic.score)) / weight;
    return { index, count: 1 + Math.floor(exact), remainder: exact % 1 };
  });
  const unassigned = studyBlocks - shares.reduce((sum, share) => sum + share.count, 0);
  const ordered = [...shares].sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const share of ordered.slice(0, unassigned)) share.count++;
  return {
    blocks: leaders.map((topic, i) => ({ topic, minutes: shares[i].count * 5 })),
    recall: recallBlocks * 5,
  };
}
