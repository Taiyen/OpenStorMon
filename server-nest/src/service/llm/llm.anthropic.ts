import { LLM_DEFAULT_URL } from '@dto/llm.dto';
import { isLlmWorkspaceIdAllowed } from '@dto/settings.dto';

/** Anthropic Messages API: https://docs.anthropic.com/en/api/messages */
export const ANTHROPIC_VERSION = '2023-06-01';
export const ANTHROPIC_MAX_TOKENS = 16000;

/** The chat's own message shape (OpenAI style), as LLMService builds it. */
export interface ChatMessage {
  role: string;
  content?: string;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ChatToolCall[];
}

export interface ChatToolCall {
  id?: string;
  function: { name: string; arguments: unknown };
  /** The assistant turn exactly as Claude sent it, so a tool round goes back unchanged (thinking included). */
  anthropic_content?: AnthropicBlock[];
}

export interface ChatTool {
  type: string;
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface ChatResponse {
  model?: string;
  message?: { role: string; content: string; tool_calls?: ChatToolCall[] };
  error?: unknown;
}

export type AnthropicBlock = { type: string; [key: string]: unknown };

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicBlock[];
}

export interface AnthropicRequest {
  model: string;
  max_tokens: number;
  system?: string;
  messages: AnthropicMessage[];
  tools?: { name: string; description: string; input_schema: Record<string, unknown> }[];
  tool_choice?: { type: 'auto'; disable_parallel_tool_use: boolean };
}

/** LLM_ENDPOINT as given, defaulted when empty; a bare server address (or its /v1 base) is pointed at the Messages path. */
export function anthropicMessagesUrl(endpoint?: string | null): string {
  const configured = (endpoint || '').trim();
  if (!configured) {
    return LLM_DEFAULT_URL.anthropic;
  }
  try {
    const url = new URL(configured);
    const path = url.pathname.replace(/\/+$/, '');
    if (path === '' || path === '/v1') {
      url.pathname = '/v1/messages';
      return url.toString();
    }
  } catch {
    // not a URL: sent as given, and the request says what is wrong
  }
  return configured;
}

/** Headers of one Messages API call; anthropic-workspace-id only when a Workspace ID is set. */
export function anthropicHeaders(apiKey: string, workspaceId?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'anthropic-version': ANTHROPIC_VERSION,
  };
  if (apiKey) {
    headers['x-api-key'] = apiKey;
  }
  const workspace = (workspaceId ?? '').trim();
  // empty sends nothing: a single-workspace key needs no header and a mismatched one is refused
  if (workspace && isLlmWorkspaceIdAllowed(workspace)) {
    headers['anthropic-workspace-id'] = workspace;
  }
  return headers;
}

function toolInput(args: unknown): Record<string, unknown> {
  if (typeof args === 'string') {
    try {
      const parsed = JSON.parse(args);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return args && typeof args === 'object' && !Array.isArray(args) ? (args as Record<string, unknown>) : {};
}

function blocksOf(content: string | AnthropicBlock[]): AnthropicBlock[] {
  return typeof content === 'string' ? [{ type: 'text', text: content }] : content;
}

function assistantContent(message: ChatMessage): string | AnthropicBlock[] | null {
  const calls = message.tool_calls || [];
  if (calls.length === 0) {
    return message.content ? message.content : null;
  }
  const kept = calls.find((call) => Array.isArray(call.anthropic_content));
  if (kept) {
    return kept.anthropic_content;
  }
  const blocks: AnthropicBlock[] = message.content ? [{ type: 'text', text: message.content }] : [];
  for (const call of calls) {
    blocks.push({ type: 'tool_use', id: call.id, name: call.function.name, input: toolInput(call.function.arguments) });
  }
  return blocks;
}

function toolResult(message: ChatMessage): AnthropicBlock[] {
  const text = message.content === undefined || message.content === null ? '' : String(message.content);
  return [{ type: 'tool_result', tool_use_id: message.tool_call_id, ...(text ? { content: text } : {}) }];
}

/** The chat's request in the Messages API: system on top, tool rounds as tool_use / tool_result blocks. */
export function toAnthropicRequest(
  model: string,
  messages: ChatMessage[],
  tools: ChatTool[] = [],
  maxTokens: number = ANTHROPIC_MAX_TOKENS,
): AnthropicRequest {
  const system: string[] = [];
  const out: AnthropicMessage[] = [];
  for (const message of messages || []) {
    let next: AnthropicMessage | null = null;
    if (message.role === 'system') {
      if (message.content) {
        system.push(message.content);
      }
    } else if (message.role === 'tool') {
      next = { role: 'user', content: toolResult(message) };
    } else if (message.role === 'assistant') {
      const content = assistantContent(message);
      next = content ? { role: 'assistant', content } : null;
    } else if (message.content) {
      next = { role: 'user', content: message.content };
    }
    if (!next || (next.role === 'assistant' && out.length === 0)) {
      continue; // the conversation opens with the user
    }
    const last = out[out.length - 1];
    if (last && last.role === next.role) {
      last.content = [...blocksOf(last.content), ...blocksOf(next.content)];
    } else {
      out.push(next);
    }
  }

  const request: AnthropicRequest = { model, max_tokens: maxTokens, messages: out };
  if (system.length) {
    request.system = system.join('\n\n');
  }
  if (tools.length) {
    request.tools = tools.map((tool) => ({
      name: tool.function.name,
      description: tool.function.description,
      input_schema: tool.function.parameters,
    }));
    // one call per turn: the chat replays each tool round as its own assistant turn
    request.tool_choice = { type: 'auto', disable_parallel_tool_use: true };
  }
  return request;
}

/** Claude's answer in the chat's own shape: its text blocks joined, its tool_use blocks as tool calls. */
export function fromAnthropicResponse(body: unknown): ChatResponse {
  const answer = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  if (answer.type === 'error' || answer.error || !Array.isArray(answer.content)) {
    return { error: answer.error ?? answer };
  }
  const content = answer.content as AnthropicBlock[];
  const text = content
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text as string)
    .join('');
  const toolCalls: ChatToolCall[] = content
    .filter((block) => block.type === 'tool_use')
    .map((block) => ({
      id: block.id as string,
      function: { name: block.name as string, arguments: block.input ?? {} },
      anthropic_content: content,
    }));
  return {
    model: typeof answer.model === 'string' ? answer.model : undefined,
    message: { role: 'assistant', content: text, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) },
  };
}
