import { allowanceLeft } from './lib/allowance.js';
async function render() {
  const state = await chrome.storage.local.get(['connected', 'session', 'unlocks', 'unlockUntil', 'lastSuccess']);
  document.querySelector('#connection').textContent = state.connected ? 'Connected' : 'Not connected';
  const running = state.session && state.lastSuccess && Date.now() - state.lastSuccess <= 300000;
  document.querySelector('#session').textContent = running ? `Session running: ${state.session.title}${state.unlockUntil > Date.now() ? ' (break active)' : ''}` : 'No active session';
  document.querySelector('#allowance').textContent = `${allowanceLeft(state.unlocks, Date.now(), state.session)} minutes left today`;
}
document.querySelector('#options').addEventListener('click', () => chrome.runtime.openOptionsPage());
chrome.storage.onChanged.addListener(render);
await render();
void chrome.runtime.sendMessage({ type: 'refresh' });
