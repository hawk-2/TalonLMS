import { LitElement, html, svg } from "lit";
import { layoutDiagram, LINE_HEIGHT, type GraphEdge, type GraphNode } from "../../mobile/src/data/diagram-layout";

let diagramCount = 0;

class ChatDiagram extends LitElement {
  static properties = {
    nodes: { attribute: false },
    edges: { attribute: false },
    width: { state: true },
  };

  nodes: GraphNode[] = [];
  edges: GraphEdge[] = [];
  private width = 0;
  private readonly arrowId = `chat-diagram-arrow-${++diagramCount}`;
  private observer = new ResizeObserver(([entry]) => {
    this.width = Math.floor(entry.contentRect.width);
  });

  createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.observer.observe(this);
  }

  override disconnectedCallback() {
    this.observer.disconnect();
    super.disconnectedCallback();
  }

  render() {
    const layout = layoutDiagram(this.nodes, this.edges, this.width);
    if (!layout.height) return html``;
    const names = new Map(this.nodes.map(({ id, label }) => [id, label]));
    const relationships = layout.edges.map(({ from, to, label }) =>
      `${names.get(from)} ${label || "leads to"} ${names.get(to)}`);
    const connected = new Set(layout.edges.flatMap(({ from, to }) => [from, to]));
    const description = [...relationships, ...this.nodes.filter(({ id }) => !connected.has(id)).map(({ label }) => label)].join(". ");

    return html`<svg class="chat-diagram" role="img" aria-label=${`Diagram. ${description}`}
      width=${layout.width} height=${layout.height} viewBox=${`0 0 ${layout.width} ${layout.height}`}>
      <defs>
        <marker id=${this.arrowId} viewBox="0 0 6 6" refX="6" refY="3"
          markerWidth="6" markerHeight="6" orient="auto">
          <path class="chat-diagram-arrow" d="M0 0 L6 3 L0 6 Z"></path>
        </marker>
      </defs>
      ${layout.edges.map((edge) => svg`
        <polyline class="chat-diagram-edge" points=${edge.points.map((point) => point.join(",")).join(" ")}
          marker-end=${`url(#${this.arrowId})`}></polyline>`)}
      ${layout.nodes.map((node) => svg`
        <rect class="chat-diagram-node" x=${node.x} y=${node.y} width=${node.w} height=${node.h} rx="8"></rect>
        ${node.lines.map((line, index) => svg`
          <text class="chat-diagram-node-label" x=${node.x + node.w / 2}
            y=${node.y + (node.h - node.lines.length * LINE_HEIGHT) / 2 + index * LINE_HEIGHT + 12}>${line}</text>`)}
      `)}
      ${layout.edges.filter((edge) => edge.label).map((edge) => svg`
        <text class="chat-diagram-edge-label" x=${edge.labelAt[0]} y=${edge.labelAt[1] + 4}>${edge.label}</text>`)}
    </svg>`;
  }
}

customElements.define("talon-chat-diagram", ChatDiagram);
