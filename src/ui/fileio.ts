// Opening and saving curve set files.
type Downloads = { save(arg: { filename: string; data: string | Blob }): Promise<unknown> };
type Api = { use(name: string): Promise<unknown> };

function api(): Api | undefined {
  const c = (window as unknown as { claude?: Api }).claude;
  return c && typeof c.use === "function" ? c : undefined;
}

let downloadsPromise: Promise<Downloads | null> | undefined;

/** The artifact download capability; null means saving is not possible here and Save should be hidden.
 *  Without the claude runtime (local file) a plain browser download is used. */
export function getDownloads(): Promise<Downloads | null> {
  downloadsPromise ??= (async () => {
    const a = api();
    if (!a) {
      return {
        async save({ filename, data }) {
          const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: "application/json" }));
          const link = document.createElement("a");
          link.href = url;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
      };
    }
    try {
      return ((await a.use("downloads")) as Downloads | null) ?? null;
    } catch {
      return null;
    }
  })();
  return downloadsPromise;
}

/** Saves text or a binary Blob (a picture) through the download capability. */
export async function saveText(filename: string, data: string | Blob): Promise<string | null> {
  const d = await getDownloads();
  if (!d) return "Saving is not available here.";
  try {
    await d.save({ filename, data });
    return null;
  } catch (e) {
    return `Saving failed: ${(e as Error).message ?? e}`;
  }
}

export function pickFile(): Promise<{ name: string; text: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json,text/plain";
    input.addEventListener("change", async () => {
      const f = input.files?.[0];
      if (!f) return resolve(null);
      try {
        resolve({ name: f.name, text: await f.text() });
      } catch {
        resolve(null);
      }
    });
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}
