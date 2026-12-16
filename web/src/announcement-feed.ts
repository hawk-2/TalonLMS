import { LitElement, html } from "lit";
import type { Records } from "../../mobile/lmspec/direct.mjs";

type Announcement = Records["announcements"][number];

const postedDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function postContent(post: Announcement) {
  const separator = post.text.indexOf(": ");
  const heading = post.text.slice(0, separator);
  return separator > 0 && separator <= 110 && !heading.includes("\n")
    ? { title: heading, body: post.text.slice(separator + 2) }
    : { title: "", body: post.text };
}

class AnnouncementFeed extends LitElement {
  static properties = {
    posts: { attribute: false },
    selected: { state: true },
  };

  posts: Announcement[] = [];
  private selected?: Announcement;

  createRenderRoot() {
    return this;
  }

  private date(post: Announcement) {
    const date = new Date(post.postedAt ?? "");
    return Number.isNaN(date.getTime()) ? "" : html`
      <time class="notification-date" datetime=${post.postedAt!}>${postedDate.format(date)}</time>`;
  }

  render() {
    const post = this.selected;
    return html`
      ${this.posts.length ? html`<div class="notification-feed">
        ${this.posts.map((item) => {
          const { title, body } = postContent(item);
          return html`<al-button class="notification-item" variant="outline"
            @click=${() => (this.selected = item)}>
            <span class="notification-meta">
              <span>${item.course}</span>${this.date(item)}
            </span>
            ${title ? html`<span class="notification-title">${title}</span>` : ""}
            <span class="notification-preview">${body}</span>
          </al-button>`;
        })}
      </div>` : html`<p>No announcements.</p>`}
      <al-dialog class="announcement-dialog" .open=${Boolean(post)} @close=${() => (this.selected = undefined)}>
        ${post ? html`
          <span slot="title">${postContent(post).title || post.course}</span>
          <div slot="description" class="notification-meta">
            ${postContent(post).title ? html`<span>${post.course}</span>` : ""}${this.date(post)}
          </div>
          <p class="announcement-message">${postContent(post).body}</p>
        ` : ""}
      </al-dialog>
    `;
  }
}

customElements.define("talon-announcement-feed", AnnouncementFeed);
