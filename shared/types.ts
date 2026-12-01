export type Kind = "notes" | "paper";
export type Subject = { id: string; name: string; code: string; demo: number };
export type Material = {
  id: number;
  name: string;
  kind: Kind;
  year: number | null;
  unit: string;
  pages: number;
  textPages: number;
  pdf: number;
  questionCount: number;
};
export type Question = {
  id: number;
  docId: number;
  file: string;
  year: number | null;
  page: number;
  label: string;
  text: string;
  topic: string;
  marks: number | null;
  reviewed: number;
};
export type Topic = {
  name: string;
  papers: number;
  totalPapers: number;
  score: number;
  averageMarks: number | null;
  questions: Question[];
};
export type Page = { page: number; text: string };
export type Evidence = { docId: number; file: string; page: number; quote: string };
export type Answer = {
  mode: "extractive" | "gemma" | "missing";
  points: Evidence[];
  notice: string;
  cached?: boolean;
};
export type Workspace = {
  subject: Subject;
  documents: Material[];
  questions: Question[];
  topics: Topic[];
  reviewed: number;
  totalPapers: number;
  hosted: boolean;
  revision: number;
};
export type QuestionDraft = Pick<
  Question,
  "page" | "label" | "text" | "topic" | "marks" | "reviewed"
>;
