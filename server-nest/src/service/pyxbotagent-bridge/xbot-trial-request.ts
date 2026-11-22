import { AsyncLocalStorage } from 'node:async_hooks';

// Kept apart from XbotTrial: License reads it, and XbotTrial reads License.
const xbotTrialRequest = new AsyncLocalStorage<true>();

/** Runs the rest of a public API request as one of the Xbot chat during its free trial. */
export function runAsXbotTrial(next: () => void): void {
  xbotTrialRequest.run(true, next);
}

/** True inside a public API request of the Xbot chat during its free trial; it skips the license checks. */
export function inXbotTrial(): boolean {
  return xbotTrialRequest.getStore() === true;
}
