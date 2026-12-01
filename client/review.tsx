import { useState } from "react";
import { ArrowUpRight, Check, CheckCheck, Pencil, Plus, X } from "lucide-react";
import type { Material, Question, QuestionDraft, Workspace } from "../shared/types.ts";
import { api, errorText, json, scope } from "./api.ts";
import { Empty, Message, Modal, PageTitle } from "./components.tsx";

type Editing = { doc: Material; q?: Question };
export function Review({
  w,
  initialDoc,
  onSource,
  onRefresh,
  onUpload,
}: {
  w: Workspace;
  initialDoc: number | null;
  onSource: (d: number, p: number) => void;
  onRefresh: () => Promise<void>;
  onUpload: () => void;
}) {
  const papers = w.documents.filter((d) => d.kind === "paper");
  const [docId, setDocId] = useState(initialDoc ?? 0);
  const [filter, setFilter] = useState<"all" | "pending" | "confirmed">("all");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState("");
  const rows = w.questions.filter(
    (q) =>
      (!docId || q.docId === docId) &&
      (filter === "all" || (filter === "pending" ? !q.reviewed : q.reviewed)),
  );
  const pending = w.questions.length - w.reviewed;
  const selected = papers.find((d) => d.id === docId) ?? papers[0];
  async function confirm(q: Question) {
    setBusy(q.id);
    setError("");
    try {
      await api(scope(w.subject.id) + "/questions/" + q.id, json("PUT", { ...q, reviewed: 1 }));
      await onRefresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(0);
    }
  }
  return (
    <>
      <PageTitle
        title="Question review"
        action={
          selected && (
            <button className="btn" onClick={() => setEditing({ doc: selected })}>
              <Plus size={15} />
              Add a question
            </button>
          )
        }
      >
        Check the wording, topic and marks against the original paper. {pending} pending.
      </PageTitle>
      <Message text={error} />
      <section className="card">
        <div className="card-heading filters">
          <div className="tabs">
            {(["all", "pending", "confirmed"] as const).map((value) => (
              <button
                key={value}
                aria-pressed={filter === value}
                className={filter === value ? "active" : ""}
                onClick={() => setFilter(value)}
              >
                {value === "all" ? "All" : value === "pending" ? "Pending" : "Reviewed"}
              </button>
            ))}
          </div>
          <select
            aria-label="Filter by paper"
            value={docId}
            onChange={(e) => setDocId(Number(e.target.value))}
          >
            <option value={0}>All papers</option>
            {papers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        {rows.length ? (
          <div className="review-list">
            {rows.map((q) => (
              <article key={q.id}>
                <div className="review-body">
                  <div className="question-kicker">
                    <span className={"status " + (q.reviewed ? "done" : "pending")}>
                      {q.reviewed ? <CheckCheck size={13} /> : <Pencil size={12} />}{" "}
                      {q.reviewed ? "Reviewed" : "Pending"}
                    </span>
                    <span>
                      {q.label ? "Q" + q.label : "Question"}
                      {q.marks === null ? "" : " · " + q.marks + " marks"}
                    </span>
                  </div>
                  <h3>{q.text}</h3>
                  <div className="tags">
                    <span>{q.topic}</span>
                    <button className="source-tag" onClick={() => onSource(q.docId, q.page)}>
                      {q.file} · p. {q.page} <ArrowUpRight size={13} />
                    </button>
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    className="btn compact"
                    onClick={() => setEditing({ doc: papers.find((d) => d.id === q.docId)!, q })}
                  >
                    <Pencil size={13} />
                    Edit
                  </button>
                  {!q.reviewed && (
                    <button
                      className="btn compact confirm"
                      disabled={!!busy}
                      onClick={() => void confirm(q)}
                    >
                      <Check size={14} />
                      Confirm
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title={papers.length ? "No questions in this view" : "No past papers yet"}
            action={
              papers.length ? (
                <button className="btn" onClick={() => setEditing({ doc: selected })}>
                  <Plus size={14} />
                  Add manually
                </button>
              ) : (
                <button className="btn primary" onClick={onUpload}>
                  Add a past paper
                </button>
              )
            }
          >
            {papers.length
              ? "Try another filter or add a question the extractor missed."
              : "Import a paper to extract and verify exam questions."}
          </Empty>
        )}
      </section>
      {editing && (
        <QuestionEditor
          id={w.subject.id}
          editing={editing}
          papers={papers}
          onSource={onSource}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            await onRefresh();
            setEditing(null);
          }}
        />
      )}
    </>
  );
}
function QuestionEditor({
  id,
  editing,
  papers,
  onClose,
  onSaved,
  onSource,
}: {
  id: string;
  editing: Editing;
  papers: Material[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onSource: (d: number, p: number) => void;
}) {
  const existing = editing.q;
  const [docId, setDocId] = useState(editing.doc.id);
  const doc = papers.find((d) => d.id === docId)!;
  const [draft, setDraft] = useState<QuestionDraft>(
    existing ?? { text: "", topic: "", page: 1, label: "", marks: null, reviewed: 1 },
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [discard, setDiscard] = useState(false);
  const update = (patch: Partial<QuestionDraft>) => setDraft((prev) => ({ ...prev, ...patch }));
  const path = existing
    ? scope(id) + "/questions/" + existing.id
    : scope(id) + "/files/" + docId + "/questions";
  return (
    <Modal title={existing ? "Edit question" : "Add a question"} onClose={onClose}>
      <form
        className="form-stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api(path, json(existing ? "PUT" : "POST", draft));
            await onSaved();
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {!existing && (
          <label>
            Past paper
            <select
              value={docId}
              onChange={(e) => {
                setDocId(Number(e.target.value));
                update({ page: 1 });
              }}
            >
              {papers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Question wording
          <textarea
            required
            maxLength={3000}
            rows={3}
            value={draft.text}
            onChange={(e) => update({ text: e.target.value })}
          />
        </label>
        <label>
          Topic
          <input
            required
            maxLength={120}
            value={draft.topic}
            onChange={(e) => update({ topic: e.target.value })}
            placeholder="Use the same topic label across papers"
          />
        </label>
        <div className="form-row three">
          <label>
            Source page
            <input
              required
              type="number"
              min={1}
              max={doc.pages}
              value={draft.page || ""}
              onChange={(e) => update({ page: Number(e.target.value) })}
            />
          </label>
          <label>
            Q. label
            <input
              maxLength={32}
              value={draft.label}
              onChange={(e) => update({ label: e.target.value })}
            />
          </label>
          <label>
            Marks
            <input
              type="number"
              min={0}
              max={200}
              value={draft.marks ?? ""}
              onChange={(e) =>
                update({ marks: e.target.value === "" ? null : Number(e.target.value) })
              }
            />
          </label>
        </div>
        <button
          className="text-link"
          type="button"
          onClick={() => onSource(docId, Math.max(1, Math.min(doc.pages, draft.page)))}
        >
          Check source page <ArrowUpRight size={14} />
        </button>
        <label className="check-label">
          <input
            type="checkbox"
            checked={!!draft.reviewed}
            onChange={(e) => update({ reviewed: Number(e.target.checked) })}
          />{" "}
          Confirmed for ranking
        </label>
        <Message text={error} />
        {discard && (
          <div className="explain-strip">
            <p>Remove this extracted question from the paper and its rankings?</p>
            <button
              type="button"
              disabled={busy}
              className="btn danger compact"
              onClick={async () => {
                setBusy(true);
                try {
                  await api(path, { method: "DELETE" });
                  await onSaved();
                } catch (e) {
                  setError(errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Remove question
            </button>
          </div>
        )}
        <div className="modal-actions">
          {existing && (
            <button
              className="text-link push-left"
              type="button"
              onClick={() => setDiscard(!discard)}
            >
              <X size={14} />
              Discard
            </button>
          )}
          <button className="btn" type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn primary"
            disabled={busy || !draft.text.trim() || !draft.topic.trim()}
          >
            Save question
          </button>
        </div>
      </form>
    </Modal>
  );
}
