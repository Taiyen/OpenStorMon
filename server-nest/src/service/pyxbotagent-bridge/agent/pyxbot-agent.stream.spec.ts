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

import { EventEmitter } from 'events';
import { readFileSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { Logger } from '@nestjs/common';
import Ajv2020 from 'ajv/dist/2020';
import { readLlmSettings } from '../../configuration/llmSettings';
import { ApiKey } from '../../public/ApiKey';
import { User } from '../../users/User';
import { PyxbotAgentKeysService } from './pyxbot-agent-keys.service';
import { PyxbotAgentController, sseSink } from './pyxbot-agent.controller';
import { PyxbotAgentService, XBOT_USER_ERRORS, wantsEventStream } from './pyxbot-agent.service';
import { XbotAnswer, XbotClient, XbotStreamSink, XbotUser } from './pyxbot-agent.types';

const readSettings = readLlmSettings as jest.Mock;
const findTemporary = ApiKey.findTemporary as jest.Mock;
const generateApiKey = ApiKey.generateApiKey as jest.Mock;
const getUserByRequest = User.getUserByRequest as jest.Mock;

const SCHEMA_DIR = resolve(__dirname, '../../../../pyxbotagent/schema');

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

const EVENTS = [
  'event: accepted\ndata: {"seq":1,"at":1790280000000,"thread_id":"' + THREAD + '","turn_seq":1,"turn_token":"t-1",'
    + '"event":"accepted","message_id":"5b0f7c3e-2a41-4c1e-9d7a-0c8f2f4b1a22","cancelled_turn_seq":null}',
  'event: status\ndata: {"seq":2,"at":1790280000100,"thread_id":"' + THREAD + '","turn_seq":1,"turn_token":"t-1",'
    + '"event":"status","phase":"calling_tool","tool":"search_objects","note":"Finding db01…","ms":100}',
  'event: error\ndata: {"seq":3,"at":1790280000200,"thread_id":"' + THREAD + '","turn_seq":1,"turn_token":"t-1",'
    + '"event":"error","error":{"code":"internal_error","message":"The turn failed inside the service."}}',
];
const STREAM_TEXT = EVENTS.map((one) => `${one}\n\n`).join('');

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

/** The agent's event stream, cut into the given pieces of bytes (a piece may end in the middle of an event). */
function eventStream(pieces: string[], opts: { hold?: Promise<void> } = {}): globalThis.Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const piece of pieces) {
        controller.enqueue(encoder.encode(piece));
      }
      if (opts.hold) {
        await opts.hold;
      }
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } });
}

function jsonResponse(status: number, body: unknown): globalThis.Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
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

class TestableXbot extends PyxbotAgentService {
  public calls: { url: string; init: RequestInit }[] = [];
  public nextFetch: (url: string, init: RequestInit) => Promise<globalThis.Response> = async () => eventStream([STREAM_TEXT]);

  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    this.calls.push({ url, init });
    return this.nextFetch(url, init);
  }

  sent(index = 0) {
    return JSON.parse(String(this.calls[index].init.body));
  }
}

const ENV_NAMES = ['XORMON_PYXBOT_AGENT_TOKEN', 'DB_DATABASE'];

