import { LitElement, html, svg } from "lit";
import {
  BASE,
  LAYERS,
  LEVELS,
  WORLD,
  litWindows,
  mixHex,
  outline,
  starPaths,
} from "../../mobile/src/data/scene-shapes.ts";
import { skyAt, veilFor, wrapMinute, type Sky } from "../../mobile/src/data/sky.ts";
import type { LeaderboardRow } from "../../mobile/src/data/focus-types.ts";
import { COLUMNS, formation, type Spot } from "../../mobile/src/components/flock/formation.ts";
import { palette } from "../../mobile/src/theme/tokens.ts";
import { hawk } from "./hawk.ts";
import "./scene.css";

const stars = starPaths(1600, 620, 230);
const outlines = LAYERS.map((layer) => outline(layer, 3));
// The scene draws every second while a timer runs, but its windows change once a minute.
let lit: { minute: number; paths: string[][] } | undefined;
let sceneId = 0;
function windowsAt(minute: number) {
  if (lit?.minute !== minute) {
    lit = { minute, paths: LAYERS.map((layer) => litWindows(layer.buildings, minute, 3)) };
  }
  return lit.paths;
}
function skyImage(sky: Sky, id: string) {
  return svg`<svg viewBox="0 0 100 100" preserveAspectRatio="none"><defs><linearGradient id=${id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color=${sky.top}></stop><stop offset="0.7" stop-color=${sky.middle}></stop><stop offset="1" stop-color=${sky.bottom}></stop></linearGradient></defs><rect width="100" height="100" fill="url(#${id})"></rect></svg>`;
}
function disc(sky: Sky, veil: number) {
  const moon = sky.moon !== null;
  const elevation = moon ? sky.moon : sky.sun;
  if (elevation === null) return "";
  const top = 92 - elevation * (moon ? 84 : 68);
  return html`<div
    class="scene-disc"
    style="--fall:${top};opacity:${veil >= 0.35 ? 0 : moon ? sky.night : 1}"
  >
    <svg viewBox="0 0 100 100">
      ${moon ? svg`<path d="M62 14A38 38 0 1 0 88 62A32 32 0 0 1 62 14Z" fill=${palette.dark.text}></path>` : svg`<circle cx="50" cy="50" r="50" fill=${palette.dark.primary} fill-opacity="0.96"></circle>`}
    </svg>
  </div>`;
}
function city(sky: Sky, minute: number) {
  const paths = windowsAt(minute);
  return html`<div class="scene-city">
    ${LAYERS.map(
      (layer, i) =>
        html`<div class="scene-layer" data-layer=${i ? "near" : "far"}>
          <div class="scene-track">
            <svg viewBox="0 0 ${WORLD * 3} ${BASE}" preserveAspectRatio="none">
              <path
                d=${outlines[i]}
                fill=${i ? palette.dark.background : mixHex(sky.bottom, palette.dark.background, 0.62)}
              ></path>
              ${paths[i].map((path, level) => svg`<path d=${path} fill=${palette.dark.primary} fill-opacity=${sky.night * layer.alpha * ((level + 0.5) / LEVELS)}></path>`)}
            </svg>
          </div>
        </div>`,
    )}
  </div>`;
}
function bird(row: LeaderboardRow | null, spot: Spot, delay: number, lead = false, perched = false) {
  const tone = row?.isMe ? "flock-me" : lead ? "lead" : "other";
  return html`<div
    class="scene-bird"
    data-tone=${tone}
    data-perched=${String(perched)}
    style="left:${(spot.column * 100) / COLUMNS}%;top:${spot.top}px;--delay:${delay}ms;--bird-opacity:${row ? 1 : 0.3}"
  >
    <div class="scene-bird-art">${hawk(tone)}</div>
    ${row ? html`<div class="scene-bird-label"><span>${row.name}</span>${row.rating === null ? "" : html`<span>${Math.round(row.rating).toLocaleString("en-US")}</span>`}</div>` : ""}
  </div>`;
}
function flock(rows: LeaderboardRow[], height: number, loading: boolean) {
  const room = Math.max(0, height - 104);
  if (loading) return formation([3, 2, 1], room, 104).map((spot, i) => bird(null, spot, i * 60));
  const ranked = rows.filter((row) => row.rating !== null).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  const mine = ranked.findIndex((row) => row.isMe);
  const shown = mine >= 8 ? [...ranked.slice(0, 7), ranked[mine]] : ranked.slice(0, 8);
  const resting = rows.filter((row) => row.rating === null).slice(0, 8 - shown.length);
  const lowest = (shown.at(-1)?.rating ?? 0) - 1;
  const spots = formation([...shown.map((row) => row.rating ?? 0), ...resting.map(() => lowest)], room, 104);
  return [
    ...shown.map((row, i) => bird(row, spots[i], (shown.length - 1 - i) * 90, i === 0)),
    ...resting.map((row, i) => bird(row, spots[shown.length + i], (shown.length + i) * 90, false, true)),
  ];
}
export class TalonScene extends LitElement {
  static properties = {
    minute: { attribute: false },
    mode: { attribute: false },
    hawk: { attribute: false },
    climb: { attribute: false },
    shift: { attribute: false },
    birds: { attribute: false },
    loading: { attribute: false },
    flockHeight: { state: true },
  };
  minute: number | undefined;
  mode: "still" | "focus" | "paused" | "unlocked" = "still";
  hawk = true;
  climb = 0;
  shift = 0;
  birds: LeaderboardRow[] | null = null;
  loading = false;
  private flockHeight = 0;
  private clock?: ReturnType<typeof setInterval>;
  private observer?: ResizeObserver;
  private observed?: Element;
  private readonly gradientId = `scene-sky-${++sceneId}`;
  createRenderRoot() {
    return this;
  }
  connectedCallback() {
    super.connectedCallback();
    this.setAttribute("aria-hidden", "true");
    this.clock = setInterval(() => {
      if (this.minute === undefined) this.requestUpdate();
    }, 30000);
    this.observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) this.flockHeight = entry.contentRect.height;
    });
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    clearInterval(this.clock);
    this.observer?.disconnect();
    this.observed = undefined;
  }
  protected updated() {
    const target = this.querySelector(".scene-flock");
    if (target !== this.observed) {
      this.observer?.disconnect();
      this.observed = target ?? undefined;
      if (target) this.observer?.observe(target);
    }
  }
  render() {
    const now = new Date();
    const minute = Math.floor(wrapMinute(this.minute ?? now.getHours() * 60 + now.getMinutes()));
    const sky = skyAt(minute);
    const veil = veilFor(minute);
    return html`<div
      class="scene-root"
      data-mode=${this.mode}
      style="--climb:${Math.max(0, Math.min(1, this.climb))};--shift:${this.shift}px"
    >
      <div class="scene-sky">${skyImage(sky, this.gradientId)}</div>
      <div class="scene-stars" style="opacity:${sky.night}">
        <svg viewBox="0 0 1600 620" preserveAspectRatio="xMidYMin slice">
          <path d=${stars[0]} fill=${palette.dark.text} opacity="0.45"></path>
          <path d=${stars[1]} fill=${palette.dark.text} opacity="0.95"></path>
        </svg>
      </div>
      ${this.birds ? "" : disc(sky, veil)}${city(sky, minute)}
      <div class="scene-veil" style="opacity:${veil}"></div>
      ${this.birds !== null ? html`<div class="scene-flock">${flock(this.birds, this.flockHeight, this.loading)}</div>` : this.hawk ? html`<div class="scene-hawk"><div class="scene-hawk-flight">${hawk()}</div></div>` : ""}
    </div>`;
  }
}
if (!customElements.get("talon-scene")) customElements.define("talon-scene", TalonScene);
