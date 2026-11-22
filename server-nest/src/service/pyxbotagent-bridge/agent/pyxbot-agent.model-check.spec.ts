// afterEach below checks that neither the model key nor the service token ever reaches a log line.
jest.mock('../../configuration/llmSettings', () => ({ readLlmSettings: jest.fn() }));
jest.mock('../../public/ApiKey', () => ({
  ApiKey: {
    findTemporary: jest.fn(),
    extendTemporary: jest.fn(),
    generateApiKey: jest.fn(),
    deleteTemporary: jest.fn(),
    deleteExpiredTemporary: jest.fn(),
  },
}));
jest.mock('../../configuration/PM', () => ({
  PM: { isRunning: jest.fn(), isMasterBackend: jest.fn() },
}));
jest.mock('../../users/User', () => ({ User: { getUserByRequest: jest.fn() } }));

import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { readLlmSettings } from '../../configuration/llmSettings';
import { ApiKey } from '../../public/ApiKey';
import { AdminGuard } from '../../../guard/admin.guard';
import { writeXbotStatus } from './pyxbot-agent-install';
import { PyxbotAgentKeysService } from './pyxbot-agent-keys.service';
import { PyxbotAgentController } from './pyxbot-agent.controller';
import { PyxbotAgentService, XBOT_MODEL_CHECK_TIMEOUT_MS, XBOT_SMOKE_TIMEOUT_MS, XBOT_USER_ERRORS } from './pyxbot-agent.service';
import { MESSAGE_SCHEMA_VERSION, MODEL_CHECK_SCHEMA_VERSION, XbotAnswer, XbotClient, XbotUser } from './pyxbot-agent.types';
import { smokeOf } from './pyxbot-agent-smoke';
import { XBOT_SMOKE_SENTENCE } from '@dto/pyxbot-agent.dto';
import { User } from '../../users/User';

const readSettings = readLlmSettings as jest.Mock;
const generateApiKey = ApiKey.generateApiKey as jest.Mock;

const MODEL_KEY = 'sk-ant-model-key-for-tests-0123456789';
const SERVICE_TOKEN = 'service-token-for-tests-0123456789';
const SECRETS = [MODEL_KEY, SERVICE_TOKEN];

const SETTINGS = {
  enabled: true,
  provider: 'anthropic',
  model: 'claude-sonnet-4-5',
  endpoint: 'https://api.anthropic.com/v1/messages',
  apiKey: MODEL_KEY,
};

const PASSED = {
  schema_version: MODEL_CHECK_SCHEMA_VERSION,
  admitted: true,
  code: null,
  message: "The model 'claude-sonnet-4-5' (Anthropic (Claude) at api.anthropic.com) can run the chat: it called a tool and gave its final answer as asked.",
  checks: [{ name: 'tool_call_roundtrip', ok: true, note: null }],
};

const FAILED = {
  schema_version: MODEL_CHECK_SCHEMA_VERSION,
  admitted: false,
  code: 'unsupported',
  message: "The model 'tiny' (Ollama at gpu01:11434) did not call a tool as it was asked to (it answered in plain text 1 time).",
  checks: [{ name: 'tool_call_roundtrip', ok: false, note: 'no call of find_host' }],
};

function textResponse(status: number, text: string): globalThis.Response {
  return new Response(text, { status, headers: { 'Content-Type': 'application/json' } });
}

function jsonResponse(status: number, body: unknown): globalThis.Response {
  return textResponse(status, JSON.stringify(body));
}

function bodyOf(answer: XbotAnswer): any {
  return JSON.parse(answer.text);
}

class TestableXbot extends PyxbotAgentService {
  public xbotStatusFile = '/nonexistent/pyxbot-agent.status';
  public devices: number | null = 135;
  public counted: XbotUser[] = [];

