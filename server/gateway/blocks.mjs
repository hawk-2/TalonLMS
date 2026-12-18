// The study helper answers in blocks the app draws as widgets: short text, assignment cards,
// steps, checklists, tables, timelines, diagrams, formulas and callouts. The model proposes the
// blocks as JSON. Nothing it sends is trusted: every block is checked and shortened here, assignment
// cards are rebuilt from the student's own records so a date can't be made up, and anything that
// doesn't fit the format is dropped. If no block survives, the reply is shown as plain text.

const MAX_BLOCKS = 6;
const L = {
  // Room for a 20-line poem or a full worked example when the student asks for one.
  text: 2400,
  title: 80,
  note: 120,
  stepTitle: 90,
  stepDetail: 200,
  item: 100,
  callout: 240,
  column: 30,
  cell: 60,
  when: 30,
  label: 120,
  nodeId: 12,
  nodeLabel: 28,
  edgeLabel: 20,
  expression: 120,
  formulaNote: 160,
};
const MAX = { assignments: 6, steps: 8, checklist: 8, columns: 5, rows: 8, timeline: 8, nodes: 10, edges: 14 };
const NODE_ID = /^[A-Za-z0-9_-]{1,12}$/;
const TONES = new Set(['tip', 'warning', 'note']);
const PROGRESS = new Set(['not-started', 'in-progress', 'completed']);
const DIAGRAMS = new Set(['flow', 'concept']);

// Control characters and angle brackets never belong in a label.
const clean = (value, limit) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit) : '';
// Text blocks keep line breaks so bullet lists survive.
const cleanMultiline = (value, limit) =>
  typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, limit)
    : '';
const list = (value, max) => (Array.isArray(value) ? value.slice(0, max) : []);

function assignmentCards(ids, workspace) {
  const seen = new Set();
  return list(ids, MAX.assignments)
    .flatMap((id) => {
      const item = typeof id === 'string' && !seen.has(id) ? workspace.items.find((i) => i.id === id && i.kind === 'assignment') : undefined;
      if (!item) return [];
      seen.add(item.id);
      return [{ id: item.id, title: item.title, course: item.course, due: item.due, status: item.status || 'open', points: item.points }];
    });
}

const BUILDERS = {
  text: (raw) => {
    const text = cleanMultiline(raw.text, L.text);
    return text ? { type: 'text', text } : undefined;
  },
  assignments: (raw, workspace) => {
    const items = assignmentCards(raw.ids, workspace);
    return items.length ? { type: 'assignments', items, note: clean(raw.note, L.note) || undefined } : undefined;
  },
  'progress-change': (raw, workspace) => {
    const assignment = assignmentCards([raw.id], workspace)[0];
    if (!assignment || !PROGRESS.has(raw.progress)) return undefined;
    return { type: 'progress-change', id: assignment.id, progress: raw.progress };
  },
  steps: (raw) => {
    const items = list(raw.items, MAX.steps)
      .map((s) => ({ title: clean(typeof s === 'string' ? s : s?.title, L.stepTitle), detail: clean(typeof s === 'string' ? '' : s?.detail, L.stepDetail) }))
      .filter((s) => s.title);
    return items.length ? { type: 'steps', title: clean(raw.title, L.title) || undefined, items } : undefined;
  },
  checklist: (raw) => {
    const items = list(raw.items, MAX.checklist).map((i) => clean(i, L.item)).filter(Boolean);
    return items.length ? { type: 'checklist', title: clean(raw.title, L.title) || undefined, items } : undefined;
  },
  callout: (raw) => {
    const text = clean(raw.text, L.callout);
    return text ? { type: 'callout', tone: TONES.has(raw.tone) ? raw.tone : 'note', text } : undefined;
  },
  table: (raw) => {
    const columns = list(raw.columns, MAX.columns).map((c) => clean(c, L.column));
    if (columns.length < 2 || columns.some((c) => !c)) return undefined;
    const rows = list(raw.rows, MAX.rows)
      .map((row) => list(row, columns.length).map((cell) => clean(String(cell ?? ''), L.cell)))
      .filter((row) => row.length === columns.length);
    return rows.length ? { type: 'table', title: clean(raw.title, L.title) || undefined, columns, rows } : undefined;
  },
  timeline: (raw) => {
    const items = list(raw.items, MAX.timeline)
      .map((i) => ({ when: clean(i?.when, L.when), label: clean(i?.label, L.label) }))
      .filter((i) => i.when && i.label);
    return items.length ? { type: 'timeline', title: clean(raw.title, L.title) || undefined, items } : undefined;
  },
  diagram: (raw) => {
    const seen = new Set();
    const nodes = list(raw.nodes, MAX.nodes)
      .flatMap((n) => {
        const id = typeof n?.id === 'string' ? n.id : '';
        const label = clean(n?.label, L.nodeLabel);
        if (!NODE_ID.test(id) || seen.has(id) || !label) return [];
        seen.add(id);
        return [{ id, label }];
      });
    if (nodes.length < 2) return undefined;
    const edges = list(raw.edges, MAX.edges)
      .flatMap((e) => (seen.has(e?.from) && seen.has(e?.to) && e.from !== e.to ? [{ from: e.from, to: e.to, label: clean(e.label, L.edgeLabel) || undefined }] : []));
    return { type: 'diagram', kind: DIAGRAMS.has(raw.kind) ? raw.kind : 'flow', title: clean(raw.title, L.title) || undefined, nodes, edges };
  },
  formula: (raw) => {
    const expression = clean(raw.expression, L.expression);
    return expression ? { type: 'formula', title: clean(raw.title, L.title) || undefined, expression, note: clean(raw.note, L.formulaNote) || undefined } : undefined;
  },
};

