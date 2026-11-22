jest.mock('../configuration/llmSettings', () => ({ readLlmSettings: jest.fn() }));
jest.mock('../public/ApiKey', () => ({ ApiKey: {} }));
jest.mock('../configuration/PM', () => ({ PM: { isRunning: jest.fn(), isMasterBackend: jest.fn() } }));

import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { Logger } from '@nestjs/common';
import { DEFAULT_REQUEST_TIMEOUT_MSEC } from '@modelcontextprotocol/sdk/shared/protocol.js';
import Ajv2020 from 'ajv/dist/2020';
import {
  MCP_DISABLED_MESSAGE,
  MCP_TOOLS_UNAVAILABLE,
  PYXBOT_DOOR_CONTRACT,
  PyxbotMcpService,
  XBOT_MCP_CALL_TIMEOUT_MS,
  XBOT_MCP_CONTRACT,
  XBOT_MCP_DOOR_ERRORS,
  XBOT_MCP_PATHS,
  buildXbotMcpCallRequest,
  uiBaseOf,
  doorErrorResult,
  mcpApiKeyDigest,
  mcpDisabledBody,
  resolveMcpEnabled,
} from './pyxbot-mcp.service';
import { writeXbotStatus } from './agent/pyxbot-agent-install';

class TestableMcpService extends PyxbotMcpService {
  public xbotStatusFile = '/nonexistent/pyxbot-agent.status';
  public nextXbot: ((url: string, init: RequestInit) => Promise<globalThis.Response>) | undefined;

  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    if (this.nextXbot) {
      return this.nextXbot(url, init);
    }
    return Promise.reject(new Error('no agent answer was set up for this test'));
  }
}

function jsonResponse(status: number, body: unknown): globalThis.Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}


describe('mcpDisabledBody (§8 [NEW] mcp_disabled)', () => {
  it('is one typed error object with a code a client can branch on', () => {
    expect(mcpDisabledBody()).toEqual({
      error: {
        code: 'mcp_disabled',
        message: MCP_DISABLED_MESSAGE,
        contract: PYXBOT_DOOR_CONTRACT,
      },
      contract: PYXBOT_DOOR_CONTRACT,
    });
    expect(MCP_DISABLED_MESSAGE).toContain('retrying will not help');
  });
});

describe('resolveMcpEnabled (seamless flag migration, PLAN §2.2/6)', () => {
  it('takes the old flag while the new key is unset', () => {
    expect(resolveMcpEnabled({ LLM_MCP_ENABLED: 'true' })).toBe(true);
    expect(resolveMcpEnabled({ LLM_MCP_ENABLED: 'false' })).toBe(false);
  });

  it('ignores the old flag once the new key is set', () => {
    expect(resolveMcpEnabled({ PYXBOT_MCP_ENABLED: 'false', LLM_MCP_ENABLED: 'true' })).toBe(false);
    expect(resolveMcpEnabled({ PYXBOT_MCP_ENABLED: 'true', LLM_MCP_ENABLED: 'false' })).toBe(true);
  });

  it('is off when neither key says anything', () => {
    expect(resolveMcpEnabled({})).toBe(false);
    expect(resolveMcpEnabled(undefined)).toBe(false);
    expect(resolveMcpEnabled({ PYXBOT_MCP_ENABLED: '', LLM_MCP_ENABLED: '' })).toBe(false);
  });

  it('an empty new key still falls back, so a blank row cannot switch a customer off', () => {
    expect(resolveMcpEnabled({ PYXBOT_MCP_ENABLED: '', LLM_MCP_ENABLED: 'true' })).toBe(true);
  });
});

