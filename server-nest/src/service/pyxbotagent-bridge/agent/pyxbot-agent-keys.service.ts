import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PM } from '../../configuration/PM';
import { ApiKey } from '../../public/ApiKey';

export const THREAD_KEY_TTL_SECONDS = 60 * 60;

// Renew only below this threshold, so a busy chat renews about once per half hour, not per message.
export const THREAD_KEY_RENEW_BELOW_MS = 30 * 60 * 1000;

// Prefix marks a chat key; also used to count live chat keys against the limit.
export const THREAD_KEY_LABEL_PREFIX = 'xbot chat · ';

export function threadKeyLabel(threadId: string): string {
  return `${THREAD_KEY_LABEL_PREFIX}${threadId}`;
}

/** A key this service issued for the Xbot chat; users' own keys are never temporary. */
export function isXbotChatKey(key: { isTemporary: boolean; label: string }): boolean {
  return key.isTemporary && key.label?.startsWith(THREAD_KEY_LABEL_PREFIX);
}

// Thrown instead of issuing a key when the person is already at the live-key limit; existing keys are unaffected.
export class KeyLimitReached extends Error {
  constructor(readonly limit: number, readonly held: number) {
    super(`${held} live chat keys held, the limit is ${limit}`);
    this.name = 'KeyLimitReached';
  }
}

export interface ThreadKeyOptions {
  // Only gates issuing a new key; a thread's existing key is always reused regardless of count.
  createLimit?: number;
}

// Each chat window gets its own temporary NG API key, scoped to that person's rights and expiring an hour after last use.
@Injectable()
export class PyxbotAgentKeysService {
  private readonly logger = new Logger(PyxbotAgentKeysService.name);

  async keyForThread(userId: number, threadId: string, now: number = Date.now(), options: ThreadKeyOptions = {}): Promise<string> {
    const label = threadKeyLabel(threadId);
    const renewTo = Math.floor(now / 1000) + THREAD_KEY_TTL_SECONDS;
    const found = await ApiKey.findTemporary(userId, label);
    if (found?.api_key) {
      // Postgres returns expiration as a Date despite the string type; unparsable counts as running low.
      const left = new Date(found.expiration as unknown as string | Date).getTime() - now;
      if (!(left >= THREAD_KEY_RENEW_BELOW_MS)) {
        await ApiKey.extendTemporary(userId, found.api_key, renewTo);
      }
      return found.api_key;
    }
    if (options.createLimit !== undefined) {
      // Guards against a client that starts a thread per request; two racing first requests can both pass this count.
      const held = await ApiKey.countTemporary(userId, THREAD_KEY_LABEL_PREFIX);
      if (held >= options.createLimit) {
        throw new KeyLimitReached(options.createLimit, held);
      }
    }
    const created = await ApiKey.generateApiKey(userId, renewTo, label, true);
    return created.api_key;
  }

  // Closing now instead of waiting for the hour-long lapse.
  async closeThread(userId: number, threadId: string): Promise<number> {
    return ApiKey.deleteTemporary(userId, threadKeyLabel(threadId));
  }

  // Sweeps up keys left behind by windows that closed without saying goodbye; master backend only, like other cron jobs.
  @Cron(CronExpression.EVERY_10_MINUTES)
  async removeExpiredKeys(): Promise<number> {
    if (PM.isRunning() && !PM.isMasterBackend()) {
      return 0;
    }
    try {
      const removed = await ApiKey.deleteExpiredTemporary();
      if (removed > 0) {
        this.logger.log(`Removed ${removed} expired temporary API key(s)`);
      }
      return removed;
    } catch (err) {
      this.logger.warn(`Could not remove expired temporary API keys: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    }
  }
}
