import { html, svg, type TemplateResult } from "lit";
import { parts } from "../time.ts";
import { BASE, LAYERS, LEVELS, WORLD, litWindows, outline } from "./city.ts";
import { mixHex, skyAt, starPaths, veilFor, wrapMinute } from "./sky.ts";

const NIGHT_BG = "#0b1428";
const GOLD = "#f2bd6b";
const CREAM = "#f5efe3";
const COPIES = 3;
const HORIZON = 92;

const [FAINT_STARS, CLEAR_STARS] = starPaths();
const SILHOUETTES = LAYERS.map((layer) => outline(layer, COPIES));
const windowCache = new Map<number, string[][]>();

/** Minutes after local midnight in the sample's time zone. */
export function minuteOfDay(now: Date): number {
  const p = parts(now);
  return Number(p.hour) * 60 + Number(p.minute);
}

function windowsAt(minute: number): string[][] {
  let cached = windowCache.get(minute);
  if (!cached) {
    if (windowCache.size > 4) windowCache.clear();
    cached = LAYERS.map((layer) => litWindows(layer.buildings, minute, COPIES));
    windowCache.set(minute, cached);
  }
  return cached;
}

/**
 * The sky and city behind a night screen. It sits fixed behind the whole page
 * (see night.styles.ts) and follows the sample clock. Nothing in it moves.
 */
export function nightBackdrop(now: Date): TemplateResult {
  const minute = wrapMinute(minuteOfDay(now));
  const sky = skyAt(minute);
  const veil = veilFor(minute);
  const gradient = `linear-gradient(to bottom, ${sky.top} 0%, ${sky.middle} ${HORIZON * 0.45}%, ${sky.bottom} ${HORIZON}%, ${sky.bottom} 100%)`;
  const sunTop = sky.sun === null ? null : HORIZON - sky.sun * 68;
  const moonTop = sky.moon === null ? null : HORIZON - sky.moon * 84;
  const lit = windowsAt(minute);
  const viewBox = `0 0 ${WORLD * COPIES} ${BASE}`;
  return html`<div class="sky-backdrop" aria-hidden="true">
    <div class="sky" style="background:${gradient}"></div>
    ${
      sunTop === null
        ? null
        : html`<svg class="disc" style="top:${sunTop}%" viewBox="0 0 100 100">
            <circle cx="50" cy="50" r="50" fill=${GOLD} fill-opacity="0.96"></circle>
          </svg>`
    }
    ${
      moonTop === null
        ? null
        : html`<svg class="disc" style="top:${moonTop}%;opacity:${sky.night}" viewBox="0 0 100 100">
            <path d="M62 14A38 38 0 1 0 88 62A32 32 0 0 1 62 14Z" fill=${CREAM}></path>
          </svg>`
    }
    <svg
      class="stars faint"
      style="opacity:${sky.night * 0.45}"
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMin slice"
    >
      <path d=${FAINT_STARS} fill=${CREAM}></path>
    </svg>
    <svg
      class="stars clear"
      style="opacity:${sky.night * 0.95}"
      viewBox="0 0 1600 1000"
      preserveAspectRatio="xMidYMin slice"
    >
      <path d=${CLEAR_STARS} fill=${CREAM}></path>
    </svg>
    <div class="veil" style="opacity:${veil}"></div>
    <div class="city">
      <div class="skyline">
        ${LAYERS.map(
          (layer, i) =>
            html`<svg viewBox=${viewBox} preserveAspectRatio="xMinYMax slice">
              ${svg`<path d=${SILHOUETTES[i]!} fill=${i === 0 ? mixHex(sky.bottom, NIGHT_BG, 0.62) : NIGHT_BG}></path>`}
              <g style="opacity:${sky.night}">
                ${lit[i]!.map((d, level) =>
                  d
                    ? svg`<path d=${d} fill=${GOLD} fill-opacity=${(layer.alpha * ((level + 0.5) / LEVELS)).toFixed(3)}></path>`
                    : null,
                )}
              </g>
            </svg>`,
        )}
      </div>
      <div class="ground"></div>
    </div>
  </div>`;
}
