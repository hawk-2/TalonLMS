import { BadRequest } from './ai.mjs';

export const KINDS = ['phone-away', 'more-time', 'start-earlier', 'split', 'stop-earlier'];
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const exact = (v, keys) => record(v) && Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
const number = (v, max) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const nullable = (v, fn) => v === null || fn(v);
const label = (v) => typeof v === 'string' && /^\{[A-H]\}$/.test(v);
const kind = (v) => KINDS.includes(v);
const keys = ['minutes', 'unlocks', 'focusPercent', 'sessions', 'finishedEarlyMinutes', 'bestClass', 'bestMinutes', 'hardClass', 'hardUnlocks', 'overClass', 'overMinutes', 'bestHour', 'previous', 'suggestion'];

export function parseFacts(f) {
  const bad = () => new BadRequest('The report facts were not in the expected form.');
  if (!exact(f, keys)) throw bad();
  for (const [key, max] of Object.entries({ minutes: 1440, unlocks: 1000, sessions: 500 })) if (!number(f[key], max)) throw bad();
  for (const [key, max] of Object.entries({ focusPercent: 100, finishedEarlyMinutes: 1440, bestMinutes: 1440, hardUnlocks: 1000, overMinutes: 1440, bestHour: 23 })) if (!nullable(f[key], (v) => number(v, max))) throw bad();
  for (const key of ['bestClass', 'hardClass', 'overClass']) if (!nullable(f[key], label)) throw bad();
  if (f.previous !== null && (!exact(f.previous, ['kind', 'tried', 'before', 'after']) || !kind(f.previous.kind) || typeof f.previous.tried !== 'boolean' || !nullable(f.previous.before, (v) => number(v, 1440)) || !nullable(f.previous.after, (v) => number(v, 1440)))) throw bad();
  if (f.suggestion !== null && (!exact(f.suggestion, ['kind', 'class', 'minutes']) || !kind(f.suggestion.kind) || !nullable(f.suggestion.class, label) || !nullable(f.suggestion.minutes, (v) => number(v, 1440)))) throw bad();
  return f;
}

const words = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000, million: 1000000, billion: 1000000000 };
export function parseReportReply(content, facts) {
  let value;
  try { value = JSON.parse(content); } catch { return undefined; }
  if (!exact(value, ['win', 'experiment', 'tonight'])) return undefined;
  if (typeof value.win !== 'string' || (facts.previous === null ? value.experiment !== null : typeof value.experiment !== 'string') || (facts.suggestion === null ? value.tonight !== null : typeof value.tonight !== 'string')) return undefined;
  const values = Object.values(facts).flatMap((v) => record(v) ? Object.values(v) : [v]);
  const numbers = values.filter((v) => typeof v === 'number');
  // Students read "8 pm", not hour 20.
  if (facts.bestHour !== null) numbers.push(facts.bestHour % 12 || 12);
  const labels = values.filter(label);
  for (const text of Object.values(value).filter((v) => v !== null)) {
    if (!text.trim() || text.length > 160 || /[!\r\n\u0000-\u001f]/.test(text)) return undefined;
    if ((text.match(/\{[^}]*\}/g) ?? []).some((v) => !labels.includes(v))) return undefined;
    if (/[{}]/.test(text.replace(/\{[A-H]\}/g, ''))) return undefined;
    const tokens = text.match(/\d+(?:\.\d+)?|[a-z]+/gi) ?? [];
    for (let i = 1; i < tokens.length; i++) {
      if ((words[tokens[i - 1].toLowerCase()] !== undefined || tokens[i - 1].toLowerCase() === 'one') && (words[tokens[i].toLowerCase()] !== undefined || tokens[i].toLowerCase() === 'one')) return undefined;
    }
    for (const token of tokens) {
      const n = /^\d/.test(token) ? Number(token) : words[token.toLowerCase()];
      if (n !== undefined && !numbers.includes(n)) return undefined;
    }
  }
  return value;
}
