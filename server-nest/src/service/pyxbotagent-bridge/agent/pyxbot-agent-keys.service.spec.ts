// DB access itself is covered in temporary-api-keys.spec.ts; here ApiKey and PM are mocked at the module boundary.
jest.mock('../../public/ApiKey', () => ({
  ApiKey: {
    findTemporary: jest.fn(),
    extendTemporary: jest.fn(),
    generateApiKey: jest.fn(),
    deleteTemporary: jest.fn(),
    deleteExpiredTemporary: jest.fn(),
    countTemporary: jest.fn(),
  },
}));
jest.mock('../../configuration/PM', () => ({
  PM: { isRunning: jest.fn(), isMasterBackend: jest.fn() },
}));

import { Logger } from '@nestjs/common';
import { PM } from '../../configuration/PM';
import { ApiKey } from '../../public/ApiKey';
import {
  KeyLimitReached,
  PyxbotAgentKeysService,
  THREAD_KEY_LABEL_PREFIX,
  THREAD_KEY_RENEW_BELOW_MS,
  THREAD_KEY_TTL_SECONDS,
  threadKeyLabel,
} from './pyxbot-agent-keys.service';

const findTemporary = ApiKey.findTemporary as jest.Mock;
const extendTemporary = ApiKey.extendTemporary as jest.Mock;
const generateApiKey = ApiKey.generateApiKey as jest.Mock;
const deleteTemporary = ApiKey.deleteTemporary as jest.Mock;
const deleteExpiredTemporary = ApiKey.deleteExpiredTemporary as jest.Mock;
const countTemporary = ApiKey.countTemporary as jest.Mock;
const isRunning = PM.isRunning as jest.Mock;
const isMasterBackend = PM.isMasterBackend as jest.Mock;

const USER_ID = 7;
const THREAD = '3f2b8c1e-7a9d-4e21-8b6f-2d4c9e0a1b33';
const KEY = '0123456789abcdef0123456789abcdef';
const NOW = Date.parse('2026-09-24T20:00:00.000Z');
const NOW_SECONDS = NOW / 1000;

