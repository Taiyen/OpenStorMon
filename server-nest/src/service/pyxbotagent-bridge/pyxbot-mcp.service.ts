import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { SettingsItem } from '@dto/settings.dto';
import { XBOT_URL, resolveInstallationId, xbotServiceToken } from './agent/pyxbot-agent.service';
import { XBOT_STATUS_FILE, xbotSkipReason } from './agent/pyxbot-agent-install';

// forwards MCP tool calls to the agent unchanged, using the caller's own NG API key; Nest only writes a body
// of its own (in the agent's refusal shape) when the agent itself couldn't be reached or answered nothing usable

// contract for the one case with no tool/gate involved: the route exists but is switched off
export const PYXBOT_DOOR_CONTRACT = 'pyxbot.mcp/1';

export const MCP_DISABLED_MESSAGE =
  'The XBot MCP door is switched off on this server. Ask an administrator to enable it; retrying will not help.';

/** A body this door writes itself: an opaque JSON object of the contract it names. */
export type DoorBody = Record<string, unknown>;

// same shape as the funnel's refusal, so a client needs only one reader for every refusal
export function typedErrorBody(code: string, message: string, contract: string): DoorBody {
  return {
    error: {
      code,
      message,
      contract,
    },
    contract,
  };
}

// typed body, not a bare XormonException, so a contract client can read a disabled door like any other refusal
export function mcpDisabledBody(): DoorBody {
  return typedErrorBody('mcp_disabled', MCP_DISABLED_MESSAGE, PYXBOT_DOOR_CONTRACT);
}

// read-fallback only: old key is consulted while the new one is unset, but nothing is written back at
// boot — a migrating write would silently change stored config and be awkward to undo on rollback
export function resolveMcpEnabled(settings: SettingsItem | undefined): boolean {
  const own = settings?.['PYXBOT_MCP_ENABLED'];
  if (own !== undefined && own !== null && String(own).trim() !== '') {
    return String(own) === 'true';
  }
  return String(settings?.['LLM_MCP_ENABLED'] ?? '') === 'true';
}

/** The contract of the agent's MCP routes (`schema/mcp-context.json` of the agent). */
export const XBOT_MCP_CONTRACT = 'agent.mcp/1';

/** The agent's MCP routes, behind its service token like the chat's. */
export const XBOT_MCP_PATHS = {
  tools: '/v1/mcp/tools',
  call: '/v1/mcp/call',
} as const;

/** The name the door gives itself in `initialize`. A client finds the server by its address, never by this name. */
export const MCP_SERVER_NAME = 'xormon';
export const MCP_SERVER_VERSION = '1.0.0';

// The agent caps its own NG read at 45s; MCP SDK clients default to a 60s timeout, so this must sit between them
export const XBOT_MCP_CALL_TIMEOUT_MS = 55_000;

/** The list is built in the agent's memory; a client (or the settings page) does not wait longer for it. */
export const XBOT_MCP_LIST_TIMEOUT_MS = 15_000;

/** How long the stated caller of one call is good; minutes, as the chat's contexts are. */
export const XBOT_MCP_CALLER_TTL_MS = 5 * 60 * 1000;

const DEFAULT_TIMEZONE = 'Etc/UTC';
const MAX_TIMEZONE_CHARS = 64;
/** The longest address of NG's UI the agent takes (McpCaller.ui_base). */
const MAX_UI_BASE_CHARS = 512;
/** A shorter string could turn up in ordinary text by chance, and no real key or token is this short. */
const MIN_SECRET_CHARS = 8;

/** The contract of a tool answer and of a refusal, as the agent's tool envelope names it. */
export const XBOT_TOOLS_CONTRACT = 'agent.tools/1';

// the model reads the message; the code must be one of the agent's closed list, so the body fits every tool's output schema
export const XBOT_MCP_DOOR_ERRORS = {
  notConfigured: {
    code: 'unsupported',
    message: 'The XBot service is not configured on this server. Ask an administrator; retrying will not help.',
  },
  unreachable: {
    code: 'internal_error',
    message: 'The XBot service is not answering right now. Retry with a backoff; do not answer from your own knowledge.',
  },
  timeout: {
    code: 'timeout',
    message: 'The XBot service did not finish this call in time. Retry with a backoff, or ask for less at once.',
  },
  malformed: {
    code: 'internal_error',
    message: 'The XBot service answered something this server could not read. Retry with a backoff.',
  },
  refusedRequest: {
    code: 'malformed_request',
    message: 'The XBot service could not take this call: the tool name or the arguments are malformed, or the call is '
      + 'too large. The same call fails again; correct the arguments or ask for less at once.',
  },
  failedInside: {
    code: 'internal_error',
    message: 'The XBot service failed inside while running this call. Retry with a backoff; if it happens again, ask an '
      + 'administrator.',
  },
  leaked: {
    code: 'internal_error',
    message: 'The XBot service answered with something that may not be shown. Retry; if it happens again, ask an administrator.',
  },
} as const;

