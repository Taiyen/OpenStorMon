import { API_URL } from "src/data/Api";
import {
  ABORTED, askXbot, errorMessageOf, getJson, isObject, messageOf, postJson, readJson, textOf, XbotAborted, xbotFetch, XbotSend,
} from "src/content/aiChat/xbotFetch";

// What the AI chat settings (AIChatOptions.tsx) ask the chat's service: whether the saved model works, the models a
// provider offers and the one the chat recommends, and the tools its MCP server lists.

// Server checks the saved settings, not what's currently typed in the form.
export const MODEL_CHECK_URL = `${API_URL.XBOT}/model/check`;

export type ModelCheckOutcome =
  | { kind: "passed"; message: string }
  | { kind: "failed"; message: string }
  | XbotAborted;

export const MODEL_CHECK_ERRORS = {
  unreachable: "The server could not be reached. Try again.",
  unreadable: "The server answered with something the test cannot read. Try again.",
  signedOut: "Your session has ended. Sign in again to test the model.",
  notAllowed: "Only an administrator can test the chat model.",
  passed: "The chat can use the saved model.",
};

// Verdict is decided by `admitted` alone, never by the wording of `message`.
export function modelCheckOutcome(status: number, payload: unknown): ModelCheckOutcome {
  if (isObject(payload) && typeof payload.admitted === "boolean" && !("error" in payload)) {
    const message = textOf(payload.message);
    return payload.admitted
      ? { kind: "passed", message: message || MODEL_CHECK_ERRORS.passed }
      : { kind: "failed", message: message || MODEL_CHECK_ERRORS.unreadable };
  }
  // NG's own error pages carry a plain message rather than the check's error object.
  const message = errorMessageOf(payload) || (status === 401 ? MODEL_CHECK_ERRORS.signedOut
    : status === 403 ? MODEL_CHECK_ERRORS.notAllowed : messageOf(payload) || MODEL_CHECK_ERRORS.unreadable);
  return { kind: "failed", message };
}

// Never rejects: a lost connection is a failure, a stopped request comes back as "aborted".
export async function checkChatModel(signal?: AbortSignal, send: XbotSend = xbotFetch): Promise<ModelCheckOutcome> {
  const response = await askXbot(MODEL_CHECK_URL, postJson(undefined, signal), send);
  const payload = response && await readJson(response);
  if (signal?.aborted) {
    return ABORTED;
  }
  return response ? modelCheckOutcome(response.status, payload) : { kind: "failed", message: MODEL_CHECK_ERRORS.unreachable };
}

// No local model list: a provider with no recommendation (or no reply at all) just gets no hint.
export const MODELS_URL = `${API_URL.XBOT}/models`;

/** Provider key (openai, ollama, anthropic, ...) -> the model the chat recommends for it. */
export type ModelHints = ReadonlyMap<string, string>;

export const NO_HINTS: ModelHints = new Map<string, string>();

export function modelHintsOf(payload: unknown): ModelHints {
  const providers = isObject(payload) && Array.isArray(payload.providers) ? payload.providers : [];
  const hints = new Map<string, string>();
  for (const one of providers) {
    const provider = isObject(one) ? textOf(one.provider) : "";
    const recommended = isObject(one) ? textOf(one.recommended) : "";
    if (provider && recommended && !hints.has(provider)) {
      hints.set(provider, recommended);
    }
  }
  return hints;
}

/** "e.g. <the recommended model>" for a provider the chat recommends a model for; nothing for any other. */
export function modelPlaceholder(hints: ModelHints, provider: string | null | undefined): string | undefined {
  const model = hints.get(textOf(provider));
  return model ? `e.g. ${model}` : undefined;
}

/** Asks the chat for its recommendations. Never rejects: whatever goes wrong means no hints. */
export async function loadModelHints(signal?: AbortSignal, send: XbotSend = xbotFetch): Promise<ModelHints> {
  const response = await askXbot(MODELS_URL, getJson(signal), send);
  return response?.ok ? modelHintsOf(await readJson(response)) : NO_HINTS;
}

// The Model menu: the server asks the chosen provider which models the key may use.
export const MODEL_LIST_URL = `${API_URL.XBOT}/model/list`;

export interface ListedModel {
  id: string;
  /** The chat has a measured profile for it. */
  measured: boolean;
  /** The chat recommends it for this provider. */
  recommended: boolean;
}

export interface ModelListRequest {
  provider: string;
  endpoint: string;
  /** Only a key typed in the form; without one the server uses the saved key of the saved provider. */
  apiKey?: string;
  projectId?: string;
}

export type ModelListOutcome =
  | { kind: "ok"; models: ListedModel[] }
  | { kind: "error"; message: string }
  | XbotAborted;

export const MODEL_LIST_ERRORS = {
  unreachable: "The server could not be reached. Try again.",
  unreadable: "The server did not send a list of models.",
  notAllowed: "Only an administrator can load the models.",
};

export interface ModelOption {
  value: string;
  label: string;
}

export function modelListOutcome(status: number, payload: unknown): ModelListOutcome {
  if (status === 401 || status === 403) {
    return { kind: "error", message: MODEL_LIST_ERRORS.notAllowed };
  }
  if (!isObject(payload)) {
    return { kind: "error", message: MODEL_LIST_ERRORS.unreadable };
  }
  if (isObject(payload.error)) {
    return { kind: "error", message: errorMessageOf(payload) || MODEL_LIST_ERRORS.unreadable };
  }
  const models = (Array.isArray(payload.models) ? payload.models : [])
    .filter(isObject)
    .map((one) => ({ id: textOf(one.id), measured: one.measured === true, recommended: one.recommended === true }))
    .filter((one) => one.id !== "");
  return models.length ? { kind: "ok", models } : { kind: "error", message: MODEL_LIST_ERRORS.unreadable };
}