describe('PyxbotAgentKeysService', () => {
  let keys: PyxbotAgentKeysService;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    keys = new PyxbotAgentKeysService();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('labels a key with the thread it belongs to', () => {
    expect(threadKeyLabel(THREAD)).toBe(`xbot chat · ${THREAD}`);
  });

  it('issues a new temporary key for an hour when the thread has none', async () => {
    findTemporary.mockResolvedValue(null);
    generateApiKey.mockResolvedValue({ api_key: KEY });

    await expect(keys.keyForThread(USER_ID, THREAD, NOW)).resolves.toBe(KEY);

    expect(findTemporary).toHaveBeenCalledWith(USER_ID, threadKeyLabel(THREAD));
    expect(generateApiKey).toHaveBeenCalledWith(USER_ID, NOW_SECONDS + THREAD_KEY_TTL_SECONDS, threadKeyLabel(THREAD), true);
    expect(extendTemporary).not.toHaveBeenCalled();
  });

  it('reuses the thread key untouched while it has half an hour or more left', async () => {
    findTemporary.mockResolvedValue({ api_key: KEY, expiration: new Date(NOW + THREAD_KEY_RENEW_BELOW_MS).toISOString() });

    await expect(keys.keyForThread(USER_ID, THREAD, NOW)).resolves.toBe(KEY);

    expect(extendTemporary).not.toHaveBeenCalled();
    expect(generateApiKey).not.toHaveBeenCalled();
  });

  it('pushes the expiry an hour ahead once less than half an hour is left', async () => {
    // simulates Postgres returning expiration as a Date, not the string the entity types it as
    findTemporary.mockResolvedValue({ api_key: KEY, expiration: new Date(NOW + THREAD_KEY_RENEW_BELOW_MS - 1) });

    await expect(keys.keyForThread(USER_ID, THREAD, NOW)).resolves.toBe(KEY);

    expect(extendTemporary).toHaveBeenCalledTimes(1);
    expect(extendTemporary).toHaveBeenCalledWith(USER_ID, KEY, NOW_SECONDS + THREAD_KEY_TTL_SECONDS);
    expect(generateApiKey).not.toHaveBeenCalled();
  });

  it('renews a key whose expiry cannot be read rather than trusting it', async () => {
    findTemporary.mockResolvedValue({ api_key: KEY, expiration: 'not a date' });

    await expect(keys.keyForThread(USER_ID, THREAD, NOW)).resolves.toBe(KEY);

    expect(extendTemporary).toHaveBeenCalledWith(USER_ID, KEY, NOW_SECONDS + THREAD_KEY_TTL_SECONDS);
  });

  it('labels every chat key with one prefix, which is what the limit counts', () => {
    expect(THREAD_KEY_LABEL_PREFIX).toBe('xbot chat · ');
    expect(threadKeyLabel(THREAD).startsWith(THREAD_KEY_LABEL_PREFIX)).toBe(true);
  });

  it('issues a new key under a limit only while the person holds fewer live chat keys than the limit', async () => {
    findTemporary.mockResolvedValue(null);
    countTemporary.mockResolvedValue(19);
    generateApiKey.mockResolvedValue({ api_key: KEY });

    await expect(keys.keyForThread(USER_ID, THREAD, NOW, { createLimit: 20 })).resolves.toBe(KEY);

    expect(countTemporary).toHaveBeenCalledWith(USER_ID, THREAD_KEY_LABEL_PREFIX);
    expect(generateApiKey).toHaveBeenCalledTimes(1);
  });

  it('issues no key once the person holds as many live chat keys as the limit allows', async () => {
    findTemporary.mockResolvedValue(null);
    countTemporary.mockResolvedValue(20);

    const refused = keys.keyForThread(USER_ID, THREAD, NOW, { createLimit: 20 });

    await expect(refused).rejects.toBeInstanceOf(KeyLimitReached);
    await expect(refused).rejects.toMatchObject({ limit: 20, held: 20 });
    expect(generateApiKey).not.toHaveBeenCalled();
  });

  it('reuses the thread key whatever the count, so a key press in an open window never runs into the limit', async () => {
    findTemporary.mockResolvedValue({ api_key: KEY, expiration: new Date(NOW + THREAD_KEY_RENEW_BELOW_MS) });
    countTemporary.mockResolvedValue(500);

    await expect(keys.keyForThread(USER_ID, THREAD, NOW, { createLimit: 20 })).resolves.toBe(KEY);

    expect(countTemporary).not.toHaveBeenCalled();
    expect(generateApiKey).not.toHaveBeenCalled();
  });

  it('counts nothing when no limit is asked for: a chat message is never refused a key', async () => {
    findTemporary.mockResolvedValue(null);
    generateApiKey.mockResolvedValue({ api_key: KEY });

    await expect(keys.keyForThread(USER_ID, THREAD, NOW)).resolves.toBe(KEY);

    expect(countTemporary).not.toHaveBeenCalled();
  });

  it('gives two racing first requests of one thread at most two keys under one label, and closing drops both', async () => {
    // neither request sees the other's key yet: the table has no lock, the window sends one request at a time
    findTemporary.mockResolvedValue(null);
    countTemporary.mockResolvedValue(0);
    generateApiKey.mockResolvedValueOnce({ api_key: KEY }).mockResolvedValueOnce({ api_key: 'f'.repeat(32) });
    deleteTemporary.mockResolvedValue(2);

    const issued = await Promise.all([
      keys.keyForThread(USER_ID, THREAD, NOW, { createLimit: 20 }),
      keys.keyForThread(USER_ID, THREAD, NOW, { createLimit: 20 }),
    ]);

    expect(new Set(issued).size).toBe(2);
    expect(generateApiKey).toHaveBeenCalledTimes(2);
    for (const call of generateApiKey.mock.calls) {
      expect(call[2]).toBe(threadKeyLabel(THREAD));
    }
    await expect(keys.closeThread(USER_ID, THREAD)).resolves.toBe(2);
    expect(deleteTemporary).toHaveBeenCalledWith(USER_ID, threadKeyLabel(THREAD));
  });

  it('drops the thread key when the window closes', async () => {
    deleteTemporary.mockResolvedValue(1);

    await expect(keys.closeThread(USER_ID, THREAD)).resolves.toBe(1);

    expect(deleteTemporary).toHaveBeenCalledWith(USER_ID, threadKeyLabel(THREAD));
  });

  it('sweeps expired temporary keys on the one backend that runs scheduled jobs', async () => {
    isRunning.mockReturnValue(true);
    isMasterBackend.mockReturnValue(true);
    deleteExpiredTemporary.mockResolvedValue(3);

    await expect(keys.removeExpiredKeys()).resolves.toBe(3);

    expect(deleteExpiredTemporary).toHaveBeenCalledTimes(1);
  });

  it('sweeps without a process manager too (a plain `nest start`)', async () => {
    isRunning.mockReturnValue(false);
    deleteExpiredTemporary.mockResolvedValue(0);

    await expect(keys.removeExpiredKeys()).resolves.toBe(0);

    expect(deleteExpiredTemporary).toHaveBeenCalledTimes(1);
  });

  it('leaves the sweep to the first backend when several run', async () => {
    isRunning.mockReturnValue(true);
    isMasterBackend.mockReturnValue(false);

    await expect(keys.removeExpiredKeys()).resolves.toBe(0);

    expect(deleteExpiredTemporary).not.toHaveBeenCalled();
  });

  it('keeps going when a sweep fails; the next one will try again', async () => {
    isRunning.mockReturnValue(false);
    deleteExpiredTemporary.mockRejectedValue(new Error('connection lost'));

    await expect(keys.removeExpiredKeys()).resolves.toBe(0);

    expect(Logger.prototype.warn).toHaveBeenCalledTimes(1);
  });
});
