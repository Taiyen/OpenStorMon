// No Message type here: Nest never looks inside a message beyond its version tag.

export const ASK_SCHEMA_VERSION = 'agent.ask/1';
export const CALL_CONTEXT_SCHEMA_VERSION = 'agent.call-context/1';
export const MESSAGE_SCHEMA_VERSION = 'agent.message/1';

export interface XbotPageContext {
  item_id?: string | null;
  label?: string | null;
  platform?: string | null;
  kind?: string | null;
  class?: string | null;
  window?: { preset?: string | null; start?: number | null; end?: number | null } | null;
  page?: string | null;
}

export interface XbotAnswerToQuestion {
  question_id: string;
  option_id: string | null;
  free_text: string | null;
}

/** End-exclusive UTF-16 code units, matching how a browser measures a string (length, slice), not a character count. */
export interface XbotUtf16Range {
  start: number;
  end: number;
}

/** Only item_id decides which object; platform and kind are just hints. */
export interface XbotBindingTarget {
  item_id: string;
  platform: string | null;
  kind: string | null;
}

export interface XbotBinding {
  type: 'object';
  range: XbotUtf16Range;
  text: string;
  target: XbotBindingTarget;
}

/** thread_id is left out on the first message (Nest starts one); message may be empty only when answer_to carries the reply. */
export interface XbotChatBody {
  message?: string;
  thread_id?: string | null;
  turn_token?: string | null;
  page_context?: XbotPageContext | null;
  answer_to?: XbotAnswerToQuestion | null;
  bindings?: XbotBinding[] | null;
}

export type XbotClientKind = 'ng-ui' | 'mcp-client' | 'harness' | 'dev';

export interface XbotClient {
  kind: XbotClientKind;
  name: string | null;
  version: string | null;
}

/** Who is asking, on which installation, in which thread. Issued fresh for every request. */
export interface XbotCallContext {
  schema_version: typeof CALL_CONTEXT_SCHEMA_VERSION;
  installation_id: string;
  user_id: number;
  group_ids: number[];
  thread_id: string;
  mcp_context_id: null;
  turn_seq: null;
  timezone: string;
  channel: 'chat';
  client: XbotClient;
  issued_at: number;
  expires_at: number;
}

export interface XbotModelConfig {
  provider: string;
  model: string;
  endpoint: string;
  api_key: string | null;
  project_id: string | null;
  enabled: boolean;
  source: 'ng-settings';
}

/** Travels beside the context and is never stored, logged or shown by either side. */
export interface XbotCredentials {
  ng_api_key: string;
  ng_base_url: string | null;
  model: XbotModelConfig | null;
}

export interface XbotAskRequest {
  schema_version: typeof ASK_SCHEMA_VERSION;
  context: XbotCallContext;
  credentials: XbotCredentials;
  message: string;
  turn_token: string | null;
  page_context: XbotPageContext | null;
  answer_to: XbotAnswerToQuestion | null;
  /** True when the browser follows the turn as it runs: the agent then answers with its events (`stream-event.json`). */
  stream: boolean;
  dev_options: null;
  context_raw: null;
  /** Only when the person picked objects: an agent that does not know the field takes a request without it. */
  bindings?: XbotBinding[];
}

export interface XbotAskError {
  schema_version: typeof ASK_SCHEMA_VERSION;
  error: { code: string; message: string; detail?: unknown };
}

export interface XbotUser {
  user_id: number;
  timezone?: string | null;
  groups?: { group_id: number }[] | null;
}

export const DATA_PAGE_SCHEMA_VERSION = 'agent.data-page/1';

export interface XbotDataPageQuery {
  offset: number;
  limit: number;
  series_index: number | null;
}

/** No model call behind a page, so no model settings travel. */
export interface XbotDataRequest extends XbotDataPageQuery {
  schema_version: typeof DATA_PAGE_SCHEMA_VERSION;
  context: XbotCallContext;
  credentials: XbotCredentials;
  thread_id: string;
  ref: string;
}

export interface XbotDataPageError {
  schema_version: typeof DATA_PAGE_SCHEMA_VERSION;
  error: { code: string; message: string };
}

/** text is the agent's own bytes whenever the agent answered, so nothing is re-serialised on the way through. */
export interface XbotAnswer {
  status: number;
  text: string;
  headers?: Record<string, string>;
}

/** Call order: `whole` once, or `open` then one `frame` per event then `end`. */
export interface XbotStreamSink {
  whole(answer: XbotAnswer): void;
  open(): void;
  frame(text: string): void;
  end(): void;
}

export const MODEL_CHECK_SCHEMA_VERSION = 'agent.model-check/1';

export interface XbotModelCheckRequest {
  schema_version: typeof MODEL_CHECK_SCHEMA_VERSION;
  model: XbotModelConfig | null;
}

export interface XbotModelCheckStep {
  name: string;
  ok: boolean;
  note: string | null;
}

