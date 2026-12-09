// src/app/admin/settings/page.tsx
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppNav } from "@/components/AppNav";
import { useUser } from "@/context/UserContext";
import { apiRequest, ApiError } from "@/lib/apiClient";

// Admin settings (admin role only).
//   GET   /clubs/current           -> name, join code, minReflectionWords, currentBookId
//   PATCH /clubs                   -> { name?, joinCode?, minReflectionWords? }
//   GET   /books                   -> the club's books
//   POST  /books                   -> add a book
//   PATCH /clubs/current-book      -> { bookId }
//   GET   /chapters/current-book   -> chapters of the current book
//   POST  /chapters                -> add a chapter to the current book
// Only settings the app actually uses are shown. timezone, pauseWeeksPerTerm
// and requireGuardianConsentUnder18 exist on the model but nothing reads them.

type Club = {
  id: string;
  name: string;
  joinCode: string;
  settings: { minReflectionWords: number; currentBookId: string | null };
};

type Book = {
  _id: string;
  title: string;
  author: string;
  noOfPages: number;
  noOfChapters: number;
};

type Chapter = {
  id: string;
  number: number;
  title: string;
  keyScripture: string[];
};

function errorText(err: unknown) {
  return err instanceof ApiError
    ? err.message
    : "Could not reach the server. Check your connection.";
}

const inputClass =
  "w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500";
const labelClass = "text-[11px] font-semibold text-slate-500 dark:text-slate-400";
const cardClass =
  "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4";
const primaryBtn =
  "font-heading w-full rounded-xl bg-indigo-950 dark:bg-indigo-800 text-white font-bold py-2.5 text-sm disabled:opacity-40";
const secondaryBtn =
  "font-heading rounded-xl border-2 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold py-2 px-3 text-sm disabled:opacity-40";

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-heading text-sm font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mt-8">
      {children}
    </h2>
  );
}

function Notice({ kind, text }: { kind: "ok" | "error"; text: string }) {
  return (
    <p
      className={`mt-3 text-xs rounded-lg px-3 py-2 border ${
        kind === "ok"
          ? "text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900"
          : "text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900"
      }`}
    >
      {text}
    </p>
  );
}

export default function AdminSettingsPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const isAdmin = user?.role === "admin";

  const [club, setClub] = useState<Club | null>(null);
  const [books, setBooks] = useState<Book[] | null>(null);
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (userLoading) return;
    if (!user) router.replace("/login");
    else if (!isAdmin) router.replace("/admin");
  }, [userLoading, user, isAdmin, router]);

  // No current book -> the endpoint answers 400 NO_CURRENT_BOOK; that just
  // means "no chapters to show", not a page error.
  const loadChapters = useCallback(() => {
    return apiRequest<{ chapters: Chapter[] }>("/chapters/current-book")
      .then((d) => setChapters(d.chapters))
      .catch((err) => {
        if (err instanceof ApiError && err.code === "NO_CURRENT_BOOK") {
          setChapters([]);
        } else {
          setChapters(null);
          setLoadError(errorText(err));
        }
      });
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    Promise.all([
      apiRequest<Club>("/clubs/current"),
      apiRequest<Book[]>("/books"),
    ])
      .then(([c, b]) => {
        if (cancelled) return;
        setClub(c);
        setBooks(b);
      })
      .catch((err) => !cancelled && setLoadError(errorText(err)));
    loadChapters();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, loadChapters]);

  if (userLoading || !user || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <p className="text-sm text-slate-400">Loading…</p>
      </div>
    );
  }

  const currentBook =
    books?.find((b) => b._id === club?.settings.currentBookId) ?? null;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors pb-24">
      <div className="max-w-sm mx-auto px-4 pt-10">
        <Link
          href="/admin"
          className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 underline"
        >
          ← Back
        </Link>
        <h1 className="font-heading text-2xl font-extrabold text-indigo-950 dark:text-white mt-2">
          Club settings
        </h1>

        {loadError && <Notice kind="error" text={loadError} />}
        {!club && !loadError && (
          <p className="mt-6 text-sm text-center text-slate-400">Loading…</p>
        )}

        {club && (
          <>
            <SectionTitle>Club</SectionTitle>
            <ClubForm club={club} onSaved={setClub} />
          </>
        )}

        {club && books && (
          <>
            <SectionTitle>Books</SectionTitle>
            <BookList
              books={books}
              currentBookId={club.settings.currentBookId}
              onCurrentChanged={(bookId) => {
                setClub({ ...club, settings: { ...club.settings, currentBookId: bookId } });
                setChapters(null);
                loadChapters();
              }}
            />
            <AddBookForm onAdded={(b) => setBooks([...books, b])} />
          </>
        )}

        {club && books && (
          <>
            <SectionTitle>
              Chapters{currentBook ? ` · ${currentBook.title}` : ""}
            </SectionTitle>
            {!currentBook ? (
              <div className={`${cardClass} mt-2`}>
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Set a current book above to add its chapters.
                </p>
              </div>
            ) : chapters === null ? (
              <p className="mt-2 text-sm text-slate-400">Loading…</p>
            ) : (
              <ChapterSection
                book={currentBook}
                chapters={chapters}
                onAdded={(c) =>
                  setChapters(
                    [...chapters, c].sort((a, b) => a.number - b.number),
                  )
                }
              />
            )}
          </>
        )}
      </div>

      <AppNav />
    </div>
  );
}