/** The first JSON object in the reply, with or without a code fence around it. */
function extractJson(content) {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(content);
  const body = fenced ? fenced[1] : content;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    return undefined;
  }
}

/** The plain words of a set of blocks, for the chat history and for apps that draw only text. */
export function blocksToText(blocks) {
  return blocks
    .map((b) => {
      if (b.type === 'text' || b.type === 'callout') return b.text;
      if (b.type === 'assignments') return b.items.map((i) => `${i.title} (${i.course})${i.due ? `, due ${i.due}` : ''}`).join('; ');
      if (b.type === 'progress-change') return 'Assignment progress has not changed. A confirmation is required.';
      if (b.type === 'steps') return [b.title, ...b.items.map((s, n) => `${n + 1}. ${s.title}`)].filter(Boolean).join(' ');
      if (b.type === 'checklist') return [b.title, ...b.items].filter(Boolean).join('; ');
      if (b.type === 'timeline') return b.items.map((i) => `${i.when}: ${i.label}`).join('; ');
      if (b.type === 'table') return [b.title, b.columns.join(' / ')].filter(Boolean).join(': ');
      if (b.type === 'diagram') return [b.title, b.nodes.map((n) => n.label).join(' → ')].filter(Boolean).join(': ');
      if (b.type === 'formula') return `${b.expression}${b.note ? ` (${b.note})` : ''}`;
      return '';
    })
    .filter(Boolean)
    .join('\n');
}

/**
 * Turns the model's final reply into blocks. A reply that isn't the expected JSON, or has no
 * usable block, becomes one text block, so an answer is never lost.
 */
// Some models (GLM in particular) write a block as their own tool-call syntax instead of JSON:
// <tool_call>assignments<arg_key>ids</arg_key><arg_value>["A1"]</arg_value></tool_call>,
// or <tool_call>{"name":"assignments","arguments":{...}}</tool_call>. The brackets are sometimes
// missing too. These are read back as blocks, and never shown to the student as text.
const CALL = /<?tool_call>?\s*([\s\S]*?)\s*(?:<?\/tool_call>?|$)/gi;
const ARG = /<?arg_key>?\s*([A-Za-z_][\w-]*)\s*<?\/arg_key>?\s*<?arg_value>?([\s\S]*?)<?\/arg_value>?(?=\s*(?:<?arg_key|$))/gi;

const loose = (value) => {
  const trimmed = value.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
};

/** The calls written as text in a reply, and the words around them. */
export function toolCallText(content) {
  if (!/tool_call/i.test(content)) return undefined;
  const calls = [];
  for (const [, body] of content.matchAll(CALL)) {
    if (body.startsWith('{')) {
      const json = extractJson(body);
      const args = typeof json?.arguments === 'string' ? loose(json.arguments) : json?.arguments;
      if (typeof json?.name === 'string') calls.push({ name: json.name, args: args && typeof args === 'object' ? args : {} });
      continue;
    }
    const name = /^[A-Za-z_][\w-]*/.exec(body)?.[0];
    if (!name) continue;
    const args = {};
    for (const [, key, value] of body.slice(name.length).matchAll(ARG)) args[key] = loose(value);
    calls.push({ name, args });
  }
  const rest = content.replace(CALL, ' ').replace(/\s+/g, ' ').trim();
  return { calls, rest };
}

export function parseBlocks(content, workspace) {
  const written = toolCallText(content);
  if (written) {
    // Calls to the read tools can't run any more at this point; only block-shaped ones count.
    const fromCalls = written.calls
      .filter((c) => Object.hasOwn(BUILDERS, c.name))
      .map((c) => ({ ...c.args, type: c.name }));
    const lead = written.rest && !/[{}]/.test(written.rest) ? [{ type: 'text', text: written.rest }] : [];
    content = JSON.stringify({ blocks: [...lead, ...fromCalls] });
  }
  const parsed = extractJson(content);
  const raw = Array.isArray(parsed?.blocks) ? parsed.blocks : [];
  let hasProgressChange = false;
  const blocks = list(raw, MAX_BLOCKS * 2)
    .flatMap((b) => {
      const build = typeof b?.type === 'string' && Object.hasOwn(BUILDERS, b.type) ? BUILDERS[b.type] : undefined;
      const made = build ? build(b, workspace) : undefined;
      if (made?.type === 'progress-change') {
        if (hasProgressChange) return [];
        hasProgressChange = true;
      }
      return made ? [made] : [];
    })
    .slice(0, MAX_BLOCKS);
  if (blocks.length) return { blocks, fallback: false };
  // The model sent JSON but nothing in it was usable. Showing that JSON would be worse than an error.
  if (parsed && typeof parsed === 'object') return { blocks: [], fallback: true };
  const plain = cleanMultiline(content.replace(/```[a-z]*\n?|```/gi, ''), L.text);
  return { blocks: plain ? [{ type: 'text', text: plain }] : [], fallback: true };
}

/** Record ids a set of blocks refers to: assignment cards plus [A1]-style citations in text. */
export function citedIds(blocks) {
  const ids = new Set();
  for (const b of blocks) {
    if (b.type === 'assignments') b.items.forEach((i) => ids.add(i.id));
    if (b.type === 'progress-change') ids.add(b.id);
    const text = b.type === 'text' || b.type === 'callout' ? b.text : '';
    for (const m of text.matchAll(/\[([ANMPS]\d{1,4})\]/g)) ids.add(m[1]);
  }
  return [...ids];
}

export const BLOCK_TYPES = Object.keys(BUILDERS);
