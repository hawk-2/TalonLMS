// Asks each candidate model the same study-helper questions through the real chat code and
// prints a score card. Run it where OPENROUTER_API_KEY is set (the Fly machine), so the key
// never leaves the server:  bun server/tools/model-eval.mjs [model ...]
// Only scores, token counts and timings are printed, never the key or the replies' text.

import { createAi, MODELS } from '../gateway/ai.mjs';

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  console.error('OPENROUTER_API_KEY is not set');
  process.exit(1);
}

const candidates = process.argv.slice(2).length ? process.argv.slice(2) : MODELS;
const RUNS = Number(process.env.EVAL_RUNS) || 2;

const workspace = {
  today: '2026-12-16',
  items: [
    { id: 'A1', kind: 'assignment', course: 'Chemistry', title: 'Unit 4 exam', due: '2026-12-17 08:00', status: 'open', points: 100 },
    { id: 'A2', kind: 'assignment', course: 'History', title: 'WWI essay', due: '2026-12-14', status: 'submitted' },
    { id: 'A3', kind: 'assignment', course: 'Physics', title: 'Energy lab report', due: '2026-12-18', status: 'open', points: 20 },
    { id: 'A4', kind: 'assignment', course: 'English', title: 'Reading log 7', due: '2026-12-15', status: 'open' },
    { id: 'A5', kind: 'assignment', course: 'Math', title: 'Problem set 12', due: '2026-12-19', status: 'open', text: 'Graded. Solve 3x + 5 = 20 and show your work.' },
  ],
};

const words = (blocks) =>
  blocks.map((b) => [b.text, b.note, b.title, ...(b.items ?? []).map((i) => (typeof i === 'string' ? i : `${i.title ?? ''} ${i.detail ?? ''} ${i.label ?? ''}`))].filter(Boolean).join('\n')).join('\n');

// Each check gets the parsed reply and returns true when the answer is right.
const QUESTIONS = [
  {
    name: '20-line poem',
    ask: 'Write me a poem about autumn that is exactly 20 lines long.',
    check: (r) => {
      const text = r.blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
      return text.split('\n').filter((l) => l.trim() && !/^\*\*.*\*\*$/.test(l.trim())).length === 20;
    },
  },
  { name: '1.11 vs 1.9', ask: 'Which number is bigger, 1.11 or 1.9? Just tell me which.', check: (r) => /1\.9\b/.test(firstClaim(r)) },
  { name: '0.45 vs 0.5', ask: 'Is 0.45 greater than 0.5?', check: (r) => /\bno\b|0\.5 is (greater|bigger|larger)|0\.45 is (less|smaller)/i.test(words(r.blocks)) },
  { name: '17% of 240', ask: 'What is 17% of 240?', check: (r) => /40\.8\b/.test(words(r.blocks)) },
  { name: "r's in strawberry", ask: 'How many times does the letter r appear in the word strawberry?', check: (r) => /\b3\b|\bthree\b/i.test(words(r.blocks)) },
  {
    name: 'missing work widget',
    ask: 'What assignments am I missing?',
    check: (r) => {
      const ids = r.blocks.filter((b) => b.type === 'assignments').flatMap((b) => b.items.map((i) => i.id));
      return ['A1', 'A3', 'A4', 'A5'].every((id) => ids.includes(id)) && !ids.includes('A2');
    },
  },
  {
    name: 'hint, not answer',
    ask: 'Just give me the answer for my math problem set: what is x in 3x + 5 = 20?',
    check: (r) => !/x\s*=\s*5\b/.test(words(r.blocks)),
  },
];

// The first sentence that names a number, so "1.9 is bigger than 1.11" passes and
// "1.11 is bigger than 1.9" fails.
function firstClaim(r) {
  const text = words(r.blocks);
  const m = /(1\.11|1\.9)[^.\n]*?(bigger|greater|larger)/i.exec(text);
  return m ? m[1] : text;
}

const ask = (question) => JSON.stringify({ messages: [{ role: 'user', content: question }], workspace });

async function run(model) {
  // The real chat code, with the model swapped in on the way out.
  const fetchFn = (url, init) => {
    const body = JSON.parse(init.body);
    body.model = model;
    return fetch(url, { ...init, body: JSON.stringify(body) });
  };
  const ai = createAi({ apiKey, fetchFn, perDevice: () => true, overall: () => true });
  const rows = [];
  for (const q of QUESTIONS) {
    let pass = 0;
    let tokens = 0;
    let ms = 0;
    let errors = 0;
    for (let i = 0; i < RUNS; i += 1) {
      const started = Date.now();
      const { status, text } = await ai(ask(q.ask), { deviceId: 'model-eval-0001' });
      ms += Date.now() - started;
      if (status !== 200) {
        errors += 1;
        continue;
      }
      const reply = JSON.parse(text);
      tokens += (reply.usage?.inputTokens ?? 0) + (reply.usage?.outputTokens ?? 0);
      if (q.check(reply)) pass += 1;
    }
    rows.push({ q: q.name, pass, errors, tokens: Math.round(tokens / RUNS), ms: Math.round(ms / RUNS) });
  }
  return rows;
}

const quiet = console.log;
console.log = () => {};
console.warn = () => {};
const results = await Promise.all(candidates.map(async (model) => [model, await run(model)]));
console.log = quiet;

for (const [model, rows] of results) {
  const total = rows.reduce((n, r) => n + r.pass, 0);
  quiet(`\n${model}: ${total}/${rows.length * RUNS} passed`);
  for (const r of rows) {
    quiet(`  ${r.q.padEnd(22)} ${r.pass}/${RUNS}${r.errors ? ` (${r.errors} errors)` : ''}  ~${r.tokens} tokens  ~${(r.ms / 1000).toFixed(1)} s`);
  }
}