// ---------------------------------------------------------------- Club

function ClubForm({ club, onSaved }: { club: Club; onSaved: (c: Club) => void }) {
  const [name, setName] = useState(club.name);
  const [joinCode, setJoinCode] = useState(club.joinCode);
  const [minWords, setMinWords] = useState(String(club.settings.minReflectionWords));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const code = joinCode.trim().toUpperCase();
  const changes: Record<string, unknown> = {};
  if (name.trim() !== club.name) changes.name = name.trim();
  if (code !== club.joinCode) changes.joinCode = code;
  if (Number(minWords) !== club.settings.minReflectionWords)
    changes.minReflectionWords = Number(minWords);

  const problems: string[] = [];
  if (!name.trim()) problems.push("The club needs a name.");
  if (!/^[A-Z0-9]{4,12}$/.test(code))
    problems.push("Join code: 4–12 letters or numbers.");
  const n = Number(minWords);
  if (!Number.isInteger(n) || n < 1 || n > 100)
    problems.push("Minimum words: a whole number from 1 to 100.");

  async function save() {
    setSaving(true);
    setNotice(null);
    try {
      await apiRequest("/clubs", { method: "PATCH", body: JSON.stringify(changes) });
      onSaved({
        ...club,
        name: name.trim(),
        joinCode: code,
        settings: { ...club.settings, minReflectionWords: n },
      });
      setJoinCode(code);
      setNotice({ kind: "ok", text: "Saved." });
    } catch (err) {
      setNotice({ kind: "error", text: errorText(err) });
    } finally {
      setSaving(false);
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(club.joinCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked (http, permissions); the code is visible anyway.
    }
  }

  return (
    <div className={`${cardClass} mt-2 space-y-4`}>
      <div>
        <label htmlFor="clubName" className={labelClass}>
          Club name
        </label>
        <input
          id="clubName"
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="joinCode" className={labelClass}>
          Join code
        </label>
        <div className="flex gap-2">
          <input
            id="joinCode"
            value={joinCode}
            maxLength={12}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            className={`${inputClass} font-mono tracking-widest`}
          />
          <button type="button" onClick={copyCode} className={`${secondaryBtn} flex-none`}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        {changes.joinCode !== undefined && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
            New members will need the new code. “{club.joinCode}” stops working
            once you save. Existing members aren&apos;t affected.
          </p>
        )}
      </div>

      <div>
        <label htmlFor="minWords" className={labelClass}>
          Minimum words per takeaway
        </label>
        <input
          id="minWords"
          type="number"
          inputMode="numeric"
          min={1}
          max={100}
          value={minWords}
          onChange={(e) => setMinWords(e.target.value)}
          className={`${inputClass} w-28`}
        />
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
          Shorter takeaways score no points. Applies to new submissions only.
        </p>
      </div>

      {problems.length > 0 && (
        <ul className="text-xs text-amber-800 dark:text-amber-300 space-y-0.5">
          {problems.map((p) => (
            <li key={p}>• {p}</li>
          ))}
        </ul>
      )}

      <button
        disabled={saving || problems.length > 0 || Object.keys(changes).length === 0}
        onClick={save}
        className={primaryBtn}
      >
        {saving ? "Saving…" : "Save changes"}
      </button>
      {notice && <Notice kind={notice.kind} text={notice.text} />}
    </div>
  );
}

