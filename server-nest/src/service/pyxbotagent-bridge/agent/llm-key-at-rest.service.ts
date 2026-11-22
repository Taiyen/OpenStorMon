import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { getDataSource } from '../../../config/dataSource';
import { Setting } from '../../../entity/setting.entity';
import { encryptLlmApiKey, isEncryptedLlmApiKey } from '../../configuration/llmSettings';
import { PM } from '../../configuration/PM';

const LLM_API_KEY = 'LLM_API_KEY';

// none: no key stored; already: stored encrypted; encrypted: was readable, now encrypted; changed: a concurrent save won the race
export type LlmKeyAtRest = 'none' | 'already' | 'encrypted' | 'changed';

// runs at every boot since a key stored before encryption existed stays readable until resaved, and the
// settings table exports whole; only overwrites the row if it's unchanged since read, so a concurrent save wins
export async function encryptStoredLlmApiKey(): Promise<LlmKeyAtRest> {
  const settings = getDataSource().getRepository(Setting);
  const row = await settings.findOneBy({ key: LLM_API_KEY });
  const stored = row?.value;
  if (!stored) {
    return 'none';
  }
  if (isEncryptedLlmApiKey(stored)) {
    return 'already';
  }
  const encrypted = await encryptLlmApiKey(stored);
  const result = await settings.update({ key: LLM_API_KEY, value: stored }, { value: encrypted });
  return (result.affected ?? 0) > 0 ? 'encrypted' : 'changed';
}

// on the master backend only (every process shares the same table); a failure never blocks the start
@Injectable()
export class LlmKeyAtRestService implements OnApplicationBootstrap {
  private readonly logger = new Logger(LlmKeyAtRestService.name);

  async onApplicationBootstrap(): Promise<void> {
    await this.run();
  }

  async run(): Promise<LlmKeyAtRest | null> {
    if (PM.isRunning() && !PM.isMasterBackend()) {
      return null;
    }
    try {
      const outcome = await encryptStoredLlmApiKey();
      if (outcome === 'encrypted') {
        this.logger.log('LLM_API_KEY was stored readable in the settings table; it is stored encrypted now');
      }
      return outcome;
    } catch (err) {
      const kind = err instanceof Error ? err.name : typeof err;
      this.logger.warn(`Could not encrypt LLM_API_KEY in the settings table (${kind}); saving Settings > XBot AI Chat encrypts it`);
      return null;
    }
  }
}
