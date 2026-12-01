import type { Page, Question, QuestionDraft, Topic } from "../shared/types.ts";

const common = new Set(
  (
    "a an the and or of for in on at as with to by is are was were has have do does how why what which when where who can be it their your " +
    "explain describe discuss define compare contrast differentiate between distinguish write short note notes example examples illustrate list give show elaborate briefly state " +
    "using reference following suitable mean means meant meaning detailed detail draw diagram different types any two three four from about each one also question marks " +
    "this that its into both use used"
  ).split(/\s+/),
);

function stem(word: string) {
  if (word.length > 5 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}
export function tokens(text: string): string[] {
  const words =
    text
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return [
    ...new Set(words.filter((w) => w.length > 1 && !common.has(w) && !/^\d+$/.test(w)).map(stem)),
  ];
}
export function topicKey(text: string) {
  return tokens(text).sort().join(" ") || text.trim().toLowerCase();
}
export function suggestTopic(text: string) {
  const clean = text
    .replace(
      /^\s*(?:(?:what|how|why)\s+(?:is|are|does|do)\s+|(?:explain|describe|define|discuss|differentiate|distinguish|compare|contrast|list|illustrate|outline|state)\s+|write\s+(?:a\s+)?(?:short\s+)?notes?\s+on\s+)/i,
      "",
    )
    .replace(/^(?:the\s+(?:concept|meaning|principle)\s+of\s+|the\s+|between\s+)/i, "")
    .split(
      /[?!.;]|\s+(?:with\s+(?:a|an|suitable|examples?)|using\s+(?:a|an)|give\s+an\s+example|in\s+detail)\b/i,
    )[0]
    .trim()
    .replace(/[,:\s]+$/, "");
  const label = clean.split(/\s+/).slice(0, 9).join(" ") || "General";
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const marker =
  /^\s*(?:(?:q(?:uestion)?\.?\s*)?(\d{1,3})(?:(?:\s*\.\s*)?\s*\(\s*([a-h])\s*\)\s*[.:-]?|\.\s*([a-h])[).:](?=\s|$)|\s*[-.):](?!\d))|\(([a-h])\)|([a-h])[.)])\s*/i;
const bareQ = /^\s*Q(?:uestion)?\s*\.?\s*(\d{1,3})\s+(?=\S)/i;
const directive =
  /^(?:what|why|how|when|define|describe|explain|compare|discuss|differentiate|distinguish|calculate|compute|derive|list|illustrate|design|write|draw|outline|state|prove|evaluate|identify|show|find|construct|trace)\b/i;
const tailMarks =
  /(?:[\[(]\s*(\d{1,2})(?:\s*(?:marks?|m))?\s*[\])]|(?:[-–—,:]\s*)?(\d{1,2})\s*marks?)\s*\.?\s*$/i;
const paperNoise =
  /^(?:section\b|part\s+[a-z]\b|attempt\b|instructions?\b|time\s*[:=]|maximum marks\b|max\.?\s*marks\b|page\s+\d|OR$|total marks\b|all questions\b|each question\b|answer\s+(?:any|all|the following)\b)/i;