// ---------------------------------------------------------------- Books

function BookList({
  books,
  currentBookId,
  onCurrentChanged,
}: {
  books: Book[];
  currentBookId: string | null;
  onCurrentChanged: (bookId: string) => void;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function makeCurrent(bookId: string) {
    setBusy(true);
    setError(null);
    try {
      await apiRequest("/clubs/current-book", {
        method: "PATCH",
        body: JSON.stringify({ bookId }),
      });
      setConfirmId(null);
      onCurrentChanged(bookId);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (books.length === 0) {
    return (
      <div className={`${cardClass} mt-2`}>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          No books yet. Add the club&apos;s first one below.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 mt-2">
      {books.map((b) => {
        const current = b._id === currentBookId;
        return (
          <div key={b._id} className={cardClass}>
            <div className="flex justify-between items-start gap-2">
              <div className="min-w-0">
                <p className="font-heading font-bold text-indigo-950 dark:text-white">
                  {b.title}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {b.author} · {b.noOfChapters} chapters · {b.noOfPages} pages
                </p>
              </div>
              {current && (
                <span className="flex-none text-[11px] font-bold rounded-full px-2 py-0.5 bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  Current
                </span>
              )}
            </div>

            {!current &&
              (confirmId === b._id ? (
                <div className="mt-3">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    New reading weeks will use this book. Weeks already created
                    keep their chapters.
                  </p>
                  <div className="flex gap-2 mt-2">
                    <button
                      disabled={busy}
                      onClick={() => makeCurrent(b._id)}
                      className="font-heading flex-1 rounded-xl bg-indigo-950 dark:bg-indigo-800 text-white font-bold py-2 text-sm disabled:opacity-50"
                    >
                      {busy ? "Saving…" : "Yes, switch"}
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => setConfirmId(null)}
                      className={`${secondaryBtn} flex-1`}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => {
                    setError(null);
                    setConfirmId(b._id);
                  }}
                  className={`${secondaryBtn} w-full mt-3`}
                >
                  Make current book
                </button>
              ))}
          </div>
        );
      })}
      {error && <Notice kind="error" text={error} />}
    </div>
  );
}

function AddBookForm({ onAdded }: { onAdded: (b: Book) => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [pages, setPages] = useState("");
  const [chapterCount, setChapterCount] = useState("");
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const p = Number(pages);
  const c = Number(chapterCount);
  const urlOk = !url.trim() || /^https?:\/\/\S+$/i.test(url.trim());
  const ready =
    title.trim() &&
    author.trim() &&
    Number.isInteger(p) &&
    p >= 1 &&
    Number.isInteger(c) &&
    c >= 1 &&
    urlOk;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const book = await apiRequest<Book>("/books", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          author: author.trim(),
          noOfPages: p,
          noOfChapters: c,
          label: label.trim() || undefined,
          url: url.trim() || undefined,
        }),
      });
      onAdded(book);
      setTitle("");
      setAuthor("");
      setPages("");
      setChapterCount("");
      setLabel("");
      setUrl("");
      setOpen(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className={`${secondaryBtn} w-full mt-3`}>
        + Add a book
      </button>
    );
  }

  return (
    <div className={`${cardClass} mt-3 space-y-3`}>
      <p className="font-heading font-bold text-indigo-950 dark:text-white">Add a book</p>
      <div>
        <label htmlFor="bookTitle" className={labelClass}>Title</label>
        <input id="bookTitle" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
      </div>
      <div>
        <label htmlFor="bookAuthor" className={labelClass}>Author</label>
        <input id="bookAuthor" value={author} onChange={(e) => setAuthor(e.target.value)} className={inputClass} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="bookPages" className={labelClass}>Pages</label>
          <input id="bookPages" type="number" min={1} inputMode="numeric" value={pages} onChange={(e) => setPages(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label htmlFor="bookChapters" className={labelClass}>Chapters</label>
          <input id="bookChapters" type="number" min={1} inputMode="numeric" value={chapterCount} onChange={(e) => setChapterCount(e.target.value)} className={inputClass} />
        </div>
      </div>
      <div>
        <label htmlFor="bookUrl" className={labelClass}>Where to get it (optional)</label>
        <input id="bookUrl" value={url} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} className={inputClass} />
        {!urlOk && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1">
            Use a full link starting with http:// or https://
          </p>
        )}
        <input
          aria-label="Link label"
          value={label}
          placeholder="Label, e.g. Publisher's site"
          onChange={(e) => setLabel(e.target.value)}
          className={`${inputClass} mt-2`}
        />
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
          Link to an official source only. Never upload or link a copy of the book.
        </p>
      </div>
      {error && <Notice kind="error" text={error} />}
      <div className="flex gap-2">
        <button disabled={!ready || saving} onClick={save} className={`${primaryBtn} flex-1`}>
          {saving ? "Adding…" : "Add book"}
        </button>
        <button disabled={saving} onClick={() => setOpen(false)} className={`${secondaryBtn} flex-1`}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Chapters

function ChapterSection({
  book,
  chapters,
  onAdded,
}: {
  book: Book;
  chapters: Chapter[];
  onAdded: (c: Chapter) => void;
}) {
  const nextNumber = (chapters.at(-1)?.number ?? 0) + 1;
  const [number, setNumber] = useState("");
  const [title, setTitle] = useState("");
  const [scriptures, setScriptures] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Blank number field means "the next one".
  const num = number === "" ? nextNumber : Number(number);
  const taken = chapters.some((c) => c.number === num);
  const ready = Number.isInteger(num) && num >= 1 && !taken && title.trim();
  const complete = chapters.length >= book.noOfChapters;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const keyScripture = scriptures
        .split(/[\n;]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const created = await apiRequest<{
        _id: string;
        number: number;
        title: string;
        keyScripture: string[];
      }>("/chapters", {
        method: "POST",
        body: JSON.stringify({ number: num, title: title.trim(), keyScripture }),
      });
      onAdded({
        id: created._id,
        number: created.number,
        title: created.title,
        keyScripture: created.keyScripture,
      });
      setNumber("");
      setTitle("");
      setScriptures("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className={`${cardClass} mt-2`}>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {chapters.length} of {book.noOfChapters} chapters added
        </p>
        {chapters.length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
            {chapters.map((c) => (
              <li key={c.id} className="py-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {c.number}. {c.title}
                </p>
                {c.keyScripture.length > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {c.keyScripture.join(" · ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={`${cardClass} mt-3 space-y-3`}>
        <p className="font-heading font-bold text-indigo-950 dark:text-white">
          Add a chapter
        </p>
        {complete && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300">
            All {book.noOfChapters} chapters are in. You can still add more if
            the count was wrong.
          </p>
        )}
        <div className="grid grid-cols-[5rem_1fr] gap-3">
          <div>
            <label htmlFor="chNumber" className={labelClass}>No.</label>
            <input
              id="chNumber"
              type="number"
              min={1}
              inputMode="numeric"
              value={number}
              placeholder={String(nextNumber)}
              onChange={(e) => setNumber(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="chTitle" className={labelClass}>Title</label>
            <input id="chTitle" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
          </div>
        </div>
        {taken && (
          <p className="text-[11px] text-amber-700 dark:text-amber-300">
            Chapter {num} already exists.
          </p>
        )}
        <div>
          <label htmlFor="chScripture" className={labelClass}>
            Key scriptures (optional, one per line)
          </label>
          <textarea
            id="chScripture"
            rows={2}
            value={scriptures}
            placeholder={"John 3:16\nRomans 12:2"}
            onChange={(e) => setScriptures(e.target.value)}
            className={`${inputClass} resize-none`}
          />
        </div>
        {error && <Notice kind="error" text={error} />}
        <button disabled={!ready || saving} onClick={save} className={primaryBtn}>
          {saving ? "Adding…" : `Add chapter ${Number.isInteger(num) ? num : ""}`}
        </button>
      </div>
    </>
  );
}
