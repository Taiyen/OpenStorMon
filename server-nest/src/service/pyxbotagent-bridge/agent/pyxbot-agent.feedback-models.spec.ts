// The agent is a canned fetch, no network/DB; afterEach below checks the service token never hits a log line.
jest.mock('../../configuration/llmSettings', () => ({ readLlmSettings: jest.fn() }));
jest.mock('../../public/ApiKey', () => ({ ApiKey: {} }));
jest.mock('../../configuration/PM', () => ({ PM: { isRunning: jest.fn(), isMasterBackend: jest.fn() } }));
jest.mock('../../users/User', () => ({ User: { getUserByRequest: jest.fn() } }));

import { HttpException, HttpStatus, Logger } from '@nestjs/common';
import { User } from '../../users/User';
import { PyxbotAgentKeysService } from './pyxbot-agent-keys.service';
import { PyxbotAgentController } from './pyxbot-agent.controller';
import { PyxbotAgentService, XBOT_USER_ERRORS, recommendedModelsOf } from './pyxbot-agent.service';
import { FEEDBACK_SCHEMA_VERSION, MODELS_SCHEMA_VERSION, XbotAnswer } from './pyxbot-agent.types';

const getUserByRequest = User.getUserByRequest as jest.Mock;

const SERVICE_TOKEN = 'service-token-for-tests-0123456789';
const THREAD = '3f2b8c1e-7a9d-4e21-8b6f-2d4c9e0a1b33';
const USER = { user_id: 7, timezone: 'Europe/Prague', groups: [{ group_id: 3 }] };
const CLIENT = { kind: 'ng-ui' as const, name: null, version: null };
const RECEIPT = { schema_version: FEEDBACK_SCHEMA_VERSION, recorded: true };

function jsonResponse(status: number, body: unknown): globalThis.Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function bodyOf(answer: XbotAnswer): any {
  return JSON.parse(answer.text);
}

class TestableXbot extends PyxbotAgentService {
  public calls: { url: string; init: RequestInit }[] = [];
  public nextFetch: (url: string, init: RequestInit) => Promise<globalThis.Response> = async () => jsonResponse(200, RECEIPT);

  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    this.calls.push({ url, init });
    return this.nextFetch(url, init);
  }

  sent(index = 0) {
    return JSON.parse(String(this.calls[index].init.body));
  }
}

class RecordingService {
  public rated: unknown[] = [];
  async feedback(_user: unknown, body: unknown): Promise<XbotAnswer> {
    this.rated.push(body);
    return { status: 200, text: JSON.stringify(RECEIPT) };
  }
  async recommendedModels() {
    return { schema_version: MODELS_SCHEMA_VERSION, models: [{ provider: 'openai', model: 'gpt-4.1' }] };
  }
}

function fakeResponse() {
  const sent: { status?: number; body?: string; headers: Record<string, string> } = { headers: {} };
  const response: any = {
    status(code: number) { sent.status = code; return response; },
    set(name: string, value: string) { sent.headers[name] = value; return response; },
    type() { return response; },
    send(body: string) { sent.body = body; return response; },
  };
  return { response, sent };
}

const REQUEST: any = { header: () => undefined };

const ENV_NAMES = ['XORMON_PYXBOT_AGENT_TOKEN', 'DB_DATABASE', 'NODE_ENV'];

