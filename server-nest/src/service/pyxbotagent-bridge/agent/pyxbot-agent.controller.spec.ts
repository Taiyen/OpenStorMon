// Service is a recording stand-in here; what it does with a message is covered in pyxbot-agent.service.spec.ts.
jest.mock('../../users/User', () => ({ User: { getUserByRequest: jest.fn() } }));
jest.mock('../../configuration/llmSettings', () => ({ readLlmSettings: jest.fn() }));
jest.mock('../../public/ApiKey', () => ({ ApiKey: {} }));
jest.mock('../../configuration/PM', () => ({ PM: {} }));
jest.mock('../xbot-trial', () => ({ XbotTrial: { status: jest.fn() } }));

import { HttpException, HttpStatus } from '@nestjs/common';
import { User } from '../../users/User';
import { PyxbotAgentController } from './pyxbot-agent.controller';
import { PyxbotAgentService } from './pyxbot-agent.service';
import { XbotAnswer, XbotCapabilities, XbotClient, XbotUser } from './pyxbot-agent.types';

const getUserByRequest = User.getUserByRequest as jest.Mock;

const THREAD = '3f2b8c1e-7a9d-4e21-8b6f-2d4c9e0a1b33';
const USER = { user_id: 7, timezone: 'Europe/Prague', groups: [{ group_id: 3 }] };

class RecordingService {
  public asked: { user: XbotUser; body: unknown; client: XbotClient }[] = [];
  public closed: { userId: number; threadId: string }[] = [];
  public pages: { user: XbotUser; threadId: unknown; ref: unknown; query: unknown; client: XbotClient }[] = [];
  public answer: XbotAnswer = { status: 200, text: '{"schema_version":"agent.message/1"}' };

  async ask(user: XbotUser, body: unknown, client: XbotClient): Promise<XbotAnswer> {
    this.asked.push({ user, body, client });
    return this.answer;
  }

  async readPage(user: XbotUser, threadId: unknown, ref: unknown, query: unknown, client: XbotClient): Promise<XbotAnswer> {
    this.pages.push({ user, threadId, ref, query, client });
    return this.answer;
  }

  async closeThread(userId: number, threadId: string): Promise<void> {
    this.closed.push({ userId, threadId });
  }

  public starterAsks: { user: XbotUser; body: unknown; client: XbotClient }[] = [];

  async starters(user: XbotUser, body: unknown, client: XbotClient): Promise<XbotAnswer> {
    this.starterAsks.push({ user, body, client });
    return this.answer;
  }

  public suggestAsks: { user: XbotUser; body: unknown; client: XbotClient }[] = [];

  async suggest(user: XbotUser, body: unknown, client: XbotClient): Promise<XbotAnswer> {
    this.suggestAsks.push({ user, body, client });
    return this.answer;
  }

  public capabilityReads = 0;
  public offered: XbotCapabilities = { schema_version: 'agent.capabilities/1', bindings: true, suggest: false };

  async capabilities(): Promise<XbotCapabilities> {
    this.capabilityReads += 1;
    return this.offered;
  }
}

function fakeRequest(headers: Record<string, string> = {}): any {
  return { header: (name: string) => headers[name.toLowerCase()] };
}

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

async function statusOf(call: Promise<unknown>): Promise<number> {
  try {
    await call;
  } catch (err) {
    return err instanceof HttpException ? err.getStatus() : -1;
  }
  return 0;
}

