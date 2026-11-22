import { HttpStatus, InternalServerErrorException, Logger } from '@nestjs/common';
import { XormonException } from '@xormon/exception/xormon.exception';
import { LLM_DEFAULT_URL } from '@dto/llm.dto';
import { SettingsItem, isLlmWorkspaceIdAllowed, llmProviderKey } from '@dto/settings.dto';
import { Crypto } from './Crypto';
import { Settings } from './Settings';

export interface LlmSettings {
  enabled: boolean;
  provider: string;
  model: string;
  endpoint: string;
  apiKey: string;
  projectId?: string;
  workspaceId?: string;
}

// a key saved before this prefix existed has none and is used as plain text until re-saved
export const ENCRYPTED_API_KEY_PREFIX = 'enc:v1:';

const API_KEY = 'LLM_API_KEY';
const WORKSPACE_ID = 'LLM_WORKSPACE_ID';

const LLM_KEYS: (keyof SettingsItem)[] = [
  'LLM_ENABLED',
  'LLM_PROVIDER',
  'LLM_MODEL',
  'LLM_ENDPOINT',
  'LLM_API_KEY',
  'LLM_PROJECT_ID',
  'LLM_WORKSPACE_ID',
];

const logger = new Logger('LlmSettings');

export function isEncryptedLlmApiKey(stored: string | null | undefined): boolean {
  return typeof stored === 'string' && stored.startsWith(ENCRYPTED_API_KEY_PREFIX);
}

// throws rather than ever saving the key unencrypted
export async function encryptLlmApiKey(apiKey: string): Promise<string> {
  const encrypted = await Crypto.encrypt(apiKey);
  if (!encrypted) {
    throw new InternalServerErrorException('The LLM API key could not be encrypted, so the settings were not saved.');
  }
  return ENCRYPTED_API_KEY_PREFIX + encrypted;
}

// '' when no key is stored or it can't be decrypted; the log says why but never the key itself
export async function decryptLlmApiKey(stored: string | null | undefined): Promise<string> {
  if (!stored) {
    return '';
  }
  if (!isEncryptedLlmApiKey(stored)) {
    return stored;
  }
  const apiKey = await Crypto.decrypt(stored.substring(ENCRYPTED_API_KEY_PREFIX.length));
  if (!apiKey) {
    logger.warn('LLM_API_KEY is stored encrypted but could not be decrypted (was APP_SECRET changed?), so no API key is sent. '
      + 'Enter the key again in Settings > XBot AI Chat.');
    return '';
  }
  return apiKey;
}

// the page never sees the stored key, so it sends null to mean "leave it as is"
export async function prepareLlmApiKeyForSave(items: SettingsItem): Promise<SettingsItem> {
  if (!(API_KEY in items)) {
    return items;
  }
  const prepared: SettingsItem = { ...items };
  const sent = items[API_KEY];

  if (sent === null || sent === undefined) {
    const stored = (await Settings.get({ keys: [API_KEY] }))[API_KEY];
    if (stored && !isEncryptedLlmApiKey(stored)) {
      prepared[API_KEY] = await encryptLlmApiKey(stored);
    } else {
      // Nothing stored, or already encrypted: the row stays as it is.
      delete prepared[API_KEY];
    }
    return prepared;
  }

  const typed = String(sent);
  if (typed !== '' && !isEncryptedLlmApiKey(typed)) {
    prepared[API_KEY] = await encryptLlmApiKey(typed);
  }
  return prepared;
}

// the value goes into a request header, so anything but a Workspace ID or nothing is refused
export function prepareLlmWorkspaceIdForSave(items: SettingsItem): SettingsItem {
  const sent = items[WORKSPACE_ID];
  if (sent === null || sent === undefined) {
    return items;
  }
  const typed = String(sent).trim();
  if (!isLlmWorkspaceIdAllowed(typed)) {
    // XormonException, because other errors are logged with the request body and that holds the API key
    throw new XormonException('Workspace ID must be empty or an Anthropic Workspace ID starting with wrkspc_.', HttpStatus.BAD_REQUEST);
  }
  return { ...items, [WORKSPACE_ID]: typed };
}

// nothing cached here, so a settings change applies on the next call, no restart needed
export async function readLlmSettings(): Promise<LlmSettings> {
  const stored = await Settings.get({ keys: LLM_KEYS });
  const provider = providerKey(stored.LLM_PROVIDER);
  const settings: LlmSettings = {
    enabled: isOn(stored.LLM_ENABLED),
    provider: provider,
    model: stored.LLM_MODEL ?? '',
    endpoint: endpointFor(provider, stored.LLM_ENDPOINT),
    apiKey: await decryptLlmApiKey(stored.LLM_API_KEY),
  };
  if (stored.LLM_PROJECT_ID) {
    settings.projectId = stored.LLM_PROJECT_ID;
  }
  const workspaceId = anthropicWorkspaceIdOf(provider, stored.LLM_WORKSPACE_ID);
  if (workspaceId) {
    settings.workspaceId = workspaceId;
  }
  return settings;
}

// other providers ignore the field; a value that is not a Workspace ID is never sent
function anthropicWorkspaceIdOf(provider: string, stored: string | null | undefined): string {
  const workspaceId = (stored ?? '').trim();
  if (provider !== 'anthropic' || workspaceId === '') {
    return '';
  }
  if (!isLlmWorkspaceIdAllowed(workspaceId)) {
    logger.warn('LLM_WORKSPACE_ID is not an Anthropic Workspace ID (wrkspc_...), so it is not sent. '
      + 'Correct it in Settings > XBot AI Chat.');
    return '';
  }
  return workspaceId;
}

function isOn(value: string | null | undefined): boolean {
  return value != null && (String(value) === 'true' || String(value) === '1');
}

function providerKey(stored: string | null | undefined): string {
  if (!stored) {
    return '';
  }
  const key = llmProviderKey(stored);
  if (!key) {
    return stored;
  }
  if (key !== stored) {
    logger.warn(`LLM_PROVIDER holds the label '${stored}' instead of the key '${key}'; '${key}' is used. `
      + 'Saving Settings > XBot AI Chat once stores the key.');
  }
  return key;
}

function endpointFor(provider: string, stored: string | null | undefined): string {
  if (stored && stored.trim() !== '') {
    return stored;
  }
  return LLM_DEFAULT_URL[provider as keyof typeof LLM_DEFAULT_URL] ?? '';
}
