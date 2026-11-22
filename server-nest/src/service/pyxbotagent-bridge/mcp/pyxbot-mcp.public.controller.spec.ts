jest.mock('../../configuration/Settings', () => ({
  Settings: { get: jest.fn() },
}));
jest.mock('../../users/User', () => ({
  User: { getUserByRequest: jest.fn() },
}));
jest.mock('../../configuration/llmSettings', () => ({ readLlmSettings: jest.fn() }));
jest.mock('../../public/ApiKey', () => ({ ApiKey: { getUserByRequest: jest.fn() } }));
jest.mock('../../configuration/PM', () => ({ PM: { isRunning: jest.fn(), isMasterBackend: jest.fn() } }));

import { readFileSync } from 'fs';
import { resolve } from 'path';
import { INestApplication } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import request from 'supertest';
import { Settings } from '../../configuration/Settings';
import { ApiKey } from '../../public/ApiKey';
import { User } from '../../users/User';
import {
  MCP_DISABLED_MESSAGE,
  MCP_SERVER_NAME,
  PYXBOT_DOOR_CONTRACT,
  PyxbotMcpService,
  XbotMcpCallResult,
  XbotMcpCaller,
  XbotMcpListing,
  XBOT_MCP_CONTRACT,
  XBOT_MCP_DOOR_ERRORS,
  doorErrorResult,
  mcpDisabledBody,
} from '../pyxbot-mcp.service';
import { PyxbotMcpPublicController } from './pyxbot-mcp.public.controller';

const settingsGet = Settings.get as jest.Mock;
/** The key's owner, as the public middleware's own lookup resolves them. */
const keyOwner = ApiKey.getUserByRequest as jest.Mock;
/** The browser session's user: never the caller of this door. */
const sessionUser = User.getUserByRequest as jest.Mock;

const CONTEXT_NOTE = { context_id: `tc_${'0123456789abcdef'.repeat(2)}`, implicit: false, note: null };

/** An output schema of the shape the agent publishes: an object that is the answer or the refusal. */
const OUTPUT_SCHEMA = {
  type: 'object',
  oneOf: [
    {
      type: 'object',
      properties: { answer: { type: 'object' }, context: { type: 'object' } },
      required: ['answer', 'context'],
      additionalProperties: false,
    },
    {
      type: 'object',
      properties: {
        contract: { const: 'agent.tools/1' },
        tool: { type: 'string' },
        error: { type: 'object' },
        context: { anyOf: [{ type: 'object' }, { type: 'null' }] },
      },
      required: ['contract', 'tool', 'error', 'context'],
      additionalProperties: false,
    },
  ],
};

