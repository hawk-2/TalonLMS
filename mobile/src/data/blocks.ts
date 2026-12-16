// The widget blocks the study helper replies with. The gateway checks them (gateway/blocks.mjs);
// this reads them again so a bad or older reply can't crash the chat.
import { dueLabel } from './logic.ts';
export type Card = { id: string; title: string; course: string; due?: string; status?: string; points?: number; ref?: string };

export type Block =
  | { type: 'text'; text: string }
  | { type: 'callout'; tone: 'tip' | 'warning' | 'note'; text: string }
  | { type: 'assignments'; items: Card[]; note?: string }
  | { type: 'progress-change'; id: string; progress: 'not-started' | 'in-progress' | 'completed' }
  | { type: 'steps'; title?: string; items: { title: string; detail?: string }[] }
  | { type: 'checklist'; title?: string; items: string[] }
  | { type: 'table'; title?: string; columns: string[]; rows: string[][] }
  | { type: 'timeline'; title?: string; items: { when: string; label: string }[] }
  | { type: 'diagram'; title?: string; nodes: { id: string; label: string }[]; edges: { from: string; to: string; label?: string }[] }
  | { type: 'formula'; title?: string; expression: string; note?: string };

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const opt = (v: unknown) => str(v) || undefined;
const objects = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => !!x && typeof x === 'object') : []);
const strings = (v: unknown) => (Array.isArray(v) ? v.map(str) : []);

function read(b: Raw): Block | undefined {
  const title = opt(b.title);
  switch (b.type) {
    case 'text':
      return str(b.text) ? { type: 'text', text: str(b.text) } : undefined;
    case 'callout':
      return str(b.text)
        ? { type: 'callout', tone: b.tone === 'tip' || b.tone === 'warning' ? b.tone : 'note', text: str(b.text) }
        : undefined;
    case 'assignments': {
      const items = objects(b.items)
        .map((i) => ({
          id: str(i.id),
          title: str(i.title),
          course: str(i.course),
          due: opt(i.due),
          status: opt(i.status),
          points: typeof i.points === 'number' ? i.points : undefined,
        }))
        .filter((i) => i.id && i.title);
      return items.length ? { type: 'assignments', items, note: opt(b.note) } : undefined;
    }
    case 'steps': {
      const items = objects(b.items).map((i) => ({ title: str(i.title), detail: opt(i.detail) })).filter((i) => i.title);
      return items.length ? { type: 'steps', title, items } : undefined;
    }
    case 'checklist': {
      const items = strings(b.items).filter(Boolean);
      return items.length ? { type: 'checklist', title, items } : undefined;
    }
    case 'table': {
      const columns = strings(b.columns);
      const rows = Array.isArray(b.rows) ? b.rows.map(strings).filter((r) => r.length === columns.length) : [];
      return columns.length && rows.length ? { type: 'table', title, columns, rows } : undefined;
    }
    case 'timeline': {
      const items = objects(b.items).map((i) => ({ when: str(i.when), label: str(i.label) })).filter((i) => i.label);
      return items.length ? { type: 'timeline', title, items } : undefined;
    }
    case 'diagram': {
      const nodes = objects(b.nodes).map((n) => ({ id: str(n.id), label: str(n.label) })).filter((n) => n.id && n.label);
      const edges = objects(b.edges).map((e) => ({ from: str(e.from), to: str(e.to), label: opt(e.label) }));
      return nodes.length ? { type: 'diagram', title, nodes, edges } : undefined;
    }
    case 'formula':
      return str(b.expression) ? { type: 'formula', title, expression: str(b.expression), note: opt(b.note) } : undefined;
    case 'progress-change': {
      const id = str(b.id);
      const progress = str(b.progress);
      return id && (progress === 'not-started' || progress === 'in-progress' || progress === 'completed')
        ? { type: 'progress-change', id, progress }
        : undefined;
    }
    default:
      return undefined;
  }
}

export const readBlocks = (value: unknown): Block[] =>
  objects(value).flatMap((b) => {
    const block = read(b);
    return block ? [block] : [];
  });

/** The line under a card's title. The service sends the date as "2026-12-18" or "2026-12-18 23:59". */
export function cardFacts(card: Card, today: string) {
  const [date, time] = (card.due ?? '').split(' ');
  const due = /^\d{4}-\d{2}-\d{2}$/.test(date) ? `Due ${dueLabel({ date, time }, today)}` : 'No due date';
  const status = card.status === 'submitted' ? 'Submitted' : card.status === 'returned' ? 'Returned' : '';
  return [due, status, card.points !== undefined ? `${card.points} pts` : ''].filter(Boolean).join(' · ');
}
