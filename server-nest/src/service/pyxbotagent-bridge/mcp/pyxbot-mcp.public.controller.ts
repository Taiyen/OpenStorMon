import { Controller, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { XormonException } from '../../../exception/xormon.exception';
import { Settings } from '../../configuration/Settings';
import { ApiKey } from '../../public/ApiKey';
import {
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
  PyxbotMcpService,
  XbotMcpCallResult,
  XbotMcpCaller,
  XBOT_MCP_DOOR_ERRORS,
  mcpDisabledBody,
  resolveMcpEnabled,
} from '../pyxbot-mcp.service';

// One MCP server per request: the SDK's Protocol.connect throws if a shared server gets overlapping
// connects, so everything (tools, schemas, call results) is served fresh from the agent each time.
// Arguments aren't validated here — the agent already refuses a malformed call in its own words, so a second
// check in Nest would just be a duplicate refusal.

/** The API key header, read exactly as `ApiKey.getUserByRequest` reads it. */
function apiKeyOf(request: Request): string {
  const header = request?.header ? request.header('apiKey') || request.header('apikey') : '';
  return String(header || '');
}

/** Whether a JSON-RPC body (one message, or a batch of them) opens a session with `initialize`. */
function initializes(body: unknown): boolean {
  const messages = Array.isArray(body) ? body : [body];
  return messages.some((message) => message && typeof message === 'object' && (message as { method?: unknown }).method === 'initialize');
}

@ApiTags('PublicPyxbot')
@Controller('api/public/v1')
export class PyxbotMcpPublicController {
  constructor(private readonly pyxbotMcp: PyxbotMcpService) {}

  @Post('llm/mcp')
  async mcp(@Req() request: Request, @Res() response) {
    const settings = await this.doorSettings();
    if (!resolveMcpEnabled(settings)) {
      // one object with a code, not a bare exception: a client that reaches a switched-off server can tell why
      response.status(HttpStatus.SERVICE_UNAVAILABLE).json(mcpDisabledBody());
      return;
    }

    // PublicApiMiddleware has already checked the key; this reads whose key it was, the way the middleware does
    const user = await ApiKey.getUserByRequest(request, true);
    if (!user || !user.active || user.locked) {
      throw new XormonException('Unauthorized access', HttpStatus.UNAUTHORIZED);
    }

    const caller: XbotMcpCaller = {
      userId: user.user_id,
      groupIds: (user.groups || []).map((group) => group?.group_id),
      timezone: user.timezone,
      apiKey: apiKeyOf(request),
      uiBase: settings?.['ALERTING_XORMON_URL'] ?? null,
    };

    // instructions belong to initialize (answered from the server's constructor) and are the agent's; only fetched when a session opens
    const instructions = initializes(request.body) ? await this.instructions() : undefined;

    const server = this.buildServer(caller, instructions);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });

    response.on('close', () => {
      server.close().catch(() => undefined);
      transport.close().catch(() => undefined);
    });

    await server.connect(transport);
    await transport.handleRequest(request, response, request.body);
  }

  /** The switch and the address of NG's UI as they stand now, not as they stood at boot. */
  private async doorSettings() {
    return Settings.get({
      keys: ['PYXBOT_MCP_ENABLED', 'LLM_MCP_ENABLED', 'ALERTING_XORMON_URL'],
    });
  }

  /** The agent's instructions for `initialize`; none when the agent cannot list its tools (listing them then says why). */
  private async instructions(): Promise<string | undefined> {
    const listing = await this.pyxbotMcp.listXbotTools();
    return 'list' in listing ? listing.list.instructions : undefined;
  }

  // one caller's whole tool surface; protected so tests can build it without a route/request/db
  protected buildServer(caller: XbotMcpCaller, instructions?: string): Server {
    const server = new Server(
      { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
      { capabilities: { tools: {} }, ...(instructions ? { instructions } : {}) },
    );
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: await this.publishedTools() }));
    server.setRequestHandler(CallToolRequestSchema, async (request) =>
      this.toolResult(await this.pyxbotMcp.callXbotTool(request.params.name, request.params.arguments ?? {}, caller)),
    );
    return server;
  }

  /** The agent's list as it stands now; an error the client can read when there is none. */
  private async publishedTools(): Promise<Tool[]> {
    const listing = await this.pyxbotMcp.listXbotTools();
    if ('problem' in listing) {
      throw new McpError(ErrorCode.InternalError, XBOT_MCP_DOOR_ERRORS[listing.problem].message);
    }
    return listing.list.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema as Tool['inputSchema'],
      outputSchema: tool.outputSchema as Tool['outputSchema'],
    }));
  }

  /** The agent's body as the tool's result: structured content, the same JSON as text, and the agent's own `is_error`. */
  private toolResult(result: XbotMcpCallResult) {
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result.body) }],
      structuredContent: result.body,
      isError: result.isError,
    };
  }
}