const LISTED: XbotMcpListing = {
  list: {
    schema_version: XBOT_MCP_CONTRACT,
    instructions: 'You read an XorMon NG installation through these tools. 1. Context: call begin_context first.',
    tools: [
      {
        name: 'begin_context',
        description: 'Start the tool context of one conversation.',
        inputSchema: { type: 'object', properties: { label: { type: ['string', 'null'] } }, additionalProperties: false },
        outputSchema: OUTPUT_SCHEMA,
      },
      {
        name: 'search_objects',
        description: 'Find objects by name: give the name as the person wrote it, whole.',
        inputSchema: {
          type: 'object',
          properties: { query: { type: 'string' }, context_id: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
          required: ['query'],
        },
        outputSchema: OUTPUT_SCHEMA,
      },
    ],
  },
};

const ANSWER: XbotMcpCallResult = {
  body: { answer: { contract: 'agent.tools/1', tool: 'search_objects', rows: [], empty: null }, context: CONTEXT_NOTE },
  isError: false,
};

const REFUSAL: XbotMcpCallResult = {
  body: {
    contract: 'agent.tools/1',
    tool: 'search_objects',
    error: { code: 'ng_error', message: 'The public API answered 500 on architecture/search.', detail: null, contract: 'agent.tools/1' },
    context: CONTEXT_NOTE,
  },
  isError: true,
};

/** Every call recorded, every answer canned: the agent is not under test. */
class RecordingMcpService {
  public calls: { tool: string; args: unknown; caller?: XbotMcpCaller }[] = [];
  public listed: XbotMcpListing = LISTED;
  public answer: XbotMcpCallResult = ANSWER;
  public lists = 0;

  async listXbotTools(): Promise<XbotMcpListing> {
    this.lists += 1;
    return this.listed;
  }

  async callXbotTool(tool: string, args: Record<string, unknown>, caller: XbotMcpCaller): Promise<XbotMcpCallResult> {
    this.calls.push({ tool, args, caller });
    return this.answer;
  }
}

/** `buildServer` is protected on purpose; a test is allowed to reach it. */
class TestableController extends PyxbotMcpPublicController {
  public build(caller: XbotMcpCaller, instructions?: string): Server {
    return this.buildServer(caller, instructions);
  }
}

function controllerWith(xbot: RecordingMcpService): TestableController {
  return new TestableController(xbot as unknown as PyxbotMcpService);
}

function caller(overrides: Partial<XbotMcpCaller> = {}): XbotMcpCaller {
  return { userId: 7, groupIds: [3], timezone: 'UTC', apiKey: '0123456789abcdef0123456789abcdef', ...overrides };
}

async function connectedClient(server: Server): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'spec-client', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function fakeRequest(apiKey: string | undefined, body: unknown = {}): any {
  return {
    header: (name: string) => (name.toLowerCase() === 'apikey' ? apiKey : undefined),
    body,
  };
}

function fakeResponse(): { status: jest.Mock; json: jest.Mock; on: jest.Mock; sent: unknown[] } {
  const sent: unknown[] = [];
  const response: any = { sent };
  response.status = jest.fn().mockReturnValue(response);
  response.json = jest.fn((body: unknown) => {
    sent.push(body);
    return response;
  });
  response.on = jest.fn();
  return response;
}

beforeEach(() => {
  settingsGet.mockReset();
  keyOwner.mockReset();
  sessionUser.mockReset();
});

const OWNER = { user_id: 7, timezone: 'Europe/Prague', groups: [{ group_id: 3 }], active: true, locked: false };

describe('one address: llm/mcp', () => {
  let app: INestApplication;
  let xbot: RecordingMcpService;

  beforeEach(async () => {
    xbot = new RecordingMcpService();
    const moduleRef = await Test.createTestingModule({
      controllers: [PyxbotMcpPublicController],
      providers: [{ provide: PyxbotMcpService, useValue: xbot }],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    settingsGet.mockResolvedValue({ PYXBOT_MCP_ENABLED: 'true' });
    keyOwner.mockResolvedValue(OWNER);
  });

  afterEach(async () => {
    await app.close();
  });

  it('declares llm/mcp and no other address', () => {
    expect(Reflect.getMetadata(PATH_METADATA, PyxbotMcpPublicController)).toBe('api/public/v1');
    expect(Reflect.getMetadata(PATH_METADATA, PyxbotMcpPublicController.prototype.mcp)).toBe('llm/mcp');
  });

  it('pyxbot/mcp is no address of the server', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/public/v1/pyxbot/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .set('apiKey', '0123456789abcdef0123456789abcdef')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_objects', arguments: { query: 'app01' } } });

    expect(response.status).toBe(404);
    expect(xbot.calls).toEqual([]);
  });

  it.each(['/api/public/v1/llm/mcp'])('%s lists the agent tools with their output schemas', async (path) => {
    const response = await request(app.getHttpServer())
      .post(path)
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .set('apiKey', '0123456789abcdef0123456789abcdef')
      .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });

    expect(response.status).toBe(200);
    const tools = response.body.result.tools;
    expect(tools.map((tool: { name: string }) => tool.name)).toEqual(['begin_context', 'search_objects']);
    expect(tools[1].outputSchema).toEqual(OUTPUT_SCHEMA);
    expect(keyOwner).toHaveBeenCalledWith(expect.anything(), true);
  });

  it.each(['/api/public/v1/llm/mcp'])('%s answers initialize as xormon, with the agent instructions', async (path) => {
    const response = await request(app.getHttpServer())
      .post(path)
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .set('apiKey', '0123456789abcdef0123456789abcdef')
      .send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'spec', version: '1' } },
      });

    expect(response.status).toBe(200);
    expect(response.body.result.serverInfo.name).toBe(MCP_SERVER_NAME);
    expect(MCP_SERVER_NAME).toBe('xormon');
    expect(response.body.result.instructions).toBe((LISTED as { list: { instructions: string } }).list.instructions);
  });

  it('hands the agent the caller behind the key: the user, the groups, the zone and the key itself', async () => {
    await request(app.getHttpServer())
      .post('/api/public/v1/llm/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .set('apiKey', '0123456789abcdef0123456789abcdef')
      .send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'search_objects', arguments: { query: 'app01' } } });

    expect(xbot.calls).toEqual([
      {
        tool: 'search_objects',
        args: { query: 'app01' },
        caller: {
          userId: 7,
          groupIds: [3],
          timezone: 'Europe/Prague',
          apiKey: '0123456789abcdef0123456789abcdef',
          uiBase: null,
        },
      },
    ]);
    // a call opens no session, so it asks the agent for no instructions
    expect(xbot.lists).toBe(0);
  });

  it('hands the agent the address of NG\'s UI from ALERTING_XORMON_URL, read with the switch', async () => {
    settingsGet.mockResolvedValue({ PYXBOT_MCP_ENABLED: 'true', ALERTING_XORMON_URL: 'https://xormon.example.test/' });
    await request(app.getHttpServer())
      .post('/api/public/v1/llm/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .set('Content-Type', 'application/json')
      .set('apiKey', '0123456789abcdef0123456789abcdef')
      .send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'begin_context', arguments: {} } });

    expect(xbot.calls[0].caller?.uiBase).toBe('https://xormon.example.test/');
    expect(settingsGet).toHaveBeenCalledTimes(1);
    expect(settingsGet).toHaveBeenCalledWith({ keys: ['PYXBOT_MCP_ENABLED', 'LLM_MCP_ENABLED', 'ALERTING_XORMON_URL'] });
  });
});