  protected async ngDeviceCount(user: XbotUser): Promise<number | null> {
    this.counted.push(user);
    return this.devices;
  }
  public calls: { url: string; init: RequestInit }[] = [];
  public nextFetch: (url: string, init: RequestInit) => Promise<globalThis.Response> = async () => jsonResponse(200, PASSED);

  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    this.calls.push({ url, init });
    return this.nextFetch(url, init);
  }

  sent(index = 0) {
    return JSON.parse(String(this.calls[index].init.body));
  }
}

const ENV_NAMES = ['XORMON_PYXBOT_AGENT_TOKEN', 'DB_DATABASE'];

const ADMIN: XbotUser = { user_id: 1, timezone: 'Europe/Prague', groups: [{ group_id: 1 }] };
const CLIENT: XbotClient = { kind: 'ng-ui', name: null, version: null };

/** The agent's answer to the Test question: a verified count, read with devices, by the model the provider named. */
function counted(count: number, models = ['xbot-trained-v1:latest']): unknown {
  return {
    schema_version: MESSAGE_SCHEMA_VERSION,
    claims: [{ kind: 'count', count, text: `${count} devices (OS Agent Server: 36, ...).`,
               verification: { passed: true, rule: 'R-SOURCE' } }],
    trace: [
      { step: 1, kind: 'model', tool: null, ms: 3800 },
      { step: 2, kind: 'tool', tool: 'devices', ms: 900 },
      { step: 3, kind: 'model', tool: null, ms: 1200 },
      { step: 4, kind: 'tool', tool: 'compose_answer', ms: 40 },
    ],
    usage: { input_tokens: 10783, output_tokens: 86, model_calls: 2, models_seen: models },
    error: null,
  };
}

