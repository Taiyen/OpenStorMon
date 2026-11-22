// Requests are checked against the agent's actual JSON schemas (server-nest/pyxbotagent/schema), so the two can't drift apart unnoticed.
jest.mock('../../configuration/llmSettings', () => ({ readLlmSettings: jest.fn() }));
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

import { readFileSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { Logger } from '@nestjs/common';
import Ajv2020 from 'ajv/dist/2020';
import { readLlmSettings } from '../../configuration/llmSettings';
import { ApiKey } from '../../public/ApiKey';
import { PyxbotAgentKeysService, THREAD_KEY_RENEW_BELOW_MS, threadKeyLabel } from './pyxbot-agent-keys.service';
import {
  MAX_SUGGEST_BODY_BYTES,
  MAX_SUGGEST_ANSWER_BYTES,
  PyxbotAgentService,
  SUGGEST_KEY_LIMIT,
  SUGGEST_RATE,
  XBOT_CAPABILITIES_TTL_MS,
  XBOT_CONTEXT_TTL_MS,
  XBOT_DATA_TIMEOUT_MS,
  XBOT_STARTERS_TIMEOUT_MS,
  XBOT_SUGGEST_TIMEOUT_MS,
  XBOT_TIMEOUT_MS,
  XBOT_USER_ERRORS,
  bindingProblem,
  clientOf,
  isWellFormedUtf16,
  modelConfigOf,
} from './pyxbot-agent.service';
import { XbotAnswer, XbotBinding, XbotClient, XbotStreamSink, XbotUser } from './pyxbot-agent.types';

const readSettings = readLlmSettings as jest.Mock;
const findTemporary = ApiKey.findTemporary as jest.Mock;
const generateApiKey = ApiKey.generateApiKey as jest.Mock;
const countTemporary = ApiKey.countTemporary as jest.Mock;

const SCHEMA_DIR = resolve(__dirname, '../../../../pyxbotagent/schema');
// Recorded from the agent's own test suite, not hand-written.
const RECORDED_PAGE = resolve(__dirname, '../../../../pyxbotagent/tests/fixtures/pages/rows-page.json');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const NG_KEY = '0123456789abcdef0123456789abcdef';
const MODEL_KEY = 'sk-model-key-for-tests-0123456789';
const SERVICE_TOKEN = 'service-token-for-tests-0123456789';
const SECRETS = [NG_KEY, MODEL_KEY, SERVICE_TOKEN];

const THREAD = '3f2b8c1e-7a9d-4e21-8b6f-2d4c9e0a1b33';
const USER: XbotUser = {
  user_id: 7,
  timezone: 'Europe/Prague',
  groups: [{ group_id: 3 }, { group_id: 1 }, { group_id: 3 }],
};
const CLIENT: XbotClient = { kind: 'ng-ui', name: null, version: null };

const SETTINGS = {
  enabled: true,
  provider: 'openai',
  model: 'gpt-4.1',
  endpoint: 'https://api.openai.com/v1/chat/completions',
  apiKey: MODEL_KEY,
};

// Loads all schemas together so cross-file $refs resolve the same way they do in the agent.
function schemaValidator(id: string) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  for (const file of readdirSync(SCHEMA_DIR).filter((name) => name.endsWith('.json'))) {
    ajv.addSchema(JSON.parse(readFileSync(join(SCHEMA_DIR, file), 'utf8')));
  }
  const validate = ajv.getSchema(id);
  if (!validate) {
    throw new Error(`schema ${id} not found in ${SCHEMA_DIR}`);
  }
  return validate;
}

function messageFor(threadId: string) {
  return {
    schema_version: 'agent.message/1',
    id: '5b0f7c3e-2a41-4c1e-9d7a-0c8f2f4b1a22',
    thread_id: threadId,
    turn_seq: 1,
    role: 'assistant',
    state: 'ready',
    handler: 'agent',
    created_at: 1790280000000,
    blocks: [
      {
        id: 'b_1',
        type: 'text',
        state: 'ready',
        title: null,
        fallback_text: 'The AI chat is switched off in Settings.',
        claim_ids: [],
        badges: [],
        error: null,
        config: { markdown: 'The AI chat is switched off in Settings.', citations: [] },
      },
    ],
    claims: [],
    trace: [],
    usage: null,
    standing: null,
    error: null,
    turn_ms: 12,
  };
}

function textResponse(status: number, text: string): globalThis.Response {
  return new Response(text, { status, headers: { 'Content-Type': 'application/json' } });
}

function jsonResponse(status: number, body: unknown): globalThis.Response {
  return textResponse(status, JSON.stringify(body));
}

function refusalOf(answer: XbotAnswer): { schema_version: string; error: { code: string; message: string; detail?: any } } {
  return JSON.parse(answer.text);
}

function healthWith(features: unknown) {
  return {
    status: 'ok',
    service: 'pyxbotagent',
    version: '6.0.0',
    contract: 'agent.ask/1',
    features,
    runner: 'pyxbotagent.agent.runner.run_turn',
    ng: { mode: 'local', host: '127.0.0.1:8443' },
    store_mode: 'memory',
  };
}

class TestableXbot extends PyxbotAgentService {
  public calls: { url: string; init: RequestInit }[] = [];
  public nextFetch: (url: string, init: RequestInit) => Promise<globalThis.Response> = async (_url, init) =>
    jsonResponse(200, messageFor(JSON.parse(String(init.body)).context.thread_id));
  // Lets a test freeze time; falls back to the real clock.
  public clock: number | null = null;

  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    this.calls.push({ url, init });
    return this.nextFetch(url, init);
  }

  protected now(): number {
    return this.clock ?? Date.now();
  }

  sent(index = 0) {
    return JSON.parse(String(this.calls[index].init.body));
  }

  callsTo(route: string) {
    return this.calls.filter((call) => new URL(call.url).pathname === route);
  }

  lastSentTo(route: string) {
    const posts = this.callsTo(route);
    return JSON.parse(String(posts[posts.length - 1].init.body));
  }
}

const ENV_NAMES = [
  'XORMON_PYXBOT_AGENT_TOKEN',
  'PYXBOT_INSTALLATION_ID',
  'DB_DATABASE',
];

