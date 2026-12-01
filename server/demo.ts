import { Store } from "./storage.ts";

// Original teaching fixtures. They are intentionally separate from student uploads.
export const sampleNotes = [
  "Object identity. Object identity distinguishes each individual object even when two objects contain identical attribute values. Two copies of a library book can share a title and still have different identities.",
  "Encapsulation. Encapsulation groups an object's data with the methods that act on it and controls access to its internal state. A bank account can expose a deposit method while keeping its balance private.",
  "Polymorphism. Polymorphism allows the same operation to invoke different behavior for different object types. A drawing tool can call render on both a circle and a rectangle, while each shape supplies its own implementation.",
  "Inheritance. Inheritance lets a specialized class reuse and extend behavior from a more general class. A savings account can inherit a common deposit operation from an account class.",
  "Abstraction. Abstraction presents the essential features of an object and hides details that callers do not need. A queue offers enqueue and dequeue operations without exposing how it stores elements.",
];
const samples = [
  {
    year: 2025,
    items: [
      ["Encapsulation", 8],
      ["Polymorphism", 7],
      ["Object identity", 3],
      ["Abstraction", 4],
    ],
  },
  {
    year: 2024,
    items: [
      ["Polymorphism", 7],
      ["Inheritance", 6],
      ["Encapsulation", 7],
    ],
  },
  {
    year: 2023,
    items: [
      ["Object identity", 4],
      ["Encapsulation", 7],
      ["Polymorphism", 5],
    ],
  },
] as const;
export function seedDemo(store: Store) {
  return store.transaction(() => {
    const existing = store.one<{ id: string }>("SELECT id FROM subjects WHERE demo=1");
    if (existing) return existing.id;
    const subject = store.createSubject("Object-Oriented System Design", "OOSD", 1);
    const pages = sampleNotes.map((text, i) => ({ page: i + 1, text }));
    store.importFile(
      subject.id,
      {
        name: "Foundations of OOSD · sample notes.txt",
        kind: "notes",
        year: null,
        unit: "Unit 1",
        pdf: false,
      },
      Buffer.from(sampleNotes.join("\f")),
      pages,
    );
    for (const { year, items } of samples) {
      const text = items
        .map(
          ([topic, marks], i) =>
            String(i + 1) + ". Explain " + topic.toLowerCase() + ". [" + marks + " marks]",
        )
        .join("\n");
      store.importFile(
        subject.id,
        { name: "Practice paper " + year + ".txt", kind: "paper", year, unit: "", pdf: false },
        Buffer.from(text),
        [{ page: 1, text }],
        true,
      );
    }
    return subject.id;
  });
}
