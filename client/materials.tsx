import { useEffect, useRef, useState, type FormEvent, type DragEvent } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FilePlus2,
  FileText,
  FolderPlus,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import type { Kind, Material, Page, Subject, Workspace } from "../shared/types.ts";
import { api, errorText, json, scope } from "./api.ts";
import { Empty, FileIcon, Message, Modal, PageTitle } from "./components.tsx";

export function NewSubject({
  onCreated,
  onClose,
}: {
  onCreated: (s: Subject) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      onCreated(await api<Subject>("subjects", json("POST", { name, code })));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <Modal title="Create a subject" onClose={onClose}>
      <form onSubmit={save} className="form-stack">
        <p className="muted">Each subject has its own notes, papers and revision priorities.</p>
        <label>
          Subject name
          <input
            required
            maxLength={90}
            autoFocus
            placeholder="e.g. Object-Oriented System Design"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Course code <small>Optional</small>
          <input
            maxLength={20}
            placeholder="e.g. BCS-054"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <Message text={error} />
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy || !name.trim()}>
            <FolderPlus size={16} />
            {busy ? "Creating…" : "Create subject"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function UploadDialog({
  id,
  onClose,
  onImported,
}: {
  id: string;
  onClose: () => void;
  onImported: () => Promise<void>;
}) {
  const [kind, setKind] = useState<Kind>("notes");
  const [year, setYear] = useState("");
  const [unit, setUnit] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<{ name: string; text: string; ok: boolean }[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  function choose(list: File[]) {
    setFiles(list);
    setResults([]);
    setError("");
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    setDrag(false);
    if (!busy) choose(Array.from(e.dataTransfer.files));
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!files.length || busy) return;
    setBusy(true);
    setResults([]);
    setError("");
    let changed = false;
    const failed: File[] = [];
    for (const file of files) {
      try {
        if (file.size > 20 * 1024 * 1024) throw new Error("Exceeds the 20 MB limit.");
        const qs = new URLSearchParams({
          kind,
          name: file.name,
          unit,
          year: kind === "paper" ? year : "",
        });
        const result = await api<{ id: number; duplicate: boolean }>(scope(id) + "/files?" + qs, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: file,
        });
        setResults((list) => [
          ...list,
          { name: file.name, ok: true, text: result.duplicate ? "Already present" : "Imported" },
        ]);
        changed = true;
      } catch (e) {
        failed.push(file);
        setResults((list) => [...list, { name: file.name, ok: false, text: errorText(e) }]);
      }
    }
    if (changed)
      try {
        await onImported();
      } catch (e) {
        setError(errorText(e));
      }
    setFiles(failed);
    setBusy(false);
    if (input.current) input.current.value = "";
  }
  return (
    <Modal
      title="Add study materials"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="form-stack" onSubmit={submit}>
        <fieldset disabled={busy}>
          <legend>Material type</legend>
          <div className="segmented">
            {(["notes", "paper"] as Kind[]).map((k) => (
              <button
                type="button"
                key={k}
                aria-pressed={k === kind}
                className={k === kind ? "active" : ""}
                onClick={() => setKind(k)}
              >
                {k === "notes" ? <BookOpen size={16} /> : <FileText size={16} />}{" "}
                {k === "notes" ? "Course notes" : "Past paper"}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="form-row">
          <label>
            Unit <small>Optional</small>
            <input
              disabled={busy}
              maxLength={40}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="e.g. Unit 1"
            />
          </label>
          {kind === "paper" && (
            <label>
              Exam year <small>Optional</small>
              <input
                disabled={busy}
                type="number"
                min="1900"
                max="2200"
                placeholder="e.g. 2025"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </label>
          )}
        </div>
        <button
          className={"dropzone" + (drag ? " over" : "")}
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          onDrop={drop}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
        >
          <Upload size={25} />
          <b>
            {files.length ? files.map((f) => f.name).join(", ") : "Choose files or drop them here"}
          </b>
          <span>PDF or UTF-8 TXT · Up to 20 MB per file</span>
        </button>
        <input
          ref={input}
          type="file"
          aria-label="Choose study files"
          className="sr-only"
          tabIndex={-1}
          multiple
          accept=".pdf,.txt"
          onChange={(e) => choose(Array.from(e.target.files ?? []))}
        />
        <p className="muted">
          {kind === "notes"
            ? "Notes provide the passages used for revision answers."
            : "After import, review the extracted questions, topics and marks before they enter the ranking."}
        </p>
        <div aria-live="polite">
          {results.map((r, i) => (
            <div key={i} className={"import-result " + (r.ok ? "good" : "bad")}>
              <b>{r.name}</b>
              <span>{r.text}</span>
            </div>
          ))}
        </div>
        <Message text={error} />
        <div className="modal-actions">
          <button className="btn" type="button" disabled={busy} onClick={onClose}>
            {results.length ? "Done" : "Close"}
          </button>
          <button className="btn primary" disabled={!files.length || busy}>
            <Upload size={15} />
            {busy
              ? "Importing…"
              : results.length && files.length
                ? "Retry remaining files"
                : "Import files"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
export function Materials({
  w,
  onUpload,
  onSource,
  onReview,
  onRefresh,
}: {
  w: Workspace;
  onUpload: () => void;
  onSource: (d: number, p: number) => void;
  onReview: (d: number) => void;
  onRefresh: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<Kind | "all">("all");
  const [remove, setRemove] = useState<Material | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const shown = w.documents.filter((d) => filter === "all" || d.kind === filter);
  return (
    <>
      <PageTitle title="Source library">
        Manage the notes and past papers for {w.subject.code || w.subject.name}.
      </PageTitle>
      <section className="card">
        <div className="card-heading">
          <div className="tabs">
            {(["all", "notes", "paper"] as const).map((k) => (
              <button
                key={k}
                aria-pressed={filter === k}
                className={filter === k ? "active" : ""}
                onClick={() => setFilter(k)}
              >
                {k === "all" ? "All files" : k === "notes" ? "Notes" : "Past papers"}
              </button>
            ))}
          </div>
          <button className="icon-btn" aria-label="Add study materials" onClick={onUpload}>
            <FilePlus2 size={19} />
          </button>
        </div>
        {shown.length ? (
          <div className="material-list">
            {shown.map((d) => (
              <article key={d.id}>
                <FileIcon kind={d.kind} />
                <div className="grow">
                  <button className="plain-title" onClick={() => onSource(d.id, 1)}>
                    {d.name}
                  </button>
                  <p>
                    {[
                      d.kind === "notes" ? "Course notes" : "Past paper",
                      d.unit,
                      d.year,
                      d.pages + " " + (d.pages === 1 ? "page" : "pages"),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {d.textPages < d.pages && (
                    <small className="warning">
                      {d.pages - d.textPages}{" "}
                      {d.pages - d.textPages === 1 ? "page needs" : "pages need"} a text check. Open
                      the source to add missing text.
                    </small>
                  )}
                </div>
                <div className="row-actions">
                  {d.kind === "paper" && (
                    <button className="text-link" onClick={() => onReview(d.id)}>
                      Review <ArrowRight size={14} />
                    </button>
                  )}
                  <button className="btn compact" onClick={() => onSource(d.id, 1)}>
                    Open
                  </button>
                  {!w.subject.demo && (
                    <button
                      className="icon-btn"
                      aria-label={"Remove " + d.name}
                      onClick={() => {
                        setError("");
                        setRemove(d);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title="No files here yet"
            action={
              <button className="btn primary" onClick={onUpload}>
                <Plus size={16} />
                Add materials
              </button>
            }
          >
            Add course notes for source-backed answers or papers for historical topic rankings.
          </Empty>
        )}
      </section>
      {remove && (
        <Modal
          title="Remove this file?"
          onClose={() => {
            if (!busy) setRemove(null);
          }}
        >
          <div className="form-stack">
            <p>
              Removing <b>{remove.name}</b> also removes its extracted passages, questions and
              affected saved answers.
            </p>
            <Message text={error} />
            <div className="modal-actions">
              <button className="btn" disabled={busy} onClick={() => setRemove(null)}>
                Cancel
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api(scope(w.subject.id) + "/files/" + remove.id, { method: "DELETE" });
                    await onRefresh();
                    setRemove(null);
                  } catch (e) {
                    setError(errorText(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Remove file
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
export function SourceReader({
  w,
  docId,
  start,
  quote,
  onClose,
  onRefresh,
}: {
  w: Workspace;
  docId: number;
  start: number;
  quote?: string;
  onClose: () => void;
  onRefresh: () => Promise<void>;
}) {
  const doc = w.documents.find((d) => d.id === docId)!;
  const [n, setN] = useState(start);
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const uri = scope(w.subject.id) + "/files/" + docId;
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError("");
    setEdit(false);
    api<Page>(uri + "/pages/" + n, { signal: controller.signal })
      .then((p) => {
        if (!controller.signal.aborted) setData(p);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(errorText(e));
      });
    return () => controller.abort();
  }, [uri, n, retry]);
  if (!doc) return null;
  const normalized = data?.text.replace(/\s+/g, " ").trim() ?? "";
  const at = quote && n === start ? normalized.indexOf(quote) : -1;
  return (
    <Modal title="Source reader" onClose={onClose} wide>
      <div className="reader-meta">
        <FileIcon kind={doc.kind} />
        <div className="grow">
          <strong>{doc.name}</strong>
          <p>
            {doc.kind === "notes" ? "Course notes" : "Past paper"}
            {doc.unit ? " · " + doc.unit : ""}
          </p>
        </div>
        <a
          className="text-link"
          href={"/api/" + uri + "/original" + (doc.pdf ? "#page=" + n : "")}
          target="_blank"
          rel="noreferrer"
        >
          Original {doc.pdf ? "PDF" : "text"}
          <ExternalLink size={14} />
        </a>
      </div>
      <div className="reader-controls">
        <span>
          Page <b>{n}</b> of {doc.pages}
        </span>
        <div>
          <button
            disabled={n === 1 || edit}
            className="icon-btn"
            aria-label="Previous page"
            onClick={() => setN(n - 1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            disabled={n === doc.pages || edit}
            className="icon-btn"
            aria-label="Next page"
            onClick={() => setN(n + 1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
      {error && (
        <>
          <Message text={error} />
          <button className="text-link" onClick={() => setRetry(retry + 1)}>
            Reload page
          </button>
        </>
      )}
      {edit ? (
        <form
          className="form-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              await api(uri + "/pages/" + n, json("PUT", { text: draft }));
              await onRefresh();
              setEdit(false);
              setRetry(retry + 1);
            } catch (e) {
              setError(errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Corrected page text
            <textarea
              rows={10}
              maxLength={100000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setEdit(false)}>
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              <Check size={15} />
              Save text
            </button>
          </div>
        </form>
      ) : (
        <>
          {!data && !error ? (
            <p role="status" className="muted">
              Opening page…
            </p>
          ) : (
            <div className="source-page">
              {at >= 0 && quote ? (
                <p>
                  {normalized.slice(0, at)}
                  <mark>{quote}</mark>
                  {normalized.slice(at + quote.length)}
                </p>
              ) : data?.text ? (
                <pre>{data.text}</pre>
              ) : (
                <p>
                  No readable text on this page. Open the original file or enter a transcription.
                </p>
              )}
            </div>
          )}
          {data && (
            <button
              className="text-link"
              onClick={() => {
                setDraft(data.text);
                setEdit(true);
              }}
            >
              <Pencil size={14} />
              Edit extracted text
            </button>
          )}
        </>
      )}
    </Modal>
  );
}
