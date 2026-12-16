// Lays a small graph out top to bottom for a phone screen. Pure numbers, so it can be tested
// without a device; components/chat-diagram.tsx draws the result.
export type GraphNode = { id: string; label: string };
export type GraphEdge = { from: string; to: string; label?: string };
export type Point = [number, number];
export type PlacedNode = { id: string; lines: string[]; x: number; y: number; w: number; h: number };
export type PlacedEdge = { from: string; to: string; label?: string; points: Point[]; labelAt: Point };
export type Layout = { width: number; height: number; nodes: PlacedNode[]; edges: PlacedEdge[] };

const COLUMN_GAP = 12;
const ROW_GAP = 40;
const MIN_NODE = 88;
const MAX_NODE = 156;
const LANE = 8;
const LANES = 3;
export const LINE_HEIGHT = 16;
const PADDING = 8;
/** Width of one character of the 12pt body font, rounded up so labels stay inside their box. */
const CHAR = 6.8;

/** Breaks a label into lines, cutting words that are longer than a line. */
export function wrapLabel(label: string, perLine: number, maxLines = 3) {
  const lines: string[] = [];
  let line = '';
  for (let word of label.split(/\s+/).filter(Boolean)) {
    while (word.length > perLine) {
      if (line) lines.push(line);
      line = '';
      lines.push(word.slice(0, perLine));
      word = word.slice(perLine);
    }
    if (!word) continue;
    if (!line) line = word;
    else if (line.length + 1 + word.length <= perLine) line = `${line} ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, perLine - 1)}…`;
  return kept;
}

/** Longest path from a starting node. Edges that close a cycle are left out of the ranking. */
function layers(nodes: GraphNode[], edges: GraphEdge[]) {
  const out = new Map(nodes.map((n) => [n.id, [] as string[]]));
  for (const e of edges) out.get(e.from)?.push(e.to);
  const state = new Map<string, 'open' | 'done'>();
  const order: string[] = [];
  const back = new Set<string>();
  const visit = (id: string) => {
    state.set(id, 'open');
    for (const next of out.get(id) ?? []) {
      if (state.get(next) === 'open') back.add(`${id}>${next}`);
      else if (!state.has(next)) visit(next);
    }
    state.set(id, 'done');
    order.unshift(id);
  };
  // Nodes nothing points at go first, so a diagram starts where a reader would.
  const targets = new Set(edges.map((e) => e.to));
  for (const n of [...nodes.filter((x) => !targets.has(x.id)), ...nodes]) {
    if (!state.has(n.id)) visit(n.id);
  }
  const rank = new Map(nodes.map((n) => [n.id, 0]));
  for (const id of order) {
    for (const next of out.get(id) ?? []) {
      if (!back.has(`${id}>${next}`)) rank.set(next, Math.max(rank.get(next)!, rank.get(id)! + 1));
    }
  }
  return rank;
}

export function layoutDiagram(nodes: GraphNode[], allEdges: GraphEdge[], width: number): Layout {
  const ids = new Set(nodes.map((n) => n.id));
  const edges = allEdges.filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  if (!nodes.length || width < MIN_NODE) return { width, height: 0, nodes: [], edges: [] };

  const rank = layers(nodes, edges);
  const perRow = Math.max(1, Math.floor((width + COLUMN_GAP) / (MIN_NODE + COLUMN_GAP)));
  const depth = Math.max(...rank.values());
  const rows: GraphNode[][] = [];
  const rowOf = new Map<string, number>();
  const centre = new Map<string, number>();

  for (let level = 0; level <= depth; level += 1) {
    // Keep a node under the nodes that lead to it, so fewer lines cross.
    const pull = (id: string) => {
      const above = edges.filter((e) => e.to === id && centre.has(e.from)).map((e) => centre.get(e.from)!);
      return above.length ? above.reduce((a, b) => a + b, 0) / above.length : 0.5;
    };
    const members = nodes.filter((n) => rank.get(n.id) === level).sort((a, b) => pull(a.id) - pull(b.id));
    for (let i = 0; i < members.length; i += perRow) {
      const row = members.slice(i, i + perRow);
      row.forEach((n, col) => {
        rowOf.set(n.id, rows.length);
        centre.set(n.id, (col + 0.5) / row.length);
      });
      rows.push(row);
    }
  }

  // An edge to the next row or along a row stays in the gap between rows. Any other one would
  // cross boxes, so it runs down a gutter on the right.
  const far = (e: GraphEdge) => {
    const step = rowOf.get(e.to)! - rowOf.get(e.from)!;
    return step !== 0 && step !== 1;
  };
  const gutter = Math.min(LANES, edges.filter(far).length) * LANE + (edges.some(far) ? LANE : 0);
  const usable = width - gutter;
  const widest = Math.max(...rows.map((r) => r.length));
  const w = Math.min(MAX_NODE, Math.floor((usable - COLUMN_GAP * (widest - 1)) / widest));
  const perLine = Math.max(4, Math.floor((w - PADDING * 2) / CHAR));

  const placed = new Map<string, PlacedNode>();
  let y = 1;
  for (const row of rows) {
    const lines = row.map((n) => wrapLabel(n.label, perLine));
    const h = Math.max(1, ...lines.map((l) => l.length)) * LINE_HEIGHT + PADDING * 2;
    const left = (usable - (row.length * w + (row.length - 1) * COLUMN_GAP)) / 2;
    row.forEach((n, col) => placed.set(n.id, { id: n.id, lines: lines[col], x: left + col * (w + COLUMN_GAP), y, w, h }));
    y += h + ROW_GAP;
  }

  let lane = 0;
  const routed = edges.map((e): PlacedEdge => {
    const from = placed.get(e.from)!;
    const to = placed.get(e.to)!;
    const start: Point = [from.x + from.w / 2, from.y + from.h];
    const step = rowOf.get(e.to)! - rowOf.get(e.from)!;
    if (step === 1) {
      const end: Point = [to.x + to.w / 2, to.y];
      // A third of the way down keeps the labels of edges that meet at one box apart.
      const labelAt: Point = [start[0] + (end[0] - start[0]) * 0.65, start[1] + (end[1] - start[1]) * 0.65];
      return { ...e, points: [start, end], labelAt };
    }
    if (step === 0) {
      const under = Math.max(from.y + from.h, to.y + to.h) + ROW_GAP / 3;
      const points: Point[] = [start, [start[0], under], [to.x + to.w / 2, under], [to.x + to.w / 2, to.y + to.h]];
      return { ...e, points, labelAt: [(start[0] + to.x + to.w / 2) / 2, under] };
    }
    const x = width - 2 - (lane++ % LANES) * LANE;
    const leave = start[1] + ROW_GAP / 4;
    const arrive = to.y - ROW_GAP / 4;
    const points: Point[] = [start, [start[0], leave], [x, leave], [x, arrive], [to.x + to.w / 2, arrive], [to.x + to.w / 2, to.y]];
    return { ...e, points, labelAt: [(start[0] + x) / 2, leave] };
  });

  // The space under the last row holds lines that loop beneath it or climb back from it.
  const lowest = Math.max(
    y - ROW_GAP,
    ...routed.flatMap((e) => e.points.map((p) => p[1])),
    // A label sits across its line, so half of it hangs below.
    ...routed.flatMap((e) => (e.label ? [e.labelAt[1] + LINE_HEIGHT / 2] : [])),
  );
  // An arrow into the top row needs room above it.
  const highest = Math.min(0, ...routed.flatMap((e) => e.points.map((p) => p[1])));
  const down = ([px, py]: Point): Point => [px, py - highest];
  return {
    width,
    height: lowest - highest + 2,
    nodes: [...placed.values()].map((n) => ({ ...n, y: n.y - highest })),
    edges: routed.map((e) => ({ ...e, points: e.points.map(down), labelAt: down(e.labelAt) })),
  };
}
