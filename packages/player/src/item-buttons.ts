import { html, type TemplateResult } from "lit";
import { SmooveControl } from "./base.js";
import { icon } from "./icons.js";
import type { PlayerApi } from "./player-api.js";

/** What the previous and next buttons share. Hidden unless the playlist has two or more. */
abstract class ItemButton extends SmooveControl {
  protected abstract readonly delta: 1 | -1;
  protected abstract readonly label: string;
  protected abstract readonly iconName: string;

  protected override bind(api: PlayerApi): void {
    this.watch(api.state.index);
    this.watch(api.state.count);
    this.watch(api.state.loop);
  }

  protected override willUpdate(): void {
    this.hidden = (this.api?.state.count.get() ?? 0) < 2;
    // An author `display` rule would win over `hidden`.
    this.style.display = this.hidden ? "none" : "";
  }

  private _available(): boolean {
    const state = this.api?.state;
    if (!state) return false;
    const place = state.index.get() + this.delta;
    return state.loop.get() || (place >= 0 && place < state.count.get());
  }

  private _onClick(): void {
    if (this.delta > 0) this.api?.next();
    else this.api?.previous();
  }

  protected override render(): TemplateResult {
    // Not `disabled`: that would drop the keyboard focus at the end of the list.
    return html`<button
      type="button"
      class="smoove-player__btn"
      aria-label=${this.label}
      title=${this.label}
      aria-disabled=${this._available() ? "false" : "true"}
      @click=${() => this._onClick()}
    >${icon(this.iconName)}</button>`;
  }
}

/** Goes to the previous composition of a playlist. */
export class SmoovePlayerPreviousButton extends ItemButton {
  protected readonly delta = -1;
  protected readonly label = "Previous";
  protected readonly iconName = "prev";
}

/** Goes to the next composition of a playlist. */
export class SmoovePlayerNextButton extends ItemButton {
  protected readonly delta = 1;
  protected readonly label = "Next";
  protected readonly iconName = "next";
}

if (!customElements.get("smoove-player-previous-button")) {
  customElements.define("smoove-player-previous-button", SmoovePlayerPreviousButton);
}
if (!customElements.get("smoove-player-next-button")) {
  customElements.define("smoove-player-next-button", SmoovePlayerNextButton);
}
