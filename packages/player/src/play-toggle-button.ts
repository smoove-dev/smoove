import { html, type TemplateResult } from "lit";
import { SmooveControl } from "./base.js";
import { icon } from "./icons.js";
import type { PlayerApi } from "./player-api.js";

/** A play/pause toggle button reflecting and driving playback state. */
export class SmoovePlayerPlayToggleButton extends SmooveControl {
  protected override bind(api: PlayerApi): void {
    this.watch(api.state.playing);
    this.watch(api.state.playPending);
  }

  protected override render(): TemplateResult {
    const state = this.api?.state;
    // While a start waits, a press cancels it.
    const playing = state ? state.playing.get() || state.playPending.get() : false;
    const label = playing ? "Pause" : "Play";
    return html`<button
      type="button"
      class="smoove-player__btn"
      aria-label=${label}
      title=${label}
      @click=${() => this.api?.toggle()}
    >${icon(playing ? "pause" : "play")}</button>`;
  }
}

if (!customElements.get("smoove-player-play-toggle-button")) {
  customElements.define("smoove-player-play-toggle-button", SmoovePlayerPlayToggleButton);
}