describe('PyxbotAgentController', () => {
  let service: RecordingService;
  let controller: PyxbotAgentController;

  beforeEach(() => {
    getUserByRequest.mockReset();
    service = new RecordingService();
    controller = new PyxbotAgentController(service as unknown as PyxbotAgentService);
  });

  it('refuses a chat message without a login, before the service hears of it', async () => {
    getUserByRequest.mockResolvedValue(null);
    const { response, written } = fakeResponse();

    await expect(statusOf(controller.chat(fakeRequest(), response, { message: 'q' }))).resolves.toBe(HttpStatus.UNAUTHORIZED);

    expect(service.asked).toHaveLength(0);
    expect(written.body).toBeUndefined();
  });

  it('reads the person with their groups, and refuses an account without a usable id', async () => {
    getUserByRequest.mockResolvedValue({ user_id: 0 });
    const { response } = fakeResponse();

    await expect(statusOf(controller.chat(fakeRequest(), response, { message: 'q' }))).resolves.toBe(HttpStatus.UNAUTHORIZED);
    expect(getUserByRequest).toHaveBeenCalledWith(expect.anything(), true);
  });

  it('writes the service answer as it is, status and text', async () => {
    getUserByRequest.mockResolvedValue(USER);
    service.answer = { status: 422, text: '{ "schema_version" : "agent.ask/1", "error": {"code":"x","message":"y"} }' };
    const { response, written } = fakeResponse();

    await controller.chat(fakeRequest(), response, { message: 'q' });

    expect(written).toEqual({ status: 422, type: 'application/json', body: service.answer.text });
  });

  it('hands the service the person, the body and which program is asking', async () => {
    getUserByRequest.mockResolvedValue(USER);
    const body = { message: 'Which storage is the busiest?', thread_id: THREAD };
    const { response } = fakeResponse();

    await controller.chat(fakeRequest({ 'x-xbot-client': 'harness', 'x-xbot-client-name': 'followup-eval' }), response, body);

    expect(service.asked).toEqual([
      { user: USER, body, client: { kind: 'harness', name: 'followup-eval', version: null } },
    ]);
  });

  it('refuses a page of data without a login, before the service hears of it', async () => {
    getUserByRequest.mockResolvedValue(null);
    const { response, written } = fakeResponse();

    await expect(statusOf(controller.data(fakeRequest(), response, THREAD, 'r_2', { offset: '0', limit: '20' })))
      .resolves.toBe(HttpStatus.UNAUTHORIZED);

    expect(service.pages).toHaveLength(0);
    expect(written.body).toBeUndefined();
  });

  it('hands the service the person, the thread, the ref, the query and which program is asking', async () => {
    getUserByRequest.mockResolvedValue(USER);
    const query = { offset: '20', limit: '20', series_index: '1' };
    const { response } = fakeResponse();

    await controller.data(fakeRequest({ 'x-xbot-client': 'harness' }), response, THREAD, 'r_2', query);

    expect(service.pages).toEqual([
      { user: USER, threadId: THREAD, ref: 'r_2', query, client: { kind: 'harness', name: null, version: null } },
    ]);
  });

  it('writes the page as it came, and forbids caching it', async () => {
    getUserByRequest.mockResolvedValue(USER);
    service.answer = { status: 403, text: '{"schema_version":"agent.data-page/1","error":{"code":"forbidden","message":"m"}}' };
    const { response, written } = fakeResponse();

    await controller.data(fakeRequest(), response, THREAD, 'r_2', { offset: '0', limit: '20' });

    expect(written).toEqual({
      status: 403,
      type: 'application/json',
      body: service.answer.text,
      headers: { 'Cache-Control': 'no-store' },
    });
  });

  it('refuses closing a thread without a login', async () => {
    getUserByRequest.mockResolvedValue(undefined);

    await expect(statusOf(controller.close(fakeRequest(), THREAD))).resolves.toBe(HttpStatus.UNAUTHORIZED);

    expect(service.closed).toHaveLength(0);
  });

  it('refuses closing something that is not a thread id', async () => {
    getUserByRequest.mockResolvedValue(USER);

    await expect(statusOf(controller.close(fakeRequest(), 'all'))).resolves.toBe(HttpStatus.BAD_REQUEST);

    expect(service.closed).toHaveLength(0);
  });

  it('closes the thread for the person who asks, and only for them', async () => {
    getUserByRequest.mockResolvedValue(USER);

    await expect(statusOf(controller.close(fakeRequest(), THREAD))).resolves.toBe(0);

    expect(service.closed).toEqual([{ userId: 7, threadId: THREAD }]);
  });

  it('refuses the starters of a window without a login, before the service hears of it', async () => {
    getUserByRequest.mockResolvedValue(null);
    const { response, written } = fakeResponse();

    await expect(statusOf(controller.starters(fakeRequest(), response, {}))).resolves.toBe(HttpStatus.UNAUTHORIZED);

    expect(service.starterAsks).toHaveLength(0);
    expect(written.body).toBeUndefined();
  });

  it('hands the service the person with their groups, the body and which program is asking', async () => {
    getUserByRequest.mockResolvedValue(USER);
    const body = { page_context: { item_id: 'vmware:esxi:host-04', label: 'Summary' } };
    const { response } = fakeResponse();

    await controller.starters(fakeRequest({ 'x-xbot-client': 'harness' }), response, body);

    expect(getUserByRequest).toHaveBeenCalledWith(expect.anything(), true);
    expect(service.starterAsks).toEqual([{ user: USER, body, client: { kind: 'harness', name: null, version: null } }]);
  });

  it('writes the starters as the service gave them, and forbids caching them', async () => {
    getUserByRequest.mockResolvedValue(USER);
    service.answer = { status: 503, text: '{"schema_version":"agent.starters/1","error":{"code":"unavailable","message":"m"}}' };
    const { response, written } = fakeResponse();

    await controller.starters(fakeRequest(), response, {});

    expect(written).toEqual({
      status: 503,
      type: 'application/json',
      body: service.answer.text,
      headers: { 'Cache-Control': 'no-store' },
    });
  });

  it('refuses suggestions without a login, before the service hears of it', async () => {
    getUserByRequest.mockResolvedValue(null);
    const { response, written } = fakeResponse();

    await expect(statusOf(controller.suggest(fakeRequest(), response, { fragment: 'ap' }))).resolves.toBe(HttpStatus.UNAUTHORIZED);

    expect(service.suggestAsks).toHaveLength(0);
    expect(written.body).toBeUndefined();
  });

  it('hands the service the person with their groups, the body and which program is asking', async () => {
    getUserByRequest.mockResolvedValue(USER);
    const body = { thread_id: THREAD, fragment: 'ap' };
    const { response } = fakeResponse();

    await controller.suggest(fakeRequest({ 'x-xbot-client': 'harness' }), response, body);

    expect(getUserByRequest).toHaveBeenCalledWith(expect.anything(), true);
    expect(service.suggestAsks).toEqual([{ user: USER, body, client: { kind: 'harness', name: null, version: null } }]);
  });

  it('writes the suggestions as the service gave them, and forbids caching them', async () => {
    getUserByRequest.mockResolvedValue(USER);
    service.answer = { status: 200, text: '{"schema_version":"agent.suggest/1","suggestions":[]}' };
    const { response, written } = fakeResponse();

    await controller.suggest(fakeRequest(), response, {});

    expect(written).toEqual({
      status: 200,
      type: 'application/json',
      body: service.answer.text,
      headers: { 'Cache-Control': 'no-store' },
    });
  });

  it('adds Retry-After when the service slows the person down', async () => {
    getUserByRequest.mockResolvedValue(USER);
    service.answer = {
      status: 429,
      text: '{"schema_version":"agent.suggest/1","error":{"code":"rate_limited","message":"m"}}',
      headers: { 'Retry-After': '1' },
    };
    const { response, written } = fakeResponse();

    await controller.suggest(fakeRequest(), response, {});

    expect(written).toEqual({
      status: 429,
      type: 'application/json',
      body: service.answer.text,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '1' },
    });
  });

  it('refuses the capabilities without a login, before the service hears of it', async () => {
    getUserByRequest.mockResolvedValue(undefined);
    const { response, written } = fakeResponse();

    await expect(statusOf(controller.capabilities(fakeRequest(), response))).resolves.toBe(HttpStatus.UNAUTHORIZED);

    expect(service.capabilityReads).toBe(0);
    expect(written.body).toBeUndefined();
  });

  it('writes what the service offers, always 200 and never cached', async () => {
    getUserByRequest.mockResolvedValue(USER);
    const { response, written } = fakeResponse();

    await controller.capabilities(fakeRequest(), response);

    expect(written).toEqual({
      status: 200,
      type: 'application/json',
      body: JSON.stringify(service.offered),
      headers: { 'Cache-Control': 'no-store' },
    });
  });
});
