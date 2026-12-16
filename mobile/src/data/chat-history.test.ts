import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  chatTitle,
  deleteChat,
  INTERRUPTED,
  MAX_CHATS,
  MAX_TURNS,
  newChatId,
  parseChatHistory,
  savedContext,
  toMessages,
  toTurns,
  upsertChat,
  type Conversation,
  type Turn,
} from './chat-history.ts';

const turn = (question: string, answer = 'Sure.'): Turn => ({ question, answer });
const chat = (id: string, updatedAt: number, turns: Turn[] = [turn('Hi')]): Conversation => ({
  id,
  updatedAt,
  turns,
  context: { all: true, courses: [] },
});

test('a chat is titled by its first question, cut at 72 characters', () => {
  assert.equal(chatTitle(chat('a', 1, [turn('What is due?'), turn('And later?')])), 'What is due?');
  assert.equal(chatTitle(chat('a', 1, [turn('x'.repeat(100))])), 'x'.repeat(72));
  assert.equal(chatTitle({ id: 'a', updatedAt: 1, turns: [] }), 'New chat');
});

test('saved data that is not a list, or not JSON, gives no chats', () => {
  assert.deepEqual(parseChatHistory(null), []);
  assert.deepEqual(parseChatHistory(undefined), []);
  assert.deepEqual(parseChatHistory('not json'), []);
  assert.deepEqual(parseChatHistory('{"id":"a"}'), []);
  assert.deepEqual(parseChatHistory('null'), []);
});

test('entries missing an id, a time or turns are dropped, and so are chats left with no turns', () => {
  const raw = [
    null,
    'text',
    { updatedAt: 1, turns: [turn('A')] },
    { id: '', updatedAt: 1, turns: [turn('A')] },
    { id: 'b', updatedAt: 'now', turns: [turn('A')] },
    { id: 'c', updatedAt: Number.NaN, turns: [turn('A')] },
    { id: 'd', updatedAt: 1, turns: 'x' },
    { id: 'e', updatedAt: 1, turns: [{ question: '   ' }, { answer: 'no question' }, null] },
    { id: 'ok', updatedAt: 5, turns: [turn('Kept')] },
  ];
  assert.deepEqual(parseChatHistory(JSON.stringify(raw)).map((c) => c.id), ['ok']);
});

test('a turn with no answer gets the error it had, or says it was interrupted', () => {
  const [parsed] = parseChatHistory(
    JSON.stringify([
      {
        id: 'a',
        updatedAt: 1,
        turns: [
          { question: 'One' },
          { question: 'Two', error: 'Try again.' },
          { question: 'Three', answer: 'Done.', error: 'stale' },
          { question: 'Four', answer: '' },
        ],
      },
    ]),
  );
  assert.deepEqual(
    parsed.turns.map((t) => [t.answer, t.error]),
    [
      [undefined, INTERRUPTED],
      [undefined, 'Try again.'],
      ['Done.', undefined],
      [undefined, INTERRUPTED],
    ],
  );
});

test('sources are checked one by one and widgets are read again', () => {
  const [parsed] = parseChatHistory(
    JSON.stringify([
      {
        id: 'a',
        updatedAt: 1,
        turns: [
          {
            question: 'Q',
            answer: 'A',
            sources: [
              { id: 'S1', title: 'Lab', course: 'Physics', ref: 'lab' },
              { id: 'S2', title: 'News', course: 'Physics' },
              { id: 'S3', title: 'Bad ref', course: 'Physics', ref: 4 },
              { id: 3, title: 'Bad id', course: 'Physics' },
              null,
            ],
            blocks: [
              { type: 'text', text: 'Hello' },
              { type: 'unknown' },
              { type: 'text', text: '' },
              { type: 'progress-change', id: 'x', progress: 'completed' },
              {
                type: 'assignments',
                items: [
                  { id: 'a1', title: 'Lab', course: 'Physics', ref: 'lab' },
                  { id: 'a2', title: 'Essay', course: 'History' },
                ],
              },
            ],
          },
          { question: 'R', answer: 'A', blocks: [{ type: 'nope' }], sources: 'x' },
        ],
      },
    ]),
  );
  assert.deepEqual(
    parsed.turns[0].sources?.map((s) => s.id),
    ['S1', 'S2'],
  );
  assert.deepEqual(parsed.turns[0].blocks?.map((b) => b.type), ['text', 'assignments']);
  const cards = parsed.turns[0].blocks?.[1];
  assert.ok(cards?.type === 'assignments');
  assert.deepEqual(cards.items.map((i) => i.ref), ['lab', undefined]);
  assert.equal(parsed.turns[1].blocks, undefined);
  assert.equal(parsed.turns[1].sources, undefined);
});

