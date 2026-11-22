// No network, no database: settings/keys/PM are mocked, the agent itself is a canned fetch. No credential may reach a log line.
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

import { Logger } from '@nestjs/common';
import { readLlmSettings } from '../../configuration/llmSettings';
import { ApiKey } from '../../public/ApiKey';
import { PyxbotAgentKeysService } from './pyxbot-agent-keys.service';
import { PyxbotAgentService } from './pyxbot-agent.service';
import { XbotAnswer, XbotClient, XbotStreamSink, XbotUser } from './pyxbot-agent.types';

const readSettings = readLlmSettings as jest.Mock;
const findTemporary = ApiKey.findTemporary as jest.Mock;
const generateApiKey = ApiKey.generateApiKey as jest.Mock;

const NG_KEY = '0123456789abcdef0123456789abcdef';
const MODEL_KEY = 'sk-model-key-for-tests-0123456789';
const SERVICE_TOKEN = 'service-token-for-tests-0123456789';
const SECRETS = [NG_KEY, MODEL_KEY, SERVICE_TOKEN];
const THREAD = '3f2b8c1e-7a9d-4e21-8b6f-2d4c9e0a1b33';
const USER: XbotUser = { user_id: 7, timezone: 'Europe/Prague', groups: [{ group_id: 3 }] };
const CLIENT: XbotClient = { kind: 'ng-ui', name: null, version: null };
const SETTINGS = {
  enabled: true,
  provider: 'openai',
  model: 'gpt-4.1',
  endpoint: 'https://api.openai.com/v1/chat/completions',
  apiKey: MODEL_KEY,
};
const NO_STREAM = {
  schema_version: 'agent.ask/1',
  error: { code: 'unsupported', message: 'Streaming is not available in this version; send stream: false.' },
};

function jsonResponse(status: number, body: unknown): globalThis.Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function message(threadId: string) {
  return { schema_version: 'agent.message/1', id: '5b0f7c3e-2a41-4c1e-9d7a-0c8f2f4b1a22', thread_id: threadId };
}

function recordingSink() {
  const got: { whole?: XbotAnswer; opened: number; frames: string[]; ended: number } = { opened: 0, frames: [], ended: 0 };
  const sink: XbotStreamSink = {
    whole: (answer) => {
      got.whole = answer;
    },
    open: () => {
      got.opened += 1;
    },
    frame: (text) => {
      got.frames.push(text);
    },
    end: () => {
      got.ended += 1;
    },
  };
  return { sink, got };
}

class ScriptedXbot extends PyxbotAgentService {
  public calls: { url: string; init: RequestInit }[] = [];
  public replies: ((sent: Record<string, unknown>) => globalThis.Response)[] = [];

  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    this.calls.push({ url, init });
    const next = this.replies.shift();
    if (!next) {
      throw new Error('the agent was asked more often than the test expects');
    }
    return Promise.resolve(next(JSON.parse(String(init.body))));
  }

  sent(index: number) {
    return JSON.parse(String(this.calls[index].init.body));
  }
}

const ENV_NAMES = ['XORMON_PYXBOT_AGENT_TOKEN', 'DB_DATABASE'];

describe('an agent that does not stream its turns', () => {
  const savedEnv: Record<string, string | undefined> = {};
  let logged: string[];
  let service: ScriptedXbot;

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
    service = new ScriptedXbot(new PyxbotAgentKeysService());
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

  it('asks the same request again without the stream and sends the answer whole', async () => {
    service.replies = [
      () => jsonResponse(400, NO_STREAM),
      (sent) => jsonResponse(200, message(String((sent.context as { thread_id: string }).thread_id))),
    ];
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?', thread_id: THREAD }, CLIENT, sink, new AbortController().signal);

    expect(service.calls).toHaveLength(2);
    const first = service.sent(0);
    const second = service.sent(1);
    expect(first.stream).toBe(true);
    expect(second.stream).toBe(false);
    // the same ask: the same thread, message and turn; only the stream is left out
    expect({ ...second, stream: true }).toEqual(first);
    expect(service.calls[1].init.headers).toMatchObject({ Accept: 'application/json' });
    expect(got.opened).toBe(0);
    expect(got.whole?.status).toBe(200);
    expect(JSON.parse(got.whole?.text ?? '{}').schema_version).toBe('agent.message/1');
    // the person never reads the sentence about the stream
    expect(got.whole?.text).not.toContain('Streaming is not available');
  });

  it('says the service is not available when the plain ask gets no answer either', async () => {
    service.replies = [
      () => jsonResponse(400, NO_STREAM),
      () => {
        throw new TypeError('fetch failed');
      },
    ];
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?', thread_id: THREAD }, CLIENT, sink, new AbortController().signal);

    expect(service.calls).toHaveLength(2);
    expect(got.whole?.status).toBe(503);
  });

  it('counterexample: another refusal is the agent answer to the request and is not asked again', async () => {
    const refusal = { schema_version: 'agent.ask/1', error: { code: 'context_invalid', message: 'The context is not valid.' } };
    service.replies = [() => jsonResponse(400, refusal)];
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?', thread_id: THREAD }, CLIENT, sink, new AbortController().signal);

    expect(service.calls).toHaveLength(1);
    expect(got.whole?.status).toBe(400);
    expect(JSON.parse(got.whole?.text ?? '{}').error.code).toBe('context_invalid');
  });

  it('counterexample: a browser gone before the refusal came asks nothing more', async () => {
    const gone = new AbortController();
    service.replies = [
      () => {
        gone.abort();
        return jsonResponse(400, NO_STREAM);
      },
    ];
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?', thread_id: THREAD }, CLIENT, sink, gone.signal);

    expect(service.calls).toHaveLength(1);
    expect(got.whole).toBeUndefined();
  });
});