/** The menu entries, in the server's order; a recommended or measured model says so after its name. */
export function modelOptions(models: ListedModel[]): ModelOption[] {
  return models.map((one) => ({
    value: one.id,
    label: one.recommended ? `${one.id} · recommended` : one.measured ? `${one.id} · tested` : one.id,
  }));
}

/** What the form holds now, or null while the provider or its endpoint is missing; a key only when one is typed. */
export function modelListRequestOf(form: Record<string, unknown> | undefined): ModelListRequest | null {
  const provider = textOf(form?.LLM_PROVIDER);
  const endpoint = textOf(form?.LLM_ENDPOINT);
  const apiKey = textOf(form?.LLM_API_KEY);
  const projectId = textOf(form?.LLM_PROJECT_ID);
  return provider && endpoint
    ? { provider, endpoint, ...(apiKey ? { apiKey } : {}), ...(projectId ? { projectId } : {}) }
    : null;
}

/**
 * Filters the menu by what is typed. A name that already is one of the models (the saved one, or one just picked)
 * shows the whole list, so opening the menu over a filled field still offers every model.
 */
export function modelFilter(input: string, value: string, options: ModelOption[]): boolean {
  const typed = input.trim().toLowerCase();
  if (!typed || options.some((one) => one.value.toLowerCase() === typed)) {
    return true;
  }
  return value.toLowerCase().includes(typed);
}

/** One list per provider, endpoint and key: a change of any of them asks again. */
export function modelListKey(request: ModelListRequest): string {
  return JSON.stringify([request.provider, request.endpoint, request.apiKey ?? null, request.projectId ?? null]);
}

export async function loadModelList(
  request: ModelListRequest,
  signal?: AbortSignal,
  send: XbotSend = xbotFetch,
): Promise<ModelListOutcome> {
  const response = await askXbot(MODEL_LIST_URL, postJson(request, signal), send);
  const payload = response && await readJson(response);
  if (signal?.aborted) {
    return ABORTED;
  }
  return response ? modelListOutcome(response.status, payload) : { kind: "error", message: MODEL_LIST_ERRORS.unreachable };
}

// No local tool list: always fetched from the MCP tools endpoint, falling back to "unavailable" on error.

export const MCP_TOOLS_URL: string = API_URL.XBOT_MCP_TOOLS;
export const MCP_TOOLS_UNAVAILABLE = "Tools unavailable: the XBot service did not list them.";

export interface McpToolLine {
  name: string;
  area: string;
  summary: string;
  description: string;
}

// An area not listed here falls back to its raw key; a tool with no area goes under "Other".
export const AREA_TITLES: Readonly<Record<string, string>> = {
  objects: "Objects and search",
  metrics: "Metrics",
  alerts: "Alerts and health",
  relations: "Relations and topology",
  results: "Results and selections",
  help: "Help",
};

export interface McpToolGroup {
  area: string;
  title: string;
  tools: McpToolLine[];
}

// Areas ordered by their first tool's position in the list.
export function groupedByArea(tools: readonly McpToolLine[]): McpToolGroup[] {
  const groups = new Map<string, McpToolGroup>();
  for (const tool of tools) {
    let group = groups.get(tool.area);
    if (!group) {
      const title = !tool.area ? "Other" : Object.hasOwn(AREA_TITLES, tool.area) ? AREA_TITLES[tool.area] : tool.area;
      group = { area: tool.area, title, tools: [] };
      groups.set(tool.area, group);
    }
    group.tools.push(tool);
  }
  return [...groups.values()];
}

/** "32 tools available", "1 tool available". */
export function toolsCountText(count: number): string {
  return `${count} ${count === 1 ? "tool" : "tools"} available`;
}

export type McpToolsState =
  | { kind: "loading" }
  | { kind: "listed"; tools: McpToolLine[] }
  | { kind: "unavailable"; message: string };

// Lines without a name are dropped; null when nothing usable is left.
export function mcpToolsOf(payload: unknown): McpToolLine[] | null {
  if (!isObject(payload) || !Array.isArray(payload.tools)) {
    return null;
  }
  const tools = payload.tools.filter((one) => isObject(one) && textOf(one.name)).map((one: Record<string, unknown>) => ({
    name: textOf(one.name), area: textOf(one.area), summary: textOf(one.summary), description: textOf(one.description),
  }));
  return tools.length > 0 ? tools : null;
}

/** Asks the server for the tools. Never rejects: whatever goes wrong is the unavailable state. */
export async function loadMcpTools(signal?: AbortSignal, send: XbotSend = xbotFetch): Promise<McpToolsState> {
  const response = await askXbot(MCP_TOOLS_URL, getJson(signal), send);
  const payload = response && await readJson(response);
  if (response && !response.ok) {
    return { kind: "unavailable", message: errorMessageOf(payload) || MCP_TOOLS_UNAVAILABLE };
  }
  const tools = mcpToolsOf(payload);
  return tools ? { kind: "listed", tools } : { kind: "unavailable", message: MCP_TOOLS_UNAVAILABLE };
}
