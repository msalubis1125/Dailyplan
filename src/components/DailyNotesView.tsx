import { FormEvent, useCallback, useEffect, useState } from "react";
import { CalendarPlus, Link2, Save, Search, Trash2, X } from "lucide-react";

import { formatShortDate, parseTagsJson, toLocalDateStr } from "../lib/dates";
import {
  CalendarEventRecord,
  DailyNoteWithLinks,
  DailyPlanApi,
  LinkTargetType,
  NoteMood,
  NoteSummary,
  ProjectWithStats,
  TaskWithSubtasks,
} from "../lib/ipc";

interface DailyNotesViewProps {
  api: DailyPlanApi;
  onDataChanged: () => void;
  openDate: string | null;
  onOpenDateConsumed: () => void;
}

type MoodOption = { value: NoteMood; label: string };

const MOODS: MoodOption[] = [
  { value: "great", label: "Great" },
  { value: "good", label: "Good" },
  { value: "okay", label: "Okay" },
  { value: "low", label: "Low" },
  { value: "bad", label: "Bad" },
];

export function DailyNotesView({ api, onDataChanged, openDate, onOpenDateConsumed }: DailyNotesViewProps) {
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [search, setSearch] = useState<string>("");
  const [active, setActive] = useState<DailyNoteWithLinks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [title, setTitle] = useState<string>("");
  const [content, setContent] = useState<string>("");
  const [mood, setMood] = useState<"" | NoteMood>("");
  const [tags, setTags] = useState<string>("");
  const [dirty, setDirty] = useState<boolean>(false);

  const [pickDate, setPickDate] = useState<string>(toLocalDateStr(new Date()));
  const [linkType, setLinkType] = useState<LinkTargetType>("task");
  const [linkTargetId, setLinkTargetId] = useState<string>("");
  const [linkTasks, setLinkTasks] = useState<TaskWithSubtasks[]>([]);
  const [linkProjects, setLinkProjects] = useState<ProjectWithStats[]>([]);
  const [linkEvents, setLinkEvents] = useState<CalendarEventRecord[]>([]);

  const fail = (err: unknown) => setError(err instanceof Error ? err.message : String(err));

  const applyNote = (n: DailyNoteWithLinks) => {
    setActive(n);
    setTitle(n.title);
    setContent(n.content);
    setMood(n.mood ?? "");
    setTags(parseTagsJson(n.tagsJson).join(", "));
    setDirty(false);
  };

  const loadList = useCallback(async () => {
    try {
      setNotes(await api.listDailyNotes(search.trim() || undefined, 90));
    } catch (err) {
      fail(err);
    }
  }, [api, search]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  // Load link target options once.
  useEffect(() => {
    void (async () => {
      try {
        const [t, p, ev] = await Promise.all([
          api.listTasks({ view: "all", sortBy: "updated_desc" }),
          api.listProjectsWithStats(),
          api.listEvents(),
        ]);
        setLinkTasks(t);
        setLinkProjects(p);
        setLinkEvents(ev);
      } catch (err) {
        fail(err);
      }
    })();
  }, [api]);

  const openByDate = useCallback(
    async (date: string) => {
      setError(null);
      setNotice(null);
      try {
        applyNote(await api.getOrCreateDailyNote(date));
        await loadList();
        onDataChanged();
      } catch (err) {
        fail(err);
      }
    },
    [api, loadList, onDataChanged]
  );

  // Open a requested date (e.g. from Today view), otherwise select most recent note.
  useEffect(() => {
    if (openDate) {
      void openByDate(openDate);
      onOpenDateConsumed();
      return;
    }
    void (async () => {
      try {
        const list = await api.listDailyNotes(undefined, 1);
        if (list.length > 0) applyNote(await api.getDailyNote(list[0].id));
      } catch (err) {
        fail(err);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openDate]);

  const selectNote = async (id: string) => {
    setError(null);
    setNotice(null);
    try {
      applyNote(await api.getDailyNote(id));
    } catch (err) {
      fail(err);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!active) return;
    setError(null);
    setNotice(null);
    const tagList = tags
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      const saved = await api.updateDailyNote({
        id: active.id,
        title,
        content,
        mood: mood || null,
        tagsJson: JSON.stringify(tagList),
      });
      applyNote(saved);
      setNotice("Note saved.");
      await loadList();
    } catch (err) {
      fail(err);
    }
  };

  const handleDelete = async () => {
    if (!active) return;
    setError(null);
    try {
      await api.deleteDailyNote(active.id);
      setActive(null);
      setNotice("Note deleted.");
      await loadList();
      onDataChanged();
    } catch (err) {
      fail(err);
    }
  };

  const handleAddLink = async (e: FormEvent) => {
    e.preventDefault();
    if (!active || !linkTargetId) return;
    setError(null);
    try {
      await api.addNoteLink(active.id, linkType, linkTargetId);
      const refreshed = await api.getDailyNote(active.id);
      setActive(refreshed);
      setLinkTargetId("");
      await loadList();
    } catch (err) {
      fail(err);
    }
  };

  const handleRemoveLink = async (linkId: string) => {
    if (!active) return;
    setError(null);
    try {
      await api.removeNoteLink(linkId);
      setActive(await api.getDailyNote(active.id));
      await loadList();
    } catch (err) {
      fail(err);
    }
  };

  const linkOptions =
    linkType === "task"
      ? linkTasks.map((t) => ({ id: t.id, label: t.title }))
      : linkType === "project"
        ? linkProjects.map((p) => ({ id: p.id, label: p.title }))
        : linkEvents.map((ev) => ({ id: ev.id, label: ev.title }));

  return (
    <div className="container wide">
      <div className="page-header">
        <div>
          <h1 className="page-title">Daily Notes</h1>
          <p className="page-subtitle">One journal entry per day, linked to your tasks and projects.</p>
        </div>
        <form
          className="header-actions"
          onSubmit={(e) => {
            e.preventDefault();
            if (pickDate) void openByDate(pickDate);
          }}
        >
          <input
            aria-label="Open note for date"
            type="date"
            className="text-input"
            value={pickDate}
            onChange={(e) => setPickDate(e.target.value)}
          />
          <button type="submit" className="btn btn-primary">
            <CalendarPlus size={14} />
            <span>Open Date</span>
          </button>
        </form>
      </div>

      {error && (
        <div className="notice-error" role="alert">
          {error}
        </div>
      )}
      {notice && <div className="notice-banner">{notice}</div>}

      <div className="notes-layout">
        <aside className="notes-list">
          <div className="search-box" style={{ maxWidth: "none" }}>
            <Search size={14} className="search-icon" />
            <input
              aria-label="Search notes"
              className="text-input search-input"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
            />
          </div>
          {notes.length === 0 ? (
            <div className="card empty-state">No notes yet.</div>
          ) : (
            notes.map((n) => (
              <button
                key={n.id}
                type="button"
                className={`note-list-item ${active?.id === n.id ? "active" : ""}`}
                onClick={() => void selectNote(n.id)}
              >
                <span className="note-list-date">
                  {formatShortDate(n.noteDate)}
                  {n.isConflictCopy && " · Conflict copy"}
                </span>
                <span className="note-list-title">{n.title || "Untitled"}</span>
                {n.snippet && <span className="note-list-snippet">{n.snippet}</span>}
                {n.linkCount > 0 && <span className="meta-text">{n.linkCount} linked</span>}
              </button>
            ))
          )}
        </aside>

        {active ? (
          <section className="card">
            <div className="section-head">
              <h2 className="card-title" style={{ margin: 0 }}>
                {formatShortDate(active.noteDate)}
                {dirty && <span className="meta-text"> · Unsaved changes</span>}
              </h2>
              {active.isConflictCopy && <span className="badge priority-3">Conflict copy</span>}
            </div>

            <form className="form-stack" onSubmit={(e) => void handleSave(e)}>
              <label className="field">
                <span>Title</span>
                <input
                  aria-label="Note Title"
                  className="text-input"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Headline for the day"
                />
              </label>
              <label className="field">
                <span>Journal</span>
                <textarea
                  aria-label="Note Content"
                  className="text-area note-editor-area"
                  value={content}
                  onChange={(e) => {
                    setContent(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="What happened today? What did you learn?"
                />
              </label>
              <div className="form-grid-2">
                <label className="field">
                  <span>Mood</span>
                  <select
                    aria-label="Note Mood"
                    className="text-input"
                    value={mood}
                    onChange={(e) => {
                      setMood(e.target.value as "" | NoteMood);
                      setDirty(true);
                    }}
                  >
                    <option value="">Not set</option>
                    {MOODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Tags (comma-separated)</span>
                  <input
                    aria-label="Note Tags"
                    className="text-input"
                    value={tags}
                    onChange={(e) => {
                      setTags(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="reflection, health"
                  />
                </label>
              </div>
              <div className="form-actions">
                <button type="button" className="btn" onClick={() => void handleDelete()}>
                  <Trash2 size={14} />
                  <span>Delete Note</span>
                </button>
                <button type="submit" className="btn btn-primary">
                  <Save size={14} />
                  <span>Save Note</span>
                </button>
              </div>
            </form>

            <div className="links-section">
              <h3 className="card-title">Linked Items ({active.links.length})</h3>
              {active.links.length > 0 && (
                <div className="links-list">
                  {active.links.map((l) => (
                    <div key={l.id} className="link-row">
                      <span className="link-type">{l.targetType}</span>
                      <span className={`link-title ${l.targetStatus === "done" ? "strike" : ""}`}>
                        {l.targetTitle}
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Remove link ${l.targetTitle}`}
                        onClick={() => void handleRemoveLink(l.id)}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <form className="form-row link-add-row" onSubmit={(e) => void handleAddLink(e)}>
                <select
                  aria-label="Link Type"
                  className="text-input compact-select"
                  value={linkType}
                  onChange={(e) => {
                    setLinkType(e.target.value as LinkTargetType);
                    setLinkTargetId("");
                  }}
                >
                  <option value="task">Task</option>
                  <option value="project">Project</option>
                  <option value="event">Event</option>
                </select>
                <select
                  aria-label="Link Target"
                  className="text-input"
                  value={linkTargetId}
                  onChange={(e) => setLinkTargetId(e.target.value)}
                >
                  <option value="">Select {linkType}...</option>
                  {linkOptions.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <button type="submit" className="btn" disabled={!linkTargetId}>
                  <Link2 size={14} />
                  <span>Add Link</span>
                </button>
              </form>
            </div>
          </section>
        ) : (
          <section className="card empty-state">
            <p>Select a note or open a date to start writing.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void openByDate(toLocalDateStr(new Date()))}
            >
              Start today's note
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
