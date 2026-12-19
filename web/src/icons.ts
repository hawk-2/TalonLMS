import { svg } from "lit";

// The same Lucide icons as the phone's tab bar.
const shapes = {
  Tonight: svg`<path d="M18 5h4M20 3v4"/><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>`,
  Plan: svg`<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M16 2v3M3 9h18M8 2v3M17 13h-6M13 17H7M7 13h.01M17 17h.01"/>`,
  Flock: svg`<path d="M16 7h.01M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20M20 7l2 .5-2 .5M10 18v3M14 17.75V21M7 18a6 6 0 0 0 3.84-10.61"/>`,
  Classes: svg`<path d="m16 6 4 14M12 6v14M8 8v12M4 4v16"/>`,
  Settings: svg`<path d="M14 17H5M19 7h-9"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>`,
  Search: svg`<path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/>`,
};

export const icon = (name: keyof typeof shapes) => svg`<svg
  slot="leading" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none"
  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`;
