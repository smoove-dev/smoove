import { html, type TemplateResult } from "lit";
import { SmooveControl } from "./base.js";
import { icon } from "./icons.js";
import type { PlayerApi } from "./player-api.js";

/**
 * Shows and hides captions. Hidden while there are none. Once it is there, it stays
 * for the rest of a playlist, so that the keyboard focus isn't lost.
 */
export class SmoovePlayerCaptionsButton extends SmooveControl {
  static override properties = { on: { type: Boolean, reflect: true } };
  declare on?: boolean;
  private _appeared = false;

  protected override bind(api: PlayerApi): void {
    this.watch(api.state.captionsVisible);
    this.watch(api.state.captionsAvailable);
    this.watch(api.state.count);
  }

  protected override willUpdate(): void {
    const state = this.api?.state;
    this.on = state?.captionsVisible.get() ?? false;
    if (this._available()) this._appeared = true;
    else if (!state?.count.get()) this._appeared = false;
    this.hidden = !this._appeared;
    // An author `display` rule would win over `hidden`.
    this.style.display = this.hidden ? "none" : "";
  }

  private _available(): boolean {
    return this.api?.state.captionsAvailable.get() ?? false;
  }

  protected override render(): TemplateResult {
    return html`<button
      type="button"
      class="smoove-player__btn"
      aria-label="Captions"
      title="Captions"
      aria-pressed=${this.on ? "true" : "false"}
      aria-disabled=${this._available() ? "false" : "true"}
      @click=${() => {
        if (this._available()) this.api?.toggleCaptions();
      }}
    >${icon("captions")}</button>`;
  }
}

if (!customElements.get("smoove-player-captions-button")) {
  customElements.define("smoove-player-captions-button", SmoovePlayerCaptionsButton);
}