const SCHEMA_DIR = resolve(__dirname, '../../../pyxbotagent/schema');
const MCP_SCHEMA = 'urn:xormon:pyxbot:agent:schema:mcp-context';
const CALLER_KEY = '0123456789abcdef0123456789abcdef';
const XBOT_TOKEN = 'xbot-service-token-for-tests-0123456789';
const XBOT_ENV_KEYS = ['XORMON_PYXBOT_AGENT_TOKEN', 'DB_DATABASE'] as const;
const savedXbotEnv: Record<string, string | undefined> = {};

/** All agent schemas loaded together, so the cross-file references resolve as they do in the agent. */
function xbotSchema(ref: string) {
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  for (const file of readdirSync(SCHEMA_DIR).filter((name) => name.endsWith('.json'))) {
    ajv.addSchema(JSON.parse(readFileSync(join(SCHEMA_DIR, file), 'utf8')));
  }
  const validate = ajv.getSchema(`${MCP_SCHEMA}#/$defs/${ref}`);
  if (!validate) {
    throw new Error(`schema ${ref} not found in ${SCHEMA_DIR}`);
  }
  return validate;
}

function useXbotEnv(): void {
  for (const key of XBOT_ENV_KEYS) {
    savedXbotEnv[key] = process.env[key];
  }
  process.env['XORMON_PYXBOT_AGENT_TOKEN'] = XBOT_TOKEN;
  process.env['DB_DATABASE'] = 'lab-test';
}

function restoreXbotEnv(): void {
  for (const key of XBOT_ENV_KEYS) {
    if (savedXbotEnv[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = savedXbotEnv[key];
    }
  }
}

const CALLER = { userId: 7, groupIds: [3, 3, 1], timezone: 'Europe/Prague', apiKey: CALLER_KEY };

const TOOL_LIST = {
  schema_version: XBOT_MCP_CONTRACT,
  instructions: 'You read an XorMon NG installation through these tools.',
  tools: [
    {
      name: 'begin_context',
      description: 'Start the tool context of one conversation. Answers its context_id.',
      area: 'help',
      summary: 'Opens a conversation and says what the tools can do.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object', oneOf: [{}, {}] },
    },
    {
      // simulates an older agent that lists no area or summary
      name: 'find_by_address',
      description: 'Find objects by an address (IP, host name, WWN, ...). eq finds the objects of one address.',
      inputSchema: { type: 'object', properties: {} },
      outputSchema: { type: 'object', oneOf: [{}, {}] },
    },
  ],
};

const XBOT_ANSWER = {
  schema_version: XBOT_MCP_CONTRACT,
  body: {
    contract: 'agent.tools/1',
    tool: 'search_objects',
    error: { code: 'unknown_ref', message: 'That is not held here.', detail: null, contract: 'agent.tools/1' },
    context: null,
  },
  is_error: true,
};

