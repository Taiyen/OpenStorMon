// Asks the chosen LLM provider which models its key may use, for the Model menu in Settings > XBot AI Chat.
// The key goes only to the provider; it is never in an answer, a message or the log.

export const LLM_MODELS_TIMEOUT_MS = 10_000;

export interface LlmModelListRequest {
  provider: string;
  endpoint: string;
  apiKey: string;
  projectId?: string;
}

export interface LlmModelEntry {
  id: string;
  /** The agent has a measured profile for it. */
  measured: boolean;
  /** The agent recommends it for this provider. */
  recommended: boolean;
}

export type LlmModelListError = 'unauthorized' | 'unreachable' | 'unsupported' | 'failed';

export interface LlmModelList {
  models: LlmModelEntry[];
  error?: { code: LlmModelListError; message: string };
}

/** What the agent knows about one provider (GET /v1/models, providers[]). */
export interface KnownModels {
  recommended: string | null;
  models: string[];
}

export const ANTHROPIC_VERSION = '2023-06-01';

// OpenAI lists every model of the key, also the ones that cannot chat
const NOT_CHAT = /embedding|tts|whisper|dall-e|davinci|babbage|moderation|image|audio|realtime|transcribe|search/i;

const MESSAGES: Record<LlmModelListError, string> = {
  unauthorized: 'The provider refused the key.',
  unreachable: 'The provider could not be reached.',
  unsupported: 'This provider does not list its models; type the name.',
  failed: 'The provider did not send a list of models.',
};

interface ListCall {
  url: string;
  headers: Record<string, string>;
  read: (body: unknown) => string[];
}

/** The URL and headers of the provider's model list; null when the provider has none to offer. */
export function listCallOf(request: LlmModelListRequest): ListCall | null {
  const endpoint = request.endpoint.trim().replace(/\/+$/, '');
  const bearer: Record<string, string> = request.apiKey ? { Authorization: `Bearer ${request.apiKey}` } : {};
  switch (request.provider) {
    case 'openai':
    case 'deepseek': {
      const headers = { ...bearer };
      if (request.provider === 'openai' && request.projectId) {
        headers['OpenAI-Project'] = request.projectId;
      }
      return { url: `${endpoint.replace(/\/chat\/completions$/, '')}/models`, headers, read: idsOf('data', 'id') };
    }
    case 'anthropic':
      return {
        url: `${endpoint.replace(/\/v1\/messages$/, '')}/v1/models?limit=1000`,
        headers: { 'x-api-key': request.apiKey, 'anthropic-version': ANTHROPIC_VERSION },
        read: idsOf('data', 'id'),
      };
    case 'ollama':
      return { url: `${ollamaServerOf(endpoint)}/api/tags`, headers: bearer, read: idsOf('models', 'name') };
    default:
      return null;
  }
}

/** The server root of an Ollama address, whether it was given as the server, its OpenAI interface or its own API. */
export function ollamaServerOf(endpoint: string): string {
  return endpoint.replace(/\/+$/, '').replace(/\/(v1|api)(\/.*)?$/, '');
}

function idsOf(list: string, field: string): (body: unknown) => string[] {
  return (body) => {
    const entries = isObject(body) ? body[list] : undefined;
    if (!Array.isArray(entries)) {
      return [];
    }
    return entries
      .map((entry) => (isObject(entry) && typeof entry[field] === 'string' ? entry[field].trim() : ''))
      .filter((id) => id !== '');
  };
}

/** True when `model` is a measured model or a dated snapshot of it (gpt-4.1-2025-04-14); on Ollama the part before the tag. */
export function isMeasured(provider: string, model: string, known: string[]): boolean {
  if (provider === 'ollama') {
    return known.includes(model.split(':')[0]);
  }
  return known.some((stem) => {
    if (model === stem) {
      return true;
    }
    if (!model.startsWith(`${stem}-`)) {
      return false;
    }
    const digits = model.slice(stem.length + 1).replace(/-/g, '');
    return /^20\d{6}$/.test(digits);
  });
}

/** Recommended first, then the measured ones, then the rest A–Z; non-chat models of OpenAI are left out. */
export function modelEntriesOf(provider: string, ids: string[], known: KnownModels | undefined): LlmModelEntry[] {
  const unique = [...new Set(ids)].filter((id) => provider !== 'openai' || !NOT_CHAT.test(id));
  const entries = unique.map((id) => ({
    id,
    measured: isMeasured(provider, id, known?.models ?? []),
    recommended: known?.recommended != null && id === known.recommended,
  }));
  const rank = (entry: LlmModelEntry) => (entry.recommended ? 0 : entry.measured ? 1 : 2);
  return entries.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
}

export async function listProviderModels(
  request: LlmModelListRequest,
  known: KnownModels | undefined,
  fetchFn: typeof fetch = fetch,
): Promise<LlmModelList> {
  const call = listCallOf(request);
  if (!call) {
    return refusal('unsupported');
  }
  let reply: Response;
  try {
    reply = await fetchFn(call.url, { headers: call.headers, signal: AbortSignal.timeout(LLM_MODELS_TIMEOUT_MS) });
  } catch {
    return refusal('unreachable');
  }
  if (reply.status === 401 || reply.status === 403) {
    return refusal('unauthorized');
  }
  if (!reply.ok) {
    return refusal('failed', `${MESSAGES.failed} (HTTP ${reply.status})`);
  }
  let body: unknown;
  try {
    body = await reply.json();
  } catch {
    return refusal('failed');
  }
  const ids = call.read(body);
  if (ids.length === 0) {
    return refusal('failed');
  }
  return { models: modelEntriesOf(request.provider, ids, known) };
}

function refusal(code: LlmModelListError, message = MESSAGES[code]): LlmModelList {
  return { models: [], error: { code, message } };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
