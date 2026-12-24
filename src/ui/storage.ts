// Remembers settings per viewer: the artifact database (private per user) with localStorage as fallback.
import type { Settings } from "../core/index.ts";
import { parseSettings } from "../core/index.ts";

interface DocRef {
  get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
  set(data: Record<string, unknown>): Promise<void>;
}

const LS_KEY = "curves.settings";
const TIMEOUT_MS = 10000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(null);
      },
    );
  });
}

/** Capabilities the page may have (each can be absent). */
type Api = { use(name: string): Promise<unknown> };
function api(): Api | undefined {
  const c = (window as unknown as { claude?: Api }).claude;
  return c && typeof c.use === "function" ? c : undefined;
}

async function privateDoc(name: string): Promise<DocRef | null> {
  const a = api();
  if (!a) return null;
  try {
    const [db, user] = (await withTimeout(Promise.all([a.use("db"), a.use("user")]), TIMEOUT_MS)) ?? [null, null];
    const d = db as { doc(path: string): DocRef } | null;
    const u = user as { id(): Promise<string | null> } | null;
    if (!d || !u) return null;
    const id = await withTimeout(u.id(), TIMEOUT_MS);
    if (!id) return null;
    return d.doc(`data/users/${id}/${name}`);
  } catch {
    return null;
  }
}

export class SettingsStore {
  private doc: DocRef | null = null;
  private loaded = false;
  private lastSaved = "";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending: Settings | null = null;
  private writing: Promise<void> = Promise.resolve();
  /** The database could not be read: it is not overwritten with defaults, the next successful read decides. */
  private dbReadable = true;
  /** The last write to the database failed (or the browser copy is newer): write again with the next save. */
  private dbStale = false;

  /** Reads the saved settings: the newer one of the database copy and the browser copy wins.
   *  Saving only starts after this has finished. */
  async load(): Promise<Settings | null> {
    let fromDb: Settings | null = null;
    let fromLocal: Settings | null = null;
    this.doc = await privateDoc("settings");
    if (this.doc) {
      const snap = await withTimeout(this.doc.get(), TIMEOUT_MS);
      if (snap === null) this.dbReadable = false;
      else if (snap.exists) fromDb = parseSettings(snap.data());
    }
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) fromLocal = parseSettings(JSON.parse(raw));
    } catch {
      /* storage missing or damaged: ignore */
    }
    let result = fromDb ?? fromLocal;
    if (fromDb && fromLocal && (fromLocal.savedAt ?? 0) > (fromDb.savedAt ?? 0)) {
      result = fromLocal; // a write to the database was lost earlier
      this.dbStale = true;
    }
    this.loaded = true;
    if (result) this.lastSaved = this.json(result);
    return result;
  }

  private json(s: Settings): string {
    const { savedAt: _ignored, ...rest } = s;
    return JSON.stringify(rest);
  }

  /** Saves after a short pause, only when something changed. */
  save(s: Settings): void {
    if (!this.loaded) return;
    this.pending = s;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 600);
  }

  flush(): void {
    clearTimeout(this.timer);
    const s = this.pending;
    this.pending = null;
    if (!s || !this.loaded) return;
    const json = this.json(s);
    if (json === this.lastSaved && !this.dbStale) return;
    this.lastSaved = json;
    const stamped = { ...s, savedAt: Date.now() };
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(stamped));
    } catch {
      /* ignore */
    }
    const doc = this.doc;
    if (doc && this.dbReadable) {
      this.dbStale = false;
      this.writing = this.writing
        .then(() => doc.set(stamped as unknown as Record<string, unknown>))
        .catch((e) => {
          this.dbStale = true; // try again with the next save, the browser copy is newer until then
          console.warn("Curves: saving the settings failed", e);
        });
    }
  }
}