/** Why the door has no tool list: one of its own refusals. */
export type XbotMcpProblem = 'notConfigured' | 'unreachable' | 'timeout' | 'malformed';

/** What the settings page says when it cannot list the tools - never a list of its own. */
export const MCP_TOOLS_UNAVAILABLE: Record<XbotMcpProblem, string> = {
  notConfigured: 'Tools unavailable: the XBot service is not configured on this server.',
  unreachable: 'Tools unavailable: the XBot service is not answering.',
  timeout: 'Tools unavailable: the XBot service did not list its tools in time.',
  malformed: 'Tools unavailable: the XBot service did not answer with a tool list.',
};

export interface XbotMcpTool {
  name: string;
  description: string;
  // for a person, not the client: shown on the settings page; an older agent lists neither
  area?: unknown;
  summary?: unknown;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
}

/** `GET /v1/mcp/tools`: the instructions of `initialize` and every tool. */
export interface XbotMcpToolList {
  schema_version: typeof XBOT_MCP_CONTRACT;
  instructions: string;
  tools: XbotMcpTool[];
}

/** The list, or why there is none (never the agent's words: a refusal of the token is Nest's setup). */
export type XbotMcpListing = { list: XbotMcpToolList } | { problem: XbotMcpProblem };

/** The body a client receives and whether it is an error, as the agent decided it (or as this door had to). */
export interface XbotMcpCallResult {
  body: Record<string, unknown>;
  isError: boolean;
}

// one settings-page row per tool: area/summary are empty when the agent doesn't list them (page then shows the name)
export interface McpToolSummary {
  name: string;
  area: string;
  summary: string;
  description: string;
}

/** What the settings route answers: the tools, or why they cannot be listed. */
export type McpToolSummaries = { tools: McpToolSummary[] } | { error: { code: 'tools_unavailable'; message: string } };

/** Who calls, as the door knows it from the API key the client connected with. */
export interface XbotMcpCaller {
  userId: number;
  groupIds: number[];
  timezone?: string | null;
  /** The key itself: it goes to the agent in the credentials of the call and nowhere else. */
  apiKey: string;
  // NG's externally reachable UI address (the ALERTING_XORMON_URL setting); unset means links are omitted
  uiBase?: string | null;
}

/** What the agent receives for one call (`McpCallRequest`). */
export interface XbotMcpCallRequest {
  schema_version: typeof XBOT_MCP_CONTRACT;
  tool: string;
  arguments: Record<string, unknown>;
  caller: {
    installation_id: string;
    user_id: number;
    group_ids: number[];
    timezone: string;
    api_key_digest: string;
    client: { kind: 'mcp-client'; name: string | null; version: string | null };
    issued_at: number;
    expires_at: number;
    ui_base: string | null;
  };
  credentials: { ng_api_key: string; ng_base_url: null; model: null };
}

// what the agent uses to tell one caller's context from another's; the raw key travels only in the call's credentials
export function mcpApiKeyDigest(apiKey: string): string {
  return createHash('sha256').update(`pyxbotagent-mcp-key/v1:${apiKey || ''}`).digest('hex');
}

function timezoneOf(zone: string | null | undefined): string {
  const text = typeof zone === 'string' ? zone.trim() : '';
  return text && text.length <= MAX_TIMEZONE_CHARS ? text : DEFAULT_TIMEZONE;
}

// normalized like the alert-mail address logic (https default, NG's own port when host names none) so links
// agree; null on anything invalid or too long — a dead link is worse than none
export function uiBaseOf(
  setting: string | null | undefined,
  appPort: string | number | null | undefined = process.env.APP_PORT,
): string | null {
  let text = typeof setting === 'string' ? setting.trim() : '';
  while (text.endsWith('/')) {
    text = text.slice(0, -1);
  }
  if (text && !text.includes('://')) {
    const slash = text.indexOf('/');
    const host = slash < 0 ? text : text.slice(0, slash);
    const rest = slash < 0 ? '' : text.slice(slash);
    const port = host.includes(':') || appPort == null || appPort === '' ? '' : `:${appPort}`;
    text = `https://${host}${port}${rest}`;
  }
  const scheme = text.slice(0, text.indexOf('://') + 3).toLowerCase();
  if ((scheme !== 'http://' && scheme !== 'https://') || text.length === scheme.length) {
    return null;
  }
  return text.length <= MAX_UI_BASE_CHARS ? text : null;
}