test('the chat context keeps only its class choice, and defaults when missing or wrong', () => {
  const parsed = parseChatHistory(
    JSON.stringify([
      { id: 'a', updatedAt: 3, turns: [turn('A')], context: { all: true, courses: ['Physics', 4], pins: [{ id: 'p' }] } },
      { id: 'b', updatedAt: 2, turns: [turn('A')] },
      { id: 'c', updatedAt: 1, turns: [turn('A')], context: { all: 'yes', courses: 'Physics' } },
    ]),
  );
  assert.deepEqual(parsed[0].context, { all: true, courses: ['Physics'] });
  assert.deepEqual(parsed[1].context, { all: false, courses: [] });
  assert.deepEqual(parsed[2].context, { all: false, courses: [] });
});

test('chats come back newest first, and one id appears once', () => {
  const parsed = parseChatHistory(
    JSON.stringify([chat('old', 1), chat('new', 9), chat('same', 3, [turn('older')]), chat('same', 5, [turn('newer')])]),
  );
  assert.deepEqual(parsed.map((c) => c.id), ['new', 'same', 'old']);
  assert.equal(parsed[1].turns[0].question, 'newer');
});

test('saving a chat that exists replaces it and moves it to the top', () => {
  const list = [chat('b', 20), chat('a', 10)];
  const next = upsertChat(list, { ...chat('a', 30), turns: [turn('Edited')] });
  assert.deepEqual(next.map((c) => c.id), ['a', 'b']);
  assert.equal(next[0].turns[0].question, 'Edited');
  assert.equal(list[1].turns[0].question, 'Hi');
});

test('only the newest 30 chats are kept', () => {
  let list: Conversation[] = [];
  for (let i = 1; i <= MAX_CHATS + 5; i++) list = upsertChat(list, chat(`c${i}`, i));
  assert.equal(list.length, MAX_CHATS);
  assert.equal(list[0].id, `c${MAX_CHATS + 5}`);
  assert.equal(list.at(-1)?.id, 'c6');
  const parsed = parseChatHistory(JSON.stringify(Array.from({ length: 40 }, (_, i) => chat(`p${i}`, i))));
  assert.equal(parsed.length, MAX_CHATS);
  assert.equal(parsed[0].id, 'p39');
});

test('a chat keeps its latest 50 turns', () => {
  const turns = Array.from({ length: MAX_TURNS + 7 }, (_, i) => turn(`Q${i}`));
  const [saved] = upsertChat([], chat('a', 1, turns));
  assert.equal(saved.turns.length, MAX_TURNS);
  assert.equal(saved.turns[0].question, 'Q7');
  assert.equal(saved.turns.at(-1)?.question, `Q${MAX_TURNS + 6}`);
  const [parsed] = parseChatHistory(JSON.stringify([chat('a', 1, turns)]));
  assert.equal(parsed.turns[0].question, 'Q7');
});

test('deleting a chat drops only that one', () => {
  const list = [chat('a', 3), chat('b', 2), chat('c', 1)];
  assert.deepEqual(deleteChat(list, 'b').map((c) => c.id), ['a', 'c']);
  assert.deepEqual(deleteChat(list, 'zzz').map((c) => c.id), ['a', 'b', 'c']);
});

test('a chat round-trips through the thread and through storage', () => {
  const turns: Turn[] = [
    {
      question: 'What is due?',
      answer: 'The lab.',
      blocks: [{ type: 'assignments', items: [{ id: 'a1', title: 'Lab', course: 'Physics', ref: 'lab' }] }],
      sources: [{ id: 'S1', title: 'Lab', course: 'Physics', ref: 'lab' }],
    },
    { question: 'And?', error: 'The study helper is unavailable.' },
  ];
  const messages = toMessages(turns);
  assert.deepEqual(messages.map((m) => m.id), [1, 2]);
  assert.deepEqual(messages[1].sources, []);
  const saved = upsertChat([], { id: 'a', updatedAt: 1, turns: toTurns(messages), context: savedContext({ all: false, courses: ['Physics'], pins: [] }) });
  const [loaded] = parseChatHistory(JSON.stringify(saved));
  assert.equal(loaded.turns[0].answer, 'The lab.');
  assert.deepEqual(loaded.turns[0].sources, turns[0].sources);
  const cards = loaded.turns[0].blocks?.[0];
  assert.ok(cards?.type === 'assignments');
  assert.equal(cards.items[0].ref, 'lab');
  assert.equal(loaded.turns[1].error, 'The study helper is unavailable.');
  assert.deepEqual(loaded.context, { all: false, courses: ['Physics'] });
});

test('chat ids differ between calls', () => {
  assert.notEqual(newChatId(1, () => 0.1), newChatId(1, () => 0.2));
  assert.match(newChatId(), /^[a-z0-9]+-[a-z0-9]{6}$/);
});
