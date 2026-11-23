function mockTool(name: string) {
  return {
    NAME: name,
    DESCRIPTION: `${name} tool`,
    INPUT_SCHEMA: { type: 'object', properties: { query: { type: 'string', description: 'what to look for' } }, required: ['query'] },
    execute: jest.fn(async () => `${name} result`),
  };
}

jest.mock('./tools/technology.tool', () => ({ TechnologiesTool: mockTool('technologies') }));
jest.mock('./tools/subsystem.tool', () => ({ SubsystemsTool: mockTool('subsystems') }));
jest.mock('./tools/properties.tool', () => ({ PropertiesTool: mockTool('properties') }));
jest.mock('./tools/configuration.tool', () => ({ ConfigurationTool: mockTool('configuration') }));
jest.mock('./tools/search.tool', () => ({ SearchTool: mockTool('search') }));
jest.mock('./tools/metrics.tool', () => ({ MetricsTool: mockTool('metrics') }));
jest.mock('./tools/top.tool', () => ({ TopTool: mockTool('top') }));
jest.mock('./tools/performance.tool', () => ({ PerformanceTool: mockTool('performance') }));
jest.mock('./tools/alerts.tool', () => ({ AlertTool: mockTool('alert') }));
jest.mock('./tools/documentation.tool', () => ({ DocumentationTool: mockTool('documentation') }));
jest.mock('./tools/page.tool', () => ({ PageTool: mockTool('page') }));
jest.mock('./tools/healthStatus.tool', () => ({ HealthStatusTool: mockTool('healthStatus') }));
jest.mock('./tools/tags.tool', () => ({ TagsTool: mockTool('tags') }));
jest.mock('./tools/ToolDefinition', () => ({}));
jest.mock('../configuration/Settings', () => ({ Settings: { get: jest.fn() } }));
jest.mock('../configuration/llmSettings', () => ({ decryptLlmApiKey: jest.fn() }));
jest.mock('../configuration/App', () => ({ App: { getVersion: () => '1.0.0-test' } }));
jest.mock('../users/User', () => ({ User: { getUserByRequest: jest.fn(async () => ({ user_id: 7 })) } }));
jest.mock('@xormon/config/dataSource', () => ({ getDataSource: jest.fn() }));
jest.mock('@entity/objectItem.entity', () => ({ ObjectItem: class ObjectItem {} }));
jest.mock('@entity/llmHistory.entity', () => ({ LLMHistory: class LLMHistory {} }));
jest.mock('@entity/llmHistoryMessage.entity', () => ({ LLMHistoryMessage: class LLMHistoryMessage {} }));
jest.mock('@common/hostcfgs/hostcfgData.types', () => ({ PROTO: { HTTP: 'http', HTTPS: 'https' } }));
jest.mock('@xormon/request/request.builder', () => ({
  RequestBuilder: { simpleRequest: jest.fn() },
  RequestMethod: { POST: 'POST' },
}));
jest.mock('@xormon/service/log/Format', () => ({ logFormat: {} }));
jest.mock('winston', () => ({
  createLogger: () => ({ log: jest.fn(), error: jest.fn() }),
  format: { combine: jest.fn(), timestamp: jest.fn() },
  transports: { File: jest.fn() },
}));

import { XormonException } from '@xormon/exception/xormon.exception';
import { RequestBuilder } from '@xormon/request/request.builder';
import { Settings } from '../configuration/Settings';
import { decryptLlmApiKey } from '../configuration/llmSettings';
import { anthropicMessagesUrl, fromAnthropicResponse, toAnthropicRequest } from './llm.anthropic';
import { LLMService } from './llm.service';

const MODEL_KEY = 'sk-ant-test-key-0123456789';
const simpleRequest = RequestBuilder.simpleRequest as jest.Mock;
const settingsGet = Settings.get as jest.Mock;
const decrypt = decryptLlmApiKey as jest.Mock;

function answer(body: unknown) {
  return { statusCode: 200, body: JSON.stringify(body) };
}

function sent(call: number) {
  const [options] = simpleRequest.mock.calls[call];
  return { options, body: JSON.parse(options.body) };
}

function newService() {
  const repository = { save: jest.fn(async () => ({ llm_history_id: 5 })), findOneBy: jest.fn(), delete: jest.fn(), find: jest.fn() };
  return new LLMService(repository as never, repository as never);
}