export function buildXbotMcpCallRequest(parts: {
  tool: string;
  args: Record<string, unknown> | undefined;
  caller: XbotMcpCaller;
  installationId: string;
  now: number;
}): XbotMcpCallRequest {
  const { caller, now } = parts;
  const groupIds = [...new Set((caller.groupIds || []).filter((id) => Number.isInteger(id) && id > 0))];
  return {
    schema_version: XBOT_MCP_CONTRACT,
    tool: parts.tool,
    arguments: parts.args && typeof parts.args === 'object' && !Array.isArray(parts.args) ? parts.args : {},
    caller: {
      installation_id: parts.installationId,
      user_id: caller.userId,
      group_ids: groupIds,
      timezone: timezoneOf(caller.timezone),
      api_key_digest: mcpApiKeyDigest(caller.apiKey),
      // the stateless transport sees the client's name only at initialize, never with a call
      client: { kind: 'mcp-client', name: null, version: null },
      issued_at: now,
      expires_at: now + XBOT_MCP_CALLER_TTL_MS,
      ui_base: uiBaseOf(caller.uiBase),
    },
    // null: the NG address the agent is configured with, as for the chat; null model: the client brings its own
    credentials: { ng_api_key: caller.apiKey, ng_base_url: null, model: null },
  };
}

/** A refusal this door writes itself, in the shape the agent gives a refusal (`McpToolError`). */
export function doorErrorResult(tool: string, error: { code: string; message: string }): XbotMcpCallResult {
  return {
    body: {
      contract: XBOT_TOOLS_CONTRACT,
      tool: String(tool || '').slice(0, 128),
      error: { code: error.code, message: error.message, detail: null, contract: XBOT_TOOLS_CONTRACT },
      context: null,
    },
    isError: true,
  };
}

/** A field the agent lists for a person, as it came when it is text; otherwise nothing, never a stand-in made up here. */
function listedText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Whether a text quotes one of the secrets of the request, as written or JSON-escaped. */
function quotesSecret(text: string, secrets: (string | null | undefined)[]): boolean {
  return secrets.some((secret) => {
    if (typeof secret !== 'string' || secret.length < MIN_SECRET_CHARS) {
      return false;
    }
    return text.includes(secret) || text.includes(JSON.stringify(secret).slice(1, -1));
  });
}

function isToolList(body: unknown): body is XbotMcpToolList {
  if (!isObject(body) || body.schema_version !== XBOT_MCP_CONTRACT || typeof body.instructions !== 'string') {
    return false;
  }
  return Array.isArray(body.tools) && body.tools.every((tool) => isObject(tool) && typeof tool.name === 'string'
    && typeof tool.description === 'string' && isObject(tool.inputSchema) && isObject(tool.outputSchema));
}

function isCallAnswer(body: unknown): body is { schema_version: string; body: Record<string, unknown>; is_error: boolean } {
  return isObject(body) && body.schema_version === XBOT_MCP_CONTRACT && isObject(body.body)
    && typeof body.is_error === 'boolean';
}

/** The agent's `McpServiceError`: a request its MCP routes could not take at all, with the code that says why. */
function serviceErrorCode(body: unknown): string | null {
  if (!isObject(body) || body.schema_version !== XBOT_MCP_CONTRACT || !isObject(body.error)) {
    return null;
  }
  return typeof body.error.code === 'string' ? body.error.code : null;
}

function errorName(err: unknown): string {
  return err instanceof Error ? err.name : typeof err;
}

@Injectable()
export class PyxbotMcpService {
  private readonly logger = new Logger(PyxbotMcpService.name);
  /** Where the process manager says why it did not start the agent. */
  protected xbotStatusFile = XBOT_STATUS_FILE;

  // fetched live, so an agent restart changes tool descriptions without a Nest rebuild
  async listXbotTools(): Promise<XbotMcpListing> {
    const target = this.xbotTarget();
    if (!target) {
      return { problem: 'notConfigured' };
    }
    const reply = await this.askXbot(target, 'GET', XBOT_MCP_PATHS.tools, undefined, XBOT_MCP_LIST_TIMEOUT_MS);
    if ('failed' in reply) {
      return { problem: reply.failed === 'timeout' ? 'timeout' : 'unreachable' };
    }
    if (reply.status === 401 || reply.status === 403) {
      this.tokenRefused(reply.status, XBOT_MCP_PATHS.tools);
      return { problem: 'notConfigured' };
    }
    const body = parseJson(reply.text);
    if (reply.status !== 200 || !isToolList(body) || quotesSecret(reply.text, [target.token])) {
      this.logger.warn(`The agent answered ${XBOT_MCP_PATHS.tools} with HTTP ${reply.status} and no tool list`);
      return { problem: 'malformed' };
    }
    return { list: body };
  }

