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

  /** Reads the saved settings. Saving only starts after this has finished. */
  async load(): Promise<Settings | null> {
    let result: Settings | null = null;
    this.doc = await privateDoc("settings");
    if (this.doc) {
      const snap = await withTimeout(this.doc.get(), TIMEOUT_MS);
      if (snap && snap.exists) result = parseSettings(snap.data());
    }
    if (!result) {
      try {
        const raw = localStorage.getItem(LS_KEY);
        if (raw) result = parseSettings(JSON.parse(raw));
      } catch {
        /* storage missing or damaged: start fresh */
      }
    }
    this.loaded = true;
    if (result) this.lastSaved = JSON.stringify(result);
    return result;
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
    const json = JSON.stringify(s);
    if (json === this.lastSaved) return;
    this.lastSaved = json;
    try {
      localStorage.setItem(LS_KEY, json);
    } catch {
      /* ignore */
    }
    const doc = this.doc;
    if (doc) {
      this.writing = this.writing.then(() => doc.set(s as unknown as Record<string, unknown>)).catch(() => undefined);
    }
  }
}
