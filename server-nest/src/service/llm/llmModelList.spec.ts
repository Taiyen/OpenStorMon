// The provider is a canned fetch, no network.
import { ANTHROPIC_VERSION, isMeasured, listCallOf, listProviderModels, modelEntriesOf, ollamaServerOf } from './llmModelList';

const KEY = 'sk-test-key-0123456789abcdef';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function fakeFetch(reply: () => Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return reply();
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe('the model list of an LLM provider', () => {
  it('asks OpenAI at /v1/models with the key and the project, and keeps only models that can chat', async () => {
    const { fn, calls } = fakeFetch(async () => jsonResponse(200, {
      data: [{ id: 'gpt-4o-mini' }, { id: 'text-embedding-3-small' }, { id: 'tts-1' }, { id: 'whisper-1' },
        { id: 'gpt-4.1-2025-04-14' }, { id: 'gpt-4.1' }, { id: 'dall-e-3' }, { id: 'o3' }],
    }));

    const list = await listProviderModels(
      { provider: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', apiKey: KEY, projectId: 'proj_1' },
      { recommended: 'gpt-4.1', models: ['gpt-4.1', 'gpt-4o-mini'] },
      fn,
    );

    expect(calls[0].url).toBe('https://api.openai.com/v1/models');
    expect(calls[0].init.headers).toEqual({ Authorization: `Bearer ${KEY}`, 'OpenAI-Project': 'proj_1' });
    expect(list.error).toBeUndefined();
    expect(list.models).toEqual([
      { id: 'gpt-4.1', measured: true, recommended: true },
      { id: 'gpt-4.1-2025-04-14', measured: true, recommended: false },
      { id: 'gpt-4o-mini', measured: true, recommended: false },
      { id: 'o3', measured: false, recommended: false },
    ]);
  });

  it('asks DeepSeek, Anthropic and Ollama where each lists its models', () => {
    expect(listCallOf({ provider: 'deepseek', endpoint: 'https://api.deepseek.com/chat/completions', apiKey: KEY }))
      .toMatchObject({ url: 'https://api.deepseek.com/models', headers: { Authorization: `Bearer ${KEY}` } });
    expect(listCallOf({ provider: 'anthropic', endpoint: 'https://api.anthropic.com/v1/messages', apiKey: KEY }))
      .toMatchObject({
        url: 'https://api.anthropic.com/v1/models?limit=1000',
        headers: { 'x-api-key': KEY, 'anthropic-version': ANTHROPIC_VERSION },
      });
    expect(listCallOf({ provider: 'ollama', endpoint: 'http://gpu:11434/v1/chat/completions', apiKey: '' }))
      .toMatchObject({ url: 'http://gpu:11434/api/tags', headers: {} });
  });

  it('finds the Ollama server whichever of its addresses was given', () => {
    expect(ollamaServerOf('http://gpu:11434')).toBe('http://gpu:11434');
    expect(ollamaServerOf('http://gpu:11434/')).toBe('http://gpu:11434');
    expect(ollamaServerOf('http://gpu:11434/v1/chat/completions')).toBe('http://gpu:11434');
    expect(ollamaServerOf('http://gpu:11434/api/chat')).toBe('http://gpu:11434');
  });

  it('reads Ollama tags and marks a tag of a measured model', async () => {
    const { fn } = fakeFetch(async () => jsonResponse(200, { models: [{ name: 'qwen3:32b' }, { name: 'phi4:latest' }] }));
    const list = await listProviderModels(
      { provider: 'ollama', endpoint: 'http://gpu:11434', apiKey: '' },
      { recommended: 'qwen3:32b', models: ['qwen3'] },
      fn,
    );
    expect(list.models).toEqual([
      { id: 'qwen3:32b', measured: true, recommended: true },
      { id: 'phi4:latest', measured: false, recommended: false },
    ]);
  });

  it('says watsonx does not list its models and asks nothing', async () => {
    const { fn, calls } = fakeFetch(async () => jsonResponse(200, {}));
    const list = await listProviderModels({ provider: 'watsonx', endpoint: 'https://x', apiKey: KEY }, undefined, fn);
    expect(calls).toHaveLength(0);
    expect(list.error?.code).toBe('unsupported');
  });

  it('turns a refused key, an unreachable provider and an empty answer into a message without the key', async () => {
    const request = { provider: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', apiKey: KEY };

    const refused = await listProviderModels(request, undefined, fakeFetch(async () => jsonResponse(401, { error: KEY })).fn);
    expect(refused).toEqual({ models: [], error: { code: 'unauthorized', message: 'The provider refused the key.' } });

    const down = await listProviderModels(request, undefined, fakeFetch(async () => { throw new Error(`fetch failed ${KEY}`); }).fn);
    expect(down.error?.code).toBe('unreachable');

    const broken = await listProviderModels(request, undefined, fakeFetch(async () => jsonResponse(500, { error: KEY })).fn);
    expect(broken.error).toEqual({ code: 'failed', message: 'The provider did not send a list of models. (HTTP 500)' });

    const empty = await listProviderModels(request, undefined, fakeFetch(async () => jsonResponse(200, { data: [] })).fn);
    expect(empty.error?.code).toBe('failed');

    for (const answer of [refused, down, broken, empty]) {
      expect(JSON.stringify(answer)).not.toContain(KEY);
    }
  });

  it('marks a dated snapshot as measured but not a different model with the same start', () => {
    expect(isMeasured('openai', 'gpt-4.1-2025-04-14', ['gpt-4.1'])).toBe(true);
    expect(isMeasured('openai', 'gpt-4.1-mini', ['gpt-4.1'])).toBe(false);
    expect(isMeasured('anthropic', 'claude-sonnet-5', ['claude-sonnet-5'])).toBe(true);
  });

  it('lists each model once, recommended first, then measured, then the rest A–Z', () => {
    expect(modelEntriesOf('anthropic', ['b', 'a', 'claude-sonnet-5', 'a'], { recommended: null, models: ['claude-sonnet-5'] })
      .map((one) => one.id)).toEqual(['claude-sonnet-5', 'a', 'b']);
  });
});