describe('the model check of the chat', () => {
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
    for (const secret of SECRETS) {
      expect(logged.join('\n')).not.toContain(secret);
    }
    jest.restoreAllMocks();
    for (const name of ENV_NAMES) {
      if (savedEnv[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = savedEnv[name];
      }
    }
  });

  it('posts the saved model to the agent with the service token, and issues no NG key', async () => {
    await service.checkModel();

    expect(service.calls).toHaveLength(1);
    const { url, init } = service.calls[0];
    expect(url).toBe('http://127.0.0.1:8610/v1/model/check');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${SERVICE_TOKEN}`, 'Content-Type': 'application/json' });
    expect(service.sent()).toEqual({
      schema_version: MODEL_CHECK_SCHEMA_VERSION,
      model: {
        provider: 'anthropic',
        model: 'claude-sonnet-4-5',
        endpoint: 'https://api.anthropic.com/v1/messages',
        api_key: MODEL_KEY,
        project_id: null,
        enabled: true,
        source: 'ng-settings',
      },
    });
    expect(generateApiKey).not.toHaveBeenCalled();
  });

  it('sends every provider the same way: which providers the chat speaks is for the agent to say', async () => {
    readSettings.mockResolvedValue({ ...SETTINGS, provider: 'openai', model: 'gpt-4.1', endpoint: 'https://api.openai.com/v1/chat/completions' });
    await service.checkModel();
    expect(service.calls[0].url).toBe('http://127.0.0.1:8610/v1/model/check');
    expect(service.sent().model.provider).toBe('openai');
  });

  it('passes a verdict that admits the model on byte for byte', async () => {
    const text = JSON.stringify(PASSED);
    service.nextFetch = async () => textResponse(200, text);
    const answer = await service.checkModel();
    expect(answer).toEqual({ status: 200, text });
  });

  it('passes a verdict that refuses the model on as a verdict, not as an error', async () => {
    const text = JSON.stringify(FAILED);
    service.nextFetch = async () => textResponse(200, text);
    const answer = await service.checkModel();
    expect(answer).toEqual({ status: 200, text });
    expect(bodyOf(answer).admitted).toBe(false);
  });

  it('sends no model when none is saved, and the agent says where to set it', async () => {
    readSettings.mockResolvedValue({ enabled: false, provider: '', model: '', endpoint: '', apiKey: '' });
    await service.checkModel();
    expect(service.sent()).toEqual({ schema_version: MODEL_CHECK_SCHEMA_VERSION, model: null });
  });

  it('says an agent without the check is not updated yet, never that the model failed', async () => {
    service.nextFetch = async () => textResponse(404, '{"detail":"Not Found"}');
    const answer = await service.checkModel();
    expect(answer.status).toBe(501);
    expect(bodyOf(answer)).toEqual({
      schema_version: MODEL_CHECK_SCHEMA_VERSION,
      error: { code: 'unsupported', message: XBOT_USER_ERRORS.checkNotOffered },
    });
  });

  it("passes the agent's own refusal of the request on with its status", async () => {
    const refusal = { schema_version: MODEL_CHECK_SCHEMA_VERSION, error: { code: 'malformed_request', message: 'That is not a model check.' } };
    service.nextFetch = async () => jsonResponse(400, refusal);
    const answer = await service.checkModel();
    expect(answer.status).toBe(400);
    expect(bodyOf(answer)).toEqual(refusal);
  });

  it('never passes on a reply that quotes the model key', async () => {
    service.nextFetch = async () => jsonResponse(200, { ...FAILED, message: `the key ${MODEL_KEY} was refused` });
    const answer = await service.checkModel();
    expect(answer.status).toBe(502);
    expect(answer.text).not.toContain(MODEL_KEY);
    expect(bodyOf(answer).error.code).toBe('bad_response');
  });

  it("says a refused service token as Nest's setup, not as the agent's words", async () => {
    service.nextFetch = async () => jsonResponse(401, { schema_version: MODEL_CHECK_SCHEMA_VERSION, error: { code: 'unauthorized', message: 'bearer token' } });
    const answer = await service.checkModel();
    expect(answer.status).toBe(503);
    expect(bodyOf(answer).error).toEqual({ code: 'not_configured', message: XBOT_USER_ERRORS.notConfigured });
  });

  it('refuses an answer that is neither a verdict nor a refusal', async () => {
    service.nextFetch = async () => jsonResponse(200, { schema_version: MODEL_CHECK_SCHEMA_VERSION, admitted: 'yes', message: 'ok' });
    const answer = await service.checkModel();
    expect(answer.status).toBe(502);
    expect(bodyOf(answer).error.code).toBe('bad_response');
  });

  it('says when the agent cannot be reached', async () => {
    service.nextFetch = async () => {
      throw new TypeError('fetch failed');
    };
    const unreachable = await service.checkModel();
    expect(unreachable.status).toBe(503);
    expect(bodyOf(unreachable).error).toEqual({ code: 'unavailable', message: XBOT_USER_ERRORS.unavailable });
  });

  it('says why the process manager did not start the agent, when it left a reason', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pyxbot-status-'));
    try {
      service.xbotStatusFile = join(dir, 'pyxbot-agent.status');
      writeXbotStatus('skipped', 'The XBot agent is not installed on this server: its Python environment is missing (see https://xormon.com/AI.php#agent).', service.xbotStatusFile);
      service.nextFetch = async () => {
        throw new TypeError('fetch failed');
      };
      const unreachable = await service.checkModel();
      expect(unreachable.status).toBe(503);
      expect(bodyOf(unreachable).error).toEqual({ code: 'unavailable', message: 'The XBot agent is not installed on this server: its Python environment is missing (see https://xormon.com/AI.php#agent).' });

      writeXbotStatus('started', null, service.xbotStatusFile);
      expect(bodyOf(await service.checkModel()).error.message).toBe(XBOT_USER_ERRORS.unavailable);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('gives up after its time and says the model may still be loading', async () => {
    service.nextFetch = (_url, init) => new Promise((_resolve, reject) => {
      (init.signal as AbortSignal).addEventListener('abort', () => reject(new Error('aborted')));
    });
    jest.useFakeTimers();
    try {
      const pending = service.checkModel();
      await jest.advanceTimersByTimeAsync(XBOT_MODEL_CHECK_TIMEOUT_MS);
      const slow = await pending;
      expect(slow.status).toBe(504);
      expect(bodyOf(slow).error).toEqual({ code: 'timeout', message: XBOT_USER_ERRORS.checkTimeout });
    } finally {
      jest.useRealTimers();
    }
  });

  it('refuses on its own when the chat is not configured or the settings cannot be read', async () => {
    delete process.env['XORMON_PYXBOT_AGENT_TOKEN'];
    const unconfigured = await service.checkModel();
    expect(unconfigured.status).toBe(503);
    expect(bodyOf(unconfigured).error.code).toBe('not_configured');
    expect(service.calls).toHaveLength(0);

    process.env['XORMON_PYXBOT_AGENT_TOKEN'] = SERVICE_TOKEN;
    readSettings.mockRejectedValue(new Error(`cannot decrypt ${MODEL_KEY}`));
    const unreadable = await service.checkModel();
    expect(unreadable.status).toBe(503);
    expect(bodyOf(unreadable).error).toEqual({ code: 'not_configured', message: XBOT_USER_ERRORS.settingsUnreadable });
    expect(service.calls).toHaveLength(0);
  });
});

describe('the question the Test button asks an admitted model', () => {
  const savedEnv: Record<string, string | undefined> = {};
  let service: TestableXbot;
  let closed: string[];

  beforeEach(() => {
    for (const name of ENV_NAMES) {
      savedEnv[name] = process.env[name];
    }
    process.env['XORMON_PYXBOT_AGENT_TOKEN'] = SERVICE_TOKEN;
    process.env['DB_DATABASE'] = 'lab-40';
    jest.resetAllMocks();
    readSettings.mockResolvedValue({ ...SETTINGS });
    generateApiKey.mockResolvedValue({ api_key: 'ng-key-for-the-test-question-0123456789' });
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const keys = new PyxbotAgentKeysService();
    closed = [];
    jest.spyOn(keys, 'closeThread').mockImplementation(async (_user: number, thread: string) => {
      closed.push(thread);
      return 1;
    });
    service = new TestableXbot(keys);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const name of ENV_NAMES) {
      if (savedEnv[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = savedEnv[name];
      }
    }
  });

  function answering(ask: unknown) {
    service.nextFetch = async () => jsonResponse(200, ask);
  }

  it('asks it as the administrator in a conversation of its own, closed after, and says the count is right', async () => {
    answering(counted(135));
    const smoke = bodyOf(await service.askTestQuestion(ADMIN, CLIENT));
    expect(service.calls.map((call) => call.url.replace('http://127.0.0.1:8610', ''))).toEqual(['/v1/ask']);
    const asked = service.sent(0);
    expect(asked.message).toBe(XBOT_SMOKE_SENTENCE);
    expect(closed).toEqual([asked.context.thread_id]);
    expect(service.counted).toEqual([ADMIN]);
    expect(smoke).toMatchObject({
      sentence: XBOT_SMOKE_SENTENCE, verdict: 'right', said_count: 135, ng_count: 135,
      models: ['xbot-trained-v1:latest'], tools: ['devices'], model_calls: 2, input_tokens: 10783, output_tokens: 86,
      model_ms: 5000, note: null,
    });
    expect(smoke.answer).toContain('135 devices');
  });

  it('says a count other than NG\'s as differing, never as passed', async () => {
    answering(counted(63));
    expect(bodyOf(await service.askTestQuestion(ADMIN, CLIENT))).toMatchObject({ verdict: 'differs', said_count: 63, ng_count: 135 });
  });

  it('closes the conversation and says why when the question does not finish in time', async () => {
    service.nextFetch = async (_url, init) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
    jest.useFakeTimers();
    const asking = service.askTestQuestion(ADMIN, CLIENT);
    await jest.advanceTimersByTimeAsync(XBOT_SMOKE_TIMEOUT_MS + 1);
    const smoke = bodyOf(await asking);
    jest.useRealTimers();
    expect(smoke).toMatchObject({ verdict: 'failed', answer: null });
    expect(closed).toHaveLength(1);
  });

  it('the check itself asks the model no question', async () => {
    service.nextFetch = async () => jsonResponse(200, PASSED);
    await service.checkModel();
    expect(service.calls.filter((call) => call.url.endsWith('/v1/ask'))).toEqual([]);
  });
});

describe('what the Test question showed', () => {
  it('is unanswered when the chat asked back or could not answer, with its own words', () => {
    const asked = { schema_version: MESSAGE_SCHEMA_VERSION, claims: [{ kind: 'question', text: 'Which one do you mean?' }],
                    trace: [], usage: null, error: null };
    expect(smokeOf({ status: 200, text: JSON.stringify(asked) }, 135, 900)).toMatchObject(
      { verdict: 'unanswered', answer: 'Which one do you mean?', said_count: null, note: 'The chat gave no verified count of the devices.' });
  });

  it('is unchecked when NG\'s own count could not be read, and failed when the question did not finish', () => {
    expect(smokeOf({ status: 200, text: JSON.stringify(counted(135)) }, null, 900).verdict).toBe('unchecked');
    expect(smokeOf({ failed: 'timeout' }, 135, 120000)).toMatchObject({ verdict: 'failed', answer: null });
    expect(smokeOf({ status: 503, text: '{"error": {"message": "Xbot is not configured."}}' }, 135, 5)).toMatchObject(
      { verdict: 'failed', note: 'Xbot is not configured.' });
  });

  it('never counts a count the checks did not verify', () => {
    const unverified = counted(135) as any;
    unverified.claims[0].verification.passed = false;
    expect(smokeOf({ status: 200, text: JSON.stringify(unverified) }, 135, 900).verdict).toBe('unanswered');
  });
});

describe('the Test route', () => {
  function fakeResponse() {
    const written: { status?: number; type?: string; body?: string; headers?: Record<string, string> } = {};
    const response: any = {
      status: (code: number) => {
        written.status = code;
        return response;
      },
      set: (name: string, value: string) => {
        written.headers = { ...written.headers, [name]: value };
        return response;
      },
      type: (type: string) => {
        written.type = type;
        return response;
      },
      send: (body: string) => {
        written.body = body;
        return response;
      },
    };
    return { response, written };
  }

  it('is for administrators only', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, PyxbotAgentController.prototype.checkModel) ?? [];
    expect(guards).toContain(AdminGuard);
  });

  it("sends the service's answer on as it came, never cached", async () => {
    const answer: XbotAnswer = { status: 200, text: JSON.stringify(PASSED) };
    const controller = new PyxbotAgentController({ checkModel: async () => answer } as unknown as PyxbotAgentService);
    const { response, written } = fakeResponse();
    await controller.checkModel(response);
    expect(written).toEqual({
      status: 200,
      type: 'application/json',
      body: answer.text,
      headers: { 'Cache-Control': 'no-store' },
    });
  });

  it('asks the Test question as the administrator who pressed it, for administrators only', async () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, PyxbotAgentController.prototype.testQuestion) ?? [];
    expect(guards).toContain(AdminGuard);
    const asked: unknown[][] = [];
    const controller = new PyxbotAgentController({
      askTestQuestion: async (...args: unknown[]) => {
        asked.push(args);
        return { status: 200, text: '{}' };
      },
    } as unknown as PyxbotAgentService);
    (User.getUserByRequest as jest.Mock).mockResolvedValue(ADMIN);
    const { response, written } = fakeResponse();
    await controller.testQuestion({ header: () => undefined } as any, response);
    expect(asked).toEqual([[ADMIN, CLIENT]]);
    expect(written).toMatchObject({ status: 200, headers: { 'Cache-Control': 'no-store' } });
  });

  it('leaves the chat route without the administrator guard', () => {
    const chatGuards = Reflect.getMetadata(GUARDS_METADATA, PyxbotAgentController.prototype.chat) ?? [];
    expect(chatGuards).toEqual([]);
  });
});
