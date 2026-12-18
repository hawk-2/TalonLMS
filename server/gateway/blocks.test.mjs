import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BLOCK_TYPES, blocksToText, citedIds, parseBlocks } from './blocks.mjs';
import { parseWorkspace } from './class-tools.mjs';

const workspace = parseWorkspace({
  today: '2026-12-15',
  items: [
    { id: 'A1', kind: 'assignment', course: 'Physics', title: 'Energy transfer lab', due: '2026-12-16 08:00', status: 'open', points: 20 },
    { id: 'A2', kind: 'assignment', course: 'History', title: 'Essay', due: '2026-12-18', status: 'open' },
    { id: 'N1', kind: 'announcement', course: 'Physics', title: 'Announcement', text: 'Bring goggles.' },
  ],
});
const reply = (blocks) => JSON.stringify({ blocks });
const one = (block) => parseBlocks(reply([block]), workspace).blocks[0];

test('every block type is known', () => {
  assert.deepEqual(BLOCK_TYPES.sort(), ['assignments', 'callout', 'checklist', 'diagram', 'formula', 'progress-change', 'steps', 'table', 'text', 'timeline']);
});

test('a reply in a code fence, or with talk around it, still parses', () => {
  const body = reply([{ type: 'text', text: 'Hello' }]);
  for (const content of [body, '```json\n' + body + '\n```', 'Here you go:\n' + body + '\nHope that helps.']) {
    assert.deepEqual(parseBlocks(content, workspace), { blocks: [{ type: 'text', text: 'Hello' }], fallback: false });
  }
});

test('assignment cards are rebuilt from the records, so dates and points cannot be invented', () => {
  const block = one({ type: 'assignments', ids: ['A1', 'A2', 'A1', 'N1', 'A99', 5], note: 'Start with the lab.', title: 'invented', due: '1999-01-01' });
  assert.deepEqual(block, {
    type: 'assignments',
    items: [
      { id: 'A1', title: 'Energy transfer lab', course: 'Physics', due: '2026-12-16 08:00', status: 'open', points: 20 },
      { id: 'A2', title: 'Essay', course: 'History', due: '2026-12-18', status: 'open', points: undefined },
    ],
    note: 'Start with the lab.',
  });
  assert.equal(parseBlocks(reply([{ type: 'assignments', ids: ['N1', 'zzz'] }]), workspace).fallback, true, 'no real assignment, so no card');
});

test('steps, checklists and callouts are shortened and checked', () => {
  assert.deepEqual(one({ type: 'steps', title: 'Graph it', items: [{ title: 'Plot time on x', detail: 'Use seconds.' }, 'Label axes', { title: '' }, 7] }), {
    type: 'steps', title: 'Graph it', items: [{ title: 'Plot time on x', detail: 'Use seconds.' }, { title: 'Label axes', detail: '' }],
  });
  assert.deepEqual(one({ type: 'checklist', items: ['One', '', 'Two'] }), { type: 'checklist', title: undefined, items: ['One', 'Two'] });
  assert.deepEqual(one({ type: 'callout', tone: 'danger', text: 'Careful <b>now</b>' }), { type: 'callout', tone: 'note', text: 'Careful b now /b' });
  assert.equal(one({ type: 'steps', items: [] }), undefined);
  const long = one({ type: 'steps', items: Array.from({ length: 20 }, (_, i) => `Step ${i}`) });
  assert.equal(long.items.length, 8);
});

test('tables need two or more columns and rows that match them', () => {
  const table = one({ type: 'table', title: 'Compare', columns: ['Kind', 'Formula'], rows: [['Kinetic', '½mv²'], ['Potential', 'mgh'], ['bad row'], ['A', 'B', 'extra']] });
  assert.deepEqual(table.rows, [['Kinetic', '½mv²'], ['Potential', 'mgh'], ['A', 'B']]);
  assert.equal(one({ type: 'table', columns: ['Only one'], rows: [['x']] }), undefined);
  assert.equal(one({ type: 'table', columns: ['A', ''], rows: [['x', 'y']] }), undefined);
  assert.equal(one({ type: 'table', columns: Array(9).fill('c'), rows: [Array(5).fill('x')] }).columns.length, 5);
});

test('timelines drop entries with no date or no label', () => {
  assert.deepEqual(one({ type: 'timeline', items: [{ when: 'Dec 16', label: 'Lab due' }, { when: '', label: 'x' }, { when: 'Dec 18' }] }).items, [{ when: 'Dec 16', label: 'Lab due' }]);
});

test('diagrams keep only real nodes, edges between them, and a known kind', () => {
  const d = one({
    type: 'diagram', kind: 'weird', title: 'Energy',
    nodes: [{ id: 'a', label: 'Kinetic' }, { id: 'b', label: 'Heat' }, { id: 'a', label: 'dup' }, { id: 'bad id!', label: 'x' }, { id: 'c', label: '' }],
    edges: [{ from: 'a', to: 'b', label: 'friction' }, { from: 'a', to: 'zz' }, { from: 'b', to: 'b' }, { from: 'b', to: 'a' }],
  });
  assert.equal(d.kind, 'flow');
  assert.deepEqual(d.nodes.map((n) => n.id), ['a', 'b']);
  assert.deepEqual(d.edges, [{ from: 'a', to: 'b', label: 'friction' }, { from: 'b', to: 'a', label: undefined }]);
  assert.equal(one({ type: 'diagram', nodes: [{ id: 'a', label: 'only' }], edges: [] }), undefined);
  assert.equal(one({ type: 'diagram', kind: 'concept', nodes: Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, label: `N${i}` })) }).nodes.length, 10);
});

