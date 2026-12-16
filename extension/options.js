import { DEFAULT_DOMAINS, parseDomains, domainPermissions } from './lib/domains.js';
const form = document.querySelector('#settings');
const message = document.querySelector('#message');
const fields = Object.fromEntries(['gateway', 'teamCode', 'studentId', 'domains'].map(id => [id, document.getElementById(id)]));
const state = await chrome.storage.local.get(['gateway', 'teamCode', 'studentId', 'domains']);
for (const key of ['gateway', 'teamCode', 'studentId']) fields[key].value = state[key] ?? '';
fields.domains.value = (state.domains ?? DEFAULT_DOMAINS).join('\n');
form.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const url = new URL(fields.gateway.value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Enter a gateway origin, such as https://gateway.example.com.');
    const domains = parseDomains(fields.domains.value);
    if (!domains.length) throw new Error('Enter at least one blocked domain.');
    const teamCode = fields.teamCode.value.trim(), studentId = fields.studentId.value.trim();
    if (!teamCode || !studentId) throw new Error('Enter a team code and student ID.');
    const origins = [...new Set([`${url.protocol}//${url.hostname}/*`, ...domainPermissions(domains)])];
    // Request is made directly in the submit handler, while the user gesture is active.
    const granted = await chrome.permissions.request({ origins });
    if (!granted) throw new Error('Permission is needed to reach the gateway and redirect blocked sites.');
    await chrome.storage.local.set({ gateway: url.origin, teamCode, studentId, domains });
    const result = await chrome.runtime.sendMessage({ type: 'settingsChanged' });
    if (!result?.ok) throw new Error(result?.error || 'Could not refresh focus status.');
    message.textContent = 'Settings saved.';
  } catch (error) { message.textContent = error.message; }
});