describe('an agent turn followed as it runs', () => {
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

  it('is asked for by the browser with Accept: text/event-stream, and only so', () => {
    expect(wantsEventStream('text/event-stream')).toBe(true);
    expect(wantsEventStream('text/event-stream, application/json')).toBe(true);
    expect(wantsEventStream('Text/Event-Stream')).toBe(true);
    expect(wantsEventStream('application/json')).toBe(false);
    expect(wantsEventStream('*/*')).toBe(false);
    expect(wantsEventStream(undefined)).toBe(false);
  });

  it('asks the agent for the stream with a request the ask-request schema accepts', async () => {
    const { sink } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?', thread_id: THREAD }, CLIENT, sink, new AbortController().signal);

    const { url, init } = service.calls[0];
    expect(url).toBe('http://127.0.0.1:8610/v1/ask');
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${SERVICE_TOKEN}`, Accept: 'text/event-stream, application/json' });
    const sent = service.sent();
    expect(sent.stream).toBe(true);
    const validate = schemaValidator('urn:xormon:pyxbot:agent:schema:ask-request');
    validate(sent);
    expect(validate.errors ?? []).toEqual([]);
  });

  it('leaves a plain ask as it was: stream false, JSON asked for', async () => {
    service.nextFetch = async (_url, init) => jsonResponse(200, {
      schema_version: 'agent.message/1', id: '5b0f7c3e-2a41-4c1e-9d7a-0c8f2f4b1a22',
      thread_id: JSON.parse(String(init.body)).context.thread_id,
    });
    const answer = await service.ask(USER, { message: 'CPU of db01?' }, CLIENT);

    expect(answer.status).toBe(200);
    expect(service.sent().stream).toBe(false);
    expect(service.calls[0].init.headers).toMatchObject({ Accept: 'application/json' });
  });

  it('passes every event on as the agent wrote it, in order, then ends the stream', async () => {
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?' }, CLIENT, sink, new AbortController().signal);

    expect(got.whole).toBeUndefined();
    expect(got.opened).toBe(1);
    expect(got.frames).toEqual(EVENTS);
    expect(got.frames.map((one) => `${one}\n\n`).join('')).toBe(STREAM_TEXT);
    expect(got.ended).toBe(1);
  });

  it('passes an event on only once its blank line has come, however the bytes were cut', async () => {
    const cuts = [7, 150, 151, 152, 300, STREAM_TEXT.length - 1];
    const pieces: string[] = [];
    let from = 0;
    for (const at of cuts) {
      pieces.push(STREAM_TEXT.slice(from, at));
      from = at;
    }
    pieces.push(STREAM_TEXT.slice(from));
    service.nextFetch = async () => eventStream(pieces);
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?' }, CLIENT, sink, new AbortController().signal);

    expect(got.frames).toEqual(EVENTS);
  });

  it('never passes on half an event the stream ended in', async () => {
    service.nextFetch = async () => eventStream([`${EVENTS[0]}\n\n${EVENTS[1].slice(0, 40)}`]);
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?' }, CLIENT, sink, new AbortController().signal);

    expect(got.frames).toEqual([EVENTS[0]]);
    expect(got.ended).toBe(1);
  });

  it('sends a refusal the agent gave before any turn as the plain ask sends it, with its status', async () => {
    const refusal = { schema_version: 'agent.ask/1', error: { code: 'thread_not_found', message: 'This conversation is no longer held.' } };
    service.nextFetch = async () => jsonResponse(404, refusal);
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?' }, CLIENT, sink, new AbortController().signal);

    expect(got.opened).toBe(0);
    expect(got.frames).toEqual([]);
    expect(got.whole).toEqual({ status: 404, text: JSON.stringify(refusal) });
  });

  it('refuses a body it can tell is wrong without asking the agent', async () => {
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: '   ' }, CLIENT, sink, new AbortController().signal);

    expect(service.calls).toHaveLength(0);
    expect(got.whole?.status).toBe(400);
    expect(JSON.parse(String(got.whole?.text)).error.message).toBe(XBOT_USER_ERRORS.emptyMessage);
  });

  it('says the agent is not available when it cannot be reached', async () => {
    service.nextFetch = async () => {
      throw new TypeError('fetch failed');
    };
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?' }, CLIENT, sink, new AbortController().signal);

    expect(got.whole?.status).toBe(503);
    expect(JSON.parse(String(got.whole?.text)).error.message).toBe(XBOT_USER_ERRORS.unavailable);
  });

  it('drops the request to the agent when the browser goes away, and writes nothing more', async () => {
    let release: () => void = () => undefined;
    const hold = new Promise<void>((done) => {
      release = done;
    });
    service.nextFetch = async (_url, init) => {
      const response = eventStream([`${EVENTS[0]}\n\n`], { hold });
      (init.signal as AbortSignal).addEventListener('abort', () => release());
      return response;
    };
    const gone = new AbortController();
    const { sink, got } = recordingSink();
    const asked = service.askStream(USER, { message: 'CPU of db01?' }, CLIENT, {
      ...sink,
      frame: (text) => {
        sink.frame(text);
        gone.abort();
      },
    }, gone.signal);
    await asked;

    expect((service.calls[0].init.signal as AbortSignal).aborted).toBe(true);
    expect(got.frames).toEqual([EVENTS[0]]);
    expect(got.whole).toBeUndefined();
  });

  it('does not ask the agent at all for a browser that is already gone', async () => {
    const gone = new AbortController();
    gone.abort();
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?' }, CLIENT, sink, gone.signal);

    expect(service.calls).toHaveLength(0);
    expect(got.whole).toBeUndefined();
    expect(got.opened).toBe(0);
  });

  it('ends the stream at an event that quotes a credential of the request', async () => {
    const leaking = EVENTS[1].replace('Finding db01…', `Finding ${NG_KEY}`);
    service.nextFetch = async () => eventStream([`${EVENTS[0]}\n\n${leaking}\n\n${EVENTS[2]}\n\n`]);
    const { sink, got } = recordingSink();
    await service.askStream(USER, { message: 'CPU of db01?' }, CLIENT, sink, new AbortController().signal);

    expect(got.frames).toEqual([EVENTS[0]]);
    expect(got.ended).toBe(1);
    expect(logged.join('\n')).toContain('quoted a credential');
  });
});

function fakeResponse() {
  const written: { status?: number; headers: Record<string, string>; chunks: string[]; ended: boolean; flushed: number } = {
    headers: {},
    chunks: [],
    ended: false,
    flushed: 0,
  };
  const events = new EventEmitter();
  const response: any = {
    writableEnded: false,
    writableFinished: false,
    status: (code: number) => {
      written.status = code;
      return response;
    },
    setHeader: (name: string, value: string) => {
      written.headers[name] = value;
    },
    flushHeaders: () => undefined,
    flush: () => {
      written.flushed += 1;
    },
    type: () => response,
    send: (body: string) => {
      written.chunks.push(body);
      return response;
    },
    write: (text: string) => {
      written.chunks.push(text);
      return true;
    },
    end: () => {
      written.ended = true;
      response.writableEnded = true;
      response.writableFinished = true;
    },
    on: (name: string, listener: () => void) => events.on(name, listener),
  };
  return { response, written, close: () => events.emit('close') };
}

describe('the chat route with a browser that follows its turn', () => {
  class RecordingService {
    public streamed: { body: unknown; gone: AbortSignal }[] = [];
    public asked: unknown[] = [];

    async ask(_user: XbotUser, body: unknown): Promise<XbotAnswer> {
      this.asked.push(body);
      return { status: 200, text: '{"schema_version":"agent.message/1"}' };
    }

    async askStream(_user: XbotUser, body: unknown, _client: XbotClient, sink: XbotStreamSink, gone: AbortSignal): Promise<void> {
      this.streamed.push({ body, gone });
      sink.open();
      sink.frame(EVENTS[0]);
      sink.end();
    }
  }

  beforeEach(() => {
    getUserByRequest.mockReset();
    getUserByRequest.mockResolvedValue(USER);
  });

  it('writes the events as server-sent events that no cache and no compression hold back', async () => {
    const service = new RecordingService();
    const controller = new PyxbotAgentController(service as unknown as PyxbotAgentService);
    const { response, written } = fakeResponse();
    const request: any = { header: (name: string) => ({ accept: 'text/event-stream' } as Record<string, string>)[name.toLowerCase()] };

    await controller.chat(request, response, { message: 'q' });

    expect(service.asked).toHaveLength(0);
    expect(service.streamed).toHaveLength(1);
    expect(written.status).toBe(200);
    expect(written.headers).toMatchObject({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    });
    expect(written.chunks).toEqual([`${EVENTS[0]}\n\n`]);
    expect(written.flushed).toBe(1);
    expect(written.ended).toBe(true);
  });

  it('answers a browser that did not ask for the stream the way it always did', async () => {
    const service = new RecordingService();
    const controller = new PyxbotAgentController(service as unknown as PyxbotAgentService);
    const { response, written } = fakeResponse();
    const request: any = { header: (name: string) => ({ accept: 'application/json' } as Record<string, string>)[name.toLowerCase()] };

    await controller.chat(request, response, { message: 'q' });

    expect(service.streamed).toHaveLength(0);
    expect(service.asked).toEqual([{ message: 'q' }]);
    expect(written.chunks).toEqual(['{"schema_version":"agent.message/1"}']);
  });

  it('tells the service when the browser goes away before the answer is written', async () => {
    const { response, close } = fakeResponse();
    let seen: AbortSignal | undefined;
    const service = {
      askStream: async (_u: XbotUser, _b: unknown, _c: XbotClient, _s: XbotStreamSink, gone: AbortSignal) => {
        seen = gone;
        close();
      },
    };
    const controller = new PyxbotAgentController(service as unknown as PyxbotAgentService);
    const request: any = { header: (name: string) => ({ accept: 'text/event-stream' } as Record<string, string>)[name.toLowerCase()] };

    await controller.chat(request, response, { message: 'q' });

    expect(seen?.aborted).toBe(true);
  });

  it('does not take a finished answer for a browser that went away', async () => {
    const { response, close } = fakeResponse();
    let seen: AbortSignal | undefined;
    const service = {
      askStream: async (_u: XbotUser, _b: unknown, _c: XbotClient, sink: XbotStreamSink, gone: AbortSignal) => {
        seen = gone;
        sink.open();
        sink.end();
        close();
      },
    };
    const controller = new PyxbotAgentController(service as unknown as PyxbotAgentService);
    const request: any = { header: (name: string) => ({ accept: 'text/event-stream' } as Record<string, string>)[name.toLowerCase()] };

    await controller.chat(request, response, { message: 'q' });

    expect(seen?.aborted).toBe(false);
  });

  it('writes nothing after the stream has ended', () => {
    const { response, written } = fakeResponse();
    const sink = sseSink(response);
    sink.open();
    sink.end();
    sink.frame(EVENTS[1]);
    sink.end();

    expect(written.chunks).toEqual([]);
  });
});