describe('the caller is the owner of the API key, and only an active, unlocked one', () => {
  it('takes the caller from the key, never from a browser session that came with the request', async () => {
    settingsGet.mockResolvedValue({ PYXBOT_MCP_ENABLED: 'true' });
    sessionUser.mockResolvedValue({ ...OWNER, user_id: 99, groups: [{ group_id: 9 }] });
    keyOwner.mockResolvedValue(OWNER);
    const xbot = new RecordingMcpService();
    const controller = controllerWith(xbot);
    const built: XbotMcpCaller[] = [];
    jest.spyOn(controller as any, 'buildServer').mockImplementation((...args: unknown[]) => {
      built.push(args[0] as XbotMcpCaller);
      throw new Error('stop after the caller is known');
    });

    await expect(controller.mcp(fakeRequest('0123456789abcdef0123456789abcdef'), fakeResponse())).rejects.toThrow(
      'stop after the caller is known',
    );

    expect(keyOwner).toHaveBeenCalledWith(expect.anything(), true);
    expect(sessionUser).not.toHaveBeenCalled();
    expect(built.map((one) => [one.userId, one.groupIds])).toEqual([[7, [3]]]);
  });

  it.each([
    ['no user behind the key', undefined],
    ['a deactivated user', { ...OWNER, active: false }],
    ['a locked user', { ...OWNER, locked: true }],
  ])('refuses %s with the same 401, and asks the agent nothing', async (_what, owner) => {
    settingsGet.mockResolvedValue({ PYXBOT_MCP_ENABLED: 'true' });
    keyOwner.mockResolvedValue(owner);
    sessionUser.mockResolvedValue(owner); // whichever lookup the door used, the user is the same one
    const xbot = new RecordingMcpService();
    const controller = controllerWith(xbot);
    const buildServer = jest.spyOn(controller as any, 'buildServer');

    const refused = controller.mcp(fakeRequest('0123456789abcdef0123456789abcdef'), fakeResponse());

    await expect(refused).rejects.toThrow('Unauthorized access');
    await expect(refused).rejects.toMatchObject({ status: 401 });
    expect(buildServer).not.toHaveBeenCalled();
    expect(xbot.calls).toEqual([]);
    expect(xbot.lists).toBe(0);
  });
});

describe('one server per request (overlapping calls do not collide)', () => {
  it('connects two servers built for two concurrent requests without throwing', async () => {
    const controller = controllerWith(new RecordingMcpService());
    const first = controller.build(caller({ timezone: 'UTC' }));
    const second = controller.build(caller({ timezone: 'Europe/Prague' }));
    const [firstTransport] = InMemoryTransport.createLinkedPair();
    const [secondTransport] = InMemoryTransport.createLinkedPair();

    await expect(
      Promise.all([first.connect(firstTransport), second.connect(secondTransport)]),
    ).resolves.toBeDefined();

    await first.close();
    await second.close();
  });

  it('serves both of two overlapping tool calls, each with its own caller', async () => {
    const xbot = new RecordingMcpService();
    const controller = controllerWith(xbot);
    const firstClient = await connectedClient(controller.build(caller({ userId: 7 })));
    const secondClient = await connectedClient(controller.build(caller({ userId: 8 })));

    await Promise.all([
      firstClient.callTool({ name: 'search_objects', arguments: { query: 'app01' } }),
      secondClient.callTool({ name: 'search_objects', arguments: { query: 'db01' } }),
    ]);

    expect(xbot.calls.map((call) => call.caller?.userId).sort()).toEqual([7, 8]);
  });

  it('THE REGRESSION GUARD: one shared server would still refuse the second transport', async () => {
    const controller = controllerWith(new RecordingMcpService());
    const shared = controller.build(caller());
    const [firstTransport] = InMemoryTransport.createLinkedPair();
    const [secondTransport] = InMemoryTransport.createLinkedPair();

    await shared.connect(firstTransport);
    await expect(shared.connect(secondTransport)).rejects.toThrow(/Already connected to a transport/);
    await shared.close();
  });
});

