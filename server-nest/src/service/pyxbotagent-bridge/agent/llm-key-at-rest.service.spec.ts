jest.mock('../../../config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('../../configuration/Settings', () => ({ Settings: { get: jest.fn() } }));
jest.mock('../../configuration/App', () => ({ App: { getSecret: jest.fn(() => 'unit-test-secret') } }));
jest.mock('../../configuration/PM', () => ({ PM: { isRunning: jest.fn(), isMasterBackend: jest.fn() } }));

import { Logger } from '@nestjs/common';
import { getDataSource } from '../../../config/dataSource';
import { decryptLlmApiKey, isEncryptedLlmApiKey } from '../../configuration/llmSettings';
import { PM } from '../../configuration/PM';
import { LlmKeyAtRestService, encryptStoredLlmApiKey } from './llm-key-at-rest.service';
import { Crypto } from '../../configuration/Crypto';

const PLAIN_KEY = 'sk-readable-model-key-0123456789';

let table: Record<string, string | null>;
let writes: number;
// simulates another request landing between the read and the write
let beforeUpdate: () => void;
let logged: string[];

const repository = { findOneBy: jest.fn(), update: jest.fn() };

beforeEach(() => {
  table = {};
  writes = 0;
  beforeUpdate = () => undefined;
  repository.findOneBy.mockReset().mockImplementation(async ({ key }: { key: string }) =>
    (key in table ? { key, value: table[key] } : null));
  // The repository's conditional update: the row changes only while it still holds the value in `where`.
  repository.update.mockReset().mockImplementation(async (where: { key: string; value: string }, set: { value: string }) => {
    beforeUpdate();
    if (table[where.key] !== where.value) {
      return { affected: 0 };
    }
    table[where.key] = set.value;
    writes += 1;
    return { affected: 1 };
  });
  (getDataSource as jest.Mock).mockReturnValue({ getRepository: () => repository });
  (PM.isRunning as jest.Mock).mockReturnValue(false);
  (PM.isMasterBackend as jest.Mock).mockReturnValue(false);
  logged = [];
  const record = (...args: unknown[]) => {
    logged.push(args.map(String).join(' '));
  };
  jest.spyOn(Logger.prototype, 'log').mockImplementation(record);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(record);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(record);
});

afterEach(() => {
  expect(logged.join('\n')).not.toContain(PLAIN_KEY);
  jest.restoreAllMocks();
});

describe('encryptStoredLlmApiKey', () => {
  it('encrypts a key stored readable, so the table no longer holds it and the chat still reads the same key', async () => {
    table.LLM_API_KEY = PLAIN_KEY;

    await expect(encryptStoredLlmApiKey()).resolves.toBe('encrypted');

    expect(isEncryptedLlmApiKey(table.LLM_API_KEY)).toBe(true);
    expect(table.LLM_API_KEY).not.toContain(PLAIN_KEY);
    await expect(decryptLlmApiKey(table.LLM_API_KEY)).resolves.toBe(PLAIN_KEY);
  });

  it('changes nothing the second time, or when the key is already encrypted', async () => {
    table.LLM_API_KEY = PLAIN_KEY;
    await encryptStoredLlmApiKey();
    const once = table.LLM_API_KEY;

    await expect(encryptStoredLlmApiKey()).resolves.toBe('already');

    expect(table.LLM_API_KEY).toBe(once);
    expect(writes).toBe(1);
  });

  it.each([
    ['no row', undefined],
    ['an empty key', ''],
    ['a null key', null],
  ])('writes nothing when there is %s', async (_what, value) => {
    if (value !== undefined) {
      table.LLM_API_KEY = value;
    }

    await expect(encryptStoredLlmApiKey()).resolves.toBe('none');

    expect(repository.update).not.toHaveBeenCalled();
  });

  it('never overwrites a key someone saved between the read and the write', async () => {
    table.LLM_API_KEY = PLAIN_KEY;
    const savedMeanwhile = 'enc:v1:saved-by-the-settings-page';
    beforeUpdate = () => {
      table.LLM_API_KEY = savedMeanwhile;
    };

    await expect(encryptStoredLlmApiKey()).resolves.toBe('changed');

    expect(table.LLM_API_KEY).toBe(savedMeanwhile);
    expect(writes).toBe(0);
  });

  it('touches no other setting', async () => {
    table.LLM_API_KEY = PLAIN_KEY;
    table.SMTP_PASS = 'smtp-password';

    await encryptStoredLlmApiKey();

    expect(table.SMTP_PASS).toBe('smtp-password');
    expect(repository.update).toHaveBeenCalledTimes(1);
    expect(repository.update.mock.calls[0][0]).toEqual({ key: 'LLM_API_KEY', value: PLAIN_KEY });
  });
});

describe('LlmKeyAtRestService', () => {
  it('runs at start on the first backend process', async () => {
    (PM.isRunning as jest.Mock).mockReturnValue(true);
    (PM.isMasterBackend as jest.Mock).mockReturnValue(true);
    table.LLM_API_KEY = PLAIN_KEY;

    await new LlmKeyAtRestService().onApplicationBootstrap();

    expect(isEncryptedLlmApiKey(table.LLM_API_KEY)).toBe(true);
    expect(logged.join('\n')).toContain('stored encrypted now');
  });

  it('runs without a process manager too, where the one process is the backend', async () => {
    table.LLM_API_KEY = PLAIN_KEY;

    await expect(new LlmKeyAtRestService().run()).resolves.toBe('encrypted');
  });

  it('leaves the table to the first backend process when there are several', async () => {
    (PM.isRunning as jest.Mock).mockReturnValue(true);
    (PM.isMasterBackend as jest.Mock).mockReturnValue(false);
    table.LLM_API_KEY = PLAIN_KEY;

    await expect(new LlmKeyAtRestService().run()).resolves.toBeNull();

    expect(table.LLM_API_KEY).toBe(PLAIN_KEY);
    expect(repository.findOneBy).not.toHaveBeenCalled();
  });

  it('never stops the start, and logs only the kind of failure, even when the error quotes the row', async () => {
    table.LLM_API_KEY = PLAIN_KEY;
    repository.update.mockImplementationOnce(async () => {
      throw new TypeError(`update "settings" set value where value = '${PLAIN_KEY}' failed`);
    });

    await expect(new LlmKeyAtRestService().run()).resolves.toBeNull();

    expect(table.LLM_API_KEY).toBe(PLAIN_KEY);
    expect(logged.join('\n')).toContain('TypeError');
  });
});

describe('the model API key in error logs', () => {
  it('is hidden from a logged request body, the workspace ID stays', () => {
    const body = Crypto.hidePasswords({ LLM_API_KEY: PLAIN_KEY, LLM_WORKSPACE_ID: 'wrkspc_abc', LLM_MODEL: 'claude' });
    expect(JSON.stringify(body)).not.toContain(PLAIN_KEY);
    expect(body).toMatchObject({ LLM_API_KEY: null, LLM_WORKSPACE_ID: 'wrkspc_abc', LLM_MODEL: 'claude' });
  });
});
