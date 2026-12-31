/**
 * Prepares the files a visitor picks. Opening one takes a moment, so a newer pick
 * for the same field, or another customer, can make it outdated on the way.
 */
export class FilePicks {
  private running = 0;
  private readonly newest = new Map<string, symbol>();

  /** True while a prepared file may not be in the video's props yet. */
  get busy(): boolean {
    return this.running > 0;
  }

  /** Rejects when the file can't be used, unless nobody wants it any more. */
  async run<T>(prop: string, prepare: () => Promise<T>, apply: (file: T) => void): Promise<void> {
    const pick = Symbol(prop);
    this.newest.set(prop, pick);
    this.running++;
    try {
      const file = await prepare();
      if (this.newest.get(prop) === pick) apply(file);
    } catch (error) {
      if (this.newest.get(prop) === pick) throw error;
    } finally {
      this.running--;
    }
  }

  cancel(): void {
    this.newest.clear();
  }
}