describe('tools/list and tools/call - the agent\'s tools, the agent\'s bodies, the agent\'s is_error', () => {
  it('publishes exactly the tools the agent lists, output schemas included', async () => {
    const client = await connectedClient(controllerWith(new RecordingMcpService()).build(caller()));
    const { tools } = await client.listTools();
    expect(tools).toEqual((LISTED as { list: { tools: unknown[] } }).list.tools);
  });

  it('asks the agent on every listing, so a changed description needs no backend build', async () => {
    const xbot = new RecordingMcpService();
    const client = await connectedClient(controllerWith(xbot).build(caller()));
    await client.listTools();
    const list = (LISTED as { list: any }).list;
    xbot.listed = { list: { ...list, tools: [{ ...list.tools[1], description: 'Find objects, reworded.' }] } };
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.description)).toEqual(['Find objects, reworded.']);
    expect(xbot.lists).toBe(2);
  });

  it('fails the listing with a sentence the client can read when the agent has no list to give', async () => {
    const xbot = new RecordingMcpService();
    xbot.listed = { problem: 'unreachable' };
    const client = await connectedClient(controllerWith(xbot).build(caller()));
    await expect(client.listTools()).rejects.toThrow(XBOT_MCP_DOOR_ERRORS.unreachable.message);
  });

  it('passes an answer on as structured content and the same JSON as text, isError false', async () => {
    const xbot = new RecordingMcpService();
    const client = await connectedClient(controllerWith(xbot).build(caller()));
    await client.listTools(); // the client checks structured content against the output schema from here on
    const result = (await client.callTool({ name: 'search_objects', arguments: { query: 'app01' } })) as any;
    expect(result.structuredContent).toEqual(ANSWER.body);
    expect(JSON.parse(result.content[0].text)).toEqual(ANSWER.body);
    expect(result.isError).toBe(false);
  });

  it('marks a refusal isError true, and its body still passes the output schema', async () => {
    const xbot = new RecordingMcpService();
    xbot.answer = REFUSAL;
    const client = await connectedClient(controllerWith(xbot).build(caller()));
    await client.listTools();
    const result = (await client.callTool({ name: 'search_objects', arguments: { query: 'app01' } })) as any;
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toEqual(REFUSAL.body);
    expect(JSON.parse(result.content[0].text)).toEqual(REFUSAL.body);
  });

  it('isError is the agent\'s decision, never read from the body here', async () => {
    const xbot = new RecordingMcpService();
    xbot.answer = { body: ANSWER.body, isError: true };
    const client = await connectedClient(controllerWith(xbot).build(caller()));
    const result = (await client.callTool({ name: 'search_objects', arguments: {} })) as any;
    expect(result.isError).toBe(true);
  });

  it('a refusal the door writes itself (the agent not answering) is in the agent\'s refusal shape and passes the output schema', async () => {
    const xbot = new RecordingMcpService();
    xbot.answer = doorErrorResult('search_objects', XBOT_MCP_DOOR_ERRORS.unreachable);
    const client = await connectedClient(controllerWith(xbot).build(caller()));
    await client.listTools();
    const result = (await client.callTool({ name: 'search_objects', arguments: { query: 'app01' } })) as any;
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe('internal_error');
    expect(result.structuredContent.context).toBeNull();
  });

  it('builds the server under the name xormon, and gives the instructions only when it has them', async () => {
    const controller = controllerWith(new RecordingMcpService());
    const withInstructions = await connectedClient(controller.build(caller(), 'Call begin_context first.'));
    expect(withInstructions.getServerVersion()?.name).toBe('xormon');
    expect(withInstructions.getInstructions()).toBe('Call begin_context first.');
    const without = await connectedClient(controller.build(caller()));
    expect(without.getInstructions()).toBeUndefined();
  });
});