describe('PyxbotAgentService', () => {
  const savedEnv: Record<string, string | undefined> = {};
  let logged: string[];
  let service: TestableXbot;

  beforeEach(() => {
    for (const name of ENV_NAMES) {
      savedEnv[name] = process.env[name];
      delete process.env[name];
    }
    process.env['XORMON_PYXBOT_AGENT_TOKEN'] = SERVICE_TOKEN;
    process.env['DB_DATABASE'] = 'lab-40';

    jest.resetAllMocks();
    readSettings.mockResolvedValue({ ...SETTINGS });
    findTemporary.mockResolvedValue(null);
    generateApiKey.mockResolvedValue({ api_key: NG_KEY });

    logged = [];
    const record = (...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    };
    jest.spyOn(Logger.prototype, 'log').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'verbose').mockImplementation(record);
    service = new TestableXbot(new PyxbotAgentKeysService());
  });

  afterEach(() => {
    for (const secret of SECRETS) {
      expect(logged.join('\n')).not.toContain(secret);
    }
    jest.restoreAllMocks();
    jest.useRealTimers();
    for (const name of ENV_NAMES) {
      if (savedEnv[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = savedEnv[name];
      }
    }
  });

  it('sends one request that the agent ask-request schema accepts', async () => {
    const answer = await service.ask(USER, { message: 'Which storage is the busiest?' }, CLIENT);

    expect(answer.status).toBe(200);
    expect(service.calls).toHaveLength(1);
    const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:ask-request');
    const sent = service.sent();
    validate(sent);
    expect(validate.errors ?? []).toEqual([]);
  });

  it('posts to /v1/ask with the service token as bearer', async () => {
    await service.ask(USER, { message: 'Which storage is the busiest?' }, CLIENT);

    const { url, init } = service.calls[0];
    expect(url).toBe('http://127.0.0.1:8610/v1/ask');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      Authorization: `Bearer ${SERVICE_TOKEN}`,
      'Content-Type': 'application/json',
    });
  });

  it('says who is asking, from where, for a few minutes only', async () => {
    const client: XbotClient = { kind: 'harness', name: 'followup-eval', version: '6' };
    await service.ask(USER, { message: 'Which storage is the busiest?' }, client);

    const context = service.sent().context;
    expect(context).toMatchObject({
      schema_version: 'agent.call-context/1',
      installation_id: 'lab-40',
      user_id: 7,
      group_ids: [3, 1],
      mcp_context_id: null,
      turn_seq: null,
      timezone: 'Europe/Prague',
      channel: 'chat',
      client,
    });
    expect(context.expires_at - context.issued_at).toBe(XBOT_CONTEXT_TTL_MS);
    expect(Math.abs(context.issued_at - Date.now())).toBeLessThan(5000);
  });

  // UTC only stands in for a profile with no zone; a new account already defaults to Etc/UTC itself.
  it.each([
    ['Europe/Prague', 'Europe/Prague'],
    ['America/New_York', 'America/New_York'],
    ['Etc/UTC', 'Etc/UTC'],
    ['', 'Etc/UTC'],
    ['   ', 'Etc/UTC'],
    [null, 'Etc/UTC'],
    [undefined, 'Etc/UTC'],
  ])('asks in the zone of the person\'s profile: %p is sent as %p', async (zone, expected) => {
    await service.ask({ ...USER, timezone: zone }, { message: 'q' }, CLIENT);

    expect(service.sent().context.timezone).toBe(expected);
  });

  it('carries the thread key and the model settings as credentials', async () => {
    await service.ask(USER, { message: 'Which storage is the busiest?' }, CLIENT);

    expect(service.sent().credentials).toEqual({
      ng_api_key: NG_KEY,
      ng_base_url: null,
      model: {
        provider: 'openai',
        model: 'gpt-4.1',
        endpoint: 'https://api.openai.com/v1/chat/completions',
        api_key: MODEL_KEY,
        project_id: null,
        enabled: true,
        source: 'ng-settings',
      },
    });
  });

  it('asks the agent without a model when XBot AI Chat was never saved, in a request the schema accepts', async () => {
    readSettings.mockResolvedValue({ enabled: false, provider: '', model: '', endpoint: '', apiKey: '' });

    const answer = await service.ask(USER, { message: 'Which storage is the busiest?' }, CLIENT);

    expect(service.calls).toHaveLength(1);
    const sent = service.sent();
    expect(sent.credentials.model).toBeNull();
    const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:ask-request');
    validate(sent);
    expect(validate.errors ?? []).toEqual([]);
    // The agent's own message about the missing model reaches the person, not a refusal written by Nest.
    expect(answer.status).toBe(200);
    expect(JSON.parse(answer.text).schema_version).toBe('agent.message/1');
    expect(logged.join('\n')).toContain('LLM_PROVIDER, LLM_MODEL, LLM_ENDPOINT blank');
  });

  it('asks the agent without a model when only the endpoint is missing and the provider has no default', async () => {
    readSettings.mockResolvedValue({ ...SETTINGS, provider: 'ollama', model: 'qwen3', endpoint: '' });

    await service.ask(USER, { message: 'Which storage is the busiest?' }, CLIENT);

    const sent = service.sent();
    expect(sent.credentials.model).toBeNull();
    const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:ask-request');
    validate(sent);
    expect(validate.errors ?? []).toEqual([]);
  });

  it('passes the turn fields on as the browser sent them', async () => {
    const pageContext = { item_id: 'a1b2', label: 'Storage', platform: 'vmware', kind: 'vm', window: { preset: 'day', start: null, end: null } };
    await service.ask(
      USER,
      { message: 'and yesterday?', thread_id: THREAD, turn_token: 'turn-2', page_context: pageContext },
      CLIENT,
    );

    expect(service.sent()).toMatchObject({
      schema_version: 'agent.ask/1',
      message: 'and yesterday?',
      turn_token: 'turn-2',
      page_context: pageContext,
      answer_to: null,
      stream: false,
      dev_options: null,
      context_raw: null,
    });
  });

  it('starts a new thread when none is given, with its own key', async () => {
    await service.ask(USER, { message: 'first question' }, CLIENT);
    await service.ask(USER, { message: 'another window' }, CLIENT);

    const first = service.sent(0).context.thread_id;
    const second = service.sent(1).context.thread_id;
    expect(first).toMatch(UUID);
    expect(second).toMatch(UUID);
    expect(second).not.toBe(first);
    expect(generateApiKey).toHaveBeenCalledWith(7, expect.any(Number), threadKeyLabel(first), true);
    expect(generateApiKey).toHaveBeenCalledWith(7, expect.any(Number), threadKeyLabel(second), true);
  });

  it('keeps the thread it is given and reuses that thread\'s key', async () => {
    findTemporary.mockResolvedValue({ api_key: NG_KEY, expiration: new Date(Date.now() + 50 * 60 * 1000) });

    await service.ask(USER, { message: 'and now?', thread_id: THREAD }, CLIENT);

    expect(service.sent().context.thread_id).toBe(THREAD);
    expect(findTemporary).toHaveBeenCalledWith(7, threadKeyLabel(THREAD));
    expect(generateApiKey).not.toHaveBeenCalled();
    expect(service.sent().credentials.ng_api_key).toBe(NG_KEY);
  });

  it('forwards a reply to a question with an empty message', async () => {
    await service.ask(USER, { message: '', thread_id: THREAD, answer_to: { question_id: 'q_1', option_id: 'opt-2' } }, CLIENT);

    expect(service.sent().answer_to).toEqual({ question_id: 'q_1', option_id: 'opt-2', free_text: null });
    expect(service.sent().message).toBe('');
  });

  it('returns the agent message byte for byte', async () => {
    const message = messageFor(THREAD);
    const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:message');
    validate(message);
    expect(validate.errors ?? []).toEqual([]);
    // Spacing Nest would never produce itself: proof the text is the agent's, not a re-serialisation.
    const raw = `${JSON.stringify(message, null, 3)}\n`;
    service.nextFetch = async () => textResponse(200, raw);

    const answer = await service.ask(USER, { message: 'and now?', thread_id: THREAD }, CLIENT);

    expect(answer).toEqual({ status: 200, text: raw });
  });

  it('passes an agent refusal on unchanged, with its status', async () => {
    const raw = JSON.stringify({ schema_version: 'agent.ask/1', error: { code: 'context_expired', message: 'The context has expired.' } });
    service.nextFetch = async () => textResponse(422, raw);

    await expect(service.ask(USER, { message: 'q' }, CLIENT)).resolves.toEqual({ status: 422, text: raw });
  });

  it('never passes 401 or 403 to the page, which would read them as its own login failing', async () => {
    service.nextFetch = async () => textResponse(403, 'Forbidden');
    const answer = await service.ask(USER, { message: 'q' }, CLIENT);
    expect(answer.status).toBe(503);
    expect(refusalOf(answer).error).toEqual({ code: 'not_configured', message: XBOT_USER_ERRORS.notConfigured });
  });

  // Status decides, not the error code: a wrong service token must read as "not configured", never as the agent's own words.
  it.each([
    [401, 'unauthorized', 'Missing or wrong bearer token.'],
    [403, 'forbidden', 'Not for this caller.'],
  ])('reads HTTP %i from the agent as Nest set up wrongly, even in the ask envelope (%s)', async (status, code, message) => {
    const raw = JSON.stringify({ schema_version: 'agent.ask/1', error: { code, message } });
    service.nextFetch = async () => textResponse(status, raw);

    const answer = await service.ask(USER, { message: 'q' }, CLIENT);

    expect(answer.status).toBe(503);
    expect(refusalOf(answer)).toEqual({
      schema_version: 'agent.ask/1',
      error: { code: 'not_configured', message: XBOT_USER_ERRORS.notConfigured },
    });
    expect(answer.text).not.toContain(message);
    expect(logged.join('\n')).toContain('process manager started with Nest');
  });

  it('keeps every other agent refusal as the agent wrote it, whatever its status', async () => {
    for (const status of [400, 404, 413, 500, 503, 504]) {
      const raw = JSON.stringify({ schema_version: 'agent.ask/1', error: { code: 'internal_error', message: 'x' } });
      service.nextFetch = async () => textResponse(status, raw);

      await expect(service.ask(USER, { message: 'q' }, CLIENT)).resolves.toEqual({ status, text: raw });
    }
  });

  it('answers with its own refusal when the agent sends neither a message nor a refusal', async () => {
    service.nextFetch = async () => textResponse(500, '<html>Internal Server Error</html>');

    const answer = await service.ask(USER, { message: 'q' }, CLIENT);

    expect(answer.status).toBe(502);
    expect(refusalOf(answer)).toEqual({
      schema_version: 'agent.ask/1',
      error: { code: 'bad_response', message: XBOT_USER_ERRORS.badResponse },
    });
  });

  it('does not pass on an answer that quotes a credential of the request', async () => {
    for (const secret of SECRETS) {
      service.nextFetch = async () =>
        jsonResponse(400, {
          schema_version: 'agent.ask/1',
          error: { code: 'malformed_request', message: 'invalid credentials', detail: { value: secret } },
        });

      const answer = await service.ask(USER, { message: 'q' }, CLIENT);

      expect(answer.status).toBe(502);
      expect(refusalOf(answer).error.code).toBe('bad_response');
      expect(answer.text).not.toContain(secret);
    }
  });

  it('waits 270 s, and issues contexts that outlast the wait but never the key they travel with', () => {
    // 270s = the 240s longest turn the agent allows (a local model) plus 10s for writing the answer, with room to spare.
    expect(XBOT_TIMEOUT_MS).toBe(270_000);
    expect(XBOT_CONTEXT_TTL_MS).toBeGreaterThan(XBOT_TIMEOUT_MS);
    expect(XBOT_CONTEXT_TTL_MS).toBeLessThan(THREAD_KEY_RENEW_BELOW_MS);
  });

  it('gives up after 270 seconds with a timeout refusal', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
    service.nextFetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })));
      });

    const pending = service.ask(USER, { message: 'q' }, CLIENT);
    await jest.advanceTimersByTimeAsync(XBOT_TIMEOUT_MS - 1);
    expect(service.calls).toHaveLength(1);
    expect(service.calls[0].init.signal?.aborted).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    const answer = await pending;

    expect(answer.status).toBe(504);
    expect(refusalOf(answer).error).toEqual({ code: 'timeout', message: XBOT_USER_ERRORS.timeout });
  });

  it('says the service is unavailable when it cannot be reached', async () => {
    service.nextFetch = async () => {
      throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    };

    const answer = await service.ask(USER, { message: 'q' }, CLIENT);

    expect(answer.status).toBe(503);
    expect(refusalOf(answer).error).toEqual({ code: 'unavailable', message: XBOT_USER_ERRORS.unavailable });
  });

  it.each([
    ['a thread id that is not one', { message: 'q', thread_id: 'thread-1' }, XBOT_USER_ERRORS.malformed],
    ["a field of today's chat", { message: 'q', facet: 'alerts' }, XBOT_USER_ERRORS.malformed],
    ['a turn token over 80 characters', { message: 'q', turn_token: 't'.repeat(81) }, XBOT_USER_ERRORS.malformed],
    ['a page context field the agent does not know', { message: 'q', page_context: { item: 'x' } }, XBOT_USER_ERRORS.malformed],
    ['a reply to something that is not a question', { message: '', answer_to: { question_id: 'b_1' } }, XBOT_USER_ERRORS.malformed],
    ['a question over 2000 characters', { message: 'x'.repeat(2001) }, XBOT_USER_ERRORS.tooLong],
    ['an empty message without a reply', { message: '   ' }, XBOT_USER_ERRORS.emptyMessage],
    ['no body at all', undefined, XBOT_USER_ERRORS.emptyMessage],
  ])('refuses %s before any key is issued', async (_what, body, message) => {
    const answer = await service.ask(USER, body, CLIENT);

    expect(answer.status).toBe(400);
    expect(refusalOf(answer).error).toMatchObject({ code: 'malformed_request', message });
    expect(findTemporary).not.toHaveBeenCalled();
    expect(generateApiKey).not.toHaveBeenCalled();
    expect(service.calls).toHaveLength(0);
  });

  it.each(['XORMON_PYXBOT_AGENT_TOKEN', 'DB_DATABASE'])('is not configured without %s, and issues no key', async (name) => {
    delete process.env[name];

    const answer = await service.ask(USER, { message: 'q' }, CLIENT);

    expect(answer.status).toBe(503);
    expect(refusalOf(answer).error.code).toBe('not_configured');
    expect(generateApiKey).not.toHaveBeenCalled();
    expect(service.calls).toHaveLength(0);
  });

  it('asks where the process manager starts the service, 127.0.0.1:8610', async () => {
    await service.ask(USER, { message: 'q' }, CLIENT);

    expect(service.calls[0].url).toBe('http://127.0.0.1:8610/v1/ask');
  });

  it('names the installation after its database, whatever PYXBOT_INSTALLATION_ID says', async () => {
    process.env['PYXBOT_INSTALLATION_ID'] = 'lab-other';
    process.env['DB_DATABASE'] = 'xormon';

    await service.ask(USER, { message: 'q' }, CLIENT);

    expect(service.sent().context.installation_id).toBe('xormon');
  });

  it('stops before issuing a key when the model settings cannot be read', async () => {
    readSettings.mockRejectedValue(new Error(`cannot decrypt ${MODEL_KEY}`));

    const answer = await service.ask(USER, { message: 'q' }, CLIENT);

    expect(answer.status).toBe(503);
    expect(refusalOf(answer).error).toEqual({ code: 'not_configured', message: XBOT_USER_ERRORS.settingsUnreadable });
    expect(generateApiKey).not.toHaveBeenCalled();
    expect(service.calls).toHaveLength(0);
  });

  it('answers with its own refusal when the key cannot be issued, without logging the failure text', async () => {
    generateApiKey.mockRejectedValue(new Error(`duplicate key (api_key)=(${NG_KEY})`));

    const answer = await service.ask(USER, { message: 'q' }, CLIENT);

    expect(answer.status).toBe(500);
    expect(refusalOf(answer).error.code).toBe('internal_error');
    expect(service.calls).toHaveLength(0);
  });

  describe('pages of data', () => {
    const REF = 'r_2';
    const QUERY = { offset: '20', limit: '20' };

    // Reads the fixture the agent's own test records, so a field the agent adds never leaves a hand-written copy behind here.
    function pageFor(ref: string) {
      return { ...JSON.parse(readFileSync(RECORDED_PAGE, 'utf8')), ref };
    }

    function pageRefusal(code: string, message: string) {
      return { schema_version: 'agent.data-page/1', error: { code, message } };
    }

    function serviceRefusal(code: string, message: string) {
      return { schema_version: 'agent.ask/1', error: { code, message } };
    }

    beforeEach(() => {
      findTemporary.mockResolvedValue({ api_key: NG_KEY, expiration: new Date(Date.now() + 50 * 60 * 1000) });
      service.nextFetch = async (_url, init) => jsonResponse(200, pageFor(JSON.parse(String(init.body)).ref));
    });

    it('posts one page request to /v1/data with the service token, in the shape the agent schemas accept', async () => {
      const answer = await service.readPage(USER, THREAD, REF, { ...QUERY, series_index: '1' }, CLIENT);

      expect(answer.status).toBe(200);
      const { url, init } = service.calls[0];
      expect(url).toBe('http://127.0.0.1:8610/v1/data');
      expect(init.method).toBe('POST');
      expect(init.headers).toMatchObject({ Authorization: `Bearer ${SERVICE_TOKEN}`, 'Content-Type': 'application/json' });

      const sent = service.sent();
      expect(Object.keys(sent).sort()).toEqual(
        ['context', 'credentials', 'limit', 'offset', 'ref', 'schema_version', 'series_index', 'thread_id'],
      );
      expect(sent).toMatchObject({
        schema_version: 'agent.data-page/1',
        thread_id: THREAD,
        ref: REF,
        offset: 20,
        limit: 20,
        series_index: 1,
      });
      const parts: [string, unknown][] = [
        ['urn:xormon:pyxbot:agent:schema:data-ref#/$defs/DataPageRequest', { offset: sent.offset, limit: sent.limit, series_index: sent.series_index }],
        ['urn:xormon:pyxbot:agent:schema:call-context#/$defs/CallContext', sent.context],
        ['urn:xormon:pyxbot:agent:schema:credentials#/$defs/Credentials', sent.credentials],
      ];
      for (const [id, part] of parts) {
        const validate = schemaValidator(id);
        validate(part);
        expect(validate.errors ?? []).toEqual([]);
      }
    });

    it('says who is asking exactly as a chat message does, with the thread key and no model settings', async () => {
      await service.readPage(USER, THREAD, REF, QUERY, CLIENT);

      const { context, credentials, series_index } = service.sent();
      expect(context).toMatchObject({
        schema_version: 'agent.call-context/1',
        installation_id: 'lab-40',
        user_id: 7,
        group_ids: [3, 1],
        thread_id: THREAD,
        mcp_context_id: null,
        turn_seq: null,
        channel: 'chat',
        client: CLIENT,
      });
      expect(context.expires_at - context.issued_at).toBe(XBOT_CONTEXT_TTL_MS);
      expect(credentials).toEqual({ ng_api_key: NG_KEY, ng_base_url: null, model: null });
      expect(series_index).toBeNull();
      expect(readSettings).not.toHaveBeenCalled();
    });

    it("uses the thread's own key, renewed when it runs low, since reading a page is activity too", async () => {
      findTemporary.mockResolvedValue({ api_key: NG_KEY, expiration: new Date(Date.now() + 5 * 60 * 1000) });

      await service.readPage(USER, THREAD, REF, QUERY, CLIENT);

      expect(findTemporary).toHaveBeenCalledWith(7, threadKeyLabel(THREAD));
      expect(ApiKey.extendTemporary).toHaveBeenCalledWith(7, NG_KEY, expect.any(Number));
      expect(generateApiKey).not.toHaveBeenCalled();
    });

    it('returns the agent page byte for byte', async () => {
      const page = pageFor(REF);
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:data-ref#/$defs/DataPage');
      validate(page);
      expect(validate.errors ?? []).toEqual([]);
      const raw = `${JSON.stringify(page, null, 3)}\n`;
      service.nextFetch = async () => textResponse(200, raw);

      await expect(service.readPage(USER, THREAD, REF, QUERY, CLIENT)).resolves.toEqual({ status: 200, text: raw });
    });

    it.each([
      [404, 'unknown_ref', 404],
      [410, 'expired', 410],
      [403, 'forbidden', 403],
      [400, 'context_invalid', 400],
      [200, 'purged', 502],
    ])('passes an agent page refusal (HTTP %i, %s) on unchanged, as HTTP %i', async (status, code, relayed) => {
      const raw = JSON.stringify(pageRefusal(code, 'This result cannot be shown.'));
      service.nextFetch = async () => textResponse(status, raw);

      await expect(service.readPage(USER, THREAD, REF, QUERY, CLIENT)).resolves.toEqual({ status: relayed, text: raw });
    });

    it('passes on a refusal in the ask envelope too, which is how the agent turns away a request it did not read', async () => {
      const raw = JSON.stringify({ schema_version: 'agent.ask/1', error: { code: 'malformed_request', message: 'The body is not JSON.' } });
      service.nextFetch = async () => textResponse(400, raw);

      await expect(service.readPage(USER, THREAD, REF, QUERY, CLIENT)).resolves.toEqual({ status: 400, text: raw });
    });

    // Unlike a 403 (the person losing sight of an object), a 401 always means the service token, in either envelope.
    it.each([
      ['the ask envelope', { schema_version: 'agent.ask/1', error: { code: 'unauthorized', message: 'Missing or wrong bearer token.' } }],
      ['the page envelope', { schema_version: 'agent.data-page/1', error: { code: 'context_invalid', message: 'Missing or wrong bearer token.' } }],
    ])('reads HTTP 401 from the agent as Nest set up wrongly, even in %s', async (_where, body) => {
      service.nextFetch = async () => jsonResponse(401, body);

      const answer = await service.readPage(USER, THREAD, REF, QUERY, CLIENT);

      expect(answer.status).toBe(503);
      expect(refusalOf(answer)).toEqual(serviceRefusal('not_configured', XBOT_USER_ERRORS.notConfigured));
      expect(answer.text).not.toContain('bearer');
      expect(logged.join('\n')).toContain('process manager started with Nest');
    });

    it('answers in the ask envelope, as the agent does, when the agent cannot be asked or answers nonsense', async () => {
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:ask-request#/$defs/AskError');

      service.nextFetch = async () => textResponse(403, 'Forbidden');
      let answer = await service.readPage(USER, THREAD, REF, QUERY, CLIENT);
      expect(answer.status).toBe(503);
      expect(refusalOf(answer)).toEqual(serviceRefusal('not_configured', XBOT_USER_ERRORS.notConfigured));

      service.nextFetch = async () => jsonResponse(200, messageFor(THREAD));
      answer = await service.readPage(USER, THREAD, REF, QUERY, CLIENT);
      expect(answer.status).toBe(502);
      expect(refusalOf(answer)).toEqual(serviceRefusal('bad_response', XBOT_USER_ERRORS.badResponse));

      service.nextFetch = async () => {
        throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
      };
      answer = await service.readPage(USER, THREAD, REF, QUERY, CLIENT);
      expect(answer.status).toBe(503);
      expect(refusalOf(answer)).toEqual(serviceRefusal('unavailable', XBOT_USER_ERRORS.unavailable));
      validate(refusalOf(answer));
      expect(validate.errors ?? []).toEqual([]);
    });

    it('gives up on a page after 60 seconds', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
      service.nextFetch = (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })));
        });

      const pending = service.readPage(USER, THREAD, REF, QUERY, CLIENT);
      await jest.advanceTimersByTimeAsync(XBOT_DATA_TIMEOUT_MS);
      const answer = await pending;

      expect(XBOT_DATA_TIMEOUT_MS).toBe(60_000);
      expect(XBOT_CONTEXT_TTL_MS).toBeGreaterThan(XBOT_DATA_TIMEOUT_MS);
      expect(answer.status).toBe(504);
      expect(refusalOf(answer)).toEqual(serviceRefusal('timeout', XBOT_USER_ERRORS.pageTimeout));
    });

    it('does not pass on a page that quotes a credential of the request', async () => {
      for (const secret of [NG_KEY, SERVICE_TOKEN]) {
        service.nextFetch = async () => jsonResponse(200, { ...pageFor(REF), rows: [[secret, 'ok']] });

        const answer = await service.readPage(USER, THREAD, REF, QUERY, CLIENT);

        expect(answer.status).toBe(502);
        expect(refusalOf(answer).error.code).toBe('bad_response');
        expect(answer.text).not.toContain(secret);
      }
    });

    it.each([
      ['a thread id that is not one', 'thread-1', REF, QUERY],
      ['a ref that is not a result', THREAD, 'o_1', QUERY],
      ['a ref with something after the number', THREAD, 'r_2x', QUERY],
      ['no offset', THREAD, REF, { limit: '20' }],
      ['no limit', THREAD, REF, { offset: '0' }],
      ['a limit of 0', THREAD, REF, { offset: '0', limit: '0' }],
      ['a limit over 1000', THREAD, REF, { offset: '0', limit: '1001' }],
      ['a negative offset', THREAD, REF, { offset: '-1', limit: '20' }],
      ['an offset given twice', THREAD, REF, { offset: ['0', '20'], limit: '20' }],
      ['a series index that is not a number', THREAD, REF, { ...QUERY, series_index: 'first' }],
      ['a field the contract does not know', THREAD, REF, { ...QUERY, sort: 'name' }],
    ])('refuses %s before any key is issued', async (_what, threadId, ref, query) => {
      const answer = await service.readPage(USER, threadId, ref, query, CLIENT);

      expect(answer.status).toBe(400);
      const refusal = refusalOf(answer);
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:data-ref#/$defs/DataPageError');
      validate(refusal);
      expect(validate.errors ?? []).toEqual([]);
      expect(refusal.error.code).toBe('malformed_request');
      expect(refusal.error.message).toMatch(/^That page of data cannot be loaded: /);
      expect(findTemporary).not.toHaveBeenCalled();
      expect(generateApiKey).not.toHaveBeenCalled();
      expect(service.calls).toHaveLength(0);
    });

    it('takes an empty or null series index as none, and a limit of 1000 as allowed', async () => {
      await service.readPage(USER, THREAD, REF, { offset: '0', limit: '1000', series_index: '' }, CLIENT);
      await service.readPage(USER, THREAD, REF, { offset: '0', limit: '1', series_index: 'null' }, CLIENT);

      expect(service.sent(0)).toMatchObject({ offset: 0, limit: 1000, series_index: null });
      expect(service.sent(1)).toMatchObject({ offset: 0, limit: 1, series_index: null });
    });

    it('is not configured without the service token, and issues no key', async () => {
      delete process.env['XORMON_PYXBOT_AGENT_TOKEN'];

      const answer = await service.readPage(USER, THREAD, REF, QUERY, CLIENT);

      expect(answer.status).toBe(503);
      expect(refusalOf(answer)).toEqual(serviceRefusal('not_configured', XBOT_USER_ERRORS.notConfigured));
      expect(findTemporary).not.toHaveBeenCalled();
      expect(service.calls).toHaveLength(0);
    });
  });

  describe('the questions a window offers before the first one', () => {
    const PAGE = {
      item_id: 'vmware:esxi:host-04',
      label: 'Summary',
      platform: 'vmware',
      kind: 'esxi',
      window: { preset: 'day', start: null, end: null },
    };

    function startersFor() {
      return {
        schema_version: 'agent.starters/1',
        about: {
          item_id: 'vmware:esxi:host-04',
          name: 'esxi-04.dr.lab.local',
          class: 'virtualization',
          class_label: 'Server',
          platform: 'vmware',
          platform_label: 'VMware',
          kind: 'esxi',
          kind_label: 'ESXi',
          ui_path: '/virtualization/vmware/esxi?item_id=vmware:esxi:host-04',
        },
        page_examples: [{ key: 'trend', label: 'How did the CPU usage of esxi-04.dr.lab.local change over the last day?' }],
        examples: [{ key: 'list', label: 'Which ESXi hosts are there?' }],
      };
    }

    function startersRefusal(code: string, message: string) {
      return { schema_version: 'agent.starters/1', error: { code, message } };
    }

    beforeEach(() => {
      service.nextFetch = async () => jsonResponse(200, startersFor());
    });

    it('posts one starters request to /v1/starters with the service token, in the shape the agent schema accepts', async () => {
      const answer = await service.starters(USER, { page_context: PAGE }, CLIENT);

      expect(answer.status).toBe(200);
      expect(service.calls).toHaveLength(1);
      const { url, init } = service.calls[0];
      expect(url).toBe('http://127.0.0.1:8610/v1/starters');
      expect(init.method).toBe('POST');
      expect(init.headers).toMatchObject({ Authorization: `Bearer ${SERVICE_TOKEN}`, 'Content-Type': 'application/json' });

      const sent = service.sent();
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:starters');
      validate(sent);
      expect(validate.errors ?? []).toEqual([]);
      expect(sent.page_context).toEqual(PAGE);
    });

    it('says who is asking as a turn does - the person, their groups, the zone of their profile - and sends no model', async () => {
      await service.starters(USER, { page_context: PAGE }, CLIENT);

      const sent = service.sent();
      expect(sent.context).toMatchObject({
        schema_version: 'agent.call-context/1',
        installation_id: 'lab-40',
        user_id: 7,
        group_ids: [3, 1],
        timezone: 'Europe/Prague',
        channel: 'chat',
        client: CLIENT,
      });
      expect(sent.context.expires_at - sent.context.issued_at).toBe(XBOT_CONTEXT_TTL_MS);
      // offering questions calls no model: the settings, and the model key in them, are not even read
      expect(sent.credentials).toEqual({ ng_api_key: NG_KEY, ng_base_url: null, model: null });
      expect(readSettings).not.toHaveBeenCalled();
    });

    it('mints the key of a new window\'s thread and names that thread in the answer', async () => {
      const answer = await service.starters(USER, { page_context: PAGE }, CLIENT);

      const threadId = service.sent().context.thread_id;
      expect(threadId).toMatch(UUID);
      expect(generateApiKey).toHaveBeenCalledTimes(1);
      expect(generateApiKey).toHaveBeenCalledWith(7, expect.any(Number), threadKeyLabel(threadId), true);
      expect(JSON.parse(answer.text).thread_id).toBe(threadId);
    });

    it('keeps the thread it is given and that thread\'s key, and asks without a page when none is given', async () => {
      findTemporary.mockResolvedValue({ api_key: NG_KEY, expiration: new Date(Date.now() + 50 * 60 * 1000) });

      const answer = await service.starters(USER, { thread_id: THREAD }, CLIENT);

      expect(service.sent().context.thread_id).toBe(THREAD);
      expect(service.sent().page_context).toBeNull();
      expect(findTemporary).toHaveBeenCalledWith(7, threadKeyLabel(THREAD));
      expect(generateApiKey).not.toHaveBeenCalled();
      expect(JSON.parse(answer.text).thread_id).toBe(THREAD);
    });

    it('passes the agent\'s starters on unchanged, with only the thread beside them', async () => {
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:starters#/$defs/Starters');
      validate(startersFor());
      expect(validate.errors ?? []).toEqual([]);

      const answer = await service.starters(USER, { thread_id: THREAD, page_context: PAGE }, CLIENT);

      expect(answer.status).toBe(200);
      expect(JSON.parse(answer.text)).toEqual({ ...startersFor(), thread_id: THREAD });
    });

    it('says the service is unavailable when the agent cannot be reached, as the chat does', async () => {
      service.nextFetch = async () => {
        throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
      };

      const answer = await service.starters(USER, { page_context: PAGE }, CLIENT);

      expect(answer.status).toBe(503);
      const refusal = refusalOf(answer);
      expect(refusal).toEqual(startersRefusal('unavailable', XBOT_USER_ERRORS.unavailable));
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:starters#/$defs/StartersError');
      validate(refusal);
      expect(validate.errors ?? []).toEqual([]);
    });

    it('gives the agent longer than the agent gives itself (20 s), and gives up after that with a timeout refusal', async () => {
      expect(XBOT_STARTERS_TIMEOUT_MS).toBeGreaterThan(20_000);
      jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
      service.nextFetch = (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })));
        });

      const pending = service.starters(USER, { page_context: PAGE }, CLIENT);
      await jest.advanceTimersByTimeAsync(XBOT_STARTERS_TIMEOUT_MS);
      const answer = await pending;

      expect(answer.status).toBe(504);
      expect(refusalOf(answer).error.code).toBe('timeout');
    });

    it('passes an agent refusal on as the agent wrote it, with its status and no thread added', async () => {
      const raw = JSON.stringify(startersRefusal('context_expired', 'The context has expired.'));
      service.nextFetch = async () => textResponse(400, raw);

      await expect(service.starters(USER, { page_context: PAGE }, CLIENT)).resolves.toEqual({ status: 400, text: raw });
    });

    it.each([401, 403])('reads HTTP %i from the agent as Nest set up wrongly, never as the agent\'s words', async (status) => {
      service.nextFetch = async () => textResponse(status, JSON.stringify(startersRefusal('unauthorized', 'Missing or wrong bearer token.')));

      const answer = await service.starters(USER, { page_context: PAGE }, CLIENT);

      expect(answer.status).toBe(503);
      expect(refusalOf(answer)).toEqual(startersRefusal('not_configured', XBOT_USER_ERRORS.notConfigured));
      expect(logged.join('\n')).toContain('process manager started with Nest');
    });

    it('says an agent without the route needs updating, so the window keeps its own questions', async () => {
      service.nextFetch = async () => textResponse(404, '{"detail":"Not Found"}');

      const answer = await service.starters(USER, { page_context: PAGE }, CLIENT);

      expect(answer.status).toBe(501);
      expect(refusalOf(answer)).toEqual(startersRefusal('unsupported', XBOT_USER_ERRORS.startersNotOffered));
    });

    it('answers with its own refusal when the agent sends neither starters nor a refusal', async () => {
      service.nextFetch = async () => textResponse(200, JSON.stringify({ schema_version: 'agent.message/1' }));

      const answer = await service.starters(USER, { page_context: PAGE }, CLIENT);

      expect(answer.status).toBe(502);
      expect(refusalOf(answer)).toEqual(startersRefusal('bad_response', XBOT_USER_ERRORS.badResponse));
    });

    it('never passes on an answer that quotes a credential of the request', async () => {
      for (const secret of [NG_KEY, SERVICE_TOKEN]) {
        service.nextFetch = async () => jsonResponse(200, { ...startersFor(), examples: [{ key: 'list', label: `Which ${secret}?` }] });

        const answer = await service.starters(USER, { page_context: PAGE }, CLIENT);

        expect(answer.status).toBe(502);
        expect(refusalOf(answer).error.code).toBe('bad_response');
        expect(answer.text).not.toContain(secret);
      }
    });

    it.each([
      ['a thread id that is not one', { thread_id: 'thread-1' }],
      ['a page context field the agent does not know', { page_context: { item: 'x' } }],
      ['an item id over 128 characters', { page_context: { item_id: 'x'.repeat(129) } }],
      ['a field of a chat message', { message: 'which hosts?' }],
    ])('refuses %s before any key is issued', async (_what, body) => {
      const answer = await service.starters(USER, body, CLIENT);

      expect(answer.status).toBe(400);
      expect(refusalOf(answer).error).toMatchObject({ code: 'malformed_request', message: XBOT_USER_ERRORS.malformed });
      expect(refusalOf(answer).schema_version).toBe('agent.starters/1');
      expect(findTemporary).not.toHaveBeenCalled();
      expect(generateApiKey).not.toHaveBeenCalled();
      expect(service.calls).toHaveLength(0);
    });

    it('is not configured without the service token, and issues no key', async () => {
      delete process.env['XORMON_PYXBOT_AGENT_TOKEN'];

      const answer = await service.starters(USER, {}, CLIENT);

      expect(answer.status).toBe(503);
      expect(refusalOf(answer)).toEqual(startersRefusal('not_configured', XBOT_USER_ERRORS.notConfigured));
      expect(generateApiKey).not.toHaveBeenCalled();
      expect(service.calls).toHaveLength(0);
    });

    it('answers with its own refusal when the key cannot be issued, without logging the failure text', async () => {
      generateApiKey.mockRejectedValue(new Error(`duplicate key (api_key)=(${NG_KEY})`));

      const answer = await service.starters(USER, {}, CLIENT);

      expect(answer.status).toBe(500);
      expect(refusalOf(answer)).toEqual(startersRefusal('internal_error', XBOT_USER_ERRORS.keyFailed));
      expect(service.calls).toHaveLength(0);
    });
  });

  describe('objects picked in the editor (bindings)', () => {
    // Matches the agent's own test string; the rocket and double-struck A are each two UTF-16 units.
    const MESSAGE = 'show 🚀 𝔸pp cpu app-prod';
    const ITEM = 'k8s-ns-app-prod-c2';

    function binding(start: number, end: number, text = 'app-prod', itemId = ITEM): XbotBinding {
      return { type: 'object', range: { start, end }, text, target: { item_id: itemId, platform: null, kind: null } };
    }

    function xbotNaming(features: unknown) {
      return async (url: string, init: RequestInit) => new URL(url).pathname === '/v1/health'
        ? jsonResponse(200, healthWith(features))
        : jsonResponse(200, messageFor(JSON.parse(String(init.body)).context.thread_id));
    }

    function reasonOf(message: string, bindings: XbotBinding[]): string {
      const problem = bindingProblem(message, bindings);
      return problem ? problem.reason : 'ok';
    }

    beforeEach(() => {
      service.nextFetch = xbotNaming(['bindings', 'suggest']);
    });

    it('measures the message the way the browser does, not by characters', () => {
      expect(MESSAGE.length).toBe(25);
      expect([...MESSAGE].length).toBe(23);
      expect(MESSAGE.slice(17, 25)).toBe('app-prod');
    });

    // Same four picks and reasons as the agent's own bindings test.
    it.each([
      [17, 25, 'ok'],
      [15, 23, 'text_mismatch'], // where the name stands when counted by characters
      [16, 24, 'text_mismatch'], // one unit off
      [6, 8, 'split_surrogate'], // starts inside the rocket
    ])('gives the pick {%i, %i} the reason the agent gives: %s', async (start, end, reason) => {
      const answer = await service.ask(USER, { message: MESSAGE, bindings: [binding(start, end)] }, CLIENT);

      if (reason === 'ok') {
        expect(answer.status).toBe(200);
        expect(service.lastSentTo('/v1/ask').bindings).toEqual([binding(start, end)]);
        return;
      }
      expect(answer.status).toBe(400);
      expect(refusalOf(answer)).toEqual({
        schema_version: 'agent.ask/1',
        error: {
          code: 'invalid_binding',
          message: XBOT_USER_ERRORS.bindingMismatch.replace('{name}', 'app-prod'),
          detail: { index: 0, reason, item_id: ITEM },
        },
      });
      expect(findTemporary).not.toHaveBeenCalled();
      expect(generateApiKey).not.toHaveBeenCalled();
      expect(service.callsTo('/v1/ask')).toHaveLength(0);
    });

    it('refuses a pick that ends inside a pair as a split pair too, and takes the whole pair', () => {
      expect(reasonOf(MESSAGE, [binding(5, 6, '🚀')])).toBe('split_surrogate');
      expect(reasonOf(MESSAGE, [binding(5, 7, '🚀')])).toBe('ok');
    });

    it('names the failing pick by its index and item', () => {
      const problem = bindingProblem(MESSAGE, [binding(0, 4, 'show', 'vm-show'), binding(17, 25, 'app-prox', 'vm-other')]);

      expect(problem).toMatchObject({ index: 1, reason: 'text_mismatch', item_id: 'vm-other' });
    });

    it('refuses a span outside the message, and an empty span', () => {
      expect(reasonOf(MESSAGE, [binding(20, 26, 'prod')])).toBe('out_of_range');
      expect(reasonOf(MESSAGE, [binding(17, 17, 'a')])).toBe('out_of_range');
      expect(reasonOf(MESSAGE, [binding(17, 25)])).toBe('ok');
    });

    it('refuses overlapping picks and picks out of order, and lets touching ones through', () => {
      const message = 'app-prod app-staging';
      const staging = binding(9, 20, 'app-staging', 'k8s-ns-app-staging-c1');
      expect(reasonOf(message, [binding(0, 8), staging])).toBe('ok');
      expect(reasonOf('app-prodapp-staging', [binding(0, 8), binding(8, 19, 'app-staging', 'k8s-ns-app-staging-c1')])).toBe('ok');
      expect(bindingProblem(message, [binding(0, 8), binding(4, 12, 'prod app', 'k8s-other')]))
        .toMatchObject({ index: 1, reason: 'overlap', item_id: 'k8s-other' });
      expect(reasonOf(message, [staging, binding(0, 8)])).toBe('overlap');
    });

    it('refuses two picks of one span, and lets one object be picked at two places', () => {
      expect(bindingProblem('show cpu app-prod', [binding(9, 17), binding(9, 17, 'app-prod', 'k8s-ns-app-prod-c1')]))
        .toMatchObject({ index: 1, reason: 'duplicate_range', item_id: 'k8s-ns-app-prod-c1' });
      expect(reasonOf('app-prod vs app-prod', [binding(0, 8), binding(12, 20)])).toBe('ok');
    });

    it('refuses a pick of blanks, counting as blank what the agent counts', () => {
      expect(reasonOf('show cpu   app-prod', [binding(8, 11, '   ')])).toBe('blank');
      // The agent strips these as blanks and JavaScript's trim does not (and the other way round): the check follows the agent
      expect(reasonOf('a\u001c\u0085b', [binding(1, 3, '\u001c\u0085')])).toBe('blank');
      expect(reasonOf('a﻿b', [binding(1, 2, '﻿')])).toBe('ok');
    });

    it('refuses a pick in an empty message as such, and checks nothing without picks', () => {
      expect(bindingProblem('', [binding(0, 8)])).toMatchObject({ index: 0, reason: 'empty_message', item_id: ITEM });
      expect(reasonOf('   ', [binding(0, 3, '   ')])).toBe('empty_message');
      expect(bindingProblem('', [])).toBeNull();
      expect(bindingProblem(MESSAGE, [])).toBeNull();
    });

    it('says in a sentence which selection no longer fits, and never names its id', async () => {
      const answer = await service.ask(USER, { message: MESSAGE, bindings: [binding(16, 24)] }, CLIENT);

      const said = refusalOf(answer).error.message;
      expect(said).toContain("'app-prod'");
      expect(said).not.toContain('k8s-ns');
    });

    it('puts the picked text into the sentence as it is, even when it looks like a replacement pattern', async () => {
      const answer = await service.ask(USER, { message: 'show $&x cpu', bindings: [binding(5, 8, '$&y')] }, CLIENT);

      expect(refusalOf(answer).error.message).toContain("'$&y'");
    });

    it('refuses a message with a lone surrogate before any key, with picks or without (a database cannot store it)', async () => {
      for (const body of [{ message: 'show \ud83d cpu' }, { message: 'show \ud83d cpu app', bindings: [binding(11, 14, 'app')] }]) {
        const answer = await service.ask(USER, body, CLIENT);

        expect(answer.status).toBe(400);
        expect(refusalOf(answer).error).toEqual({ code: 'malformed_request', message: XBOT_USER_ERRORS.malformedText });
      }
      expect(findTemporary).not.toHaveBeenCalled();
      expect(service.calls).toHaveLength(0);
    });

    it('lets a well-formed message outside the basic plane through', async () => {
      const answer = await service.ask(USER, { message: MESSAGE }, CLIENT);

      expect(answer.status).toBe(200);
    });

    it('finds a lone surrogate the same way whether or not the runtime has isWellFormed', () => {
      const native = (String.prototype as unknown as { isWellFormed?: unknown }).isWellFormed;
      const texts = [MESSAGE, '', 'plain', 'show \ud83d cpu', 'tail \udc00', '\ud83d', '\udc00\ud83d', '🚀\ud835', '𝔸'];
      const withNative = texts.map((text) => isWellFormedUtf16(text));
      try {
        delete (String.prototype as unknown as { isWellFormed?: unknown }).isWellFormed;
        expect(texts.map((text) => isWellFormedUtf16(text))).toEqual(withNative);
      } finally {
        if (native !== undefined) {
          Object.defineProperty(String.prototype, 'isWellFormed', { value: native, writable: true, configurable: true });
        }
      }
      expect(withNative).toEqual([true, true, true, false, false, false, false, false, true]);
    });

    it('sends the picks to the agent exactly as the browser sent them, in a request the ask schema accepts', async () => {
      const picks = [
        binding(0, 4, 'show', 'vm-show'),
        { ...binding(17, 25), target: { item_id: ITEM, platform: 'kubernetes', kind: 'namespace' } },
      ];

      await service.ask(USER, { message: MESSAGE, bindings: picks }, CLIENT);

      const sent = service.lastSentTo('/v1/ask');
      expect(sent.bindings).toEqual(picks);
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:ask-request');
      validate(sent);
      expect(validate.errors ?? []).toEqual([]);
    });

    it.each([
      ['no picks at all', {}],
      ['picks sent as null', { bindings: null }],
      ['an empty list of picks', { bindings: [] }],
    ])('leaves the field out for %s, so an agent without it takes the message and its digest stays the same', async (_what, extra) => {
      await service.ask(USER, { message: 'show cpu app-prod', ...extra }, CLIENT);

      expect('bindings' in service.lastSentTo('/v1/ask')).toBe(false);
      // nothing to check with the agent first: the ask is the only call
      expect(service.calls.map((call) => new URL(call.url).pathname)).toEqual(['/v1/ask']);
    });

    it('refuses picks with 501 before asking the agent, when the agent says it does not take them', async () => {
      service.nextFetch = xbotNaming(['suggest']);

      const answer = await service.ask(USER, { message: MESSAGE, bindings: [binding(17, 25)] }, CLIENT);

      expect(answer.status).toBe(501);
      expect(refusalOf(answer)).toEqual({
        schema_version: 'agent.ask/1',
        error: { code: 'unsupported', message: XBOT_USER_ERRORS.unsupportedBindings },
      });
      expect(service.callsTo('/v1/ask')).toHaveLength(0);
      expect(findTemporary).not.toHaveBeenCalled();
      expect(generateApiKey).not.toHaveBeenCalled();
    });

    it('refuses picks with 501 for an older agent whose health page names no features at all', async () => {
      service.nextFetch = async (url, init) => new URL(url).pathname === '/v1/health'
        ? jsonResponse(200, { ...healthWith(undefined), features: undefined })
        : jsonResponse(200, messageFor(JSON.parse(String(init.body)).context.thread_id));

      const answer = await service.ask(USER, { message: MESSAGE, bindings: [binding(17, 25)] }, CLIENT);

      expect(answer.status).toBe(501);
      expect(service.callsTo('/v1/ask')).toHaveLength(0);
    });

    it('refuses picks with 501 on a followed turn too, as one JSON refusal before any event', async () => {
      service.nextFetch = xbotNaming([]);
      const wholes: XbotAnswer[] = [];
      const sink: XbotStreamSink = {
        whole: (answer) => wholes.push(answer),
        open: () => { throw new Error('no stream may open'); },
        frame: () => undefined,
        end: () => undefined,
      };

      await service.askStream(USER, { message: MESSAGE, bindings: [binding(17, 25)] }, CLIENT, sink, new AbortController().signal);

      expect(wholes).toHaveLength(1);
      expect(wholes[0].status).toBe(501);
      expect(refusalOf(wholes[0]).error.code).toBe('unsupported');
      expect(service.callsTo('/v1/ask')).toHaveLength(0);
    });

    it('does not refuse a message without picks when the agent lacks the feature, nor ask the agent about it', async () => {
      service.nextFetch = xbotNaming([]);

      const answer = await service.ask(USER, { message: 'show cpu app-prod' }, CLIENT);

      expect(answer.status).toBe(200);
      expect(service.callsTo('/v1/health')).toHaveLength(0);
    });

    it('asks the agent with the picks when its health page does not answer: the agent says itself what it cannot take', async () => {
      service.nextFetch = async (url, init) => {
        if (new URL(url).pathname === '/v1/health') {
          throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
        }
        return jsonResponse(200, messageFor(JSON.parse(String(init.body)).context.thread_id));
      };

      const answer = await service.ask(USER, { message: MESSAGE, bindings: [binding(17, 25)] }, CLIENT);

      expect(answer.status).toBe(200);
      expect(service.callsTo('/v1/ask')).toHaveLength(1);
    });

    it('takes picks beside a reply to a question when the message has words, and refuses them in an empty one', async () => {
      const reply = { question_id: 'q_1', option_id: null, free_text: null };

      const kept = await service.ask(USER, { message: 'app-prod', thread_id: THREAD, answer_to: reply, bindings: [binding(0, 8)] }, CLIENT);
      expect(kept.status).toBe(200);

      const empty = await service.ask(USER, { message: '', thread_id: THREAD, answer_to: reply, bindings: [binding(0, 8)] }, CLIENT);
      expect(empty.status).toBe(400);
      expect(refusalOf(empty).error).toMatchObject({ code: 'malformed_request', message: XBOT_USER_ERRORS.emptyMessage });
    });

    it('refuses picks in a message of blanks as an empty message, before any pick is looked at', async () => {
      const answer = await service.ask(USER, { message: '   ', bindings: [binding(0, 3, '   ')] }, CLIENT);

      expect(answer.status).toBe(400);
      expect(refusalOf(answer).error).toMatchObject({ code: 'malformed_request', message: XBOT_USER_ERRORS.emptyMessage });
    });

    it.each([
      ['seventeen picks', { bindings: Array.from({ length: 17 }, (_, i) => binding(i, i + 1, 'x')) }],
      ['a picked text over 200 characters', { bindings: [binding(0, 201, 'x'.repeat(201))] }],
      ['an empty picked text', { bindings: [binding(0, 1, '')] }],
      ['a pick that is not an object', { bindings: [{ ...binding(17, 25), type: 'measure' }] }],
      ['a negative start', { bindings: [binding(-1, 4, 'show')] }],
      ['an end past 2000', { bindings: [binding(17, 2001)] }],
      ['a start that is not a whole number', { bindings: [binding(1.5, 4, 'show')] }],
      ['a target without its platform', { bindings: [{ ...binding(17, 25), target: { item_id: ITEM, kind: null } }] }],
      ['a platform that is not a key', { bindings: [{ ...binding(17, 25), target: { item_id: ITEM, platform: 'VM ware', kind: null } }] }],
      ['an item id over 128 characters', { bindings: [binding(17, 25, 'app-prod', 'x'.repeat(129))] }],
      ['a field a pick does not have', { bindings: [{ ...binding(17, 25), confirmed: true }] }],
      ['picks that are not a list', { bindings: binding(17, 25) }],
    ])('refuses %s as a malformed message, before any key is issued', async (_what, extra) => {
      const answer = await service.ask(USER, { message: MESSAGE, ...extra }, CLIENT);

      expect(answer.status).toBe(400);
      expect(refusalOf(answer).error).toMatchObject({ code: 'malformed_request', message: XBOT_USER_ERRORS.malformed });
      expect(findTemporary).not.toHaveBeenCalled();
      expect(service.calls).toHaveLength(0);
    });

    it.each([
      ['invalid_binding', { index: 1, reason: 'text_mismatch', item_id: ITEM }],
      ['binding_not_visible', { reason: 'not_visible', bindings: [{ index: 0, item_id: ITEM }] }],
    ])('passes the agent\'s %s refusal on byte for byte, with its detail', async (code, detail) => {
      const raw = JSON.stringify({ schema_version: 'agent.ask/1', error: { code, message: 'Pick it again.', detail } });
      service.nextFetch = async (url) => new URL(url).pathname === '/v1/health'
        ? jsonResponse(200, healthWith(['bindings', 'suggest']))
        : textResponse(400, raw);

      const answer = await service.ask(USER, { message: MESSAGE, bindings: [binding(0, 4, 'show'), binding(17, 25)] }, CLIENT);

      expect(answer).toEqual({ status: 400, text: raw });
      expect(refusalOf(answer).error.detail).toEqual(detail);
    });
  });

  describe('what the agent offers (capabilities)', () => {
    it('reads the features off the agent\'s health page, without the service token', async () => {
      service.nextFetch = async () => jsonResponse(200, healthWith(['bindings', 'suggest']));

      await expect(service.capabilities()).resolves.toEqual({ schema_version: 'agent.capabilities/1', bindings: true, suggest: true });

      expect(service.calls).toHaveLength(1);
      expect(service.calls[0].url).toBe('http://127.0.0.1:8610/v1/health');
      expect(service.calls[0].init.method).toBe('GET');
      expect(JSON.stringify(service.calls[0].init.headers)).not.toContain(SERVICE_TOKEN);
    });

    it.each([
      ['only suggestions', ['suggest'], { bindings: false, suggest: true }],
      ['nothing', [], { bindings: false, suggest: false }],
      ['no list at all (an older agent)', undefined, { bindings: false, suggest: false }],
      ['a list that is not one', 'bindings,suggest', { bindings: false, suggest: false }],
      ['entries that are not words', [['bindings'], { suggest: true }], { bindings: false, suggest: false }],
    ])('offers what the agent names and nothing else: %s', async (_what, features, expected) => {
      service.nextFetch = async () => jsonResponse(200, healthWith(features));

      await expect(service.capabilities()).resolves.toEqual({ schema_version: 'agent.capabilities/1', ...expected });
    });

    it('offers nothing when something other than the agent answers at its address', async () => {
      service.nextFetch = async () => jsonResponse(200, { status: 'ok', features: ['bindings', 'suggest'] });

      await expect(service.capabilities()).resolves.toMatchObject({ bindings: false, suggest: false });
    });

    it('offers nothing while the agent does not answer, and asks again next time instead of remembering it', async () => {
      service.nextFetch = async () => {
        throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
      };
      await expect(service.capabilities()).resolves.toEqual({ schema_version: 'agent.capabilities/1', bindings: false, suggest: false });

      service.nextFetch = async () => jsonResponse(200, healthWith(['bindings', 'suggest']));
      await expect(service.capabilities()).resolves.toMatchObject({ bindings: true, suggest: true });
      expect(service.calls).toHaveLength(2);
    });

    it('offers nothing when the chat is not configured, and asks nobody', async () => {
      delete process.env['XORMON_PYXBOT_AGENT_TOKEN'];

      await expect(service.capabilities()).resolves.toMatchObject({ bindings: false, suggest: false });
      expect(service.calls).toHaveLength(0);
    });

    it('remembers the agent\'s answer for 60 s, then reads the health page again', async () => {
      service.clock = 1_790_000_000_000;
      service.nextFetch = async () => jsonResponse(200, healthWith([]));
      await service.capabilities();

      // The agent is updated meanwhile; within the minute the old answer still stands
      service.nextFetch = async () => jsonResponse(200, healthWith(['bindings', 'suggest']));
      service.clock += XBOT_CAPABILITIES_TTL_MS - 1;
      await expect(service.capabilities()).resolves.toMatchObject({ bindings: false, suggest: false });
      expect(service.calls).toHaveLength(1);

      service.clock += 1;
      await expect(service.capabilities()).resolves.toMatchObject({ bindings: true, suggest: true });
      expect(service.calls).toHaveLength(2);
      expect(XBOT_CAPABILITIES_TTL_MS).toBe(60_000);
    });

    it('forgets the agent\'s answer after it refused picks with 501, so the window reading again learns of an update', async () => {
      service.clock = 1_790_000_000_000;
      service.nextFetch = async () => jsonResponse(200, healthWith([]));
      await expect(service.capabilities()).resolves.toMatchObject({ bindings: false });

      service.nextFetch = async (url, init) => new URL(url).pathname === '/v1/health'
        ? jsonResponse(200, healthWith(['bindings', 'suggest']))
        : jsonResponse(200, messageFor(JSON.parse(String(init.body)).context.thread_id));
      // still within the minute: the remembered answer refuses the picks...
      const refused = await service.ask(USER, { message: 'app-prod', bindings: [{ type: 'object', range: { start: 0, end: 8 },
        text: 'app-prod', target: { item_id: 'k8s-ns-app-prod-c2', platform: null, kind: null } }] }, CLIENT);
      expect(refused.status).toBe(501);

      // ...and the next read goes to the agent again
      await expect(service.capabilities()).resolves.toMatchObject({ bindings: true, suggest: true });
      expect(service.callsTo('/v1/health')).toHaveLength(2);
    });
  });

  describe('suggestions while the person types', () => {
    const DRAFT = '7f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f';
    const BODY = {
      thread_id: THREAD,
      draft_id: DRAFT,
      request_id: 14,
      fragment: 'ap',
      range: { start: 9, end: 11 },
      mode: 'auto',
      name_op: 'prefix',
      filter: { scope: 'last_answer', platform: null, kind: null, class: null },
      selected: null,
    };

    function suggestionsFor() {
      const state = (over: Record<string, unknown>) => ({
        state: 'ok', reason: null, searched: null, read: null, total: null, turn_seq: null, name_filter: null, ...over,
      });
      return {
        schema_version: 'agent.suggest/1',
        draft_id: DRAFT,
        request_id: 14,
        range: { start: 9, end: 11 },
        suggestions: [
          {
            type: 'object',
            label: 'app-prod',
            insert_text: 'app-prod',
            target: { item_id: 'k8s-ns-app-prod-c1', platform: 'kubernetes', kind: 'namespace', class: 'container' },
            labels: { platform_label: 'Kubernetes', kind_label: 'Namespace', class_label: 'Container' },
            parent: { item_id: 'k8s-cluster-c1', name: 'cluster-one', kind: 'cluster' },
            distinguish: ['Namespace', 'Kubernetes', 'cluster-one'],
            ui_path: '/container/kubernetes/namespace?item_id=k8s-ns-app-prod-c1',
            source: 'last_answer',
            match: { field: 'name', op: 'prefix', text: 'ap' },
            ref: 'o_3',
          },
        ],
        sources: {
          last_answer: state({ searched: 80, turn_seq: 4 }),
          thread: state({ state: 'empty', searched: 6 }),
          ng: state({ state: 'skipped', reason: 'scope' }),
        },
        partial: false,
      };
    }

    function suggestRefusal(code: string, message: string) {
      return { schema_version: 'agent.suggest/1', error: { code, message } };
    }

    function xbotSuggesting(answer: () => Promise<globalThis.Response>, features: unknown = ['bindings', 'suggest']) {
      return async (url: string) => new URL(url).pathname === '/v1/health' ? jsonResponse(200, healthWith(features)) : answer();
    }

    function refusedBeforeAnything(answer: XbotAnswer) {
      expect(findTemporary).not.toHaveBeenCalled();
      expect(generateApiKey).not.toHaveBeenCalled();
      expect(service.callsTo('/v1/suggest')).toHaveLength(0);
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:suggest#/$defs/SuggestError');
      validate(refusalOf(answer));
      expect(validate.errors ?? []).toEqual([]);
    }

    beforeEach(() => {
      findTemporary.mockResolvedValue({ api_key: NG_KEY, expiration: new Date(Date.now() + 50 * 60 * 1000) });
      countTemporary.mockResolvedValue(0);
      service.nextFetch = xbotSuggesting(async () => jsonResponse(200, suggestionsFor()));
    });

    it('posts one request to /v1/suggest with the service token, in the shape the agent suggest schema accepts', async () => {
      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(200);
      const posts = service.callsTo('/v1/suggest');
      expect(posts).toHaveLength(1);
      expect(posts[0].url).toBe('http://127.0.0.1:8610/v1/suggest');
      expect(posts[0].init.method).toBe('POST');
      expect(posts[0].init.headers).toMatchObject({ Authorization: `Bearer ${SERVICE_TOKEN}`, 'Content-Type': 'application/json' });

      const sent = service.lastSentTo('/v1/suggest');
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:suggest');
      validate(sent);
      expect(validate.errors ?? []).toEqual([]);
      const { thread_id: _thread, ...asked } = BODY;
      expect(sent.suggest).toEqual(asked);
      expect(sent.context).toMatchObject({ thread_id: THREAD, turn_seq: null, channel: 'chat', user_id: 7, group_ids: [3, 1] });
    });

    it('asks no model: the credentials carry the thread key alone, and the model settings are not even read', async () => {
      await service.suggest(USER, BODY, CLIENT);

      expect(service.lastSentTo('/v1/suggest').credentials).toEqual({ ng_api_key: NG_KEY, ng_base_url: null, model: null });
      expect(readSettings).not.toHaveBeenCalled();
    });

    it('reuses the thread\'s key: a key press issues none and counts none', async () => {
      await service.suggest(USER, BODY, CLIENT);

      expect(findTemporary).toHaveBeenCalledWith(7, threadKeyLabel(THREAD));
      expect(generateApiKey).not.toHaveBeenCalled();
      expect(countTemporary).not.toHaveBeenCalled();
    });

    it('issues the thread\'s first key while the person holds fewer than 20 live chat keys', async () => {
      findTemporary.mockResolvedValue(null);
      countTemporary.mockResolvedValue(SUGGEST_KEY_LIMIT - 1);
      generateApiKey.mockResolvedValue({ api_key: NG_KEY });

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(200);
      expect(countTemporary).toHaveBeenCalledWith(7, 'xbot chat · ');
      expect(generateApiKey).toHaveBeenCalledWith(7, expect.any(Number), threadKeyLabel(THREAD), true);
      expect(SUGGEST_KEY_LIMIT).toBe(20);
    });

    it('refuses with 429 and issues no key once the person holds 20 live chat keys', async () => {
      findTemporary.mockResolvedValue(null);
      countTemporary.mockResolvedValue(SUGGEST_KEY_LIMIT);

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(429);
      expect(answer.headers).toEqual({ 'Retry-After': '1' });
      expect(refusalOf(answer)).toEqual(suggestRefusal('rate_limited', XBOT_USER_ERRORS.rateLimited));
      expect(generateApiKey).not.toHaveBeenCalled();
      expect(service.callsTo('/v1/suggest')).toHaveLength(0);
    });

    it('gives two racing first requests of one thread at most two keys under its label, and closing drops both', async () => {
      findTemporary.mockResolvedValue(null);
      generateApiKey.mockResolvedValue({ api_key: NG_KEY });
      (ApiKey.deleteTemporary as jest.Mock).mockResolvedValue(2);

      await Promise.all([service.suggest(USER, BODY, CLIENT), service.suggest(USER, { ...BODY, request_id: 15 }, CLIENT)]);

      expect(generateApiKey.mock.calls.length).toBeLessThanOrEqual(2);
      for (const call of generateApiKey.mock.calls) {
        expect(call[2]).toBe(threadKeyLabel(THREAD));
      }
      await service.closeThread(7, THREAD);
      expect(ApiKey.deleteTemporary).toHaveBeenCalledWith(7, threadKeyLabel(THREAD));
    });

    it('passes the agent\'s answer on byte for byte', async () => {
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:suggest#/$defs/SuggestResponse');
      validate(suggestionsFor());
      expect(validate.errors ?? []).toEqual([]);
      const raw = `${JSON.stringify(suggestionsFor(), null, 3)}\n`;
      service.nextFetch = xbotSuggesting(async () => textResponse(200, raw));

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer).toEqual({ status: 200, text: raw });
    });

    it('lets ten requests of one person through at once and refuses the rest of that second with 429 and Retry-After', async () => {
      service.clock = 1_790_000_000_000;
      const answers: XbotAnswer[] = [];
      for (let i = 0; i < 12; i += 1) {
        answers.push(await service.suggest(USER, { ...BODY, request_id: i + 1 }, CLIENT));
      }

      expect(answers.map((answer) => answer.status)).toEqual([...Array(10).fill(200), 429, 429]);
      expect(answers[10].headers).toEqual({ 'Retry-After': '1' });
      expect(refusalOf(answers[11])).toEqual(suggestRefusal('rate_limited', XBOT_USER_ERRORS.rateLimited));
      expect(service.callsTo('/v1/suggest')).toHaveLength(10);
      expect(SUGGEST_RATE).toEqual({ perSecond: 5, burst: 10 });
    });

    it('after a burst, takes five requests a second and refuses the sixth', async () => {
      service.clock = 1_790_000_000_000;
      for (let i = 0; i < SUGGEST_RATE.burst; i += 1) {
        await service.suggest(USER, BODY, CLIENT);
      }

      service.clock += 1000;
      const statuses: number[] = [];
      for (let i = 0; i < 6; i += 1) {
        statuses.push((await service.suggest(USER, BODY, CLIENT)).status);
      }

      expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    });

    it('counts twelve requests spread over one second after a burst: four through, eight refused', async () => {
      const start = 1_790_000_000_000;
      service.clock = start;
      for (let i = 0; i < SUGGEST_RATE.burst; i += 1) {
        await service.suggest(USER, BODY, CLIENT);
      }

      const statuses: number[] = [];
      for (let i = 0; i < 12; i += 1) {
        service.clock = start + Math.round((i * 1000) / 12);
        statuses.push((await service.suggest(USER, BODY, CLIENT)).status);
      }

      expect(statuses.filter((status) => status === 429)).toHaveLength(8);
      expect(statuses.filter((status) => status === 200)).toHaveLength(4);
    });

    it('keeps one bucket per person: another person is not slowed down', async () => {
      service.clock = 1_790_000_000_000;
      for (let i = 0; i < SUGGEST_RATE.burst + 1; i += 1) {
        await service.suggest(USER, BODY, CLIENT);
      }

      const other = await service.suggest({ ...USER, user_id: 8 }, BODY, CLIENT);

      expect(other.status).toBe(200);
    });

    it('does not count a request it refused as malformed', async () => {
      service.clock = 1_790_000_000_000;
      for (let i = 0; i < 20; i += 1) {
        await service.suggest(USER, { ...BODY, fragment: '' }, CLIENT);
      }

      expect((await service.suggest(USER, BODY, CLIENT)).status).toBe(200);
    });

    it('says an agent without the route needs updating (501), and forgets what it knew about the agent', async () => {
      service.clock = 1_790_000_000_000;
      service.nextFetch = xbotSuggesting(async () => textResponse(404, '{"detail":"Not Found"}'));

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(501);
      expect(refusalOf(answer)).toEqual(suggestRefusal('unsupported', XBOT_USER_ERRORS.suggestNotOffered));
      await service.capabilities();
      expect(service.callsTo('/v1/health')).toHaveLength(2);
    });

    it('refuses with 501 before issuing a key when the agent says it does not suggest', async () => {
      findTemporary.mockResolvedValue(null);
      service.nextFetch = xbotSuggesting(async () => jsonResponse(200, suggestionsFor()), ['bindings']);

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(501);
      expect(refusalOf(answer)).toEqual(suggestRefusal('unsupported', XBOT_USER_ERRORS.suggestNotOffered));
      expect(findTemporary).not.toHaveBeenCalled();
      expect(generateApiKey).not.toHaveBeenCalled();
      expect(service.callsTo('/v1/suggest')).toHaveLength(0);
    });

    it('says the agent is unavailable when it cannot be reached, in the suggest envelope', async () => {
      service.nextFetch = async () => {
        throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
      };

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(503);
      expect(refusalOf(answer)).toEqual(suggestRefusal('unavailable', XBOT_USER_ERRORS.unavailable));
      const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:suggest#/$defs/SuggestError');
      validate(refusalOf(answer));
      expect(validate.errors ?? []).toEqual([]);
    });

    it('gives up after 3 seconds with a timeout refusal: the person is typing, not waiting', async () => {
      // the health page answers; the suggestions never come
      await service.capabilities();
      jest.useFakeTimers({ doNotFake: ['nextTick', 'queueMicrotask'] });
      service.nextFetch = (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })));
        });

      const pending = service.suggest(USER, BODY, CLIENT);
      await jest.advanceTimersByTimeAsync(XBOT_SUGGEST_TIMEOUT_MS);
      const answer = await pending;

      expect(XBOT_SUGGEST_TIMEOUT_MS).toBe(3_000);
      expect(answer.status).toBe(504);
      expect(refusalOf(answer)).toEqual(suggestRefusal('timeout', XBOT_USER_ERRORS.suggestTimeout));
    });

    it('passes an agent refusal on as the agent wrote it, with its status', async () => {
      const raw = JSON.stringify(suggestRefusal('unsupported', 'Suggestions of measures are not offered yet; objects only.'));
      service.nextFetch = xbotSuggesting(async () => textResponse(400, raw));

      await expect(service.suggest(USER, { ...BODY, mode: 'measures' }, CLIENT)).resolves.toEqual({ status: 400, text: raw });
    });

    it.each([401, 403])('reads HTTP %i from the agent as Nest set up wrongly, never as the agent\'s words', async (status) => {
      service.nextFetch = xbotSuggesting(async () => textResponse(status, JSON.stringify(suggestRefusal('unauthorized', 'Missing or wrong bearer token.'))));

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(503);
      expect(refusalOf(answer)).toEqual(suggestRefusal('not_configured', XBOT_USER_ERRORS.notConfigured));
      expect(logged.join('\n')).toContain('process manager started with Nest');
    });

    it('never passes on an answer that quotes a credential of the request', async () => {
      for (const secret of [NG_KEY, SERVICE_TOKEN]) {
        const leaky = suggestionsFor();
        leaky.suggestions[0].label = secret;
        service.nextFetch = xbotSuggesting(async () => jsonResponse(200, leaky));

        const answer = await service.suggest(USER, BODY, CLIENT);

        expect(answer.status).toBe(502);
        expect(refusalOf(answer).error.code).toBe('bad_response');
        expect(answer.text).not.toContain(secret);
      }
    });

    it('does not pass on an answer larger than 16 KB', async () => {
      const large = { ...suggestionsFor(), padding: 'x'.repeat(MAX_SUGGEST_ANSWER_BYTES) };
      service.nextFetch = xbotSuggesting(async () => jsonResponse(200, large));

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(502);
      expect(refusalOf(answer)).toEqual(suggestRefusal('bad_response', XBOT_USER_ERRORS.badResponse));
    });

    it('answers with its own refusal when the agent sends neither suggestions nor a refusal', async () => {
      service.nextFetch = xbotSuggesting(async () => jsonResponse(200, messageFor(THREAD)));

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(502);
      expect(refusalOf(answer)).toEqual(suggestRefusal('bad_response', XBOT_USER_ERRORS.badResponse));
    });

    it.each([
      ['no body at all', undefined],
      ['a field the editor does not send', { ...BODY, message: 'show cpu app-prod' }],
      ['no thread', (({ thread_id: _thread, ...rest }) => rest)(BODY)],
      ['a thread id that is not one', { ...BODY, thread_id: 'thread-1' }],
      ['a draft id that is not one', { ...BODY, draft_id: 'draft-1' }],
      ['a request number of 0', { ...BODY, request_id: 0 }],
      ['a request number over nine digits', { ...BODY, request_id: 1_000_000_000 }],
      ['an empty fragment', { ...BODY, fragment: '' }],
      ['a fragment over 200 characters', { ...BODY, fragment: 'x'.repeat(201) }],
      ['a range past 2000', { ...BODY, range: { start: 1990, end: 2001 } }],
      ['a mode the agent does not know', { ...BODY, mode: 'properties' }],
      ['a name operation the agent does not know', { ...BODY, name_op: 'like' }],
      ['a filter without its class', { ...BODY, filter: { scope: 'all', platform: null, kind: null } }],
      ['a scope the agent does not know', { ...BODY, filter: { ...BODY.filter, scope: 'page' } }],
      ['a platform that is not a key', { ...BODY, filter: { ...BODY.filter, platform: 'VM ware' } }],
      ['a selected object with a field it does not have', { ...BODY, selected: { item_id: 'x', platform: null, kind: null, name: 'x' } }],
      ['a body over 8 KB', { ...BODY, filter: { ...BODY.filter, platform: 'p'.repeat(MAX_SUGGEST_BODY_BYTES) } }],
    ])('refuses %s before any key is issued', async (_what, body) => {
      const answer = await service.suggest(USER, body, CLIENT);

      expect(answer.status).toBe(400);
      expect(refusalOf(answer).error).toMatchObject({ code: 'malformed_request', message: XBOT_USER_ERRORS.malformed });
      expect(refusalOf(answer).schema_version).toBe('agent.suggest/1');
      refusedBeforeAnything(answer);
    });

    it('refuses a fragment with a lone surrogate before any key: the agent could not search for it', async () => {
      const answer = await service.suggest(USER, { ...BODY, fragment: 'a\ud83d' }, CLIENT);

      expect(answer.status).toBe(400);
      expect(refusalOf(answer).error).toEqual({ code: 'malformed_request', message: XBOT_USER_ERRORS.malformedText });
      refusedBeforeAnything(answer);
    });

    it('takes a picked object as a hint and a filter by keys, as the editor sends them', async () => {
      const body = {
        ...BODY,
        name_op: 'eq',
        filter: { scope: 'all', platform: 'kubernetes', kind: 'namespace', class: 'container' },
        selected: { item_id: 'k8s-ns-app-prod-c1', platform: 'kubernetes', kind: null },
      };

      const answer = await service.suggest(USER, body, CLIENT);

      expect(answer.status).toBe(200);
      expect(service.lastSentTo('/v1/suggest').suggest).toMatchObject({ name_op: 'eq', filter: body.filter, selected: body.selected });
    });

    it('is not configured without the service token, and issues no key', async () => {
      delete process.env['XORMON_PYXBOT_AGENT_TOKEN'];

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(503);
      expect(refusalOf(answer)).toEqual(suggestRefusal('not_configured', XBOT_USER_ERRORS.notConfigured));
      expect(findTemporary).not.toHaveBeenCalled();
      expect(service.calls).toHaveLength(0);
    });

    it('answers with its own refusal when the key cannot be issued, without logging the failure text', async () => {
      findTemporary.mockResolvedValue(null);
      generateApiKey.mockRejectedValue(new Error(`duplicate key (api_key)=(${NG_KEY})`));

      const answer = await service.suggest(USER, BODY, CLIENT);

      expect(answer.status).toBe(500);
      expect(refusalOf(answer)).toEqual(suggestRefusal('internal_error', XBOT_USER_ERRORS.keyFailed));
      expect(service.callsTo('/v1/suggest')).toHaveLength(0);
    });
  });
});

