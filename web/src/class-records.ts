import { html } from "lit";
import "./announcement-feed";
import type { Records } from "../../mobile/lmspec/direct.mjs";

export function assignmentList(assignments: Records["assignments"]) {
  if (!assignments.length) return html`<p>No matching assignments.</p>`;
  return assignments.map(
    (assignment) => html`<al-accordion>
      <span slot="summary">${assignment.title}</span>
      <p>
        ${assignment.course} · ${assignment.status} ·
        ${assignment.due ? [assignment.due.date, assignment.due.time].join(" ") : "No due date"}
      </p>
      ${assignment.instructions}
    </al-accordion>`,
  );
}

export function announcementList(announcements: Records["announcements"]) {
  return html`<talon-announcement-feed .posts=${announcements}></talon-announcement-feed>`;
}

export function classRecords({ assignments, announcements }: Records) {
  return html`<h3>Assignments (${assignments.length})</h3>
    ${assignmentList(assignments)}
    <h3>Announcements</h3>
    ${announcementList(announcements)}`;
}