test('formulas keep an expression and an optional note', () => {
  assert.deepEqual(one({ type: 'formula', title: 'Kinetic energy', expression: 'KE = ½mv²', note: 'Joules' }), { type: 'formula', title: 'Kinetic energy', expression: 'KE = ½mv²', note: 'Joules' });
  assert.equal(one({ type: 'formula', expression: '' }), undefined);
});

test('at most six blocks, unknown types are dropped, and markup is stripped', () => {
  const many = parseBlocks(reply(Array.from({ length: 12 }, (_, i) => ({ type: 'text', text: `t${i}` }))), workspace);
  assert.equal(many.blocks.length, 6);
  const mixed = parseBlocks(reply([{ type: 'script', text: 'x' }, { type: 'constructor' }, { type: 'text', text: '<img src=x onerror=1>hi' }, null]), workspace);
  assert.deepEqual(mixed.blocks, [{ type: 'text', text: 'img src=x onerror=1 hi' }]);
});

test('a reply that is not the format becomes one short text block', () => {
  const plain = parseBlocks('Your lab is due **Wednesday** [A1].\n\n- Graph it\n- Write it up', workspace);
  assert.equal(plain.fallback, true);
  assert.equal(plain.blocks.length, 1);
  assert.match(plain.blocks[0].text, /due \*\*Wednesday\*\* \[A1\]\.\n\n- Graph it/);
  assert.equal(parseBlocks('x'.repeat(5000), workspace).blocks[0].text.length, 2400);
  assert.deepEqual(parseBlocks('', workspace).blocks, []);
  assert.equal(parseBlocks('{not json}', workspace).fallback, true);
  // JSON with nothing usable is empty, not shown as raw JSON.
  assert.deepEqual(parseBlocks('{"blocks":[{"type":"nope"}]}', workspace), { blocks: [], fallback: true });
});

test('text blocks keep line breaks for lists but not runs of blank lines', () => {
  assert.equal(one({ type: 'text', text: 'a\n\n\n\n- b\n- c' }).text, 'a\n\n- b\n- c');
});

test('citations come from cards and from [A1] marks in text, and the history text is plain', () => {
  const { blocks } = parseBlocks(reply([
    { type: 'assignments', ids: ['A2'] },
    { type: 'text', text: 'Lab [A1] and goggles [N1] and [A1] again [Z9].' },
    { type: 'callout', text: 'See [A2].' },
  ]), workspace);
  assert.deepEqual(citedIds(blocks), ['A2', 'A1', 'N1']);
  assert.match(blocksToText(blocks), /Essay \(History\), due 2026-12-18/);
  assert.match(blocksToText(parseBlocks(reply([{ type: 'steps', title: 'Do it', items: ['One', 'Two'] }, { type: 'diagram', title: 'Flow', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] }]), workspace).blocks), /Do it 1\. One 2\. Two\nFlow: A → B/);
});

test('progress proposals are limited to one selected assignment and a known status', () => {
  const proposal = (id, progress) => ({ type: 'progress-change', id, progress });
  const { blocks } = parseBlocks(reply([
    proposal('A9', 'completed'),
    proposal('N1', 'completed'),
    proposal('A1', 'submitted'),
    proposal('A1', 'completed'),
    proposal('A2', 'not-started'),
  ]), workspace);
  assert.deepEqual(blocks, [proposal('A1', 'completed')]);
  assert.deepEqual(citedIds(blocks), ['A1']);
});

test('blocks written as tool-call markup are read back as blocks, never shown as text', () => {
  const glm = '<tool_call>assignments<arg_key>ids</arg_key><arg_value>["A1", "A2"]</arg_value><arg_key>note</arg_key><arg_value>Start with the lab.</arg_value></tool_call>';
  const bare = 'tool_call assignments arg_key ids /arg_key arg_value ["A1", "A2"] /arg_value arg_key note /arg_key arg_value Start with the lab. /arg_value /tool_call';
  const json = '<tool_call>{"name":"assignments","arguments":{"ids":["A1","A2"],"note":"Start with the lab."}}</tool_call>';
  for (const content of [glm, bare, json]) {
    const { blocks } = parseBlocks(content, workspace);
    assert.equal(blocks.length, 1, content);
    assert.equal(blocks[0].type, 'assignments');
    assert.deepEqual(blocks[0].items.map((i) => i.id), ['A1', 'A2']);
    assert.equal(blocks[0].note, 'Start with the lab.');
    assert.doesNotMatch(JSON.stringify(blocks), /tool_call|arg_key/);
  }
});

test('words around a written call become text, and calls to read tools are dropped', () => {
  const content = 'Here is what is open. <tool_call>list_items<arg_key>class</arg_key><arg_value>all</arg_value></tool_call><tool_call>callout<arg_key>tone</arg_key><arg_value>tip</arg_value><arg_key>text</arg_key><arg_value>Do the lab first.</arg_value></tool_call>';
  const { blocks } = parseBlocks(content, workspace);
  assert.deepEqual(blocks.map((b) => b.type), ['text', 'callout']);
  assert.equal(blocks[0].text, 'Here is what is open.');
  assert.doesNotMatch(JSON.stringify(blocks), /tool_call|list_items/);
});
