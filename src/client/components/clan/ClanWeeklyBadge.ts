import { html, LitElement } from "lit";
import { customElement, property } from "lit/decorators.js";
import { translateText } from "../../Utils";

/**
 * The weekly challenge badge: a gold medal with a laurel star, worn beside a
 * clan's crest for the week its clan completed the challenge. With a streak
 * of two weeks or more, the number sits on the ribbon. Plain SVG with its own
 * outline so it reads in high contrast.
 */
@customElement("clan-weekly-badge")
export class ClanWeeklyBadge extends LitElement {
  createRenderRoot() {
    return this;
  }

  @property({ type: Number }) streak = 1;
  @property({ type: Number }) size = 24;

  render() {
    const label = translateText("clan_weekly.badge_label", {
      streak: this.streak,
    });
    return html`<svg
      class="inline-block shrink-0 align-middle"
      width=${this.size}
      height=${this.size}
      viewBox="0 0 24 24"
      role="img"
      aria-label=${label}
      data-weekly-badge
    >
      <title>${label}</title>
      <path
        d="M7 1.5 H12 L10.2 9.5 H5.6 Z M17 1.5 H12 L13.8 9.5 H18.4 Z"
        fill="#c0392b"
        stroke="#1c1c1c"
        stroke-width="0.8"
        stroke-linejoin="round"
      />
      <circle
        cx="12"
        cy="14.5"
        r="7.6"
        fill="#f1c40f"
        stroke="#1c1c1c"
        stroke-width="1"
      />
      <circle
        cx="12"
        cy="14.5"
        r="5.6"
        fill="none"
        stroke="#a8741a"
        stroke-width="0.9"
      />
      ${this.streak > 1
        ? html`<text
            x="12"
            y="14.6"
            text-anchor="middle"
            dominant-baseline="central"
            font-size="7.5"
            font-weight="800"
            font-family="system-ui, sans-serif"
            fill="#1c1c1c"
          >
            ${this.streak > 99 ? "99" : this.streak}
          </text>`
        : html`<path
            d="M12 10.3 L13.2 13.1 L16.1 13.4 L13.9 15.3 L14.6 18.2 L12 16.6 L9.4 18.2 L10.1 15.3 L7.9 13.4 L10.8 13.1 Z"
            fill="#1c1c1c"
          />`}
    </svg>`;
  }
}