describe('the enabled switch (read per request, refused in one typed body)', () => {
  it('answers a switched-off server with a typed body, not a Nest exception envelope', async () => {
    settingsGet.mockResolvedValue({ PYXBOT_MCP_ENABLED: 'false' });
    const controller = controllerWith(new RecordingMcpService());
    const response = fakeResponse();

    await controller.mcp(fakeRequest('a-key'), response);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.sent[0]).toEqual(mcpDisabledBody());
    expect(response.sent[0]).toEqual({
      error: { code: 'mcp_disabled', message: MCP_DISABLED_MESSAGE, contract: PYXBOT_DOOR_CONTRACT },
      contract: PYXBOT_DOOR_CONTRACT,
    });
    expect(keyOwner).not.toHaveBeenCalled();
  });

  it('falls back to the old LLM_MCP_ENABLED while the new key is unset', async () => {
    settingsGet.mockResolvedValue({ LLM_MCP_ENABLED: 'false' });
    const response = fakeResponse();
    await controllerWith(new RecordingMcpService()).mcp(fakeRequest('a-key'), response);
    expect(response.status).toHaveBeenCalledWith(503);
  });

  it('re-reads the switch on every request, so a toggle needs no restart', async () => {
    settingsGet
      .mockResolvedValueOnce({ PYXBOT_MCP_ENABLED: 'false' })
      .mockResolvedValueOnce({ PYXBOT_MCP_ENABLED: 'true' });
    keyOwner.mockResolvedValue(undefined);
    const controller = controllerWith(new RecordingMcpService());

    const refused = fakeResponse();
    await controller.mcp(fakeRequest('a-key'), refused);
    expect(refused.status).toHaveBeenCalledWith(503);

    await expect(controller.mcp(fakeRequest('a-key'), fakeResponse())).rejects.toThrow('Unauthorized access');
    expect(settingsGet).toHaveBeenCalledTimes(2);
    expect(settingsGet).toHaveBeenLastCalledWith({
      keys: ['PYXBOT_MCP_ENABLED', 'LLM_MCP_ENABLED', 'ALERTING_XORMON_URL'],
    });
  });
});

// fixtures recorded from the agent's own tests, validated with the real SDK client the way Cursor/Claude Desktop would
describe('the agent\'s recorded tools and bodies at a real MCP client', () => {
  const recorded = JSON.parse(readFileSync(resolve(__dirname, '../../../../pyxbotagent/tests/fixtures/mcp/calls.json'), 'utf8')) as {
    tools: any[];
    calls: { tool: string; body: Record<string, unknown>; is_error: boolean }[];
  };

  it.each(recorded.calls.map((call, index) => [index, call.tool, call.is_error] as const))(
    'call %i (%s) passes the output schema of its tool at the client, isError %s',
    async (index) => {
      const call = recorded.calls[index];
      const xbot = new RecordingMcpService();
      xbot.listed = { list: { schema_version: XBOT_MCP_CONTRACT, instructions: 'x', tools: recorded.tools } };
      xbot.answer = { body: call.body, isError: call.is_error };
      const client = await connectedClient(controllerWith(xbot).build(caller()));
      const { tools } = await client.listTools();
      expect(tools.find((tool) => tool.name === call.tool)?.outputSchema).toBeDefined();

      const result = (await client.callTool({ name: call.tool, arguments: {} })) as any;

      expect(result.structuredContent).toEqual(call.body);
      expect(result.isError).toBe(call.is_error);
      expect(JSON.parse(result.content[0].text)).toEqual(call.body);
    },
  );

  it.each(['refusedRequest', 'failedInside'] as const)(
    'the refusal the door writes from the agent\'s own service error (%s) passes the output schema at the client',
    async (which) => {
      const xbot = new RecordingMcpService();
      xbot.listed = { list: { schema_version: XBOT_MCP_CONTRACT, instructions: 'x', tools: recorded.tools } };
      xbot.answer = doorErrorResult('search_objects', XBOT_MCP_DOOR_ERRORS[which]);
      const client = await connectedClient(controllerWith(xbot).build(caller()));
      await client.listTools();

      const result = (await client.callTool({ name: 'search_objects', arguments: {} })) as any;

      expect(result.isError).toBe(true);
      expect(result.structuredContent.error.code).toBe(XBOT_MCP_DOOR_ERRORS[which].code);
    },
  );

  it('the client refuses a body that breaks the output schema (the check is real)', async () => {
    const xbot = new RecordingMcpService();
    xbot.listed = { list: { schema_version: XBOT_MCP_CONTRACT, instructions: 'x', tools: recorded.tools } };
    xbot.answer = { body: { answer: { tool: 'search_objects' }, context: null }, isError: false };
    const client = await connectedClient(controllerWith(xbot).build(caller()));
    await client.listTools();
    await expect(client.callTool({ name: 'search_objects', arguments: {} })).rejects.toThrow(/output schema/);
  });
});
