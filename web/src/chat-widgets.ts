import DOMPurify from "dompurify";
import { html } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { Marked } from "marked";
import { cardFacts, readBlocks, type Block } from "../../mobile/src/data/blocks";
import "./chat-diagram";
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

function card(title: string, body: ReturnType<typeof html>) {
  return html`<al-card class="chat-widget">
    ${title ? html`<h3>${title}</h3>` : ""}${body}
  </al-card>`;
}

function widget(block: Block, sources: SourceRef[], open: (ref: string) => void) {
  const title = "title" in block ? block.title ?? "" : "";
  switch (block.type) {
    case "text":
      return html`<div class="chat-markdown">${formatted(block.text)}</div>`;
    case "assignments": {
      const today = new Intl.DateTimeFormat("sv-SE").format(new Date());
      return card("Assignments", html`
        ${block.note ? html`<div class="chat-markdown">${formatted(block.note)}</div>` : ""}
        <ul class="chat-assignment-grid">
          ${block.items.map((item) => {
            const ref = sources.find((source) => source.id === item.id)?.ref;
            return html`<li>
              <span class="chat-widget-meta">${item.course}</span>
              <h4>${item.title}</h4>
              <p>${cardFacts(item, today)}</p>
              ${ref ? html`<al-button variant="outline" aria-label=${`Open ${item.title}`}
                @click=${() => open(ref)}>Open assignment</al-button>` : ""}
            </li>`;
          })}
        </ul>
      `);
    }
    case "steps":
      return card(title || "Steps", html`<ol class="chat-steps">${block.items.map((step) => html`
        <li><strong>${step.title}</strong>${step.detail ? html`<p>${step.detail}</p>` : ""}</li>
      `)}</ol>`);
    case "checklist":
      return card(title || "Checklist", html`<ul class="chat-checklist">${block.items.map((item) => html`
        <li><al-checkbox .label=${item}></al-checkbox></li>
      `)}</ul>`);
    case "table":
      return card(title, html`<div class="chat-table"><table aria-label=${title || "Comparison"}>
        <thead><tr>${block.columns.map((column) => html`<th scope="col">${column}</th>`)}</tr></thead>
        <tbody>${block.rows.map((row) => html`<tr>${row.map((cell) => html`<td>${cell}</td>`)}</tr>`)}</tbody>
      </table></div>`);
    case "timeline":
      return card(title || "Timeline", html`<ol class="chat-timeline">${block.items.map((event) => html`
        <li><strong>${event.when}</strong><span>${event.label}</span></li>
      `)}</ol>`);
    case "diagram":
      return card(title || "Diagram", html`
        <talon-chat-diagram .nodes=${block.nodes} .edges=${block.edges}></talon-chat-diagram>`);
    case "formula":
      return card(title || "Formula", html`
        <div class="chat-formula"><code>${block.expression}</code></div>
        ${block.note ? html`<p>${block.note}</p>` : ""}
      `);
    case "callout": {
      const warning = block.tone === "warning";
      return html`<al-alert tone=${warning ? "error" : "info"}>
        <span slot="title">${warning ? "Watch out" : block.tone === "tip" ? "Tip" : "Note"}</span>
        <div class="chat-markdown">${formatted(block.text)}</div>
      </al-alert>`;
    }
    case "progress-change":
      return html``;
  }
}

export function chatReply(reply: string, blocks: unknown[] = [], sources: SourceRef[] = [], open: (ref: string) => void) {
  const rendered = readBlocks(blocks).slice(0, 6).map((block) => widget(block, sources, open));
  return html`<div class="chat-reply">
    ${rendered.length ? rendered : html`<div class="chat-markdown">${formatted(reply)}</div>`}
  </div>`;
}