describe('modelConfigOf', () => {
  it('renames the settings fields and sends an empty key or project as null', () => {
    expect(modelConfigOf({ enabled: false, provider: 'ollama', model: 'qwen3', endpoint: 'http://host:11434/api/chat', apiKey: '' })).toEqual({
      provider: 'ollama',
      model: 'qwen3',
      endpoint: 'http://host:11434/api/chat',
      api_key: null,
      project_id: null,
      enabled: false,
      source: 'ng-settings',
    });
  });

  it('keeps a project id when there is one', () => {
    expect(modelConfigOf({ ...SETTINGS, projectId: 'proj-1' })?.project_id).toBe('proj-1');
  });

  it('gives no model at all when the provider, the model or the endpoint is blank', () => {
    expect(modelConfigOf({ enabled: false, provider: '', model: '', endpoint: '', apiKey: '' })).toBeNull();
    expect(modelConfigOf({ ...SETTINGS, provider: '' })).toBeNull();
    expect(modelConfigOf({ ...SETTINGS, model: '  ' })).toBeNull();
    expect(modelConfigOf({ ...SETTINGS, endpoint: '' })).toBeNull();
  });

  it('keeps a switched-off chat as it is, so the agent can say it is switched off', () => {
    expect(modelConfigOf({ ...SETTINGS, enabled: false })).toMatchObject({ provider: 'openai', enabled: false });
  });

  it('passes a Claude model on as it is: the provider key, the Messages API address and the key', () => {
    const claude = modelConfigOf({ ...SETTINGS, provider: 'anthropic', model: 'claude-opus-5-5',
      endpoint: 'https://api.anthropic.com/v1/messages' });
    expect(claude).toEqual({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
      endpoint: 'https://api.anthropic.com/v1/messages',
      api_key: MODEL_KEY,
      project_id: null,
      enabled: true,
      source: 'ng-settings',
    });
    const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:credentials');
    expect(validate({ ng_api_key: 'x'.repeat(32), ng_base_url: null, model: claude })).toBe(true);
  });

  it('does not pass the Anthropic Workspace ID on yet, because the agent refuses a model field it does not know', () => {
    const workspaceId = 'wrkspc_011CZkZaBF1tNoB5wlCeusgy';
    const claude = modelConfigOf({ ...SETTINGS, provider: 'anthropic', model: 'claude-opus-5-5',
      endpoint: 'https://api.anthropic.com/v1/messages', workspaceId });
    expect(JSON.stringify(claude)).not.toContain(workspaceId);
    const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:credentials');
    expect(validate({ ng_api_key: 'x'.repeat(32), ng_base_url: null, model: claude })).toBe(true);
    // fails once the agent schema takes the field: then modelConfigOf should send it
    expect(validate({ ng_api_key: 'x'.repeat(32), ng_base_url: null, model: { ...claude, workspace_id: workspaceId } })).toBe(false);
  });
});

describe('clientOf', () => {
  const headers = (values: Record<string, string>) => (name: string) => values[name];

  it('takes a request that does not name itself for the NG page', () => {
    expect(clientOf(headers({}))).toEqual({ kind: 'ng-ui', name: null, version: null });
    expect(clientOf(headers({ 'x-xbot-client': 'dev' }))).toEqual({ kind: 'ng-ui', name: null, version: null });
  });

  it('lets the measuring harness name itself', () => {
    expect(
      clientOf(headers({ 'x-xbot-client': 'Harness', 'x-xbot-client-name': 'followup-eval', 'x-xbot-client-version': '6' })),
    ).toEqual({ kind: 'harness', name: 'followup-eval', version: '6' });
  });
});