/** A failing model is still a verdict, not a refusal: the check ran. */
export interface XbotModelCheckResult {
  schema_version: typeof MODEL_CHECK_SCHEMA_VERSION;
  admitted: boolean;
  code: string | null;
  message: string;
  checks: XbotModelCheckStep[];
}

export interface XbotModelCheckError {
  schema_version: typeof MODEL_CHECK_SCHEMA_VERSION;
  error: { code: string; message: string; detail?: unknown };
}

export const FEEDBACK_SCHEMA_VERSION = 'agent.feedback/1';

export type { XbotFeedbackBody } from '@dto/pyxbot-agent.dto';

/** No NG key and no model settings travel: filing a rating reads nothing. */
export interface XbotFeedbackRequest {
  schema_version: typeof FEEDBACK_SCHEMA_VERSION;
  context: XbotCallContext;
  turn: number;
  verdict: 'correct' | 'wrong';
  note: string | null;
  /** The id of the answer the person rated; the agent files the rating only when that turn's answer is this one. */
  message_id: string | null;
}

export interface XbotFeedbackReceipt {
  schema_version: typeof FEEDBACK_SCHEMA_VERSION;
  recorded: true;
}

export interface XbotFeedbackError {
  schema_version: typeof FEEDBACK_SCHEMA_VERSION;
  error: { code: string; message: string; detail?: unknown };
}

export const STARTERS_SCHEMA_VERSION = 'agent.starters/1';

/** Without a thread Nest starts one; the window's first message then goes to that same thread. */
export interface XbotStartersBody {
  thread_id?: string | null;
  page_context?: XbotPageContext | null;
}

/** No model call behind starters, so no model settings travel. */
export interface XbotStartersRequest {
  schema_version: typeof STARTERS_SCHEMA_VERSION;
  context: XbotCallContext;
  credentials: XbotCredentials;
  page_context: XbotPageContext | null;
  context_raw: null;
}

export interface XbotStartersError {
  schema_version: typeof STARTERS_SCHEMA_VERSION;
  error: { code: string; message: string; detail?: unknown };
}

export const MODELS_SCHEMA_VERSION = 'agent.models/1';

export interface XbotRecommendedModel {
  provider: string;
  model: string;
}

/** What the agent knows of one provider: its recommendation and the models it has measured. */
export interface XbotProviderModels {
  provider: string;
  recommended: string | null;
  models: string[];
}

export interface XbotRecommendedModels {
  schema_version: typeof MODELS_SCHEMA_VERSION;
  models: XbotRecommendedModel[];
  providers: XbotProviderModels[];
}

export const SUGGEST_SCHEMA_VERSION = 'agent.suggest/1';

export const XBOT_NAME_OPS = ['eq', 'prefix', 'suffix', 'contains'] as const;
export type XbotNameOp = (typeof XBOT_NAME_OPS)[number];

/** What the editor asks for; measures are refused by the agent in this version. */
export const XBOT_SUGGEST_MODES = ['auto', 'objects', 'measures'] as const;
export type XbotSuggestMode = (typeof XBOT_SUGGEST_MODES)[number];

export const XBOT_SUGGEST_SCOPES = ['last_answer', 'all'] as const;
export type XbotSuggestScope = (typeof XBOT_SUGGEST_SCOPES)[number];

export interface XbotSuggestFilter {
  scope: XbotSuggestScope;
  platform: string | null;
  kind: string | null;
  class: string | null;
}

/** Only orders the offer; does not filter it. */
export interface XbotSuggestSelected {
  item_id: string;
  platform: string | null;
  kind: string | null;
}

export interface XbotSuggestFields {
  draft_id: string;
  request_id: number;
  fragment: string;
  range: XbotUtf16Range;
  mode: XbotSuggestMode;
  name_op: XbotNameOp;
  filter: XbotSuggestFilter;
  selected: XbotSuggestSelected | null;
}

/** Thread is required: suggestions never start a new thread in the agent. */
export interface XbotSuggestBody extends XbotSuggestFields {
  thread_id: string;
}

/** No model call behind suggest, so no model settings travel. */
export interface XbotSuggestRequest {
  schema_version: typeof SUGGEST_SCHEMA_VERSION;
  context: XbotCallContext;
  credentials: XbotCredentials;
  suggest: XbotSuggestFields;
  context_raw: null;
}

export interface XbotSuggestError {
  schema_version: typeof SUGGEST_SCHEMA_VERSION;
  error: { code: string; message: string; detail?: unknown };
}

export const CAPABILITIES_SCHEMA_VERSION = 'agent.capabilities/1';

/** Both false when the agent does not say. */
export interface XbotCapabilities {
  schema_version: typeof CAPABILITIES_SCHEMA_VERSION;
  bindings: boolean;
  suggest: boolean;
}

/** Counts the devices a user sees, as NG's public device list does (pyxbot-agent-devices.ts). */
export type XbotDeviceCounter = (userId: number) => Promise<number>;

/** The injection token of the counter, so the service needs no import of NG's architecture. */
export const XBOT_DEVICE_COUNTER = 'XBOT_DEVICE_COUNTER';
