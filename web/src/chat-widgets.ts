import DOMPurify from "dompurify";
import { html } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { Marked } from "marked";
import type { SourceRef } from "../../mobile/src/data/chat-live";

const markdown = new Marked({
  renderer: {
    html: () => "",
    image: ({ text }) => DOMPurify.sanitize(text, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] }),
  },
});

function formatted(text: string) {
  return unsafeHTML(DOMPurify.sanitize(markdown.parse(text, { async: false }), {
    ALLOWED_TAGS: [
      "a", "blockquote", "br", "code", "del", "em", "h1", "h2", "h3", "h4", "h5", "h6",
      "hr", "li", "ol", "p", "pre", "strong", "table", "tbody", "td", "th", "thead", "tr", "ul",
    ],
    ALLOWED_ATTR: ["href", "start", "title"],
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  }));
}

type Data = Record<string, unknown>;
const record = (value: unknown): Data =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Data : {};
const text = (value: unknown) => typeof value === "string" ? value : "";
const values = (value: unknown) => Array.isArray(value) ? (value as unknown[]).slice(0, 16) : [];
const items = (value: unknown) => values(value).map(record);

function card(title: string, body: ReturnType<typeof html>) {
  return html`<al-card class="chat-widget">
    ${title ? html`<h3>${title}</h3>` : ""}${body}
  </al-card>`;
}

function widget(block: Data, sources: SourceRef[], open: (ref: string) => void) {
  const title = text(block.title);
  switch (block.type) {
    case "text": {
      const content = text(block.text);
      return content ? html`<div class="chat-markdown">${formatted(content)}</div>` : undefined;
    }
    case "assignments": {
      const assignments = items(block.items).filter((item) => text(item.title));
      if (!assignments.length) return;
      return card(title || "Assignments", html`
        <ul class="chat-assignment-grid">
          ${assignments.map((item) => {
            const ref = sources.find((source) => source.id === item.id)?.ref;
            const status = item.status === "returned" ? "Returned"
              : item.status === "submitted" ? "Submitted" : "Open";
            return html`<li>
              <div><span class="chat-widget-meta">${text(item.course)}</span><al-badge>${status}</al-badge></div>
              <h4>${text(item.title)}</h4>
              ${item.due ? html`<p>Due ${text(item.due)}</p>` : ""}
              ${typeof item.points === "number" ? html`<p>${item.points} points</p>` : ""}
              ${ref ? html`<al-button variant="outline" aria-label=${`Open ${text(item.title)}`}
                @click=${() => open(ref)}>Open assignment</al-button>` : ""}
            </li>`;
          })}
        </ul>
        ${text(block.note) ? html`<p class="chat-widget-meta">${text(block.note)}</p>` : ""}
      `);
    }
    case "steps": {
      const steps = items(block.items).filter((step) => text(step.title));
      if (!steps.length) return;
      return card(title || "Steps", html`<ol class="chat-steps">${steps.map((step) => html`
        <li><strong>${text(step.title)}</strong>${text(step.detail) ? html`<p>${text(step.detail)}</p>` : ""}</li>
      `)}</ol>`);
    }
    case "checklist": {
      const checklist = values(block.items).map(text).filter(Boolean);
      if (!checklist.length) return;
      return card(title || "Checklist", html`<ul class="chat-checklist">${checklist.map((item) => html`
        <li><al-checkbox .label=${item}></al-checkbox></li>
      `)}</ul>`);
    }
    case "table": {
      const columns = values(block.columns).map(text);
      const rows = values(block.rows).map(values).filter((row) => row.length === columns.length);
      if (columns.length < 2 || !columns.every(Boolean) || !rows.length) return;
      return card(title, html`<div class="chat-table"><table aria-label=${title || "Comparison"}>
        <thead><tr>${columns.map((column) => html`<th scope="col">${column}</th>`)}</tr></thead>
        <tbody>${rows.map((row) => html`<tr>${row.map((cell) => html`<td>${text(cell)}</td>`)}</tr>`)}</tbody>
      </table></div>`);
    }
    case "timeline": {
      const events = items(block.items).filter((event) => text(event.when) && text(event.label));
      if (!events.length) return;
      return card(title || "Timeline", html`<ol class="chat-timeline">${events.map((event) => html`
        <li><strong>${text(event.when)}</strong><span>${text(event.label)}</span></li>
      `)}</ol>`);
    }
    case "diagram": {
      const nodes = new Map(items(block.nodes).filter((node) => text(node.id) && text(node.label))
        .map((node) => [text(node.id), text(node.label)]));
      if (nodes.size < 2) return;
      const edges = items(block.edges).filter((edge) => nodes.has(text(edge.from)) && nodes.has(text(edge.to)));
      const connected = new Set(edges.flatMap(({ from, to }) => [text(from), text(to)]));
      return card(title || (block.kind === "concept" ? "Concept map" : "Process"), html`
        <ul class="chat-diagram">
          ${edges.map((edge) => html`<li>
            <span class="chat-diagram-node">${nodes.get(text(edge.from))}</span>
            <span class="chat-diagram-edge">${text(edge.label)} <span aria-label="leads to">→</span></span>
            <span class="chat-diagram-node">${nodes.get(text(edge.to))}</span>
          </li>`)}
          ${[...nodes].filter(([id]) => !connected.has(id)).map(([, label]) => html`
            <li><span class="chat-diagram-node">${label}</span></li>
          `)}
        </ul>`);
    }
    case "formula": {
      const expression = text(block.expression);
      if (!expression) return;
      return card(title || "Formula", html`
        <div class="chat-formula"><code>${expression}</code></div>
        ${text(block.note) ? html`<p>${text(block.note)}</p>` : ""}
      `);
    }
    case "callout": {
      const content = text(block.text);
      if (!content) return;
      const warning = block.tone === "warning";
      return html`<al-alert tone=${warning ? "error" : "info"}>
        <span slot="title">${warning ? "Watch out" : block.tone === "tip" ? "Tip" : "Note"}</span>
        <div class="chat-markdown">${formatted(content)}</div>
      </al-alert>`;
    }
  }
}

export function chatReply(reply: string, blocks: unknown[] = [], sources: SourceRef[] = [], open: (ref: string) => void) {
  const rendered = blocks.slice(0, 6).map((block) => widget(record(block), sources, open)).filter(Boolean);
  return html`<div class="chat-reply">
    ${rendered.length ? rendered : html`<div class="chat-markdown">${formatted(reply)}</div>`}
  </div>`;
}
