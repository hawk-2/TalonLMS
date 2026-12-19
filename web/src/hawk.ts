import { svg } from "lit";
import { HAWK, mixHex } from "../../mobile/src/data/scene-shapes.ts";
import { palette } from "../../mobile/src/theme/tokens.ts";
import "./scene.css";

// flock-me uses the brighter underwing used for the student's bird in a flock.
export function hawk(tone: "me" | "flock-me" | "lead" | "other" = "me") {
  const p = palette.dark;
  const color = tone === "other" ? p.textMuted : p.text;
  const under = tone === "flock-me" ? p.primary : tone === "other" ? p.outline : p.textMuted;
  const tail = tone === "me" || tone === "flock-me" ? p.ember : p.divider;
  const wing = (dir: number, sweep: number, fold: number, fill: string) => {
    const shade = mixHex(fill, p.background, 0.2);
    return svg`<g class="hawk-wing"><g transform="matrix(1 0 ${sweep} ${dir * fold} 0 0)">
      <path d=${HAWK.WING} fill=${fill}></path><path d=${HAWK.COVERTS} fill=${shade}></path>
      <path d=${HAWK.BARS} stroke=${shade} stroke-width="2.2" stroke-linecap="round" fill="none"></path>
    </g></g>`;
  };
  return svg`<svg viewBox="0 0 140 140" aria-hidden="true"><g transform="translate(70 70)">
    <g transform="rotate(${(-HAWK.REST_LEAN * 180) / Math.PI})"><g class="hawk-body">
      ${wing(-1, 0.14, 0.84, under)}${wing(1, 0.2, 1, color)}
      <path d=${HAWK.TAIL} fill=${tail}></path>
      <path d=${HAWK.TAIL_BAR} stroke=${mixHex(tail, p.background, 0.35)} stroke-width="2.4" fill="none"></path>
      <path d=${HAWK.BODY} fill=${color}></path><circle cx="23.6" cy="-1.2" r="1.3" fill=${p.background}></circle>
    </g></g></g></svg>`;
}