  // body/isError are the agent's, passed through unchanged; this door only writes its own refusal when the agent
  // couldn't be reached or answered nothing usable
  async callXbotTool(tool: string, args: Record<string, unknown> | undefined, caller: XbotMcpCaller): Promise<XbotMcpCallResult> {
    const target = this.xbotTarget();
    if (!target) {
      return doorErrorResult(tool, XBOT_MCP_DOOR_ERRORS.notConfigured);
    }
    const request = buildXbotMcpCallRequest({ tool, args, caller, installationId: target.installationId, now: Date.now() });
    const reply = await this.askXbot(target, 'POST', XBOT_MCP_PATHS.call, request, XBOT_MCP_CALL_TIMEOUT_MS);
    if ('failed' in reply) {
      return doorErrorResult(tool, reply.failed === 'timeout' ? XBOT_MCP_DOOR_ERRORS.timeout : XBOT_MCP_DOOR_ERRORS.unreachable);
    }
    if (reply.status === 401 || reply.status === 403) {
      this.tokenRefused(reply.status, XBOT_MCP_PATHS.call);
      return doorErrorResult(tool, XBOT_MCP_DOOR_ERRORS.notConfigured);
    }
    if (quotesSecret(reply.text, [caller.apiKey, target.token])) {
      this.logger.error('An agent MCP answer quoted a credential of its own request; it was not passed on');
      return doorErrorResult(tool, XBOT_MCP_DOOR_ERRORS.leaked);
    }
    const body = parseJson(reply.text);
    if (reply.status === 200 && isCallAnswer(body)) {
      return { body: body.body, isError: body.is_error };
    }
    const refused = reply.status !== 200 ? serviceErrorCode(body) : null;
    if (refused) {
      // The agent said why it took no call; the client hears that code, in a sentence of this door (the agent's may quote the call)
      this.logger.warn(`The agent refused a call of ${XBOT_MCP_PATHS.call} with HTTP ${reply.status} (${refused.slice(0, 40)})`);
      return doorErrorResult(tool, refused === 'malformed_request' ? XBOT_MCP_DOOR_ERRORS.refusedRequest : XBOT_MCP_DOOR_ERRORS.failedInside);
    }
    this.logger.warn(`The agent answered ${XBOT_MCP_PATHS.call} with HTTP ${reply.status} and no call answer`);
    return doorErrorResult(tool, XBOT_MCP_DOOR_ERRORS.malformed);
  }

  // area/summary are for people (settings page); description is for the model, never parsed for display text
  async toolSummaries(): Promise<McpToolSummaries> {
    const listing = await this.listXbotTools();
    if ('problem' in listing) {
      const skipped = listing.problem === 'unreachable' ? xbotSkipReason(this.xbotStatusFile) : null;
      return { error: { code: 'tools_unavailable', message: skipped ?? MCP_TOOLS_UNAVAILABLE[listing.problem] } };
    }
    return {
      tools: listing.list.tools.map((tool) => ({
        name: tool.name,
        area: listedText(tool.area),
        summary: listedText(tool.summary),
        description: tool.description,
      })),
    };
  }

  /** Overridable for unit tests. */
  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    return fetch(url, init);
  }

  /** Where the agent is and how Nest proves itself to it: the chat's own address and token, or null. */
  private xbotTarget(): { url: string; token: string; installationId: string } | null {
    const token = xbotServiceToken();
    const installationId = resolveInstallationId();
    if (token && installationId) {
      return { url: XBOT_URL, token, installationId };
    }
    this.logger.warn('The agent MCP door is not configured: the agent token or the installation id is missing');
    return null;
  }

  private async askXbot(
    target: { url: string; token: string },
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    timeoutMs: number,
  ): Promise<{ status: number; text: string } | { failed: 'timeout' | 'unavailable' }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetchXbot(`${target.url}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${target.token}`,
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      return { status: response.status, text: await response.text() };
    } catch (err) {
      if (controller.signal.aborted) {
        this.logger.warn(`The agent did not answer ${path} within ${timeoutMs / 1000} s`);
        return { failed: 'timeout' };
      }
      // only the kind of failure: the request carries the caller's key
      this.logger.warn(`The agent is unreachable on ${path} (${errorName(err)})`);
      return { failed: 'unavailable' };
    } finally {
      clearTimeout(timer);
    }
  }

  private tokenRefused(status: number, path: string): void {
    this.logger.warn(
      `The agent at ${path} did not accept Nest's service token (HTTP ${status}). `
      + `Check that the service at ${XBOT_URL} is the one the process manager started with Nest`,
    );
  }
}
