// App wide switches that are remembered: Modern look and Restore on start.
export type AppKey = "modern" | "restore";

export class AppState {
  modern = false;
  restore = false;
  private listeners: Array<(key: AppKey) => void> = [];

  get(key: AppKey): boolean {
    return this[key];
  }

  set(key: AppKey, value: boolean): void {
    if (this[key] === value) return;
    this[key] = value;
    if (key === "modern") this.applyLook();
    this.listeners.forEach((l) => l(key));
  }

  /** Sets both without telling the listeners about a change to save (used when loading). */
  load(modern: boolean, restore: boolean): void {
    this.modern = modern;
    this.restore = restore;
    this.applyLook();
    this.listeners.forEach((l) => l("modern"));
  }

  onChange(cb: (key: AppKey) => void): void {
    this.listeners.push(cb);
  }

  snapshot(): { modern: boolean; restore: boolean } {
    return { modern: this.modern, restore: this.restore };
  }

  private applyLook(): void {
    document.body.classList.toggle("modern", this.modern);
    // the stages read their colours from CSS, so they must look again
    window.dispatchEvent(new Event("themechange"));
  }
}
