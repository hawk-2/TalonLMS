import { startBackgroundChecks } from './connection-status.ts';

// Import this once from the root layout (`import '@/data/connection-watcher';`) and the check
// runs in the background for as long as the app is open. It has no visible output.
startBackgroundChecks();
