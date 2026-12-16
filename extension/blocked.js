import { allowanceLeft } from './lib/allowance.js';
const message = document.querySelector('#message');
async function render() {
  const state = await chrome.storage.local.get(['session', 'unlocks', 'unlockUntil']);
  const left = allowanceLeft(state.unlocks, Date.now(), state.session);
  document.querySelector('#assignment').textContent = state.session?.title ? `Working on: ${state.session.title}` : 'Your focus session has ended.';
  document.querySelector('#allowance').textContent = `${left} minutes left today`;
  document.querySelectorAll('[data-minutes]').forEach(button => { button.disabled = !state.session || Number(button.dataset.minutes) > left || state.unlockUntil > Date.now(); });
}
document.querySelector('#back').addEventListener('click', () => { if (history.length > 1) history.back(); else window.close(); });
document.querySelectorAll('[data-minutes]').forEach(button => button.addEventListener('click', async () => {
  document.querySelectorAll('[data-minutes]').forEach(b => { b.disabled = true; });
  const result = await chrome.runtime.sendMessage({ type: 'unlock', minutes: Number(button.dataset.minutes) });
  if (result?.ok) { message.textContent = 'Break started. Return to the site you wanted to visit.'; }
  else message.textContent = result?.error || 'Could not start a break.';
  await render();
}));
chrome.storage.onChanged.addListener(render);
await render();
