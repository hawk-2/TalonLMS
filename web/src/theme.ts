import { palette, radius } from "../../mobile/src/theme/tokens.ts";

// The phone app's colors are the only copy. Each one becomes a --color-* property here, and Alula's
// components read theirs from those.
const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const colors = Object.entries(palette.dark)
  .map(([name, value]) => `--color-${kebab(name)}:${value};`)
  .join("");

const alula = {
  "color-background": "background",
  "color-surface": "surface",
  "color-surface-raised": "raised",
  "color-on-surface": "text",
  "color-on-surface-muted": "text-muted",
  "color-on-surface-variant": "text-muted",
  "color-outline": "outline",
  "color-primary": "primary",
  "color-on-primary": "on-primary",
  "color-primary-hover": "primary",
  "color-primary-pressed": "primary-pressed",
  "color-primary-container": "raised",
  "color-on-primary-container": "text",
  "color-error": "error",
  "color-error-container": "raised",
  "color-on-error-container": "text",
  "color-selected": "raised",
  "color-on-selected": "text",
  "color-focus": "primary",
  "color-disabled-container": "raised",
  "color-on-disabled": "text-muted",
  "button-outline-foreground": "text",
  "button-outline-border": "raised",
  "field-background": "raised",
  "field-outline": "outline",
  "field-placeholder": "text-muted",
};

const style = document.createElement("style");
style.textContent = `:root[data-al-theme="dark"]{${colors}${Object.entries(alula)
  .map(([name, color]) => `--al-${name}:var(--color-${color});`)
  .join("")}--radius-card:${radius.card}px;--radius-control:${radius.control}px}`;
document.head.append(style);