describe('the agent MCP routes: the tool list, one call, the settings page', () => {
  let service: TestableMcpService;
  let logs: string[];

  beforeEach(() => {
    useXbotEnv();
    service = new TestableMcpService();
    logs = [];
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((message: unknown) => {
        logs.push(String(message));
      });
    }
  });

  afterEach(() => {
    restoreXbotEnv();
    jest.restoreAllMocks();
    expect(logs.join('\n')).not.toContain(CALLER_KEY);
    expect(logs.join('\n')).not.toContain(XBOT_TOKEN);
  });

  it('lists the tools with a GET to /v1/mcp/tools under the service token, and passes the list on as it came', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    service.nextXbot = async (url, init) => {
      seen.push({ url, init });
      return jsonResponse(200, TOOL_LIST);
    };
    await expect(service.listXbotTools()).resolves.toEqual({ list: TOOL_LIST });
    expect(seen[0].url).toBe(`http://127.0.0.1:8610${XBOT_MCP_PATHS.tools}`);
    expect(seen[0].init.method).toBe('GET');
    expect((seen[0].init.headers as Record<string, string>).Authorization).toBe(`Bearer ${XBOT_TOKEN}`);
  });

  it('has no list when the agent is not configured, not reachable, too slow, refuses the token or answers no list', async () => {
    delete process.env['XORMON_PYXBOT_AGENT_TOKEN'];
    service.nextXbot = async () => {
      throw new Error('must not be asked');
    };
    await expect(service.listXbotTools()).resolves.toEqual({ problem: 'notConfigured' });
    useXbotEnv();

    service.nextXbot = async () => {
      throw new TypeError('fetch failed');
    };
    await expect(service.listXbotTools()).resolves.toEqual({ problem: 'unreachable' });

    service.nextXbot = async () => jsonResponse(401, { schema_version: XBOT_MCP_CONTRACT, error: { code: 'unauthorized', message: 'no' } });
    await expect(service.listXbotTools()).resolves.toEqual({ problem: 'notConfigured' });
    expect(logs.some((line) => line.includes('process manager started with Nest'))).toBe(true);

    service.nextXbot = async () => jsonResponse(200, { tools: 'none' });
    await expect(service.listXbotTools()).resolves.toEqual({ problem: 'malformed' });
  });

  it('gives up on the list when the agent does not answer in time', async () => {
    jest.useFakeTimers();
    try {
      service.nextXbot = (_url, init) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
      const listing = service.listXbotTools();
      await jest.advanceTimersByTimeAsync(15_001);
      await expect(listing).resolves.toEqual({ problem: 'timeout' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('posts one call to /v1/mcp/call: the tool, the arguments as sent, who calls, and the caller\'s own key', async () => {
    const seen: { url: string; body: any }[] = [];
    service.nextXbot = async (url, init) => {
      seen.push({ url, body: JSON.parse(String(init.body)) });
      return jsonResponse(200, XBOT_ANSWER);
    };
    const args = { query: 'app01', context_id: `tc_${'ab'.repeat(16)}` };
    const result = await service.callXbotTool('search_objects', args, CALLER);

    expect(result).toEqual({ body: XBOT_ANSWER.body, isError: true });
    expect(seen[0].url).toBe(`http://127.0.0.1:8610${XBOT_MCP_PATHS.call}`);
    const sent = seen[0].body;
    expect(sent.tool).toBe('search_objects');
    expect(sent.arguments).toEqual(args);
    expect(sent.credentials).toEqual({ ng_api_key: CALLER_KEY, ng_base_url: null, model: null });
    expect(sent.caller).toMatchObject({ installation_id: 'lab-test', user_id: 7, group_ids: [3, 1], timezone: 'Europe/Prague' });
    expect(sent.caller.api_key_digest).toBe(mcpApiKeyDigest(CALLER_KEY));
    expect(JSON.stringify(sent.caller)).not.toContain(CALLER_KEY);
    const validate = xbotSchema('McpCallRequest');
    expect(validate(sent)).toBe(true);
  });

  it('passes the agent\'s body and is_error on unchanged, an answer as well as a refusal', async () => {
    const answer = { ...XBOT_ANSWER, body: { answer: { tool: 'search_objects' }, context: null }, is_error: false };
    service.nextXbot = async () => jsonResponse(200, answer);
    await expect(service.callXbotTool('search_objects', {}, CALLER)).resolves.toEqual({ body: answer.body, isError: false });
  });

  it('writes its own refusal, in the agent\'s refusal shape, only when the agent answered no call', async () => {
    const validate = xbotSchema('McpToolError');
    const cases: [() => Promise<globalThis.Response>, { code: string; message: string }][] = [
      [async () => { throw new TypeError('fetch failed'); }, XBOT_MCP_DOOR_ERRORS.unreachable],
      [async () => jsonResponse(403, {}), XBOT_MCP_DOOR_ERRORS.notConfigured],
      [async () => jsonResponse(500, { schema_version: XBOT_MCP_CONTRACT, error: { code: 'internal_error', message: 'x' } }), XBOT_MCP_DOOR_ERRORS.failedInside],
      [async () => jsonResponse(502, { error: 'Bad Gateway' }), XBOT_MCP_DOOR_ERRORS.malformed],
      [async () => new Response('not json', { status: 200 }), XBOT_MCP_DOOR_ERRORS.malformed],
      [async () => jsonResponse(200, { ...XBOT_ANSWER, body: { note: `the key ${CALLER_KEY}` } }), XBOT_MCP_DOOR_ERRORS.leaked],
    ];
    for (const [answer, expected] of cases) {
      service.nextXbot = answer;
      const result = await service.callXbotTool('search_objects', { query: 'x' }, CALLER);
      expect(result.isError).toBe(true);
      expect(result.body).toEqual(doorErrorResult('search_objects', expected).body);
      expect(validate(result.body)).toBe(true);
    }
  });

  it.each([
    [413, 'The body is larger than 256000 bytes.'],
    [400, 'The body is not an MCP call: tool is too long'],
  ])('reads the agent\'s own service error: a %i malformed_request stays malformed_request and never says to retry', async (status, message) => {
    service.nextXbot = async () => jsonResponse(status, { schema_version: XBOT_MCP_CONTRACT, error: { code: 'malformed_request', message } });
    const result = await service.callXbotTool('narrow_selection', { object_refs: ['o_1'] }, CALLER);

    expect(result).toEqual(doorErrorResult('narrow_selection', XBOT_MCP_DOOR_ERRORS.refusedRequest));
    expect(result.body.error).toMatchObject({ code: 'malformed_request' });
    expect(XBOT_MCP_DOOR_ERRORS.refusedRequest.message).not.toMatch(/retry/i);
    // a fixed sentence of the door's own, never the agent's words
    expect(JSON.stringify(result.body)).not.toContain(message);
    expect(xbotSchema('McpToolError')(result.body)).toBe(true);
  });

  it('every refusal the door can write passes the agent\'s McpToolError schema', () => {
    const validate = xbotSchema('McpToolError');
    for (const error of Object.values(XBOT_MCP_DOOR_ERRORS)) {
      const result = doorErrorResult('read_metrics', error);
      expect(validate(result.body)).toBe(true);
      expect(result.isError).toBe(true);
    }
  });

  it('waits long enough for the agent to end a call itself (45 s), and gives up before an SDK client does', () => {
    expect(XBOT_MCP_CALL_TIMEOUT_MS).toBeGreaterThan(45_000);
    expect(XBOT_MCP_CALL_TIMEOUT_MS).toBeLessThan(DEFAULT_REQUEST_TIMEOUT_MSEC);
    expect(DEFAULT_REQUEST_TIMEOUT_MSEC).toBe(60_000);
  });

  it('the settings page gets each tool\'s area and sentence for a person as the agent lists them, with the whole description', async () => {
    service.nextXbot = async () => jsonResponse(200, TOOL_LIST);
    await expect(service.toolSummaries()).resolves.toEqual({
      tools: [
        {
          name: 'begin_context',
          area: 'help',
          summary: 'Opens a conversation and says what the tools can do.',
          description: 'Start the tool context of one conversation. Answers its context_id.',
        },
        {
          // no area/summary from the agent -> empty strings, nothing made up
          name: 'find_by_address',
          area: '',
          summary: '',
          description: 'Find objects by an address (IP, host name, WWN, ...). eq finds the objects of one address.',
        },
      ],
    });
  });

  it('the settings page gets an area or a sentence that is not text as none', async () => {
    const odd = {
      ...TOOL_LIST,
      tools: [{ ...TOOL_LIST.tools[0], area: 7, summary: { text: 'x' } }],
    };
    service.nextXbot = async () => jsonResponse(200, odd);
    const listed = await service.toolSummaries();
    expect(listed).toEqual({
      tools: [{ name: 'begin_context', area: '', summary: '', description: TOOL_LIST.tools[0].description }],
    });
  });

  it('the settings page is told the tools are unavailable, and never gets a list of the door\'s own', async () => {
    service.nextXbot = async () => {
      throw new TypeError('fetch failed');
    };
    const listed = await service.toolSummaries();
    expect(listed).toEqual({ error: { code: 'tools_unavailable', message: MCP_TOOLS_UNAVAILABLE.unreachable } });
    expect(MCP_TOOLS_UNAVAILABLE.unreachable.startsWith('Tools unavailable')).toBe(true);
  });

  it('the settings page is told why the agent was not started, when the process manager left a reason', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pyxbot-status-'));
    try {
      service.xbotStatusFile = join(dir, 'pyxbot-agent.status');
      writeXbotStatus('skipped', 'The XBot agent needs Python 3.11 or newer (found 3.9).', service.xbotStatusFile);
      service.nextXbot = async () => {
        throw new TypeError('fetch failed');
      };
      expect(await service.toolSummaries()).toEqual({
        error: { code: 'tools_unavailable', message: 'The XBot agent needs Python 3.11 or newer (found 3.9).' },
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the pieces of an agent call', () => {
  it('a key digest is a digest: stable, one per key, never the key', () => {
    expect(mcpApiKeyDigest(CALLER_KEY)).toMatch(/^[0-9a-f]{64}$/);
    expect(mcpApiKeyDigest(CALLER_KEY)).toBe(mcpApiKeyDigest(CALLER_KEY));
    expect(mcpApiKeyDigest(CALLER_KEY)).not.toBe(mcpApiKeyDigest('fedcba9876543210fedcba9876543210'));
    expect(mcpApiKeyDigest(CALLER_KEY)).not.toContain(CALLER_KEY);
  });

  it('a caller without a usable zone reads UTC, and arguments that are no object are sent as none', () => {
    const request = buildXbotMcpCallRequest({
      tool: 'about',
      args: ['x'] as unknown as Record<string, unknown>,
      caller: { ...CALLER, timezone: '' },
      installationId: 'lab-test',
      now: 1_790_000_000_000,
    });
    expect(request.caller.timezone).toBe('Etc/UTC');
    expect(request.arguments).toEqual({});
    expect(request.caller.expires_at - request.caller.issued_at).toBe(5 * 60 * 1000);
    expect(request.caller.client).toEqual({ kind: 'mcp-client', name: null, version: null });
    expect(request.caller.ui_base).toBeNull();
  });

  it.each([
    ['https://xormon.example.test/', 'https://xormon.example.test'],
    ['  https://xormon.example.test/ng//  ', 'https://xormon.example.test/ng'],
    ['http://10.0.0.5:8443', 'http://10.0.0.5:8443'],
    ['', null],
    [null, null],
    [undefined, null],
    ['ftp://xormon.example.test', null],
    [`https://${'a'.repeat(520)}.test`, null],
  ])('the address of NG\'s UI %p goes to the agent as ui_base %p', (setting, expected) => {
    const request = buildXbotMcpCallRequest({
      tool: 'begin_context',
      args: {},
      caller: { ...CALLER, uiBase: setting },
      installationId: 'lab-test',
      now: 1_790_000_000_000,
    });
    expect(request.caller.ui_base).toBe(expected);
    expect(xbotSchema('McpCallRequest')(request)).toBe(true);
  });

  it.each([
    ['xormon.example.test', 8443, 'https://xormon.example.test:8443'],
    ['xormon.example.test/', '8443', 'https://xormon.example.test:8443'],
    ['10.0.0.5:9443', 8443, 'https://10.0.0.5:9443'],
    ['xormon.example.test/ng', 8443, 'https://xormon.example.test:8443/ng'],
    ['xormon.example.test', undefined, 'https://xormon.example.test'],
  ])('a bare host %p is completed as the alert mails complete it (port %p): %p', (setting, port, expected) => {
    expect(uiBaseOf(setting, port)).toBe(expected);
  });
});
