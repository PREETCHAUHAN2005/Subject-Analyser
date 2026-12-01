import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, BookOpenCheck, FileSearch, Search } from "lucide-react";
import type { Answer, Question, Workspace } from "../shared/types.ts";
import { api, errorText, json, scope } from "./api.ts";
import { Empty, Message, PageTitle } from "./components.tsx";

export function Study({
  w,
  selected,
  onSource,
  onUpload,
}: {
  w: Workspace;
  selected: Question | null;
  onSource: (doc: number, page: number, quote?: string) => void;
  onUpload: () => void;
}) {
  const [question, setQuestion] = useState(selected?.text ?? "");
  const [choice, setChoice] = useState<Question | null>(selected);
  const [result, setResult] = useState<Answer | null>(null);
  const [asked, setAsked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const seq = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const hasNotes = w.documents.some((d) => d.kind === "notes");
  async function run(text: string, q: Question | null, hosted = false) {
    if (!text.trim()) return;
    controller.current?.abort();
    const ac = new AbortController();
    controller.current = ac;
    const n = ++seq.current;
    setAsked(text);
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const data = await api<Answer>(scope(w.subject.id) + "/answer", {
        ...json("POST", q ? { questionId: q.id, hosted } : { question: text.trim(), hosted }),
        signal: ac.signal,
      });
      if (n === seq.current) setResult(data);
    } catch (e) {
      if (!ac.signal.aborted && n === seq.current) setError(errorText(e));
    } finally {
      if (n === seq.current) setBusy(false);
    }
  }
  useEffect(() => {
    if (hasNotes) {
      if (asked) void run(asked, choice?.text === asked ? choice : null);
      else if (selected) void run(selected.text, selected);
    } else {
      setResult(null);
    }
    return () => {
      ++seq.current;
      controller.current?.abort();
    };
  }, [selected?.id, w.subject.id, w.revision, hasNotes]);
  return (
    <>
      <PageTitle title="Study desk">
        Ask a revision question and trace each answer point back to a page in your notes.
      </PageTitle>
      {hasNotes ? (
        <>
          <form
            className="ask-box"
            onSubmit={(e) => {
              e.preventDefault();
              void run(question, choice);
            }}
          >
            <label htmlFor="study-q">
              <BookOpenCheck size={19} /> Revision question
            </label>
            <textarea
              id="study-q"
              required
              maxLength={1000}
              rows={2}
              placeholder="What would you like to revise?"
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                setChoice(null);
              }}
            />
            <div>
              <span>
                <span className="dot" /> Uses this subject’s notes
              </span>
              <button className="btn primary" disabled={!question.trim() || busy}>
                <Search size={15} />
                {busy ? "Finding evidence…" : "Find answer"}
              </button>
            </div>
          </form>
          {w.topics.length > 0 && (
            <div className="suggestions">
              <span>From your papers</span>
              {w.topics.slice(0, 3).map((t) => (
                <button
                  key={t.name}
                  onClick={() => {
                    const q = t.questions[0];
                    setChoice(q);
                    setQuestion(q.text);
                    void run(q.text, q);
                  }}
                >
                  {t.name}
                  <ArrowUpRight size={12} />
                </button>
              ))}
            </div>
          )}
          <Message text={error} />
          {busy && (
            <div className="card wait" role="status">
              Searching note passages…
            </div>
          )}
          {result && (
            <section className="card answer-card" aria-live="polite">
              <div className="card-heading">
                <div className="head-icon">
                  <FileSearch size={18} />
                  <h2>{result.mode === "missing" ? "Insufficient evidence" : "Revision answer"}</h2>
                </div>
                <span className="status done">
                  {result.mode === "gemma"
                    ? "Gemma · source selected"
                    : result.mode === "missing"
                      ? "No direct support"
                      : "Source excerpts"}
                  {result.cached ? " · saved" : ""}
                </span>
              </div>
              <div className="answer-body">
                <h3>{asked}</h3>
                <p className="muted">{result.notice}</p>
                {result.points.map((p, i) => (
                  <div className="answer-point" key={p.docId + ":" + p.page + ":" + i}>
                    <span className="ordinal">{i + 1}</span>
                    <div>
                      <p>{p.quote}</p>
                      <button
                        className="source-tag"
                        onClick={() => onSource(p.docId, p.page, p.quote)}
                      >
                        {p.file} · p. {p.page}
                        <ArrowUpRight size={13} />
                      </button>
                    </div>
                  </div>
                ))}
                {w.hosted && result.mode !== "missing" && (
                  <div className="hosted">
                    <p>Gemma receives this question and matching excerpts through OpenRouter.</p>
                    <button
                      className="btn compact"
                      onClick={() => void run(asked, choice?.text === asked ? choice : null, true)}
                    >
                      Organize with Gemma
                      <ArrowRight size={14} />
                    </button>
                  </div>
                )}
              </div>
            </section>
          )}
        </>
      ) : (
        <section className="card">
          <Empty
            title="Add notes to start studying"
            action={
              <button className="btn primary" onClick={onUpload}>
                Add notes
              </button>
            }
          >
            Revision answers need a source. Upload course notes, then ask a question or choose a
            ranked topic.
          </Empty>
        </section>
      )}
    </>
  );
}
