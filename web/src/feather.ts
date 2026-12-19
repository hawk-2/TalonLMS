import { svg } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import {
  featherShape,
  type FeatherBand,
  type FeatherShape,
} from "../../mobile/src/components/scene/feather-shape.ts";
import { palette } from "../../mobile/src/theme/tokens.ts";
import "./scene.css";

let cachedKey = "";
let cachedShape: FeatherShape | undefined;
export function feather(bands: FeatherBand[], label?: string) {
  const key = JSON.stringify(bands);
  if (!cachedShape || cachedKey !== key) {
    cachedKey = key;
    cachedShape = featherShape({
      width: 360,
      height: 72,
      bands,
      detail: 0.35,
      seed: 7,
      down: true,
      shaftColor: palette.dark.text,
      downColor: palette.dark.textMuted,
    });
  }
  const shape = cachedShape;
  return svg`<svg class="feather" viewBox="0 0 ${shape.viewWidth} ${shape.viewHeight}" role=${ifDefined(label ? "img" : undefined)} aria-label=${ifDefined(label)} aria-hidden=${ifDefined(label ? undefined : "true")}>
    <path d=${shape.shaft} fill="none" stroke=${palette.dark.text} stroke-width=${shape.shaftWidth}></path>
    ${shape.parts.map((part) => svg`<path class="feather-part" d=${part.d} fill="none" stroke=${part.color} stroke-width=${shape.barbWidth} stroke-linecap="round" style="--step:${part.step};transform-origin:${part.ox}px ${part.oy}px"></path>`)}
  </svg>`;
}
