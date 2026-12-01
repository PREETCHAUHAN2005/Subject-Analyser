import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  BookMarked,
  BookOpen,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Compass,
  FlaskConical,
  FolderOpen,
  Layers,
  LayoutDashboard,
  Menu,
  Monitor,
  Plus,
  X,
} from "lucide-react";
import "@fontsource-variable/dm-sans";
import "@fontsource/dm-serif-text/latin-400.css";
import type { Question, Subject, Workspace } from "../shared/types.ts";
import { errorText, getSubjects, getWorkspace } from "./api.ts";
import { Message } from "./components.tsx";
import { Materials, NewSubject, SourceReader, UploadDialog } from "./materials.tsx";
import { Overview, Priorities, type View } from "./overview.tsx";
import { Review } from "./review.tsx";
import { Study } from "./study.tsx";
import "./style.css";

const navigation = [
  { id: "overview", text: "Overview", icon: LayoutDashboard },
  { id: "materials", text: "Source library", icon: FolderOpen },
  { id: "review", text: "Question review", icon: CheckSquare },
  { id: "priorities", text: "Revision priorities", icon: Layers },
  { id: "study", text: "Study desk", icon: BookOpen },
] as const;
function viewFromHash(): View {
  const name = window.location.hash.slice(1);
  return navigation.find((x) => x.id === name)?.id ?? "overview";
}
function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <BookMarked size={23} />
      </span>
      <b>Paper Atlas</b>
    </div>
  );
}
function App() {
  const [subjects, setSubjects] = useState<Subject[]>([]),
    [id, setId] = useState(""),
    [w, setW] = useState<Workspace | null>(null);
  const [error, setError] = useState(""),
    [creating, setCreating] = useState<"subject" | "upload" | null>(null);
  const [autoUpload, setAutoUpload] = useState(""),
    [view, setView] = useState<View>(viewFromHash),
    [mobile, setMobile] = useState(false);
  const [boot, setBoot] = useState(0);
  const version = useRef(0);
  const active = useRef(id);
  active.current = id;
  const navigate = useCallback((v: View) => {
    window.location.hash = v;
    setView(v);
    setMobile(false);
  }, []);
  useEffect(() => {
    const changed = () => setView(viewFromHash());
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  useEffect(() => {
    let live = true;
    getSubjects()
      .then((list) => {
        if (!live) return;
        setSubjects(list);
        let saved = "";
        try {
          saved = localStorage.getItem("atlas-subject") ?? "";
        } catch {}
        setId(list.find((s) => s.id === saved)?.id ?? list[0]?.id ?? "");
        setError("");
      })
      .catch((e) => {
        if (live) setError(errorText(e));
      });
    return () => {
      live = false;
    };
  }, [boot]);
  const refresh = useCallback(async () => {
    if (!id) return;
    const n = ++version.current;
    try {
      const data = await getWorkspace(id);
      if (active.current === id && version.current === n) {
        setW(data);
        setError("");
      }
    } catch (e) {
      if (active.current === id && version.current === n) setError(errorText(e));
      throw e;
    }
  }, [id]);
  useEffect(() => {
    setW(null);
    if (id) {
      try {
        localStorage.setItem("atlas-subject", id);
      } catch {}
      void refresh().catch(() => undefined);
    }
  }, [id, refresh]);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!mobile) return;
    closeButton.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobile(false);
        requestAnimationFrame(() => menuButton.current?.focus());
      }
    };
    window.addEventListener("keydown", key);
    const size = matchMedia("(max-width:760px)");
    const resize = () => {
      if (!size.matches) setMobile(false);
    };
    size.addEventListener("change", resize);
    return () => {
      window.removeEventListener("keydown", key);
      size.removeEventListener("change", resize);
    };
  }, [mobile]);
  function switchSubject(next: string) {
    if (next === id) {
      setMobile(false);
      navigate("overview");
      return;
    }
    active.current = next;
    setW(null);
    setId(next);
    setMobile(false);
    setAutoUpload("");
    navigate("overview");
  }
  return (
    <div className="app-shell">
      <a
        className="skip"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Skip to content
      </a>
      {mobile && (
        <button
          className="scrim"
          aria-label="Dismiss navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside id="workspace-navigation" className={"sidebar" + (mobile ? " open" : "")}>
        <div className="brand-row">
          <Brand />
          <button
            ref={closeButton}
            className="mobile-close icon-btn"
            aria-label="Close navigation"
            onClick={() => setMobile(false)}
          >
            <X size={18} />
          </button>
        </div>
        <div className="subject-switch">
          <label htmlFor="subject-select">Subject workspace</label>
          <div>
            <span className="subject-avatar">
              <BookOpen size={17} />
            </span>
            <select id="subject-select" value={id} onChange={(e) => switchSubject(e.target.value)}>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code || s.name}
                  {s.demo ? " · Sample" : ""}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </div>
        </div>
        <nav aria-label="Workspace navigation">
          {navigation.map((item) => (
            <button
              key={item.id}
              aria-current={view === item.id ? "page" : undefined}
              className={view === item.id ? "active" : ""}
              onClick={() => navigate(item.id)}
            >
              <item.icon size={18} />
              <span>{item.text}</span>
              {item.id === "review" && w && w.questions.length > w.reviewed ? (
                <b>{w.questions.length - w.reviewed}</b>
              ) : null}
            </button>
          ))}
        </nav>
        <button
          className="new-subject"
          onClick={() => {
            setMobile(false);
            setCreating("subject");
          }}
        >
          <Plus size={17} />
          New subject
        </button>
        <div className="local-state">
          <Monitor size={17} />
          <span>Local workspace</span>
          <i />
        </div>
      </aside>
      <div className="page-shell" inert={mobile}>
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              ref={menuButton}
              className="mobile-menu icon-btn"
              aria-expanded={mobile}
              aria-controls="workspace-navigation"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={21} />
            </button>
            <Compass size={17} />
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>{navigation.find((n) => n.id === view)?.text}</strong>
          </div>
          {w && (
            <div className="top-actions">
              {!!w.subject.demo && (
                <span
                  className="sample-badge"
                  title="This workspace contains original illustrative notes and papers"
                >
                  <FlaskConical size={13} />
                  Sample data
                </span>
              )}
              <button
                className="btn top-add"
                onClick={() =>
                  w.subject.demo ? setCreating("upload") : setAutoUpload(w.subject.id)
                }
              >
                <Plus size={16} />
                Add materials
              </button>
            </div>
          )}
        </header>
        <main id="main-content" tabIndex={-1}>
          <Message text={error} />
          {error && !w && (
            <button
              className="btn"
              onClick={() => (id ? void refresh().catch(() => undefined) : setBoot(boot + 1))}
            >
              Retry
            </button>
          )}
          {w && w.subject.id === id ? (
            <Desk
              key={id}
              w={w}
              view={view}
              navigate={navigate}
              refresh={refresh}
              add={() => (w.subject.demo ? setCreating("upload") : setAutoUpload(w.subject.id))}
              upload={autoUpload === id}
              closeUpload={() => setAutoUpload("")}
            />
          ) : (
            !error && (
              <div className="loading" role="status">
                <CircleDot size={22} />
                Opening your workspace…
              </div>
            )
          )}
        </main>
      </div>
      {creating && (
        <NewSubject
          onClose={() => setCreating(null)}
          onCreated={(s) => {
            const upload = creating === "upload";
            setSubjects((prev) => [s, ...prev]);
            setCreating(null);
            switchSubject(s.id);
            if (upload) {
              setAutoUpload(s.id);
              navigate("materials");
            }
          }}
        />
      )}
    </div>
  );
}
function Desk({
  w,
  view,
  navigate,
  refresh,
  add,
  upload,
  closeUpload,
}: {
  w: Workspace;
  view: View;
  navigate: (v: View) => void;
  refresh: () => Promise<void>;
  add: () => void;
  upload: boolean;
  closeUpload: () => void;
}) {
  const [selected, setSelected] = useState<Question | null>(null);
  const [reviewDoc, setReviewDoc] = useState<number | null>(null);
  const [source, setSource] = useState<{ d: number; p: number; quote?: string } | null>(null);
  const onSource = (d: number, p: number, quote?: string) => setSource({ d, p, quote });
  const nav = {
    onView: navigate,
    onStudy: (q: Question) => {
      setSelected(q);
      navigate("study");
    },
    onSource,
  };
  return (
    <>
      {view === "overview" && <Overview w={w} {...nav} onUpload={add} />}
      {view === "priorities" && <Priorities w={w} {...nav} />}
      {view === "materials" && (
        <Materials
          w={w}
          onSource={onSource}
          onUpload={add}
          onRefresh={refresh}
          onReview={(d) => {
            setReviewDoc(d);
            navigate("review");
          }}
        />
      )}
      {view === "review" && (
        <Review
          w={w}
          initialDoc={reviewDoc}
          onSource={onSource}
          onRefresh={refresh}
          onUpload={add}
        />
      )}
      {view === "study" && <Study w={w} selected={selected} onSource={onSource} onUpload={add} />}
      {upload && <UploadDialog id={w.subject.id} onClose={closeUpload} onImported={refresh} />}
      {source && (
        <SourceReader
          key={source.d + ":" + source.p}
          w={w}
          docId={source.d}
          start={source.p}
          quote={source.quote}
          onClose={() => setSource(null)}
          onRefresh={refresh}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
