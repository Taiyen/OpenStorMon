jest.mock('../../users/User', () => ({
  User: { getUserByRequest: jest.fn() },
}));
jest.mock('../../configuration/llmSettings', () => ({ readLlmSettings: jest.fn() }));
jest.mock('../../public/ApiKey', () => ({ ApiKey: {} }));
jest.mock('../../configuration/PM', () => ({ PM: { isRunning: jest.fn(), isMasterBackend: jest.fn() } }));

import { User } from '../../users/User';
import { MCP_TOOLS_UNAVAILABLE, McpToolSummaries, PyxbotMcpService } from '../pyxbot-mcp.service';
import { PyxbotMcpToolsController } from './pyxbot-mcp-tools.controller';

const getUserByRequest = User.getUserByRequest as jest.Mock;

function fakeResponse(): { status: jest.Mock; set: jest.Mock; json: jest.Mock; sent: unknown[] } {
  const sent: unknown[] = [];
  const response: any = { sent };
  response.status = jest.fn().mockReturnValue(response);
  response.set = jest.fn().mockReturnValue(response);
  response.json = jest.fn((body: unknown) => {
    sent.push(body);
    return response;
  });
  return response;
}

function controllerAnswering(listed: McpToolSummaries): PyxbotMcpToolsController {
  return new PyxbotMcpToolsController({ toolSummaries: async () => listed } as unknown as PyxbotMcpService);
}

beforeEach(() => {
  getUserByRequest.mockReset();
});

describe('GET api/pyxbot/mcp/tools', () => {
  it('answers the tools the agent lists, as the page shows them', async () => {
    getUserByRequest.mockResolvedValue({ user_id: 7 });
    const listed = {
      tools: [
        {
          name: 'begin_context',
          area: 'help',
          summary: 'Opens a conversation and says what the tools can do.',
          description: 'Start the tool context of one conversation. Answers its context_id.',
        },
        { name: 'find_by_address', area: '', summary: '', description: 'Find objects by an address.' },
      ],
    };
    const response = fakeResponse();

    await controllerAnswering(listed).tools({} as any, response as any);

    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(response.sent[0]).toEqual(listed);
  });

  it('answers 503 with tools_unavailable when the agent cannot list them', async () => {
    getUserByRequest.mockResolvedValue({ user_id: 7 });
    const listed: McpToolSummaries = { error: { code: 'tools_unavailable', message: MCP_TOOLS_UNAVAILABLE.unreachable } };
    const response = fakeResponse();

    await controllerAnswering(listed).tools({} as any, response as any);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.sent[0]).toEqual(listed);
  });

  it('refuses a request without a login', async () => {
    getUserByRequest.mockResolvedValue(null);
    await expect(controllerAnswering({ tools: [] }).tools({} as any, fakeResponse() as any)).rejects.toThrow('Unauthorized access');
  });
});
