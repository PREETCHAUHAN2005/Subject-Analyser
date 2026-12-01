import { useState } from "react";
import { SessionPlan } from "./session.tsx";
import {
  ArrowRight,
  BookOpen,
  CheckCheck,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  FileStack,
  Layers,
  Search,
} from "lucide-react";
import type { Material, Question, Topic, Workspace } from "../shared/types.ts";
import { Empty, FileIcon, PageTitle, TextLink } from "./components.tsx";

export type View = "overview" | "materials" | "review" | "priorities" | "study";
type Navigation = {
  onView: (v: View) => void;
  onStudy: (q: Question) => void;
  onSource: (d: number, p: number) => void;
};
function TopicRows({
  topics,
  onStudy,
  details = false,
  onSource,
}: {
  topics: Topic[];
  onStudy: Navigation["onStudy"];
  details?: boolean;
  onSource: Navigation["onSource"];
}) {
  const [expanded, setExpanded] = useState("");
  return (
    <div className="rank-list">
      <div className="rank-row rank-head">
        <span>Topic</span>
        <span>Papers</span>
        <span>Priority</span>
        <span />
      </div>
      {topics.map((t, i) => (
        <div key={t.name}>
          <div className="rank-row">
            <button
              className="topic-name"
              onClick={() =>
                details ? setExpanded(expanded === t.name ? "" : t.name) : onStudy(t.questions[0])
              }
              aria-expanded={details ? expanded === t.name : undefined}
            >
              <span className="ordinal">{String(i + 1).padStart(2, "0")}</span>
              <span>{t.name}</span>
            </button>
            <span className="number">
              {t.papers}
              <small> / {t.totalPapers}</small>
            </span>
            <span className="score">
              <span className="track">
                <i style={{ width: t.score + "%" }} />
              </span>
              <b>{t.score}</b>
            </span>
            <button
              className="icon-btn row-go"
              aria-label={"Study " + t.name}
              onClick={() => onStudy(t.questions[0])}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          {details && expanded === t.name && (
            <div className="occurrences">
              <strong>Reviewed questions</strong>
              <p>
                {t.averageMarks === null
                  ? "No marks recorded"
                  : Number(t.averageMarks.toFixed(1)) +
                    " average marks per paper with recorded marks"}
              </p>
              {t.questions.map((q) => (
                <div key={q.id}>
                  <span>{q.text}</span>
                  <button className="source-tag" onClick={() => onSource(q.docId, q.page)}>
                    {q.year ?? q.file} · p. {q.page}
                  </button>
                  <button className="text-link" onClick={() => onStudy(q)}>
                    Study <ArrowRight size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
function Recent({ docs, onSource }: { docs: Material[]; onSource: Navigation["onSource"] }) {
  return (
    <div className="recent-files">
      {docs.map((d) => (
        <button key={d.id} onClick={() => onSource(d.id, 1)}>
          <FileIcon kind={d.kind} />
          <span>
            <b>{d.name}</b>
            <small>
              {d.kind === "notes" ? "Notes" : "Past paper"} · {d.pages}{" "}
              {d.pages === 1 ? "page" : "pages"}
            </small>
          </span>
          <ChevronRight size={15} />
        </button>
      ))}
    </div>
  );
}
export function Overview({
  w,
  onView,
  onStudy,
  onSource,
  onUpload,
}: { w: Workspace; onUpload: () => void } & Navigation) {
  const lead = w.topics[0];
  const notes = w.documents.filter((d) => d.kind === "notes");
  const pageCount = notes.reduce((a, d) => a + d.pages, 0);
  const pct = lead ? Math.round((100 * lead.papers) / Math.max(w.totalPapers, 1)) : 0;
  const metrics = [
    { label: "Past papers", value: w.totalPapers, icon: FileStack, view: "materials" as View },
    { label: "Reviewed questions", value: w.reviewed, icon: CheckCheck, view: "review" as View },
    { label: "Pages of notes", value: pageCount, icon: BookOpen, view: "materials" as View },
  ];
  return (
    <>
      <PageTitle title="Revision overview">
        {w.subject.name}
        {w.subject.code ? " · " + w.subject.code : ""}
      </PageTitle>
      <section className="focus-panel">
        <div className="focus-copy">
          <span className="eyebrow">
            <span className="dot" />
            {lead ? "First revision priority" : "Getting started"}
          </span>
          <h2>{lead ? lead.name : "Build your revision desk"}</h2>
          <p>
            {lead
              ? "Appears in " +
                lead.papers +
                " of " +
                w.totalPapers +
                " past papers. Review the question and check the supporting notes."
              : w.questions.length
                ? "Confirm the extracted questions to see which topics recur."
                : notes.length
                  ? "Your notes are ready to search. Add past papers to discover recurring topics."
                  : "Bring in your notes and past papers to start building a revision plan."}
          </p>
          <button
            className="btn primary"
            onClick={() =>
              lead ? onStudy(lead.questions[0]) : w.questions.length ? onView("review") : onUpload()
            }
          >
            {lead ? "Study this topic" : w.questions.length ? "Review questions" : "Add materials"}
            <ArrowRight size={16} />
          </button>
        </div>
        <div
          className="coverage"
          aria-label={pct + " percent of past papers contain the leading topic"}
        >
          <div
            className="ring"
            style={{ background: "conic-gradient(#347358 " + pct + "%,#cae3d2 0)" }}
          >
            <div>
              <strong>
                {pct}
                <small>%</small>
              </strong>
              <span>of papers</span>
            </div>
          </div>
          <p>Historical coverage</p>
        </div>
      </section>
      <div className="metrics">
        {metrics.map((m) => (
          <button key={m.label} className="metric" onClick={() => onView(m.view)}>
            <div>
              <m.icon size={18} />
              <span>{m.label}</span>
            </div>
            <strong>{m.value}</strong>
          </button>
        ))}
      </div>
      <div className="overview-grid">
        <section className="card">
          <div className="card-heading">
            <div className="head-icon">
              <Layers size={18} />
              <h2>Revision priorities</h2>
            </div>
            <TextLink onClick={() => onView("priorities")}>View all</TextLink>
          </div>
          {lead ? (
            <TopicRows topics={w.topics.slice(0, 4)} onStudy={onStudy} onSource={onSource} />
          ) : (
            <Empty title="No ranked topics yet">
              Review questions from at least one past paper to calculate priorities.
            </Empty>
          )}
        </section>
        <section className="card">
          <div className="card-heading">
            <div className="head-icon">
              <ClipboardList size={18} />
              <h2>Source library</h2>
            </div>
            <TextLink onClick={() => onView("materials")}>Open</TextLink>
          </div>
          {w.documents.length ? (
            <Recent
              docs={[
                ...notes.slice(0, 1),
                ...w.documents.filter((d) => d.id !== notes[0]?.id),
              ].slice(0, 3)}
              onSource={onSource}
            />
          ) : (
            <Empty title="Your sources will appear here">
              Add a PDF or text file to this subject.
            </Empty>
          )}
        </section>
      </div>
    </>
  );
}
export function Priorities({ w, onStudy, onSource, onView }: { w: Workspace } & Navigation) {
  const [search, setSearch] = useState("");
  const topics = w.topics.filter((t) => t.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <PageTitle title="Revision priorities">
        Ranked from reviewed questions in this subject’s past papers.
      </PageTitle>
      <div className="explain-strip">
        <CircleHelp size={20} />
        <p>
          <b>How the score works</b> Paper coverage contributes 75 points. Average marks contribute
          up to 25, relative to the highest-mark topic. A topic counts once per paper. The score
          describes past papers.
        </p>
      </div>
      <SessionPlan topics={w.topics} onStudy={onStudy} />
      <section className="card">
        <div className="card-heading">
          <h2>
            Ranked topics <small>{w.topics.length}</small>
          </h2>
          <label className="search">
            <Search size={16} />
            <input
              aria-label="Filter topics"
              placeholder="Filter topics"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
        </div>
        {topics.length ? (
          <TopicRows topics={topics} onStudy={onStudy} onSource={onSource} details />
        ) : (
          <Empty
            title={search ? "No matching topics" : "No reviewed topics yet"}
            action={
              !search && (
                <button className="btn" onClick={() => onView("review")}>
                  Open question review
                </button>
              )
            }
          >
            {search
              ? "Try another topic name."
              : "Confirm a question from a past paper to calculate its priority."}
          </Empty>
        )}
      </section>
    </>
  );
}