function peelMarks(text: string) {
  const m = text.match(tailMarks);
  return {
    text: (m ? text.slice(0, m.index) : text).trim(),
    marks: m ? Number(m[1] ?? m[2]) : null,
  };
}
// Keep the first physical page as the citation for a question continued on the next page.
export function extractQuestions(pages: Page[]): QuestionDraft[] {
  const result: QuestionDraft[] = [];
  let current: { page: number; label: string; text: string } | null = null;
  let parent = "";
  let sectionMarks: number | null = null;
  function instruction(line: string) {
    if (!paperNoise.test(line)) return false;
    if (/^(?:section\b|part\s+[a-z]\b)/i.test(line)) {
      sectionMarks = null;
      parent = "";
    }
    const explicit = line.match(
      /\b(?:carry|carries|worth|of)\s+(\d{1,2})\s*marks?\s+each\b|\b(\d{1,2})\s*marks?\s+each\b|\beach\s+question\s+(?:carries|is\s+worth)\s+(\d{1,2})\s*marks?\b/i,
    );
    if (explicit) sectionMarks = Number(explicit[1] ?? explicit[2] ?? explicit[3]);
    return true;
  }
  function flush() {
    if (!current) return;
    const clean = peelMarks(current.text);
    if (clean.text.length >= 5)
      result.push({
        ...current,
        ...clean,
        marks: clean.marks ?? sectionMarks,
        topic: suggestTopic(clean.text),
        reviewed: 0,
      });
    current = null;
  }
  for (const { page, text } of pages) {
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || /^\d{1,3}$/.test(line)) continue;
      if (paperNoise.test(line)) {
        flush();
        instruction(line);
        continue;
      }
      const m = line.match(marker);
      const q = !m && line.match(bareQ);
      if (m || q) {
        flush();
        const match = (m || q) as RegExpMatchArray;
        if (match[1]) parent = match[1];
        const sub = m && (m[2] || m[3] || m[4] || m[5]);
        const body = line.slice(match[0].length).trim();
        if (instruction(body)) continue;
        current = { page, label: (parent || "") + (sub ? "(" + sub + ")" : ""), text: body };
      } else if (
        (directive.test(line) || line.endsWith("?")) &&
        (!current || /[?.!]\s*$/.test(current.text) || tailMarks.test(current.text))
      ) {
        flush();
        current = { page, label: "", text: line };
      } else if (current) {
        current.text = (current.text + " " + line).trim().slice(0, 3000);
      }
    }
  }
  flush();
  return result;
}

export function rankTopics(questions: Question[], totalPapers: number): Topic[] {
  const groups = new Map<string, Question[]>();
  for (const q of questions.filter((q) => q.reviewed)) {
    const key = topicKey(q.topic);
    const group = groups.get(key) ?? [];
    group.push(q);
    groups.set(key, group);
  }
  const prepared = [...groups.values()].map((items) => {
    // A paper counts once. Multiple subparts from the same exam cannot inflate the weight.
    const perPaper = new Map<number, number | null>();
    for (const q of items) {
      const known = perPaper.get(q.docId) ?? null;
      perPaper.set(q.docId, q.marks === null ? known : Math.max(known ?? 0, q.marks));
    }
    const marks = [...perPaper.values()].filter((m): m is number => m !== null);
    return {
      name: items[0].topic,
      papers: perPaper.size,
      totalPapers,
      questions: items,
      averageMarks: marks.length ? marks.reduce((a, b) => a + b, 0) / marks.length : null,
    };
  });
  const maxMarks = Math.max(1, ...prepared.map((t) => t.averageMarks ?? 0));
  return prepared
    .map((t) => ({
      ...t,
      score: Math.round(
        100 *
          ((0.75 * t.papers) / Math.max(1, totalPapers) +
            (0.25 * (t.averageMarks ?? 0)) / maxMarks),
      ),
    }))
    .sort((a, b) => b.score - a.score || b.papers - a.papers || a.name.localeCompare(b.name));
}

// Preserve page boundaries. Limit each FTS record so citations lead to a useful passage.
export function passages(text: string): string[] {
  const result: string[] = [];
  let block = "";
  for (const word of text.replace(/\s+/gu, " ").trim().split(" ")) {
    if (block.length + word.length > 650 && block) {
      result.push(block);
      block = "";
    }
    block += (block ? " " : "") + word;
  }
  if (block) result.push(block);
  return result;
}

export function selectQuotes(query: string, text: string): string[] {
  const terms = tokens(query);
  if (!terms.length) return [];
  const norm = (s: string) => new Set(tokens(s));
  const hits = (s: string) => {
    const words = norm(s);
    return terms.filter((t) => words.has(t)).length;
  };
  const sentences = text
    .match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g)
    ?.map((s) => s.trim())
    .filter(Boolean) ?? [text];
  const minimum = Math.max(1, Math.ceil(terms.length * 0.6));
  return sentences
    .filter((s) => s.length >= 22 && hits(s) >= minimum)
    .sort((a, b) => hits(b) - hits(a))
    .slice(0, 2);
}
