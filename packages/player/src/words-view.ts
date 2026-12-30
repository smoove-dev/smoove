/** On the page for screen readers, but not visible. */
export const VISUALLY_HIDDEN =
  "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";

/** The text size, as a part of the player's height, and its limits in pixels. */
const TEXT_SIZE = 0.055;
const MIN_TEXT_PX = 12;
const MAX_TEXT_PX = 44;

/** The caption, the transcript and the text that is read aloud, as elements in the player. */
export class WordsView {
  /** Hidden from screen readers: the transcript has the same words. */
  private readonly _captions: HTMLDivElement;
  private readonly _text: HTMLSpanElement;
  private _transcript: HTMLDivElement | null = null;
  private _announcer: HTMLDivElement | null = null;
  private _lines = "";

  /** Adds its elements right after the stage, which is hidden from screen readers. */
  constructor(stage: HTMLElement) {
    const captions = document.createElement("div");
    captions.className = "smoove-player__captions";
    captions.setAttribute("aria-hidden", "true");
    captions.style.cssText =
      "position:absolute;left:5%;right:5%;bottom:0;display:none;text-align:center;pointer-events:none";
    const text = document.createElement("span");
    // Each text has its own direction, also between two in another language.
    text.dir = "auto";
    text.style.cssText =
      "display:inline-block;max-width:100%;box-sizing:border-box;padding:0.15em 0.5em;border-radius:0.2em;" +
      "background:rgba(0,0,0,0.75);color:#fff;font-family:system-ui,sans-serif;line-height:1.35;" +
      "white-space:pre-line;overflow-wrap:anywhere";
    captions.appendChild(text);
    stage.after(captions);
    this._captions = captions;
    this._text = text;
  }

  /** Shown over the video. Nothing shows for "" and for `null`. */
  setCaption(text: string | null): void {
    this._captions.style.display = text ? "" : "none";
    if (this._text.textContent !== (text ?? "")) this._text.textContent = text;
  }

  setTranscript(lines: readonly string[]): void {
    const key = lines.join("\n");
    // Someone may be reading it, so leave it alone when nothing changed.
    if (key === this._lines) return;
    this._lines = key;
    if (lines.length === 0) {
      this._transcript?.remove();
      this._transcript = null;
      return;
    }
    if (!this._transcript) {
      const transcript = document.createElement("div");
      transcript.className = "smoove-player__transcript";
      transcript.setAttribute("role", "group");
      transcript.setAttribute("aria-label", "Transcript");
      transcript.style.cssText = VISUALLY_HIDDEN;
      this._captions.after(transcript);
      this._transcript = transcript;
    }
    this._transcript.replaceChildren(
      ...lines.map((line) => {
        const p = document.createElement("p");
        p.dir = "auto";
        p.textContent = line;
        return p;
      }),
    );
  }

  /** Read aloud when it changes. `null` removes the element. */
  announce(text: string | null): void {
    if (text === null) {
      this._announcer?.remove();
      this._announcer = null;
      return;
    }
    if (!this._announcer) {
      const announcer = document.createElement("div");
      announcer.className = "smoove-player__announcer";
      announcer.setAttribute("aria-live", "polite");
      announcer.style.cssText = VISUALLY_HIDDEN;
      (this._transcript ?? this._captions).after(announcer);
      this._announcer = announcer;
    }
    if (this._announcer.textContent !== text) this._announcer.textContent = text;
  }

  /** Keep the caption above the control bar and in proportion to the player. */
  layout(playerHeight: number, barHeight: number): void {
    const size = Math.min(MAX_TEXT_PX, Math.max(MIN_TEXT_PX, playerHeight * TEXT_SIZE));
    this._captions.style.fontSize = `${size}px`;
    this._captions.style.bottom = `${barHeight + size * 0.6}px`;
  }

  remove(): void {
    this._captions.remove();
    this._transcript?.remove();
    this._announcer?.remove();
  }
}