describe('LLMService with Anthropic (Claude)', () => {
  let logged: string[];

  beforeEach(() => {
    jest.clearAllMocks();
    settingsGet.mockResolvedValue({
      LLM_PROVIDER: 'anthropic',
      LLM_MODEL: 'claude-sonnet-5',
      LLM_ENDPOINT: '',
      LLM_API_KEY: 'stored-encrypted',
      LLM_ENABLED: 'true',
    });
    decrypt.mockResolvedValue(MODEL_KEY);
    logged = [];
    for (const level of ['log', 'error', 'warn'] as const) {
      jest.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args.map((one) => (typeof one === 'string' ? one : JSON.stringify(one))).join(' '));
      });
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends a Messages API request with the key in x-api-key and the system prompt on top', async () => {
    simpleRequest.mockResolvedValueOnce(answer({
      id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-sonnet-5', stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'TEST ' }, { type: 'text', text: '[Test]' }],
    }));

    const reply = await newService().chat('Reply with TEST', [], '', {} as never, undefined, true);

    expect(reply.message).toContain('TEST');
    const { options, body } = sent(0);
    expect(options.url).toBe('https://api.anthropic.com/v1/messages');
    expect(options.method).toBe('POST');
    expect(options.headers).toEqual({
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
      'x-api-key': MODEL_KEY,
    });
    expect(body.model).toBe('claude-sonnet-5');
    expect(body.max_tokens).toBe(16000);
    expect(body.system).toContain('You are Xbot');
    expect(body.messages).toEqual([{ role: 'user', content: 'Reply with TEST' }]);
    expect(body.tools[0]).toEqual({
      name: 'technologies',
      description: 'technologies tool',
      input_schema: { type: 'object', properties: { query: { type: 'string', description: 'what to look for' } }, required: ['query'] },
    });
    expect(body.tool_choice).toEqual({ type: 'auto', disable_parallel_tool_use: true });
    expect(Object.keys(body).sort()).toEqual(['max_tokens', 'messages', 'model', 'system', 'tool_choice', 'tools']);
  });

  it('runs a tool round and sends Claude its own turn back unchanged, thinking included', async () => {
    const toolTurn = [
      { type: 'thinking', thinking: '', signature: 'sig-1' },
      { type: 'text', text: 'Let me look.' },
      { type: 'tool_use', id: 'toolu_1', name: 'search', input: { query: 'app01' } },
    ];
    simpleRequest
      .mockResolvedValueOnce(answer({ type: 'message', role: 'assistant', stop_reason: 'tool_use', content: toolTurn }))
      .mockResolvedValueOnce(answer({ type: 'message', role: 'assistant', stop_reason: 'end_turn',
        content: [{ type: 'text', text: 'app01 is a VM. [VM app01]' }] }));

    const reply = await newService().chat('Find app01', [], '', {} as never, undefined, true);

    expect(reply).toEqual({ topic: 'VM app01', topicId: 5, message: 'app01 is a VM. ' });
    expect(simpleRequest).toHaveBeenCalledTimes(2);
    expect(sent(1).body.messages).toEqual([
      { role: 'user', content: 'Find app01' },
      { role: 'assistant', content: toolTurn },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'search result' }] },
    ]);
  });

  it('an error from Anthropic is an invalid answer, and the key never reaches a log line', async () => {
    simpleRequest.mockResolvedValueOnce({
      statusCode: 401,
      body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }),
    });
    const service = newService();

    const failed = await service.chat('Hello', [], '', {} as never, undefined, true).then(() => null, (error) => error);

    expect(failed).toBeInstanceOf(XormonException);
    expect(failed.message).toBe('Invalid response from LLM');
    const winston = (service as unknown as { winstonLogger: { error: jest.Mock } }).winstonLogger.error;
    expect(winston).toHaveBeenCalledWith(expect.stringContaining('authentication_error'));
    expect(JSON.stringify(winston.mock.calls)).not.toContain(MODEL_KEY);
    expect(logged.join('\n')).not.toContain(MODEL_KEY);
  });

  it('takes the stored label of the provider as well, and a configured endpoint', async () => {
    settingsGet.mockResolvedValue({
      LLM_PROVIDER: 'Anthropic (Claude)', LLM_MODEL: 'claude-opus-5', LLM_ENDPOINT: 'https://llm-proxy.example/anthropic/v1/messages',
      LLM_API_KEY: 'stored-encrypted',
    });
    simpleRequest.mockResolvedValueOnce(answer({ type: 'message', content: [{ type: 'text', text: 'ok' }] }));

    await newService().chat('Hello', [], '', {} as never, undefined, true);

    expect(sent(0).options.url).toBe('https://llm-proxy.example/anthropic/v1/messages');
    expect(sent(0).body.model).toBe('claude-opus-5');
  });

  it('sends the Workspace ID in anthropic-workspace-id only when one is set', async () => {
    const workspace = 'wrkspc_011CZkZaBF1tNoB5wlCeusgy';
    const stored = { LLM_PROVIDER: 'anthropic', LLM_MODEL: 'claude-opus-5', LLM_API_KEY: 'stored-encrypted' };
    const ok = answer({ type: 'message', content: [{ type: 'text', text: 'ok' }] });

    settingsGet.mockResolvedValue({ ...stored, LLM_WORKSPACE_ID: workspace });
    simpleRequest.mockResolvedValueOnce(ok);
    await newService().chat('Hello', [], '', {} as never, undefined, true);
    expect(sent(0).options.headers).toEqual({
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
      'x-api-key': MODEL_KEY,
      'anthropic-workspace-id': workspace,
    });

    // empty, blank, missing or not a Workspace ID: no header at all (counter-examples)
    const without = [{ LLM_WORKSPACE_ID: '' }, { LLM_WORKSPACE_ID: '   ' }, {}, { LLM_WORKSPACE_ID: 'wrkspc_1\r\nx-evil: 1' }];
    for (const [index, extra] of without.entries()) {
      settingsGet.mockResolvedValue({ ...stored, ...extra });
      simpleRequest.mockResolvedValueOnce(ok);
      await newService().chat('Hello', [], '', {} as never, undefined, true);
      expect(sent(index + 1).options.headers).not.toHaveProperty('anthropic-workspace-id');
      expect(sent(index + 1).options.headers['x-api-key']).toBe(MODEL_KEY);
    }
  });

  it('leaves the other providers as they were: OpenAI still gets a Bearer token', async () => {
    settingsGet.mockResolvedValue({
      LLM_PROVIDER: 'openai', LLM_MODEL: 'gpt-4.1', LLM_API_KEY: 'stored-encrypted', LLM_WORKSPACE_ID: 'wrkspc_011CZkZaBF1tNoB5wlCeusgy',
    });
    simpleRequest.mockResolvedValueOnce(answer({ choices: [{ index: 0, message: { role: 'assistant', content: 'ok' } }] }));

    await newService().chat('Hello', [], '', {} as never, undefined, true);

    const { options, body } = sent(0);
    expect(options.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(options.headers.Authorization).toBe(`Bearer ${MODEL_KEY}`);
    expect(options.headers).not.toHaveProperty('x-api-key');
    expect(options.headers).not.toHaveProperty('anthropic-workspace-id');
    expect(body.messages[0].role).toBe('system');
  });
});

