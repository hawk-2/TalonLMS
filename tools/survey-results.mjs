// Summarizes the in-app survey from a copy of the gateway's focus-data.json (docs/focus-api.md):
//   node tools/survey-results.mjs <path-to-focus-data.json> [cycle]
// It only reads the file. The honesty question is shown as a tally and never next to a name,
// because testers are told that one is anonymous.

import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const CHOICES = [
  ['sessions', 'Sessions started', ['0', '1', '2-3', '4+']],
  ['estimate', 'Time estimates', ['much-shorter', 'bit-short', 'about-right', 'bit-long', 'much-longer']],
  ['honesty', 'Honesty (anonymous)', ['always', 'mostly', 'sometimes', 'rarely']],
];
const TEXT = [
  ['fair', 'Was the scoring fair?'],
  ['timing', 'Timing'],
  ['confusing', 'What was confusing?'],
  ['change', 'What would you change?'],
];

/** A plain-text summary of one cycle's responses, `{ student: { displayName, answers } }`. */
export function summarizeCycle(cycle, responses) {
  const list = Object.values(responses ?? {});
  const lines = [`Cycle ${cycle}: ${list.length} ${list.length === 1 ? 'response' : 'responses'}`];
  for (const [key, label, options] of CHOICES) {
    lines.push('', `${label}`);
    for (const option of options) lines.push(`  ${option}: ${list.filter((r) => r.answers[key] === option).length}`);
  }
  const pushes = list.map((r) => r.answers.push).filter((n) => Number.isFinite(n));
  lines.push('', `Push (1 to 5): ${pushes.length ? (pushes.reduce((a, b) => a + b, 0) / pushes.length).toFixed(2) : 'no answers'}`);
  for (const [key, label] of TEXT) {
    const answered = list.filter((r) => r.answers[key]?.trim());
    lines.push('', `${label} (${answered.length})`);
    for (const r of answered) lines.push(`  ${r.displayName}: ${r.answers[key]}`);
  }
  return lines.join('\n');
}

/** The summary for `cycle`, or for every cycle in the data, oldest first. */
export function summarize(data, cycle) {
  const surveys = data?.surveys ?? {};
  const cycles = cycle ? [cycle] : Object.keys(surveys).sort();
  if (!cycles.length) return 'No survey responses.';
  return cycles.map((name) => summarizeCycle(name, Object.hasOwn(surveys, name) ? surveys[name] : {})).join('\n\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [path, cycle] = process.argv.slice(2);
  if (!path) {
    console.error('Usage: node tools/survey-results.mjs <path-to-focus-data.json> [cycle]');
    process.exit(2);
  }
  console.log(summarize(JSON.parse(await readFile(path, 'utf8')), cycle));
}
