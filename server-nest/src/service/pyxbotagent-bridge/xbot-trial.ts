import { SettingKey } from '@dto/settings.dto';
import { XbotTrialStatus } from '@dto/pyxbot-agent.dto';
import { License } from '../../config/License';
import { Crypto } from '../configuration/Crypto';
import { Settings } from '../configuration/Settings';

export const XBOT_TRIAL_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;
const START = SettingKey.PYXBOT.get('TRIAL_START');

// the start never changes once written, so a process reads it once
let knownStart: number | undefined;

type TrialState = Exclude<XbotTrialStatus, { state: 'licensed' }>;

/**
 * Xbot reads all data through the public API, which needs a license. A free installation (no valid license at all)
 * gets Xbot for XBOT_TRIAL_DAYS from its first use; licensed ones read through their license as before.
 */
export class XbotTrial {
  /** For the chat window. */
  static async status(): Promise<XbotTrialStatus> {
    return await License.hasAnyValid(false) ? { state: 'licensed' } : XbotTrial.state();
  }

  /**
   * Whether a request of the Xbot chat on a free installation may skip the license checks now; the first one starts
   * the trial. False when the start can't be stored, the trial must not run without an end.
   */
  static async admits(): Promise<boolean> {
    const state = await XbotTrial.state();
    if (state.state !== 'not_started') {
      return state.state === 'active';
    }
    const start = await Crypto.encrypt(new Date().toISOString());
    if (!start) {
      return false;
    }
    // several requests may start it at once, the first write wins
    await Settings.saveIfAbsent(START, start);
    return (await XbotTrial.state()).state === 'active';
  }

  private static async state(): Promise<TrialState> {
    const start = await XbotTrial.start();
    if (start === undefined) {
      return { state: 'not_started', days: XBOT_TRIAL_DAYS };
    }
    const left = start + XBOT_TRIAL_DAYS * DAY_MS - Date.now();
    return left > 0 ? { state: 'active', daysLeft: Math.ceil(left / DAY_MS) } : { state: 'ended' };
  }

  // undefined while the row doesn't exist; once it does, the trial has started, and a value that is empty or doesn't
  // decrypt (cleared by hand) counts as a trial long over
  private static async start(): Promise<number | undefined> {
    if (knownStart !== undefined) {
      return knownStart;
    }
    const stored = await Settings.get({ keys: [START] });
    if (!(START in stored)) {
      return undefined;
    }
    const start = stored[START] ? Date.parse((await Crypto.decrypt(stored[START])) ?? '') : NaN;
    knownStart = Number.isNaN(start) ? 0 : start;
    return knownStart;
  }
}