describe('Anthropic translation', () => {
  it('finds the Messages path under a bare server address and keeps any other path', () => {
    expect(anthropicMessagesUrl('')).toBe('https://api.anthropic.com/v1/messages');
    expect(anthropicMessagesUrl('https://api.anthropic.com')).toBe('https://api.anthropic.com/v1/messages');
    expect(anthropicMessagesUrl('https://api.anthropic.com/v1/')).toBe('https://api.anthropic.com/v1/messages');
    expect(anthropicMessagesUrl('https://api.anthropic.com/v1/messages')).toBe('https://api.anthropic.com/v1/messages');
    expect(anthropicMessagesUrl('http://gateway:8080/claude')).toBe('http://gateway:8080/claude');
  });

  it('opens with the user, joins turns of one role and rebuilds tool calls that came without their turn', () => {
    const request = toAnthropicRequest('claude-sonnet-5', [
      { role: 'system', content: 'Be brief.' },
      { role: 'assistant', content: 'Hi, I am Xbot.' },
      { role: 'user', content: 'First' },
      { role: 'user', content: 'Second' },
      { role: 'assistant', tool_calls: [{ id: 't1', function: { name: 'top', arguments: '{"query":"cpu"}' } }] },
      { role: 'tool', content: 'rows', tool_call_id: 't1' },
    ]);

    expect(request.system).toBe('Be brief.');
    expect(request.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'First' }, { type: 'text', text: 'Second' }] },
      { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'top', input: { query: 'cpu' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: 'rows' }] },
    ]);
    expect(request).not.toHaveProperty('tools');
  });

  it('reads the text blocks and the tool calls of an answer', () => {
    const content = [
      { type: 'thinking', thinking: '', signature: 's' },
      { type: 'text', text: 'Looking.' },
      { type: 'tool_use', id: 'toolu_9', name: 'search', input: { query: 'db01' } },
    ];

    expect(fromAnthropicResponse({ type: 'message', model: 'claude-opus-5', content })).toEqual({
      model: 'claude-opus-5',
      message: {
        role: 'assistant',
        content: 'Looking.',
        tool_calls: [{ id: 'toolu_9', function: { name: 'search', arguments: { query: 'db01' } }, anthropic_content: content }],
      },
    });
    expect(fromAnthropicResponse({ type: 'error', error: { type: 'overloaded_error' } })).toEqual({
      error: { type: 'overloaded_error' },
    });
  });
});
