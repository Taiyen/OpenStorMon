// Plain Node, no Nest: the process manager writes the status before Nest starts, the backends read it.
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

/** The agent package, relative to server-nest (the cwd of the manager and the backends). */
export const XBOT_PACKAGE_DIR = 'pyxbotagent';
/** The admin's install guide; the Settings page shows it as a link. */
export const XBOT_HELP_URL = 'https://xormon.com/AI.php#agent';
export const XBOT_MIN_PYTHON: readonly [number, number] = [3, 11];

export const XBOT_STATUS_FILE = path.join(os.homedir(), '.xormon', 'pyxbot-agent.status');

export type XbotInstallState = 'skipped' | 'started';

export interface XbotInstallStatus {
  state: XbotInstallState;
  reason: string | null;
  at: string;
}

const MAX_REASON_CHARS = 300;

/** Best effort: a status that cannot be written only loses the hint on the Settings page. */
export function writeXbotStatus(state: XbotInstallState, reason: string | null, file: string = XBOT_STATUS_FILE): void {
  const status: XbotInstallStatus = { state, reason, at: new Date().toISOString() };
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(status)}\n`);
  } catch (err) {
    console.warn(`[Manager] could not write ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Why the manager did not start the agent, as a sentence for an administrator, or null. */
export function xbotSkipReason(file: string = XBOT_STATUS_FILE): string | null {
  let status: unknown;
  try {
    status = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
  if (typeof status !== 'object' || status === null) {
    return null;
  }
  const { state, reason } = status as Partial<XbotInstallStatus>;
  if (state !== 'skipped' || typeof reason !== 'string') {
    return null;
  }
  const line = reason.replace(/\s+/g, ' ').trim();
  return line && line.length <= MAX_REASON_CHARS ? line : null;
}
