import "../../external/alula/packages/alula/dist/register";
import { cssVariables, tokens, type TokenPath } from "../../external/alula/packages/tokens/src";

// Upstream checks in the typed tokens, while the CSS distribution is build-only.
function variables(mode: keyof typeof tokens) {
  return Object.entries(tokens[mode])
    .map(([path, value]) => `${cssVariables[path as TokenPath]}:${value};`)
    .join("\n");
}

const styles = document.createElement("style");
styles.textContent = `
  :root {color-scheme:light;${variables("light")}${variables("standard")}}
  [data-al-theme=dark] {color-scheme:dark;${variables("dark")}}
  @media (prefers-reduced-motion:reduce) { :root {${variables("reduced")}} }
`;
document.head.append(styles);
