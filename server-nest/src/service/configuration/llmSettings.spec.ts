// Settings/App mocked here so the test doesn't need a real database
jest.mock('./Settings', () => ({
  Settings: { get: jest.fn() },
}));
jest.mock('./App', () => ({
  App: { getSecret: jest.fn(() => 'unit-test-secret') },
}));

import { Logger } from '@nestjs/common';
import { XormonException } from '@xormon/exception/xormon.exception';
import { SettingsItem } from '@dto/settings.dto';
import { Settings } from './Settings';
import {
  ENCRYPTED_API_KEY_PREFIX,
  decryptLlmApiKey,
  isEncryptedLlmApiKey,
  prepareLlmApiKeyForSave,
  prepareLlmWorkspaceIdForSave,
  readLlmSettings,
} from './llmSettings';

const settingsGet = Settings.get as jest.Mock;

let table: Record<string, string | null> = {};
let warn: jest.SpyInstance;

beforeEach(() => {
  table = {};
  settingsGet.mockReset().mockImplementation(async ({ keys }: { keys: string[] }) => {
    const found: Record<string, string | null> = {};
    for (const key of keys) {
      if (key in table) {
        found[key] = table[key];
      }
    }
    return found;
  });
  warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  warn.mockRestore();
});

describe('readLlmSettings', () => {
  it('gives the API key decrypted when it was saved encrypted', async () => {
    const saved = await prepareLlmApiKeyForSave({ LLM_API_KEY: 'sk-test-encrypted' });
    Object.assign(table, {
      LLM_ENABLED: 'true',
      LLM_PROVIDER: 'openai',
      LLM_MODEL: 'gpt-4.1',
      LLM_ENDPOINT: 'https://api.openai.com/v1/chat/completions',
      LLM_API_KEY: saved.LLM_API_KEY,
      LLM_PROJECT_ID: 'proj_123',
    });

    await expect(readLlmSettings()).resolves.toEqual({
      enabled: true,
      provider: 'openai',
      model: 'gpt-4.1',
      endpoint: 'https://api.openai.com/v1/chat/completions',
      apiKey: 'sk-test-encrypted',
      projectId: 'proj_123',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('still reads a key stored before encryption, as it is', async () => {
    Object.assign(table, {
      LLM_ENABLED: '1',
      LLM_PROVIDER: 'ollama',
      LLM_MODEL: 'qwen3:4b',
      LLM_ENDPOINT: 'http://10.0.0.1:11434/api/chat',
      LLM_API_KEY: 'plain-old-key',
      LLM_PROJECT_ID: '',
    });

    await expect(readLlmSettings()).resolves.toEqual({
      enabled: true,
      provider: 'ollama',
      model: 'qwen3:4b',
      endpoint: 'http://10.0.0.1:11434/api/chat',
      apiKey: 'plain-old-key',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('turns a stored label into its key and warns without showing the key', async () => {
    Object.assign(table, {
      LLM_ENABLED: 'true',
      LLM_PROVIDER: 'OpenAI',
      LLM_MODEL: 'gpt-4.1',
      LLM_ENDPOINT: 'https://api.openai.com/v1/chat/completions',
      LLM_API_KEY: 'sk-never-in-the-log',
    });

    const settings = await readLlmSettings();

    expect(settings.provider).toBe('openai');
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0][0]);
    expect(message).toContain("'OpenAI'");
    expect(message).toContain("'openai'");
    expect(message).not.toContain('sk-never-in-the-log');
  });

  it('uses the provider default when no endpoint is stored, and none for Ollama', async () => {
    Object.assign(table, { LLM_ENABLED: 'false', LLM_PROVIDER: 'deepseek', LLM_ENDPOINT: '' });
    const deepseek = await readLlmSettings();
    expect(deepseek.enabled).toBe(false);
    expect(deepseek.endpoint).toBe('https://api.deepseek.com/chat/completions');

    table.LLM_PROVIDER = 'ollama';
    await expect(readLlmSettings()).resolves.toMatchObject({ provider: 'ollama', endpoint: '', model: '', apiKey: '' });
  });

  it('passes the anthropic key on unchanged, with the Messages API address when no endpoint is stored', async () => {
    const saved = await prepareLlmApiKeyForSave({ LLM_API_KEY: 'placeholder-claude-key' });
    Object.assign(table, {
      LLM_ENABLED: 'true',
      LLM_PROVIDER: 'anthropic',
      LLM_MODEL: 'claude-sonnet-5',
      LLM_ENDPOINT: '',
      LLM_API_KEY: saved.LLM_API_KEY,
    });

    await expect(readLlmSettings()).resolves.toEqual({
      enabled: true,
      provider: 'anthropic',
      model: 'claude-sonnet-5',
      endpoint: 'https://api.anthropic.com/v1/messages',
      apiKey: 'placeholder-claude-key',
    });

    table.LLM_PROVIDER = 'Anthropic (Claude)';
    await expect(readLlmSettings()).resolves.toMatchObject({ provider: 'anthropic' });
    expect(String(warn.mock.calls[0][0])).not.toContain('placeholder-claude-key');
  });
});

describe('saving the API key', () => {
  it('stores a typed key encrypted and passes the other settings on as they came', async () => {
    const saved = await prepareLlmApiKeyForSave({ LLM_MODEL: 'gpt-4.1', LLM_API_KEY: 'sk-typed-in-the-form' });

    expect(saved.LLM_MODEL).toBe('gpt-4.1');
    expect(saved.LLM_API_KEY.startsWith(ENCRYPTED_API_KEY_PREFIX)).toBe(true);
    expect(saved.LLM_API_KEY).not.toContain('sk-typed-in-the-form');
    await expect(decryptLlmApiKey(saved.LLM_API_KEY)).resolves.toBe('sk-typed-in-the-form');
  });

  it('keeps the stored key when the page sends null, encrypting one stored before encryption', async () => {
    table.LLM_API_KEY = 'plain-old-key';
    const upgraded = await prepareLlmApiKeyForSave({ LLM_ENABLED: 'true', LLM_API_KEY: null });
    expect(isEncryptedLlmApiKey(upgraded.LLM_API_KEY)).toBe(true);
    await expect(decryptLlmApiKey(upgraded.LLM_API_KEY)).resolves.toBe('plain-old-key');

    // Once encrypted, a save that leaves the field alone does not write the key at all.
    table.LLM_API_KEY = upgraded.LLM_API_KEY;
    await expect(prepareLlmApiKeyForSave({ LLM_ENABLED: 'true', LLM_API_KEY: null })).resolves.toEqual({ LLM_ENABLED: 'true' });
  });

  it('does not touch a save that does not carry the key', async () => {
    const items = { SMTP_HOST: 'mail.example.com' };
    await expect(prepareLlmApiKeyForSave(items)).resolves.toBe(items);
    expect(settingsGet).not.toHaveBeenCalled();
  });
});

describe('the Anthropic Workspace ID', () => {
  const WORKSPACE = 'wrkspc_011CZkZaBF1tNoB5wlCeusgy';

  // what the settings PUT does before it stores the rows
  async function save(items: SettingsItem) {
    Object.assign(table, await prepareLlmApiKeyForSave(prepareLlmWorkspaceIdForSave(items)));
  }

  it('is saved next to the key and read back for Claude, trimmed', async () => {
    await save({
      LLM_ENABLED: 'true', LLM_PROVIDER: 'anthropic', LLM_MODEL: 'claude-opus-5', LLM_ENDPOINT: '',
      LLM_API_KEY: 'placeholder-claude-key', LLM_WORKSPACE_ID: `  ${WORKSPACE} `,
    });

    expect(table.LLM_WORKSPACE_ID).toBe(WORKSPACE);
    await expect(readLlmSettings()).resolves.toEqual({
      enabled: true,
      provider: 'anthropic',
      model: 'claude-opus-5',
      endpoint: 'https://api.anthropic.com/v1/messages',
      apiKey: 'placeholder-claude-key',
      workspaceId: WORKSPACE,
    });
  });

  it('is gone once the field is emptied, and a save without the field keeps it', async () => {
    await save({ LLM_PROVIDER: 'anthropic', LLM_WORKSPACE_ID: WORKSPACE });
    await save({ LLM_MODEL: 'claude-sonnet-5' });
    await expect(readLlmSettings()).resolves.toMatchObject({ workspaceId: WORKSPACE });

    await save({ LLM_PROVIDER: 'anthropic', LLM_WORKSPACE_ID: '' });
    expect(table.LLM_WORKSPACE_ID).toBe('');
    expect(await readLlmSettings()).not.toHaveProperty('workspaceId');
  });

  it('is ignored for the other providers', async () => {
    await save({ LLM_PROVIDER: 'anthropic', LLM_WORKSPACE_ID: WORKSPACE });
    for (const provider of ['openai', 'ollama', 'deepseek', 'watsonx']) {
      table.LLM_PROVIDER = provider;
      expect(await readLlmSettings()).not.toHaveProperty('workspaceId');
    }
  });

  it('refuses a value that is not a Workspace ID, before anything is stored (counter-examples)', async () => {
    for (const wrong of ['org_123', 'wrkspc_', 'WRKSPC_011C', 'wrkspc_011C Zk', 'wrkspc_011C\r\nx-api-key: stolen', `wrkspc_${'a'.repeat(65)}`]) {
      await expect(save({ LLM_PROVIDER: 'anthropic', LLM_WORKSPACE_ID: wrong })).rejects.toThrow(XormonException);
    }
    expect(table).toEqual({});
  });

  it('passes a save that does not carry the field on untouched', () => {
    const items = { LLM_MODEL: 'gpt-4.1' };
    expect(prepareLlmWorkspaceIdForSave(items)).toBe(items);
    const kept = { LLM_WORKSPACE_ID: null };
    expect(prepareLlmWorkspaceIdForSave(kept)).toBe(kept);
  });

  it('never sends a stored value that is not a Workspace ID, and says so', async () => {
    Object.assign(table, { LLM_PROVIDER: 'anthropic', LLM_WORKSPACE_ID: 'not-a-workspace' });
    expect(await readLlmSettings()).not.toHaveProperty('workspaceId');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('LLM_WORKSPACE_ID'));
  });
});

describe('the key the older chat sends', () => {
  it('is the decrypted key, an older plain key as it is, and none when it cannot be decrypted', async () => {
    const saved = await prepareLlmApiKeyForSave({ LLM_API_KEY: 'sk-for-the-old-chat' });
    await expect(decryptLlmApiKey(saved.LLM_API_KEY)).resolves.toBe('sk-for-the-old-chat');
    await expect(decryptLlmApiKey('plain-old-key')).resolves.toBe('plain-old-key');
    await expect(decryptLlmApiKey(null)).resolves.toBe('');
    expect(warn).not.toHaveBeenCalled();

    // Encrypted under a different APP_SECRET, e.g. a settings table brought over from another installation.
    const foreign = ENCRYPTED_API_KEY_PREFIX + 'U2FsdGVkX18+m6gzHoWyP9g/95pdJjU5MOMr2iw3z1zJF/ICa4Pk0ifsAqIDx03I';
    await expect(decryptLlmApiKey(foreign)).resolves.toBe('');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).not.toContain('U2FsdGVkX1');
  });
});