describe('ratings and recommended models of the XBot agent', () => {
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
    process.env['NODE_ENV'] = 'development';

    jest.resetAllMocks();
    getUserByRequest.mockResolvedValue(USER);
    logged = [];
    const record = (...args: unknown[]) => {
      logged.push(args.map(String).join(' '));
    };
    jest.spyOn(Logger.prototype, 'log').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(record);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(record);
    service = new TestableXbot(new PyxbotAgentKeysService());
  });

  afterEach(() => {
    expect(logged.join('\n')).not.toContain(SERVICE_TOKEN);
    jest.restoreAllMocks();
    for (const name of ENV_NAMES) {
      if (savedEnv[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = savedEnv[name];
      }
    }
  });

  describe('the rating door', () => {
    it('in production (NODE_ENV=production) there is no door: 404 before the login is looked at', async () => {
      process.env['NODE_ENV'] = 'production';
      const recording = new RecordingService();
      const controller = new PyxbotAgentController(recording as unknown as PyxbotAgentService);
      const { response } = fakeResponse();

      const refused = await controller.feedback(REQUEST, response, { thread_id: THREAD, turn: 2, verdict: 'wrong' }).then(() => null, (err) => err);

      expect(refused).toBeInstanceOf(HttpException);
      expect((refused as HttpException).getStatus()).toBe(HttpStatus.NOT_FOUND);
      expect(getUserByRequest).not.toHaveBeenCalled();
      expect(recording.rated).toEqual([]);
    });

    it('outside production a logged-in person reaches it, and the agent\'s receipt comes back as it came', async () => {
      const recording = new RecordingService();
      const controller = new PyxbotAgentController(recording as unknown as PyxbotAgentService);
      const { response, sent } = fakeResponse();

      await controller.feedback(REQUEST, response, { thread_id: THREAD, turn: 2, verdict: 'wrong', note: 'CPU, not memory' });

      expect(getUserByRequest).toHaveBeenCalled();
      expect(recording.rated).toEqual([{ thread_id: THREAD, turn: 2, verdict: 'wrong', note: 'CPU, not memory' }]);
      expect(sent.status).toBe(200);
      expect(JSON.parse(sent.body)).toEqual(RECEIPT);
      expect(sent.headers['Cache-Control']).toBe('no-store');
    });

    it('without a login the door refuses with 401 and asks the agent nothing', async () => {
      getUserByRequest.mockResolvedValue(null);
      const recording = new RecordingService();
      const controller = new PyxbotAgentController(recording as unknown as PyxbotAgentService);
      const { response } = fakeResponse();

      const refused = await controller.feedback(REQUEST, response, { thread_id: THREAD, turn: 2, verdict: 'correct' }).then(() => null, (err) => err);

      expect((refused as HttpException).getStatus()).toBe(HttpStatus.UNAUTHORIZED);
      expect(recording.rated).toEqual([]);
    });

    it('files who rates which answer: the call context of the thread, the turn, the verdict and the note', async () => {
      const answer = await service.feedback(USER, { thread_id: THREAD, turn: 3, verdict: 'wrong', note: '  should be the peak  ' }, CLIENT);

      expect(answer.status).toBe(200);
      expect(bodyOf(answer)).toEqual(RECEIPT);
      expect(service.calls).toHaveLength(1);
      expect(service.calls[0].url).toBe('http://127.0.0.1:8610/v1/feedback');
      expect((service.calls[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${SERVICE_TOKEN}`);
      const sent = service.sent();
      expect(sent.schema_version).toBe(FEEDBACK_SCHEMA_VERSION);
      expect(sent.turn).toBe(3);
      expect(sent.verdict).toBe('wrong');
      expect(sent.note).toBe('should be the peak');
      expect(sent.context.user_id).toBe(7);
      expect(sent.context.thread_id).toBe(THREAD);
      expect(sent.context.installation_id).toBe('lab-40');
      // Filing a rating reads nothing: no NG key and no model settings travel.
      expect(sent.credentials).toBeUndefined();
    });

    it('an empty note is no note (null), not an empty sentence', async () => {
      await service.feedback(USER, { thread_id: THREAD, turn: 1, verdict: 'correct', note: '' }, CLIENT);
      expect(service.sent().note).toBeNull();
    });

    it('a rating that is not one is refused by Nest in the rating envelope, and the agent is not asked', async () => {
      for (const body of [
        { thread_id: 'not-a-thread', turn: 1, verdict: 'wrong' },
        { thread_id: THREAD, turn: 0, verdict: 'wrong' },
        { thread_id: THREAD, turn: 1, verdict: 'maybe' },
        { thread_id: THREAD, turn: 1, verdict: 'wrong', note: 'x'.repeat(501) },
        { thread_id: THREAD, turn: 1, verdict: 'wrong', extra: true },
      ]) {
        const answer = await service.feedback(USER, body, CLIENT);
        expect(answer.status).toBe(400);
        expect(bodyOf(answer).schema_version).toBe(FEEDBACK_SCHEMA_VERSION);
        expect(bodyOf(answer).error.code).toBe('malformed_request');
        expect(bodyOf(answer).error.message).toBe(XBOT_USER_ERRORS.feedbackMalformed);
      }
      expect(service.calls).toHaveLength(0);
    });

    it('the agent\'s own "no such turn" (404 in the rating envelope) goes through; a bare 404 is an older agent without the door', async () => {
      const unknownTurn = { schema_version: FEEDBACK_SCHEMA_VERSION, error: { code: 'not_found', message: 'That answer is no longer held, so it cannot be rated.' } };
      service.nextFetch = async () => jsonResponse(404, unknownTurn);
      const passed = await service.feedback(USER, { thread_id: THREAD, turn: 9, verdict: 'wrong' }, CLIENT);
      expect(passed.status).toBe(404);
      expect(bodyOf(passed)).toEqual(unknownTurn);

      service.nextFetch = async () => new Response('Not Found', { status: 404 });
      const older = await service.feedback(USER, { thread_id: THREAD, turn: 9, verdict: 'wrong' }, CLIENT);
      expect(older.status).toBe(501);
      expect(bodyOf(older).error.code).toBe('unsupported');
      expect(bodyOf(older).error.message).toBe(XBOT_USER_ERRORS.feedbackNotOffered);
    });

    it('a refused service token is Nest\'s setup (503), a timeout 504, and an answer that is neither receipt nor refusal 502', async () => {
      service.nextFetch = async () => jsonResponse(401, { detail: 'bad token' });
      expect((await service.feedback(USER, { thread_id: THREAD, turn: 1, verdict: 'wrong' }, CLIENT)).status).toBe(503);

      service.nextFetch = async () => { const err = new Error('aborted'); throw err; };
      const unreachable = await service.feedback(USER, { thread_id: THREAD, turn: 1, verdict: 'wrong' }, CLIENT);
      expect(unreachable.status).toBe(503);
      expect(bodyOf(unreachable).error.code).toBe('unavailable');

      service.nextFetch = async () => jsonResponse(200, { schema_version: FEEDBACK_SCHEMA_VERSION, recorded: false });
      expect((await service.feedback(USER, { thread_id: THREAD, turn: 1, verdict: 'wrong' }, CLIENT)).status).toBe(502);
    });
  });

  describe('the recommended models', () => {
    it('passes on one model per provider from the agent\'s profiles, asked with the service token', async () => {
      service.nextFetch = async () => jsonResponse(200, {
        schema_version: MODELS_SCHEMA_VERSION,
        models: [
          { provider: 'openai', model: 'gpt-4.1' },
          { provider: 'ollama', model: 'qwen3:32b' },
          { provider: 'openai', model: 'gpt-4o' },
        ],
      });

      const models = await service.recommendedModels();

      expect(models).toEqual({
        schema_version: MODELS_SCHEMA_VERSION,
        models: [{ provider: 'openai', model: 'gpt-4.1' }, { provider: 'ollama', model: 'qwen3:32b' }],
        providers: [],
      });
      expect(service.calls[0].url).toBe('http://127.0.0.1:8610/v1/models');
      expect(service.calls[0].init.method).toBe('GET');
      expect((service.calls[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${SERVICE_TOKEN}`);
    });

    it('an older agent without the route, an unreachable agent or a wrong answer give an empty list, never an error', async () => {
      service.nextFetch = async () => new Response('Not Found', { status: 404 });
      expect((await service.recommendedModels()).models).toEqual([]);

      service.nextFetch = async () => { throw new Error('connect ECONNREFUSED'); };
      expect((await service.recommendedModels()).models).toEqual([]);

      service.nextFetch = async () => jsonResponse(500, { error: 'boom' });
      expect((await service.recommendedModels()).models).toEqual([]);

      service.nextFetch = async () => jsonResponse(200, { schema_version: 'agent.something/1', models: [{ provider: 'openai', model: 'gpt-4.1' }] });
      expect((await service.recommendedModels()).models).toEqual([]);
    });

    it('without a configured agent the list is empty and nothing is asked', async () => {
      delete process.env['XORMON_PYXBOT_AGENT_TOKEN'];
      expect((await service.recommendedModels()).models).toEqual([]);
      expect(service.calls).toHaveLength(0);
    });

    it('passes on, per provider, the recommendation and the measured models the Model menu marks', async () => {
      service.nextFetch = async () => jsonResponse(200, {
        schema_version: MODELS_SCHEMA_VERSION,
        models: [{ provider: 'openai', model: 'gpt-4.1' }],
        providers: [
          { provider: 'openai', recommended: 'gpt-4.1', models: ['gpt-4.1', ' gpt-4o-mini ', 7, ''] },
          { provider: 'anthropic', recommended: null, models: ['claude-sonnet-5'] },
          { provider: 'openai', recommended: 'gpt-4o', models: [] },
          'deepseek',
        ],
      });

      expect((await service.recommendedModels()).providers).toEqual([
        { provider: 'openai', recommended: 'gpt-4.1', models: ['gpt-4.1', 'gpt-4o-mini'] },
        { provider: 'anthropic', recommended: null, models: ['claude-sonnet-5'] },
      ]);
    });

    it('keeps only entries that name both a provider and a model', () => {
      expect(recommendedModelsOf({
        schema_version: MODELS_SCHEMA_VERSION,
        models: [{ provider: 'openai' }, { provider: '', model: 'x' }, { provider: 'anthropic', model: ' claude-sonnet-4-5 ' }, 'gpt-4.1'],
      })).toEqual([{ provider: 'anthropic', model: 'claude-sonnet-4-5' }]);
    });

    it('the route needs a login, and answers whatever the service found', async () => {
      const controller = new PyxbotAgentController(new RecordingService() as unknown as PyxbotAgentService);
      expect(await controller.models(REQUEST)).toEqual({ schema_version: MODELS_SCHEMA_VERSION, models: [{ provider: 'openai', model: 'gpt-4.1' }] });

      getUserByRequest.mockResolvedValue(null);
      const refused = await controller.models(REQUEST).then(() => null, (err) => err);
      expect((refused as HttpException).getStatus()).toBe(HttpStatus.UNAUTHORIZED);
    });
  });

  describe('the Model menu list', () => {
    const readLlmSettings = jest.requireMock('../../configuration/llmSettings').readLlmSettings as jest.Mock;
    const SAVED_KEY = 'sk-saved-key-0123456789';
    const TYPED_KEY = 'sk-typed-key-0123456789';
    let providerCalls: { url: string; headers: Record<string, string> }[];

    beforeEach(() => {
      providerCalls = [];
      readLlmSettings.mockResolvedValue({ provider: 'openai', apiKey: SAVED_KEY, model: 'gpt-4o-mini', endpoint: '', enabled: true });
      service.nextFetch = async () => jsonResponse(200, {
        schema_version: MODELS_SCHEMA_VERSION, models: [],
        providers: [{ provider: 'openai', recommended: 'gpt-4.1', models: ['gpt-4.1'] }],
      });
      jest.spyOn(global, 'fetch').mockImplementation(async (url, init) => {
        providerCalls.push({ url: String(url), headers: (init?.headers ?? {}) as Record<string, string> });
        return jsonResponse(200, { data: [{ id: 'gpt-4o' }, { id: 'gpt-4.1' }] });
      });
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('asks the provider with the key typed in the form and marks the agent\'s models', async () => {
      const list = await service.listModels({ provider: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions', apiKey: TYPED_KEY });
      expect(providerCalls[0].headers.Authorization).toBe(`Bearer ${TYPED_KEY}`);
      expect(list.models).toEqual([
        { id: 'gpt-4.1', measured: true, recommended: true },
        { id: 'gpt-4o', measured: false, recommended: false },
      ]);
    });

    it('without a typed key uses the saved one, but only for the saved provider', async () => {
      await service.listModels({ provider: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions' });
      expect(providerCalls[0].headers.Authorization).toBe(`Bearer ${SAVED_KEY}`);

      await service.listModels({ provider: 'deepseek', endpoint: 'https://api.deepseek.com/chat/completions', apiKey: null });
      expect(providerCalls[1].url).toBe('https://api.deepseek.com/models');
      expect(providerCalls[1].headers.Authorization).toBeUndefined();
    });

    it('asks nothing without a provider or an endpoint', async () => {
      const list = await service.listModels({ provider: 'openai' });
      expect(list.error?.code).toBe('failed');
      expect(providerCalls).toHaveLength(0);
    });
  });
});
