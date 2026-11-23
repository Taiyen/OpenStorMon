import { randomUUID } from 'crypto';
import { Inject, Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown, Optional } from '@nestjs/common';
import * as Joi from 'joi';
import { LlmModelList, listProviderModels } from '../../llm/llmModelList';
import { LlmSettings, readLlmSettings } from '../../configuration/llmSettings';
import { PM } from '../../configuration/PM';
import { XBOT_TOKEN_VAR, XBOT_URL, xbotServiceToken } from './pyxbot-agent.address';
import { XBOT_HEALTH_EVERY_MS, XBOT_HEALTH_TIMEOUT_MS, XBOT_HEALTH_TRIES, describeXbotHealth } from './pyxbot-agent-health';
import { XBOT_STATUS_FILE, xbotSkipReason } from './pyxbot-agent-install';
import { KeyLimitReached, PyxbotAgentKeysService } from './pyxbot-agent-keys.service';
import { XBOT_FEEDBACK_NOTE_LIMIT, XBOT_FEEDBACK_VERDICTS, XBOT_SMOKE_SENTENCE, XbotModelSmoke } from '@dto/pyxbot-agent.dto';
import { smokeOf } from './pyxbot-agent-smoke';
import {
  ASK_SCHEMA_VERSION,
  CALL_CONTEXT_SCHEMA_VERSION,
  CAPABILITIES_SCHEMA_VERSION,
  DATA_PAGE_SCHEMA_VERSION,
  FEEDBACK_SCHEMA_VERSION,
  MESSAGE_SCHEMA_VERSION,
  MODELS_SCHEMA_VERSION,
  XBOT_DEVICE_COUNTER,
  XbotDeviceCounter,
  MODEL_CHECK_SCHEMA_VERSION,
  STARTERS_SCHEMA_VERSION,
  SUGGEST_SCHEMA_VERSION,
  XbotAnswer,
  XbotBinding,
  XbotCapabilities,
  XbotFeedbackBody,
  XbotFeedbackError,
  XbotFeedbackRequest,
  XbotRecommendedModel,
  XbotProviderModels,
  XbotRecommendedModels,
  XbotAskError,
  XbotAskRequest,
  XbotCallContext,
  XbotChatBody,
  XbotClient,
  XbotDataPageError,
  XbotDataPageQuery,
  XbotDataRequest,
  XbotModelCheckError,
  XbotModelCheckRequest,
  XbotModelConfig,
  XbotStartersBody,
  XbotStartersError,
  XbotStartersRequest,
  XbotStreamSink,
  XbotSuggestBody,
  XbotSuggestError,
  XbotSuggestRequest,
  XbotUser,
  XbotUtf16Range,
  XBOT_NAME_OPS,
  XBOT_SUGGEST_MODES,
  XBOT_SUGGEST_SCOPES,
} from './pyxbot-agent.types';

export { XBOT_URL, xbotServiceToken } from './pyxbot-agent.address';

/** Longer than the agent's own turn timeout, so the agent gives up first and the person sees its own explanation. */
export const XBOT_TIMEOUT_MS = 270_000;

/** Covers the agent's own 40 s check against NG plus its own read. */
export const XBOT_DATA_TIMEOUT_MS = 60_000;

/** Must outlast the longest wait above but never the key it travels with. */
export const XBOT_CONTEXT_TTL_MS = 5 * 60 * 1000;

/** Longer than the agent's own check timeout (two model calls, plus Ollama load time). */
export const XBOT_MODEL_CHECK_TIMEOUT_MS = 100_000;

/** The Test button's one real question: a short turn, a model that is loaded by then. */
export const XBOT_SMOKE_TIMEOUT_MS = 120_000;

/** The content type of a turn followed as it runs (server-sent events, `stream-event.json`). */
export const XBOT_EVENT_STREAM = 'text/event-stream';

/** Filing a rating is one line in a file; an agent that takes longer than this is not answering. */
export const XBOT_FEEDBACK_TIMEOUT_MS = 15_000;

/** The recommended models are read from the agent's profiles in memory; the Settings page does not wait longer for a hint. */
export const XBOT_MODELS_TIMEOUT_MS = 5_000;

/** Longer than the agent's own 20 s budget for starters; the window shows its own meanwhile. */
export const XBOT_STARTERS_TIMEOUT_MS = 30_000;

/** A suggestion arriving later is useless to someone who kept typing. */
export const XBOT_SUGGEST_TIMEOUT_MS = 3_000;

/** How long the agent's health-page capabilities are cached before being re-read. */
export const XBOT_CAPABILITIES_TTL_MS = 60_000;

/** Token bucket per person: an honest editor never sends faster than this. */
export const SUGGEST_RATE = { perSecond: 5, burst: 10 } as const;

/** A person's bucket untouched for this long is full again anyway, so it is dropped. */
const SUGGEST_BUCKET_IDLE_MS = 60_000;

/** Cap on live chat keys per person before suggestions stop issuing new ones. */
export const SUGGEST_KEY_LIMIT = 20;

/** The editor's request is a fragment and a few keys; a larger body is not one. */
export const MAX_SUGGEST_BODY_BYTES = 8 * 1024;

/** Eight light candidates fit well within this; a larger answer is not suggestions. */
export const MAX_SUGGEST_ANSWER_BYTES = 16 * 1024;

/** Shared with the chat window's own limit (common/pyxbot-agent.dto.ts) so both sides agree. */
export const MAX_FEEDBACK_NOTE_CHARS = XBOT_FEEDBACK_NOTE_LIMIT;

/** The verdicts a person can give; nothing else is a rating. */
export const FEEDBACK_VERDICTS = XBOT_FEEDBACK_VERDICTS;

const MAX_MESSAGE_CHARS = 2000;
const MAX_TURN_TOKEN_CHARS = 80;
const MAX_ITEM_ID_CHARS = 128;
const MAX_TIMEZONE_CHARS = 64;
const MAX_CLIENT_NAME_CHARS = 128;
const MAX_CLIENT_VERSION_CHARS = 64;
const MAX_DETAIL_CHARS = 500;
const MAX_BINDINGS = 16;
const MAX_PICKED_TEXT_CHARS = 200;
const MAX_FRAGMENT_CHARS = 200;
const MAX_REQUEST_ID = 999_999_999;
/** At most this much of a picked name is repeated in a sentence, as the agent repeats it. */
const PICKED_NAME_CHARS = 60;
const DEFAULT_TIMEZONE = 'Etc/UTC';

/** A shorter string could turn up in ordinary text by chance, and no real key or token is this short. */
const MIN_SECRET_CHARS = 8;

const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** An NG platform, kind or class key, as the agent schemas write one (`common.json` PlatformKey, KindKey, ClassKey). */
const NG_KEY_WORD = /^[A-Za-z0-9_-]+$/;
const QUESTION_ID = /^q_[1-9][0-9]*$/;
const RESULT_REF = /^r_[1-9][0-9]{0,8}$/;

/** The largest page the agent serves, as `data-ref.json` bounds `limit`. */
const MAX_PAGE_LIMIT = 1000;
/** Nine digits keep every offset or index a safe integer without looking at its value. */
const MAX_QUERY_DIGITS = 9;
const PAGE_QUERY_FIELDS = new Set(['offset', 'limit', 'series_index']);

export const XBOT_USER_ERRORS = {
  malformed: 'That is not a message the chat can send. Reload the page and try again.',
  emptyMessage: 'Write a question first.',
  tooLong: 'That question is too long. Try a shorter one.',
  notConfigured: 'Xbot is not configured. Ask an administrator.',
  settingsUnreadable: 'The Xbot AI Chat settings could not be read. Ask an administrator.',
  keyFailed: 'Xbot could not open this conversation. Try again.',
  unavailable: 'Xbot is not available right now. Ask an administrator to start the Xbot service.',
  timeout: 'Xbot did not finish in time. Try a shorter question, or try again.',
  badResponse: 'Xbot answered with something the chat cannot show. Try again.',
  pageTimeout: 'Xbot did not load this data in time. Try again.',
  checkTimeout: 'The model check did not finish in time. The model may still be loading; try again in a minute.',
  checkNotOffered: 'This Xbot service cannot check a model yet; it needs updating. The chat itself is not affected.',
  feedbackMalformed: 'That rating cannot be sent. Reload the page and try again.',
  feedbackNotOffered: 'This Xbot service cannot take ratings yet; it needs updating. The chat itself is not affected.',
  feedbackTimeout: 'The rating was not saved in time. Try again.',
  startersNotOffered: 'This Xbot service cannot offer questions about the page yet; it needs updating. The chat itself is not affected.',
  startersTimeout: 'Xbot did not offer its questions in time. Ask your own, or reopen the chat.',
  malformedText: 'The message holds a character the chat cannot send. Remove it and try again.',
  bindingMismatch: "The selection of '{name}' no longer matches the text. Pick it again, or send the sentence without it.",
  unsupportedBindings: 'Xbot service does not support picked objects yet; ask an administrator to update it.',
  suggestNotOffered: 'This Xbot service cannot suggest objects yet; it needs updating. The chat itself is not affected.',
  suggestTimeout: 'Xbot did not suggest anything in time. Keep typing, or try again.',
  rateLimited: 'Too many suggestion requests; slow down for a moment.',
};

const optionalText = () => Joi.string().allow('', null);

const PAGE_CONTEXT_SCHEMA = Joi.object({
  item_id: Joi.string().min(1).max(MAX_ITEM_ID_CHARS).allow(null),
  label: optionalText(),
  platform: optionalText(),
  kind: optionalText(),
  class: optionalText(),
  window: Joi.object({
    preset: optionalText(),
    start: Joi.number().integer().allow(null),
    end: Joi.number().integer().allow(null),
  }).allow(null),
  page: optionalText(),
});

const ANSWER_TO_SCHEMA = Joi.object({
  question_id: Joi.string().pattern(QUESTION_ID).required(),
  option_id: optionalText(),
  free_text: Joi.string().max(MAX_MESSAGE_CHARS).allow('', null),
});

const ngKeyWord = () => Joi.string().pattern(NG_KEY_WORD);

/** A span in UTF-16 units, bounded as `ask-request.json` bounds it; whether it lies in the message is checked later. */
const UTF16_RANGE_SCHEMA = Joi.object({
  start: Joi.number().integer().min(0).required(),
  end: Joi.number().integer().min(1).max(MAX_MESSAGE_CHARS).required(),
});

/** One object picked in the editor (`ask-request.json` Binding). Only the item id decides which object it is. */
const BINDING_SCHEMA = Joi.object({
  type: Joi.string().valid('object').required(),
  range: UTF16_RANGE_SCHEMA.required(),
  text: Joi.string().min(1).max(MAX_PICKED_TEXT_CHARS).required(),
  target: Joi.object({
    item_id: Joi.string().min(1).max(MAX_ITEM_ID_CHARS).required(),
    platform: ngKeyWord().allow(null).required(),
    kind: ngKeyWord().allow(null).required(),
  }).required(),
});

/** Mirrors the agent's own limits so a body the agent would refuse never costs a key or a round trip. */
export const XBOT_CHAT_BODY_SCHEMA = Joi.object({
  message: Joi.string().max(MAX_MESSAGE_CHARS).allow(''),
  thread_id: Joi.string().pattern(THREAD_ID).allow(null),
  turn_token: Joi.string().max(MAX_TURN_TOKEN_CHARS).allow('', null),
  page_context: PAGE_CONTEXT_SCHEMA.allow(null),
  answer_to: ANSWER_TO_SCHEMA.allow(null),
  bindings: Joi.array().max(MAX_BINDINGS).items(BINDING_SCHEMA).allow(null),
});

/** Typed by the shared XbotFeedbackBody so a field mismatch with the window fails to compile. */
const FEEDBACK_BODY_FIELDS: Record<keyof XbotFeedbackBody, Joi.Schema> = {
  thread_id: Joi.string().pattern(THREAD_ID).required(),
  turn: Joi.number().integer().min(1).max(999_999_999).required(),
  // the id of an answer is a lowercase uuid, the same form as a thread id
  message_id: Joi.string().pattern(THREAD_ID),
  verdict: Joi.string().valid(...FEEDBACK_VERDICTS).required(),
  note: Joi.string().max(MAX_FEEDBACK_NOTE_CHARS).allow('', null),
};

export const XBOT_FEEDBACK_BODY_SCHEMA = Joi.object(FEEDBACK_BODY_FIELDS);

/** Checked the same way a chat message is; unknown fields are refused, not dropped. */
export const XBOT_STARTERS_BODY_SCHEMA = Joi.object({
  thread_id: Joi.string().pattern(THREAD_ID).allow(null),
  page_context: PAGE_CONTEXT_SCHEMA.allow(null),
});

/** Typed by XbotSuggestBody so the schema and type cannot drift apart. */
const SUGGEST_BODY_FIELDS: Record<keyof XbotSuggestBody, Joi.Schema> = {
  thread_id: Joi.string().pattern(THREAD_ID).required(),
  // a draft id is a lowercase uuid, the same form as a thread id
  draft_id: Joi.string().pattern(THREAD_ID).required(),
  request_id: Joi.number().integer().min(1).max(MAX_REQUEST_ID).required(),
  fragment: Joi.string().min(1).max(MAX_FRAGMENT_CHARS).required(),
  range: UTF16_RANGE_SCHEMA.required(),
  mode: Joi.string().valid(...XBOT_SUGGEST_MODES).required(),
  name_op: Joi.string().valid(...XBOT_NAME_OPS).required(),
  filter: Joi.object({
    scope: Joi.string().valid(...XBOT_SUGGEST_SCOPES).required(),
    platform: ngKeyWord().allow(null).required(),
    kind: ngKeyWord().allow(null).required(),
    class: ngKeyWord().allow(null).required(),
  }).required(),
  selected: Joi.object({
    item_id: Joi.string().min(1).max(MAX_ITEM_ID_CHARS).required(),
    platform: ngKeyWord().allow(null).required(),
    kind: ngKeyWord().allow(null).required(),
  }).allow(null).required(),
};

export const XBOT_SUGGEST_BODY_SCHEMA = Joi.object(SUGGEST_BODY_FIELDS);

/** Read directly so the chat door does not need to load the whole App configuration. */
export function isProductionBackend(): boolean {
  return process.env.NODE_ENV === 'production';
}

function env(name: string): string {
  return (process.env[name] || '').trim();
}

/** Which NG installation is asking: the name of this installation's own database. */
export function resolveInstallationId(): string {
  return env('DB_DATABASE');
}

export function isThreadId(value: unknown): value is string {
  return typeof value === 'string' && THREAD_ID.test(value);
}

/** Whether the browser asks to follow its turn as it runs (`Accept: text/event-stream`) rather than for the answer alone. */
export function wantsEventStream(accept: string | undefined): boolean {
  return typeof accept === 'string' && accept.toLowerCase().includes(XBOT_EVENT_STREAM);
}

/** Only the measuring harness names itself; everything else counts as the NG page. */
export function clientOf(header: (name: string) => string | undefined): XbotClient {
  const kind = (header('x-xbot-client') || '').trim().toLowerCase() === 'harness' ? 'harness' : 'ng-ui';
  return {
    kind,
    name: headerText(header('x-xbot-client-name'), MAX_CLIENT_NAME_CHARS),
    version: headerText(header('x-xbot-client-version'), MAX_CLIENT_VERSION_CHARS),
  };
}

function headerText(raw: string | undefined, max: number): string | null {
  const text = typeof raw === 'string' ? raw.trim().slice(0, max) : '';
  return text || null;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** The settings a model cannot be named without, by the name an administrator sees in the settings table. */
const REQUIRED_MODEL_SETTINGS: [keyof LlmSettings, string][] = [
  ['provider', 'LLM_PROVIDER'],
  ['model', 'LLM_MODEL'],
  ['endpoint', 'LLM_ENDPOINT'],
];

/** Which of the settings a model needs are blank; an installation that never saved XBot AI Chat has all three. */
export function missingModelSettings(settings: LlmSettings): string[] {
  return REQUIRED_MODEL_SETTINGS
    .filter(([field]) => textOf(settings?.[field]).trim() === '')
    .map(([, name]) => name);
}

/** Null means "no model configured"; sending a partly-blank config would make the agent reject the whole request as malformed. */
export function modelConfigOf(settings: LlmSettings): XbotModelConfig | null {
  if (missingModelSettings(settings).length > 0) {
    return null;
  }
  return {
    provider: textOf(settings?.provider),
    model: textOf(settings?.model),
    endpoint: textOf(settings?.endpoint),
    api_key: textOf(settings?.apiKey) || null,
    project_id: textOf(settings?.projectId) || null,
    enabled: settings?.enabled === true,
    source: 'ng-settings',
  };
}

function groupIdsOf(user: XbotUser): number[] {
  const ids = (user.groups || []).map((group) => group?.group_id);
  return [...new Set(ids.filter((id): id is number => Number.isInteger(id) && id > 0))];
}

function timezoneOf(user: XbotUser): string {
  const zone = textOf(user.timezone).trim();
  return zone && zone.length <= MAX_TIMEZONE_CHARS ? zone : DEFAULT_TIMEZONE;
}

/** Issued fresh for every request; the same shape for a turn and for a data page. */
export function buildCallContext(parts: {
  user: XbotUser;
  threadId: string;
  installationId: string;
  client: XbotClient;
  now: number;
}): XbotCallContext {
  const { user, now } = parts;
  return {
    schema_version: CALL_CONTEXT_SCHEMA_VERSION,
    installation_id: parts.installationId,
    user_id: user.user_id,
    group_ids: groupIdsOf(user),
    thread_id: parts.threadId,
    mcp_context_id: null,
    // The agent numbers the turns itself and says which one this was in its answer; a page belongs to no turn.
    turn_seq: null,
    timezone: timezoneOf(user),
    channel: 'chat',
    client: parts.client,
    issued_at: now,
    expires_at: now + XBOT_CONTEXT_TTL_MS,
  };
}

/** The request the agent receives: the person's turn, who is asking, and the credentials for this one call. */
export function buildAskRequest(parts: {
  user: XbotUser;
  chat: XbotChatBody;
  threadId: string;
  installationId: string;
  client: XbotClient;
  ngApiKey: string;
  model: XbotModelConfig | null;
  now: number;
  stream?: boolean;
}): XbotAskRequest {
  const { chat } = parts;
  return {
    schema_version: ASK_SCHEMA_VERSION,
    context: buildCallContext(parts),
    credentials: {
      ng_api_key: parts.ngApiKey,
      // Null means "the NG address the agent is configured with"; it runs beside this NG.
      ng_base_url: null,
      model: parts.model,
    },
    message: chat.message ?? '',
    turn_token: chat.turn_token ?? null,
    page_context: chat.page_context ?? null,
    answer_to: chat.answer_to
      ? {
        question_id: chat.answer_to.question_id,
        option_id: chat.answer_to.option_id ?? null,
        free_text: chat.answer_to.free_text ?? null,
      }
      : null,
    stream: parts.stream === true,
    dev_options: null,
    context_raw: null,
    // only when there are picks, so an older agent without the field still gets the request it expects
    ...(hasPicks(chat) ? { bindings: chat.bindings } : {}),
  };
}

/** Whether a message carries objects picked in the editor. An empty list picks nothing. */
function hasPicks(chat: XbotChatBody): chat is XbotChatBody & { bindings: XbotBinding[] } {
  return Array.isArray(chat.bindings) && chat.bindings.length > 0;
}

/** A browser can hold ill-formed UTF-16; no database or other program can, so it never leaves Nest. */
export function isWellFormedUtf16(text: string): boolean {
  const native = (text as unknown as { isWellFormed?: () => boolean }).isWellFormed;
  if (typeof native === 'function') {
    return native.call(text);
  }
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i);
    if (unit >= 0xdc00 && unit <= 0xdfff) {
      return false;
    }
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) {
        return false;
      }
      i += 1;
    }
  }
  return true;
}

/** Matches Python's str.strip exactly, since JS trim() disagrees on a few code points and one side would refuse a pick the other accepts. */
const XBOT_BLANKS = new Set([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680,
  0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
]);

function isBlankForXbot(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (!XBOT_BLANKS.has(text.charCodeAt(i))) {
      return false;
    }
  }
  return true;
}

/** Why a pick does not stand where the window says, in the agent's words for it. */
export type BindingReason =
  | 'empty_message' | 'out_of_range' | 'duplicate_range' | 'overlap' | 'split_surrogate' | 'text_mismatch' | 'blank';

/** The first pick that fails, as the refusal's detail names it: its place in the list, why, and which object. */
export interface BindingProblem {
  index: number;
  reason: BindingReason;
  item_id: string;
}

/** Mirrors the agent's own checks in the same order (pyxbotagent.core.bindings.check_bindings) so both sides refuse a pick for the same reason. */
export function bindingProblem(message: string, bindings: XbotBinding[]): BindingProblem | null {
  if (bindings.length === 0) {
    return null;
  }
  const failing = (index: number, reason: BindingReason): BindingProblem =>
    ({ index, reason, item_id: bindings[index].target.item_id });
  if (isBlankForXbot(message)) {
    return failing(0, 'empty_message');
  }
  let previous: XbotUtf16Range | null = null;
  for (let index = 0; index < bindings.length; index += 1) {
    const { range, text } = bindings[index];
    if (!(range.start >= 0 && range.start < range.end && range.end <= message.length)) {
      return failing(index, 'out_of_range');
    }
    if (previous !== null && range.start < previous.end) {
      const same = range.start === previous.start && range.end === previous.end;
      return failing(index, same ? 'duplicate_range' : 'overlap');
    }
    previous = range;
    const there = message.slice(range.start, range.end);
    if (!isWellFormedUtf16(there)) {
      return failing(index, 'split_surrogate');
    }
    if (there !== text) {
      return failing(index, 'text_mismatch');
    }
    if (isBlankForXbot(text)) {
      return failing(index, 'blank');
    }
  }
  return null;
}

/** The words of a picked text on one line, at most as much of it as the agent repeats, for the sentence about it. */
function pickedName(text: string): string {
  const words: string[] = [];
  let word = '';
  for (let i = 0; i < text.length; i += 1) {
    if (XBOT_BLANKS.has(text.charCodeAt(i))) {
      if (word) {
        words.push(word);
        word = '';
      }
    } else {
      word += text[i];
    }
  }
  if (word) {
    words.push(word);
  }
  // cut by characters, not units, so a letter outside the basic plane is never halved
  return Array.from(words.join(' ')).slice(0, PICKED_NAME_CHARS).join('') || 'the selection';
}

/** The sentence for a pick that no longer fits its text, naming the selection as the person picked it. */
function mismatchSentence(text: string): string {
  const name = pickedName(text);
  // a function, so that `$&` and the like in a name are put in as they are
  return XBOT_USER_ERRORS.bindingMismatch.replace('{name}', () => name);
}

/** No model call behind starters, so the credentials carry no model settings. */
export function buildStartersRequest(parts: {
  user: XbotUser;
  body: XbotStartersBody;
  threadId: string;
  installationId: string;
  client: XbotClient;
  ngApiKey: string;
  now: number;
}): XbotStartersRequest {
  return {
    schema_version: STARTERS_SCHEMA_VERSION,
    context: buildCallContext(parts),
    credentials: { ng_api_key: parts.ngApiKey, ng_base_url: null, model: null },
    page_context: parts.body.page_context ?? null,
    context_raw: null,
  };
}

/** No model call behind suggest either, so the credentials carry no model settings. */
export function buildSuggestRequest(parts: {
  user: XbotUser;
  body: XbotSuggestBody;
  installationId: string;
  client: XbotClient;
  ngApiKey: string;
  now: number;
}): XbotSuggestRequest {
  const { body } = parts;
  return {
    schema_version: SUGGEST_SCHEMA_VERSION,
    context: buildCallContext({ ...parts, threadId: body.thread_id }),
    credentials: { ng_api_key: parts.ngApiKey, ng_base_url: null, model: null },
    suggest: {
      draft_id: body.draft_id,
      request_id: body.request_id,
      fragment: body.fragment,
      range: { start: body.range.start, end: body.range.end },
      mode: body.mode,
      name_op: body.name_op,
      filter: {
        scope: body.filter.scope,
        platform: body.filter.platform,
        kind: body.filter.kind,
        class: body.filter.class,
      },
      selected: body.selected
        ? { item_id: body.selected.item_id, platform: body.selected.platform, kind: body.selected.kind }
        : null,
    },
    context_raw: null,
  };
}

/** What the agent says it can take, and whether it said anything at all. */
interface XbotFeatures {
  known: boolean;
  bindings: boolean;
  suggest: boolean;
}

const NO_FEATURES: XbotFeatures = { known: false, bindings: false, suggest: false };

/** An older agent without the features list is treated as having none of them. */
function featuresOf(body: unknown): XbotFeatures {
  if (!isObject(body) || body.service !== 'pyxbotagent') {
    return NO_FEATURES;
  }
  const named = Array.isArray(body.features) ? body.features.filter((word): word is string => typeof word === 'string') : [];
  return { known: true, bindings: named.includes('bindings'), suggest: named.includes('suggest') };
}

export function isResultRef(value: unknown): value is string {
  return typeof value === 'string' && RESULT_REF.test(value);
}

/** A whole number written as plain digits, the way a query string carries one; anything else is undefined. */
function wholeNumberOf(raw: unknown): number | undefined {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_QUERY_DIGITS) {
    return undefined;
  }
  for (const ch of raw) {
    if (ch < '0' || ch > '9') {
      return undefined;
    }
  }
  return Number.parseInt(raw, 10);
}

/** A missing or empty series_index (or the literal 'null') means the result's only series. */
export function readPageQuery(query: unknown): { page: XbotDataPageQuery } | { problem: string } {
  const fields: Record<string, unknown> = isObject(query) ? query : {};
  const unknown = Object.keys(fields).find((name) => !PAGE_QUERY_FIELDS.has(name));
  if (unknown !== undefined) {
    return { problem: `'${unknown.slice(0, 40)}' is not part of a page request` };
  }
  const offset = wholeNumberOf(fields.offset);
  if (offset === undefined) {
    return { problem: 'offset must be a whole number from 0' };
  }
  const limit = wholeNumberOf(fields.limit);
  if (limit === undefined || limit < 1 || limit > MAX_PAGE_LIMIT) {
    return { problem: `limit must be a whole number from 1 to ${MAX_PAGE_LIMIT}` };
  }
  let seriesIndex: number | null = null;
  const rawSeries = fields.series_index;
  if (rawSeries !== undefined && rawSeries !== '' && rawSeries !== 'null') {
    const value = wholeNumberOf(rawSeries);
    if (value === undefined) {
      return { problem: 'series_index must be a whole number from 0' };
    }
    seriesIndex = value;
  }
  return { page: { offset, limit, series_index: seriesIndex } };
}

/** A page costs no model call, so the credentials carry no model settings. */
export function buildDataRequest(parts: {
  user: XbotUser;
  threadId: string;
  ref: string;
  page: XbotDataPageQuery;
  installationId: string;
  client: XbotClient;
  ngApiKey: string;
  now: number;
}): XbotDataRequest {
  return {
    schema_version: DATA_PAGE_SCHEMA_VERSION,
    context: buildCallContext(parts),
    credentials: { ng_api_key: parts.ngApiKey, ng_base_url: null, model: null },
    thread_id: parts.threadId,
    ref: parts.ref,
    offset: parts.page.offset,
    limit: parts.page.limit,
    series_index: parts.page.series_index,
  };
}

/** The request that files one rating: who rates which answer of which thread, and the rating itself. */
export function buildFeedbackRequest(parts: {
  user: XbotUser;
  rating: XbotFeedbackBody;
  installationId: string;
  client: XbotClient;
  now: number;
}): XbotFeedbackRequest {
  const note = typeof parts.rating.note === 'string' ? parts.rating.note.trim() : '';
  return {
    schema_version: FEEDBACK_SCHEMA_VERSION,
    context: buildCallContext({ ...parts, threadId: parts.rating.thread_id }),
    turn: parts.rating.turn,
    verdict: parts.rating.verdict,
    note: note || null,
    message_id: parts.rating.message_id || null,
  };
}

/** Only complete entries, first one per provider; the list is a hint, so a bad one becomes empty rather than wrong. */
export function recommendedModelsOf(body: unknown): XbotRecommendedModel[] {
  if (!isObject(body) || body.schema_version !== MODELS_SCHEMA_VERSION || !Array.isArray(body.models)) {
    return [];
  }
  const seen = new Set<string>();
  const models: XbotRecommendedModel[] = [];
  for (const entry of body.models) {
    if (!isObject(entry) || typeof entry.provider !== 'string' || typeof entry.model !== 'string') {
      continue;
    }
    const provider = entry.provider.trim();
    const model = entry.model.trim();
    if (!provider || !model || seen.has(provider)) {
      continue;
    }
    seen.add(provider);
    models.push({ provider, model });
  }
  return models;
}

/** Per provider, its recommendation and measured models; first entry per provider, names only (the Model menu marks them). */
export function providerModelsOf(body: unknown): XbotProviderModels[] {
  if (!isObject(body) || body.schema_version !== MODELS_SCHEMA_VERSION || !Array.isArray(body.providers)) {
    return [];
  }
  const seen = new Set<string>();
  const providers: XbotProviderModels[] = [];
  for (const entry of body.providers) {
    if (!isObject(entry) || typeof entry.provider !== 'string') {
      continue;
    }
    const provider = entry.provider.trim();
    if (!provider || seen.has(provider)) {
      continue;
    }
    seen.add(provider);
    const recommended = typeof entry.recommended === 'string' && entry.recommended.trim() ? entry.recommended.trim() : null;
    const models = Array.isArray(entry.models)
      ? entry.models.filter((one): one is string => typeof one === 'string' && one.trim() !== '').map((one) => one.trim())
      : [];
    providers.push({ provider, recommended, models });
  }
  return providers;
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

/** Whether the agent answered with its events rather than with one JSON body (a refusal, or an answer given whole). */
function isEventStream(response: globalThis.Response): boolean {
  return response.ok && Boolean(response.body)
    && (response.headers.get('content-type') || '').toLowerCase().startsWith(XBOT_EVENT_STREAM);
}

function isMessage(body: unknown): boolean {
  return isObject(body) && body.schema_version === MESSAGE_SCHEMA_VERSION;
}

function isRefusalTagged(body: unknown, schemaVersion: string): boolean {
  if (!isObject(body) || body.schema_version !== schemaVersion || !isObject(body.error)) {
    return false;
  }
  return typeof body.error.code === 'string' && typeof body.error.message === 'string';
}

function isAskError(body: unknown): body is XbotAskError {
  return isRefusalTagged(body, ASK_SCHEMA_VERSION);
}

/** The agent without stream support refuses with code 'unsupported' before any turn starts; any other refusal is the agent's real answer. */
function refusesToStream(text: string): boolean {
  const body = parseJson(text);
  return isAskError(body) && body.error.code === 'unsupported';
}

function isDataPage(body: unknown): boolean {
  return isObject(body) && body.schema_version === DATA_PAGE_SCHEMA_VERSION && !('error' in body);
}

function isDataPageError(body: unknown): body is XbotDataPageError {
  return isRefusalTagged(body, DATA_PAGE_SCHEMA_VERSION);
}

/** A verdict of the model check: the tag, whether the model is admitted, and the sentence that says so. */
function isModelCheckResult(body: unknown): boolean {
  return isObject(body) && body.schema_version === MODEL_CHECK_SCHEMA_VERSION && !('error' in body)
    && typeof body.admitted === 'boolean' && typeof body.message === 'string' && body.message.trim() !== '';
}

function isModelCheckError(body: unknown): body is XbotModelCheckError {
  return isRefusalTagged(body, MODEL_CHECK_SCHEMA_VERSION);
}

/** The agent's starters: the tag, the page's object (or null), and the two lists of questions. */
function isStarters(body: unknown): body is Record<string, unknown> {
  return isObject(body) && body.schema_version === STARTERS_SCHEMA_VERSION && !('error' in body)
    && (body.about === null || isObject(body.about))
    && Array.isArray(body.page_examples) && Array.isArray(body.examples);
}

function isStartersError(body: unknown): body is XbotStartersError {
  return isRefusalTagged(body, STARTERS_SCHEMA_VERSION);
}

/** The agent's suggestions: the tag, the list, the state of each source and whether the list is partial. */
function isSuggestResponse(body: unknown): boolean {
  return isObject(body) && body.schema_version === SUGGEST_SCHEMA_VERSION && !('error' in body)
    && Array.isArray(body.suggestions) && isObject(body.sources) && typeof body.partial === 'boolean';
}

function isSuggestError(body: unknown): body is XbotSuggestError {
  return isRefusalTagged(body, SUGGEST_SCHEMA_VERSION);
}

function isFeedbackReceipt(body: unknown): boolean {
  return isObject(body) && body.schema_version === FEEDBACK_SCHEMA_VERSION && !('error' in body) && body.recorded === true;
}

function isFeedbackError(body: unknown): body is XbotFeedbackError {
  return isRefusalTagged(body, FEEDBACK_SCHEMA_VERSION);
}

/** Checks both the raw and JSON-escaped form, since a validation error may echo the value back. */
function carriesSecret(text: string, secrets: (string | null | undefined)[]): boolean {
  return secrets.some((secret) => {
    if (typeof secret !== 'string' || secret.length < MIN_SECRET_CHARS) {
      return false;
    }
    return text.includes(secret) || text.includes(JSON.stringify(secret).slice(1, -1));
  });
}

/** A refusal that arrived with a success status is treated as a bad gateway; 401/403 are already sorted out earlier by isServiceSetup. */
function relayedErrorStatus(status: number): number {
  return status < 400 ? 502 : status;
}

/**
 * A 403 on a data page means "no longer visible", not a bad token, so only the chat route treats 403 as setup.
 * Either way the browser must never see the agent's raw 401/403, or it reads it as its own login having ended.
 */
function isServiceSetup(status: number, route: 'ask' | 'data'): boolean {
  return status === 401 || (route === 'ask' && status === 403);
}

/** Why a request never got an answer, for the log: the error and its network code, nothing from the request. */
function transportReason(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const cause = err instanceof Error ? (err as Error & { cause?: { code?: unknown } }).cause : undefined;
  const code = cause && typeof cause.code === 'string' ? ` (${cause.code})` : '';
  return `${message}${code}`;
}

function errorName(err: unknown): string {
  return err instanceof Error ? err.name : typeof err;
}

/** The sentence for a page request Nest can tell is wrong; it names the part, for whoever wrote the call. */
function pageProblem(problem: string): string {
  return `That page of data cannot be loaded: ${problem}.`;
}


/** Where and how to reach the agent for this installation. */
interface XbotTarget {
  url: string;
  token: string;
  installationId: string;
}

/** What came back from the agent, or why nothing did. */
type XbotReply = { status: number; text: string } | { failed: 'timeout' | 'unavailable' };

/** An ask ready to go to the agent, with the credentials it carries (no answer may quote them), or Nest's own refusal. */
type XbotPreparedAsk = { target: XbotTarget; request: XbotAskRequest; secrets: (string | null)[] } | { refusal: XbotAnswer };

/** Nothing else depends on this outcome; it only decides what gets logged at start. */
export type XbotStartLog = 'logged' | 'not_configured' | 'no_answer' | 'stopped';

/** A gate, not an editor: checks and relays each request to the agent, passing its answer through unchanged. */
@Injectable()
export class PyxbotAgentService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(PyxbotAgentService.name);
  private stopped = false;
  /** What the agent's health page last said it can take, and when; only an answer of the agent's own is kept. */
  private offered: { at: number; value: XbotFeatures } | null = null;
  /** Each person's bucket of suggest requests (see `takeSuggestTurn`). */
  private readonly suggestBuckets = new Map<number, { tokens: number; at: number }>();
  private bucketsSweptAt = 0;
  /** Where the process manager says why it did not start the agent. */
  protected xbotStatusFile = XBOT_STATUS_FILE;

  constructor(
    private readonly keys: PyxbotAgentKeysService,
    @Optional() @Inject(XBOT_DEVICE_COUNTER) private readonly countDevices?: XbotDeviceCounter,
  ) {}

  /** Fire-and-forget: backend startup never waits on the agent. Only the master process does this. */
  onApplicationBootstrap(): void {
    if (PM.isRunning() && !PM.isMasterBackend()) {
      return;
    }
    this.logXbotModeAtStart().catch((err) => {
      this.logger.warn(`Could not read how the XBot agent runs (${errorName(err)})`);
    });
  }

  onApplicationShutdown(): void {
    this.stopped = true;
  }

  /** Retries a few times since the process manager starts the agent alongside this backend; the health page needs no token. */
  async logXbotModeAtStart(tries: number = XBOT_HEALTH_TRIES): Promise<XbotStartLog> {
    const target = this.target();
    if (!target) {
      return 'not_configured';
    }
    let lastProblem = 'no answer';
    for (let attempt = 1; attempt <= tries; attempt += 1) {
      if (this.stopped) {
        return 'stopped';
      }
      const reply = await this.getXbot(`${target.url}/v1/health`, XBOT_HEALTH_TIMEOUT_MS);
      if ('failed' in reply) {
        lastProblem = reply.failed === 'timeout' ? `no answer within ${XBOT_HEALTH_TIMEOUT_MS / 1000} s` : 'not reachable';
      } else {
        const lines = reply.status === 200 ? describeXbotHealth(parseJson(reply.text), target.url) : null;
        if (lines) {
          for (const line of lines) {
            if (line.level === 'warn') {
              this.logger.warn(line.text);
            } else {
              this.logger.log(line.text);
            }
          }
          return 'logged';
        }
        lastProblem = `HTTP ${reply.status} without the agent health page`;
      }
      if (attempt < tries) {
        await this.pause(XBOT_HEALTH_EVERY_MS);
      }
    }
    const skipped = xbotSkipReason(this.xbotStatusFile);
    this.logger.warn(
      `The XBot agent at ${target.url} did not say how it runs (${lastProblem}); the chat answers that Xbot is `
      + 'not available until it is up. '
      + (skipped ? `The process manager did not start it: ${skipped}` : 'Check the pyxbot-agent worker and its log'),
    );
    return 'no_answer';
  }

  /** Waits between two looks at the health page; a waiting start never keeps the process alive. Overridable for tests. */
  protected pause(ms: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, ms).unref();
    });
  }

  async ask(user: XbotUser, body: unknown, client: XbotClient): Promise<XbotAnswer> {
    const prepared = await this.prepareAsk(user, body, client, false);
    if ('refusal' in prepared) {
      return prepared.refusal;
    }
    const { target, request, secrets } = prepared;
    const reply = await this.post(target, '/v1/ask', request, XBOT_TIMEOUT_MS);
    if ('failed' in reply) {
      return reply.failed === 'timeout'
        ? this.refusal(504, 'timeout', XBOT_USER_ERRORS.timeout)
        : this.refusal(503, 'unavailable', XBOT_USER_ERRORS.unavailable);
    }
    return this.relay(reply.status, reply.text, secrets);
  }

  /** Falls back to a plain (non-streamed) ask when the agent refuses to stream at all (code 'unsupported'), so either side can be updated first. */
  async askStream(user: XbotUser, body: unknown, client: XbotClient, sink: XbotStreamSink, gone: AbortSignal): Promise<void> {
    const prepared = await this.prepareAsk(user, body, client, true);
    if ('refusal' in prepared) {
      sink.whole(prepared.refusal);
      return;
    }
    const { target, request, secrets } = prepared;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), XBOT_TIMEOUT_MS);
    const dropRequest = () => controller.abort();
    if (gone.aborted) {
      clearTimeout(timer);
      return;
    }
    gone.addEventListener('abort', dropRequest);
    let opened = false;
    try {
      let response: globalThis.Response;
      try {
        response = await this.fetchXbot(`${target.url}/v1/ask`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${target.token}`,
            'Content-Type': 'application/json',
            Accept: `${XBOT_EVENT_STREAM}, application/json`,
          },
          body: JSON.stringify(request),
          signal: controller.signal,
        });
      } catch (err) {
        if (gone.aborted) {
          return;
        }
        if (controller.signal.aborted) {
          this.logger.warn(`The agent did not answer /v1/ask within ${XBOT_TIMEOUT_MS / 1000} s`);
          sink.whole(this.refusal(504, 'timeout', XBOT_USER_ERRORS.timeout));
          return;
        }
        this.logger.warn(`The agent is unreachable: ${transportReason(err)}`);
        sink.whole(this.refusal(503, 'unavailable', XBOT_USER_ERRORS.unavailable));
        return;
      }
      if (!isEventStream(response)) {
        let text: string;
        try {
          text = await response.text();
        } catch {
          if (!gone.aborted) {
            sink.whole(this.refusal(504, 'timeout', XBOT_USER_ERRORS.timeout));
          }
          return;
        }
        if (refusesToStream(text)) {
          // an older agent without streaming refuses before any turn exists; retry the same request without the stream
          this.logger.log('The agent does not stream its turns; the message was asked without the stream');
          if (!gone.aborted) {
            sink.whole(await this.askWhole(target, request, secrets));
          }
          return;
        }
        sink.whole(this.relay(response.status, text, secrets));
        return;
      }
      sink.open();
      opened = true;
      await this.passEvents(response, sink, secrets, gone);
    } finally {
      clearTimeout(timer);
      gone.removeEventListener('abort', dropRequest);
      if (opened) {
        sink.end();
      }
    }
  }

  /** The ask `askStream` prepared, sent once more without the stream, and the agent's answer relayed as `ask` relays it. */
  private async askWhole(target: XbotTarget, request: XbotAskRequest, secrets: (string | null)[]): Promise<XbotAnswer> {
    const reply = await this.post(target, '/v1/ask', { ...request, stream: false }, XBOT_TIMEOUT_MS);
    if ('failed' in reply) {
      return reply.failed === 'timeout'
        ? this.refusal(504, 'timeout', XBOT_USER_ERRORS.timeout)
        : this.refusal(503, 'unavailable', XBOT_USER_ERRORS.unavailable);
    }
    return this.relay(reply.status, reply.text, secrets);
  }

  /** An event that quotes a request credential ends the stream there instead of being passed on. */
  private async passEvents(
    response: globalThis.Response,
    sink: XbotStreamSink,
    secrets: (string | null)[],
    gone: AbortSignal,
  ): Promise<void> {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) {
          return;
        }
        buffer += decoder.decode(chunk.value, { stream: true });
        let end = buffer.indexOf('\n\n');
        while (end >= 0) {
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (carriesSecret(frame, secrets)) {
            this.logger.error('An agent event quoted a credential of its own request; the stream was ended there');
            await reader.cancel().catch(() => undefined);
            return;
          }
          sink.frame(frame);
          end = buffer.indexOf('\n\n');
        }
      }
    } catch (err) {
      if (!gone.aborted) {
        this.logger.warn(`The agent event stream broke off (${errorName(err)})`);
      }
    }
  }

  /** A step that fails here is Nest's own refusal, before the agent is ever asked. */
  private async prepareAsk(user: XbotUser, body: unknown, client: XbotClient, stream: boolean): Promise<XbotPreparedAsk> {
    const read = this.readBody(body);
    if ('refusal' in read) {
      return { refusal: read.refusal };
    }
    const chat = read.chat;

    const target = this.target();
    if (!target) {
      return { refusal: this.refusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured) };
    }

    if (hasPicks(chat)) {
      // refuse here so the window learns the feature is missing, instead of the agent rejecting the whole request as malformed
      const offered = await this.features(target);
      if (offered.known && !offered.bindings) {
        this.invalidateCapabilities();
        this.logger.warn(
          'A message with picked objects was refused: the agent does not take them yet (its health page does not name bindings)',
        );
        return { refusal: this.refusal(501, 'unsupported', XBOT_USER_ERRORS.unsupportedBindings) };
      }
    }

    let settings: LlmSettings;
    try {
      settings = await readLlmSettings();
    } catch (err) {
      // Only the kind of failure: the settings hold a key, and a message about them might quote it.
      this.logger.warn(`Could not read the Xbot AI Chat settings (${errorName(err)})`);
      return { refusal: this.refusal(503, 'not_configured', XBOT_USER_ERRORS.settingsUnreadable) };
    }
    const model = modelConfigOf(settings);
    if (model === null) {
      // Only the names of the blank settings; the agent tells the person where to set them.
      this.logger.warn(`No chat model is configured (${missingModelSettings(settings).join(', ')} blank); the agent is asked without one`);
    }

    const threadId = chat.thread_id || randomUUID();
    const ngApiKey = await this.threadKey(user, threadId);
    if (ngApiKey === null) {
      return { refusal: this.refusal(500, 'internal_error', XBOT_USER_ERRORS.keyFailed) };
    }

    const request = buildAskRequest({
      user,
      chat,
      threadId,
      installationId: target.installationId,
      client,
      ngApiKey,
      model,
      now: Date.now(),
      stream,
    });
    return { target, request, secrets: [ngApiKey, model?.api_key ?? null, target.token] };
  }

  /** Refuses locally what it can tell is wrong (DataPageError) or unreachable (AskError), same as the chat route. */
  async readPage(user: XbotUser, threadId: unknown, ref: unknown, query: unknown, client: XbotClient): Promise<XbotAnswer> {
    if (!isThreadId(threadId)) {
      return this.pageRefusal(400, 'malformed_request', pageProblem('that is not a chat thread'));
    }
    if (!isResultRef(ref)) {
      return this.pageRefusal(400, 'malformed_request', pageProblem('that is not a result of the chat (r_1, r_2, ...)'));
    }
    const read = readPageQuery(query);
    if ('problem' in read) {
      return this.pageRefusal(400, 'malformed_request', pageProblem(read.problem));
    }

    const target = this.target();
    if (!target) {
      return this.refusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
    }

    const ngApiKey = await this.threadKey(user, threadId);
    if (ngApiKey === null) {
      return this.refusal(500, 'internal_error', XBOT_USER_ERRORS.keyFailed);
    }

    const request = buildDataRequest({
      user,
      threadId,
      ref,
      page: read.page,
      installationId: target.installationId,
      client,
      ngApiKey,
      now: Date.now(),
    });
    const reply = await this.post(target, '/v1/data', request, XBOT_DATA_TIMEOUT_MS);
    if ('failed' in reply) {
      return reply.failed === 'timeout'
        ? this.refusal(504, 'timeout', XBOT_USER_ERRORS.pageTimeout)
        : this.refusal(503, 'unavailable', XBOT_USER_ERRORS.unavailable);
    }
    return this.relayPage(reply.status, reply.text, [ngApiKey, target.token]);
  }

  /** Backs the Test button in Settings; no NG key is issued since the check never reads NG. */
  /** The Test button's second step, after the check passed: one real question, asked as the administrator. Its own
   * request, so neither step outlasts a proxy's limit. */
  async askTestQuestion(user: XbotUser, client: XbotClient): Promise<XbotAnswer> {
    return { status: 200, text: JSON.stringify(await this.smoke(user, client)) };
  }

  /** The question in a conversation of its own, closed after it; its count is set beside NG's own for the user. */
  private async smoke(user: XbotUser, client: XbotClient): Promise<XbotModelSmoke> {
    const started = this.now();
    const threadId = randomUUID();
    const prepared = await this.prepareAsk(user, { message: XBOT_SMOKE_SENTENCE, thread_id: threadId }, client, false);
    if ('refusal' in prepared) {
      return smokeOf(prepared.refusal, null, this.now() - started);
    }
    const { target, request, secrets } = prepared;
    const reply = await this.post(target, '/v1/ask', request, XBOT_SMOKE_TIMEOUT_MS);
    const ngCount = await this.ngDeviceCount(user);
    try {
      await this.closeThread(user.user_id, threadId);
    } catch (err) {
      this.logger.warn(`The conversation of the model check was not closed (${errorName(err)})`);
    }
    if (!('failed' in reply) && carriesSecret(reply.text, secrets)) {
      this.logger.error('The answer to the model check question quoted a credential of its own request; it was not passed on');
      return smokeOf({ status: 502, text: '' }, ngCount, this.now() - started);
    }
    return smokeOf(reply, ngCount, this.now() - started);
  }

  /** NG's own count of the devices the user sees, as its public device list counts them; null when it cannot be read. */
  protected async ngDeviceCount(user: XbotUser): Promise<number | null> {
    if (!this.countDevices) {
      return null;
    }
    try {
      return await this.countDevices(user.user_id);
    } catch (err) {
      this.logger.warn(`The devices could not be counted for the model check (${errorName(err)})`);
      return null;
    }
  }

  async checkModel(): Promise<XbotAnswer> {
    const target = this.target();
    if (!target) {
      return this.checkRefusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
    }
    let settings: LlmSettings;
    try {
      settings = await readLlmSettings();
    } catch (err) {
      // Only the kind of failure: the settings hold a key, and a message about them might quote it.
      this.logger.warn(`Could not read the Xbot AI Chat settings for the model check (${errorName(err)})`);
      return this.checkRefusal(503, 'not_configured', XBOT_USER_ERRORS.settingsUnreadable);
    }
    const model = modelConfigOf(settings);
    const request: XbotModelCheckRequest = { schema_version: MODEL_CHECK_SCHEMA_VERSION, model };
    const reply = await this.post(target, '/v1/model/check', request, XBOT_MODEL_CHECK_TIMEOUT_MS);
    if ('failed' in reply) {
      // only an administrator runs the check, so the reason the agent is not running is worth telling
      return reply.failed === 'timeout'
        ? this.checkRefusal(504, 'timeout', XBOT_USER_ERRORS.checkTimeout)
        : this.checkRefusal(503, 'unavailable', xbotSkipReason(this.xbotStatusFile) ?? XBOT_USER_ERRORS.unavailable);
    }
    return this.relayCheck(reply.status, reply.text, [model?.api_key ?? null, target.token]);
  }

  /** Nest only checks the shape and relays; it reads and writes nothing itself. */
  async feedback(user: XbotUser, body: unknown, client: XbotClient): Promise<XbotAnswer> {
    const { error, value } = XBOT_FEEDBACK_BODY_SCHEMA.validate(body ?? {}, { convert: false });
    if (error) {
      return this.feedbackRefusal(400, 'malformed_request', XBOT_USER_ERRORS.feedbackMalformed, error.message.slice(0, MAX_DETAIL_CHARS));
    }
    const target = this.target();
    if (!target) {
      return this.feedbackRefusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
    }
    const request = buildFeedbackRequest({
      user,
      rating: value as XbotFeedbackBody,
      installationId: target.installationId,
      client,
      now: Date.now(),
    });
    const reply = await this.post(target, '/v1/feedback', request, XBOT_FEEDBACK_TIMEOUT_MS);
    if ('failed' in reply) {
      return reply.failed === 'timeout'
        ? this.feedbackRefusal(504, 'timeout', XBOT_USER_ERRORS.feedbackTimeout)
        : this.feedbackRefusal(503, 'unavailable', XBOT_USER_ERRORS.unavailable);
    }
    return this.relayFeedback(reply.status, reply.text, [target.token]);
  }

  /**
   * Backs the Model menu in Settings: asks the provider itself. The key typed in the form wins; without one the saved
   * key is used, but only for the saved provider, so a saved key never goes to another provider.
   */
  async listModels(body: unknown): Promise<LlmModelList> {
    const sent = isObject(body) ? body : {};
    const provider = textOf(sent.provider).trim();
    const endpoint = textOf(sent.endpoint).trim();
    if (!provider || !endpoint) {
      return { models: [], error: { code: 'failed', message: 'Choose the provider and its endpoint first.' } };
    }
    let apiKey = textOf(sent.apiKey).trim();
    if (!apiKey) {
      try {
        const saved = await readLlmSettings();
        apiKey = saved.provider === provider ? saved.apiKey : '';
      } catch (err) {
        this.logger.warn(`Could not read the saved LLM key for the model list (${errorName(err)})`);
      }
    }
    const known = (await this.recommendedModels()).providers.find((one) => one.provider === provider);
    return listProviderModels({ provider, endpoint, apiKey, projectId: textOf(sent.projectId).trim() || undefined }, known);
  }

  /** A hint only: any failure gives an empty list rather than an error. */
  async recommendedModels(): Promise<XbotRecommendedModels> {
    const empty: XbotRecommendedModels = { schema_version: MODELS_SCHEMA_VERSION, models: [], providers: [] };
    const target = this.target();
    if (!target) {
      return empty;
    }
    const reply = await this.getWithToken(target, '/v1/models', XBOT_MODELS_TIMEOUT_MS);
    if ('failed' in reply) {
      return empty;
    }
    if (reply.status === 404 || reply.status === 405) {
      this.logger.log(`The agent has no model list (HTTP ${reply.status} on /v1/models); the Settings page shows no hint`);
      return empty;
    }
    if (reply.status < 200 || reply.status >= 300 || carriesSecret(reply.text, [target.token])) {
      this.logger.warn(`The agent answered /v1/models with HTTP ${reply.status}; the Settings page shows no hint`);
      return empty;
    }
    const body = parseJson(reply.text);
    return { schema_version: MODELS_SCHEMA_VERSION, models: recommendedModelsOf(body), providers: providerModelsOf(body) };
  }

  /** May start the window's thread here (if it has none) since the agent needs a key to read NG; the answer names that thread. */
  async starters(user: XbotUser, body: unknown, client: XbotClient): Promise<XbotAnswer> {
    const { error, value } = XBOT_STARTERS_BODY_SCHEMA.validate(body ?? {}, { convert: false });
    if (error) {
      return this.startersRefusal(400, 'malformed_request', XBOT_USER_ERRORS.malformed, error.message.slice(0, MAX_DETAIL_CHARS));
    }
    const asked = value as XbotStartersBody;

    const target = this.target();
    if (!target) {
      return this.startersRefusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
    }

    const threadId = asked.thread_id || randomUUID();
    const ngApiKey = await this.threadKey(user, threadId);
    if (ngApiKey === null) {
      return this.startersRefusal(500, 'internal_error', XBOT_USER_ERRORS.keyFailed);
    }

    const request = buildStartersRequest({
      user,
      body: asked,
      threadId,
      installationId: target.installationId,
      client,
      ngApiKey,
      now: Date.now(),
    });
    const reply = await this.post(target, '/v1/starters', request, XBOT_STARTERS_TIMEOUT_MS);
    if ('failed' in reply) {
      return reply.failed === 'timeout'
        ? this.startersRefusal(504, 'timeout', XBOT_USER_ERRORS.startersTimeout)
        : this.startersRefusal(503, 'unavailable', XBOT_USER_ERRORS.unavailable);
    }
    return this.relayStarters(reply.status, reply.text, threadId, [ngApiKey, target.token]);
  }

  /** Cached for a minute, but invalidated on any 501 so a window retrying right after learns of an update at once. */
  async capabilities(): Promise<XbotCapabilities> {
    const target = this.target();
    const offered = target ? await this.features(target) : NO_FEATURES;
    return { schema_version: CAPABILITIES_SCHEMA_VERSION, bindings: offered.bindings, suggest: offered.suggest };
  }

  /** Forgets what the agent said it can take; the next look reads its health page again. */
  invalidateCapabilities(): void {
    this.offered = null;
  }

  /** A key press never issues a new NG key; the thread's first key only comes below SUGGEST_KEY_LIMIT. */
  async suggest(user: XbotUser, body: unknown, client: XbotClient): Promise<XbotAnswer> {
    const size = Buffer.byteLength(JSON.stringify(body ?? {}), 'utf8');
    if (size > MAX_SUGGEST_BODY_BYTES) {
      const detail = `The body is larger than ${MAX_SUGGEST_BODY_BYTES} bytes.`;
      return this.suggestRefusal(400, 'malformed_request', XBOT_USER_ERRORS.malformed, detail);
    }
    const { error, value } = XBOT_SUGGEST_BODY_SCHEMA.validate(body ?? {}, { convert: false });
    if (error) {
      return this.suggestRefusal(400, 'malformed_request', XBOT_USER_ERRORS.malformed, error.message.slice(0, MAX_DETAIL_CHARS));
    }
    const asked = value as XbotSuggestBody;
    if (!isWellFormedUtf16(asked.fragment)) {
      return this.suggestRefusal(400, 'malformed_request', XBOT_USER_ERRORS.malformedText);
    }
    if (!this.takeSuggestTurn(user.user_id, this.now())) {
      return this.slowDown();
    }

    const target = this.target();
    if (!target) {
      return this.suggestRefusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
    }
    const offered = await this.features(target);
    if (offered.known && !offered.suggest) {
      // no key for a service that cannot use it
      this.invalidateCapabilities();
      this.logger.warn(
        'Suggestions were refused: the agent does not offer them yet (its health page does not name suggest)',
      );
      return this.suggestRefusal(501, 'unsupported', XBOT_USER_ERRORS.suggestNotOffered);
    }

    const issued = await this.issueThreadKey(user, asked.thread_id, SUGGEST_KEY_LIMIT);
    if ('refused' in issued) {
      return issued.refused === 'limit'
        ? this.slowDown()
        : this.suggestRefusal(500, 'internal_error', XBOT_USER_ERRORS.keyFailed);
    }

    const request = buildSuggestRequest({
      user,
      body: asked,
      installationId: target.installationId,
      client,
      ngApiKey: issued.key,
      now: this.now(),
    });
    const reply = await this.post(target, '/v1/suggest', request, XBOT_SUGGEST_TIMEOUT_MS);
    if ('failed' in reply) {
      return reply.failed === 'timeout'
        ? this.suggestRefusal(504, 'timeout', XBOT_USER_ERRORS.suggestTimeout)
        : this.suggestRefusal(503, 'unavailable', XBOT_USER_ERRORS.unavailable);
    }
    return this.relaySuggest(reply.status, reply.text, [issued.key, target.token]);
  }

  /** The window is closing: its temporary key goes now. */
  async closeThread(userId: number, threadId: string): Promise<void> {
    await this.keys.closeThread(userId, threadId);
  }

  /** Overridable for unit tests. */
  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    return fetch(url, init);
  }

  /** The time the limits and the remembered features are measured by. Overridable for unit tests. */
  protected now(): number {
    return Date.now();
  }

  /** Only a real answer from the agent is cached, so an agent that just started is seen at once. */
  private async features(target: XbotTarget): Promise<XbotFeatures> {
    if (this.offered) {
      const age = this.now() - this.offered.at;
      if (age >= 0 && age < XBOT_CAPABILITIES_TTL_MS) {
        return this.offered.value;
      }
    }
    const reply = await this.getXbot(`${target.url}/v1/health`, XBOT_HEALTH_TIMEOUT_MS);
    const value = 'failed' in reply || reply.status !== 200 ? NO_FEATURES : featuresOf(parseJson(reply.text));
    if (value.known) {
      this.offered = { at: this.now(), value };
    }
    return value;
  }

  /** Buckets are per-process, not shared across backend processes; a refused request takes nothing from the bucket. */
  private takeSuggestTurn(userId: number, now: number): boolean {
    if (now - this.bucketsSweptAt >= SUGGEST_BUCKET_IDLE_MS) {
      for (const [id, bucket] of this.suggestBuckets) {
        if (now - bucket.at >= SUGGEST_BUCKET_IDLE_MS) {
          this.suggestBuckets.delete(id);
        }
      }
      this.bucketsSweptAt = now;
    }
    const bucket = this.suggestBuckets.get(userId);
    const refilled = bucket
      ? Math.min(SUGGEST_RATE.burst, bucket.tokens + (Math.max(0, now - bucket.at) * SUGGEST_RATE.perSecond) / 1000)
      : SUGGEST_RATE.burst;
    const allowed = refilled >= 1;
    this.suggestBuckets.set(userId, { tokens: allowed ? refilled - 1 : refilled, at: now });
    return allowed;
  }

  /** The person asks for suggestions faster than they are given, or holds too many chat keys to be given a new one. */
  private slowDown(): XbotAnswer {
    return { ...this.suggestRefusal(429, 'rate_limited', XBOT_USER_ERRORS.rateLimited), headers: { 'Retry-After': '1' } };
  }

  /** Where the service is and how to prove Nest is asking, or null (and a log line naming the gap). */
  private target(): XbotTarget | null {
    const token = xbotServiceToken();
    const installationId = resolveInstallationId();
    if (token && installationId) {
      return { url: XBOT_URL, token, installationId };
    }
    const missing = [
      !token && `${XBOT_TOKEN_VAR} is not set (the process manager sets it)`,
      !installationId && 'DB_DATABASE is not set',
    ].filter(Boolean);
    this.logger.warn(`The XBot agent is not configured: ${missing.join('; ')}`);
    return null;
  }

  /** The thread's NG key, or null when it could not be found or issued. */
  private async threadKey(user: XbotUser, threadId: string): Promise<string | null> {
    const issued = await this.issueThreadKey(user, threadId);
    return 'key' in issued ? issued.key : null;
  }

  /** Without a createLimit, a key is never refused just for how many the person holds. */
  private async issueThreadKey(
    user: XbotUser,
    threadId: string,
    createLimit?: number,
  ): Promise<{ key: string } | { refused: 'limit' | 'failed' }> {
    try {
      const options = createLimit === undefined ? {} : { createLimit };
      return { key: await this.keys.keyForThread(user.user_id, threadId, this.now(), options) };
    } catch (err) {
      if (err instanceof KeyLimitReached) {
        // only the numbers: a label names a thread
        this.logger.warn(
          `No new NG key was issued for suggestions: the person holds ${err.held} live chat keys, the limit is ${err.limit}`,
        );
        return { refused: 'limit' };
      }
      // Only the kind of failure: a database error can quote the row it was writing, key included.
      this.logger.warn(`Could not issue the NG key for an agent thread (${errorName(err)})`);
      return { refused: 'failed' };
    }
  }

  private readBody(body: unknown): { chat: XbotChatBody } | { refusal: XbotAnswer } {
    const { error, value } = XBOT_CHAT_BODY_SCHEMA.validate(body ?? {}, { convert: false });
    if (error) {
      const first = error.details[0];
      if (first?.path?.[0] === 'message' && first.type === 'string.max') {
        return { refusal: this.refusal(400, 'malformed_request', XBOT_USER_ERRORS.tooLong) };
      }
      return {
        refusal: this.refusal(400, 'malformed_request', XBOT_USER_ERRORS.malformed, error.message.slice(0, MAX_DETAIL_CHARS)),
      };
    }
    const chat = value as XbotChatBody;
    const message = chat.message ?? '';
    if (!isWellFormedUtf16(message)) {
      return { refusal: this.refusal(400, 'malformed_request', XBOT_USER_ERRORS.malformedText) };
    }
    // picks stand in the words of the message, so a message with picks needs words even beside a reply to a question
    if (!message.trim() && (!chat.answer_to || hasPicks(chat))) {
      return { refusal: this.refusal(400, 'malformed_request', XBOT_USER_ERRORS.emptyMessage) };
    }
    const picks = chat.bindings ?? [];
    const problem = bindingProblem(message, picks);
    if (problem) {
      const said = problem.reason === 'empty_message'
        ? XBOT_USER_ERRORS.emptyMessage
        : mismatchSentence(picks[problem.index].text);
      return { refusal: this.refusal(400, 'invalid_binding', said, problem) };
    }
    return { chat };
  }

  /** One POST to the agent with the service token, given up after `timeoutMs`. */
  private async post(target: XbotTarget, route: string, request: unknown, timeoutMs: number): Promise<XbotReply> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetchXbot(`${target.url}${route}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${target.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
      return { status: response.status, text: await response.text() };
    } catch (err) {
      if (controller.signal.aborted) {
        this.logger.warn(`The agent did not answer ${route} within ${timeoutMs / 1000} s`);
        return { failed: 'timeout' };
      }
      this.logger.warn(`The agent is unreachable: ${transportReason(err)}`);
      return { failed: 'unavailable' };
    } finally {
      clearTimeout(timer);
    }
  }

  /** One GET to the agent with the service token, given up after `timeoutMs`. */
  private async getWithToken(target: XbotTarget, route: string, timeoutMs: number): Promise<XbotReply> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetchXbot(`${target.url}${route}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${target.token}`, Accept: 'application/json' },
        signal: controller.signal,
      });
      return { status: response.status, text: await response.text() };
    } catch (err) {
      if (controller.signal.aborted) {
        this.logger.warn(`The agent did not answer ${route} within ${timeoutMs / 1000} s`);
        return { failed: 'timeout' };
      }
      this.logger.warn(`The agent is unreachable: ${transportReason(err)}`);
      return { failed: 'unavailable' };
    } finally {
      clearTimeout(timer);
    }
  }

  /** One GET to the agent, without the service token (only the health page is read this way). */
  private async getXbot(url: string, timeoutMs: number): Promise<XbotReply> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetchXbot(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      return { status: response.status, text: await response.text() };
    } catch {
      return { failed: controller.signal.aborted ? 'timeout' : 'unavailable' };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Status is checked before the body: a bad service token is Nest's own setup problem, whatever envelope it wears. */
  private relay(status: number, text: string, secrets: (string | null)[]): XbotAnswer {
    if (isServiceSetup(status, 'ask')) {
      return this.serviceSetupRefusal(status, '/v1/ask');
    }
    if (carriesSecret(text, secrets)) {
      this.logger.error('The agent answer quoted a credential of its own request; it was not passed on');
      return this.refusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
    }
    const body = parseJson(text);
    if (status >= 200 && status < 300 && isMessage(body)) {
      return { status: 200, text };
    }
    if (isAskError(body)) {
      this.logger.warn(`The agent refused the request: ${body.error.code} (HTTP ${status})`);
      return { status: relayedErrorStatus(status), text };
    }
    this.logger.warn(`The agent answered HTTP ${status} with neither a message nor a refusal`);
    return this.refusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
  }

  /** An ask-envelope refusal is also accepted: the agent uses it for failures before it even reads the page request. */
  private relayPage(status: number, text: string, secrets: string[]): XbotAnswer {
    if (isServiceSetup(status, 'data')) {
      return this.serviceSetupRefusal(status, '/v1/data');
    }
    if (carriesSecret(text, secrets)) {
      this.logger.error('The agent data page quoted a credential of its own request; it was not passed on');
      return this.refusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
    }
    const body = parseJson(text);
    if (status >= 200 && status < 300 && isDataPage(body)) {
      return { status: 200, text };
    }
    if (isDataPageError(body) || isAskError(body)) {
      this.logger.log(`The agent refused a data page: ${body.error.code} (HTTP ${status})`);
      return { status: relayedErrorStatus(status), text };
    }
    if (status === 403) {
      // A 403 without either envelope did not come from the agent's own checks - most likely a proxy in between.
      return this.serviceSetupRefusal(status, '/v1/data');
    }
    this.logger.warn(`The agent answered a data page with HTTP ${status} and neither a page nor a refusal`);
    return this.refusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
  }

  /** Nothing of the agent's own answer is kept, so it can never leak to the page or the log. */
  private serviceSetupRefusal(status: number, route: string): XbotAnswer {
    this.logger.warn(
      `The agent at ${route} did not accept Nest's service token (HTTP ${status}). `
      + `Check that the service at ${XBOT_URL} is the one the process manager started with Nest`,
    );
    return this.refusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
  }

  /** An older agent without this route is reported as unsupported, not as a failed model. */
  private relayCheck(status: number, text: string, secrets: (string | null)[]): XbotAnswer {
    if (status === 401 || status === 403) {
      this.logger.warn(
        `The agent at /v1/model/check did not accept Nest's service token (HTTP ${status}). `
        + `Check that the service at ${XBOT_URL} is the one the process manager started with Nest`,
      );
      return this.checkRefusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
    }
    if (status === 404 || status === 405) {
      this.logger.warn(`The agent has no model check (HTTP ${status} on /v1/model/check); it needs updating`);
      return this.checkRefusal(501, 'unsupported', XBOT_USER_ERRORS.checkNotOffered);
    }
    if (carriesSecret(text, secrets)) {
      this.logger.error('The agent model check quoted a credential of its own request; it was not passed on');
      return this.checkRefusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
    }
    const body = parseJson(text);
    if (status >= 200 && status < 300 && isModelCheckResult(body)) {
      return { status: 200, text };
    }
    if (isModelCheckError(body)) {
      this.logger.warn(`The agent refused the model check: ${body.error.code} (HTTP ${status})`);
      return { status: relayedErrorStatus(status), text };
    }
    this.logger.warn(`The agent answered the model check with HTTP ${status} and neither a verdict nor a refusal`);
    return this.checkRefusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
  }

  /** A 404 in the feedback envelope is the agent's own "no such turn"; a bare 404 means an older agent with no rating route. */
  private relayFeedback(status: number, text: string, secrets: (string | null)[]): XbotAnswer {
    if (status === 401 || status === 403) {
      this.logger.warn(
        `The agent at /v1/feedback did not accept Nest's service token (HTTP ${status}). `
        + `Check that the service at ${XBOT_URL} is the one the process manager started with Nest`,
      );
      return this.feedbackRefusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
    }
    if (carriesSecret(text, secrets)) {
      this.logger.error('The agent rating receipt quoted a credential of its own request; it was not passed on');
      return this.feedbackRefusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
    }
    const body = parseJson(text);
    if (status >= 200 && status < 300 && isFeedbackReceipt(body)) {
      return { status: 200, text };
    }
    if (isFeedbackError(body)) {
      this.logger.log(`The agent refused a rating: ${body.error.code} (HTTP ${status})`);
      return { status: relayedErrorStatus(status), text };
    }
    if (status === 404 || status === 405) {
      this.logger.warn(`The agent has no rating door (HTTP ${status} on /v1/feedback); it needs updating`);
      return this.feedbackRefusal(501, 'unsupported', XBOT_USER_ERRORS.feedbackNotOffered);
    }
    this.logger.warn(`The agent answered a rating with HTTP ${status} and neither a receipt nor a refusal`);
    return this.feedbackRefusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
  }

  /** Only thread_id is added to the agent's own fields: the thread whose key the starters were read with. */
  private relayStarters(status: number, text: string, threadId: string, secrets: (string | null)[]): XbotAnswer {
    if (status === 401 || status === 403) {
      this.logger.warn(
        `The agent at /v1/starters did not accept Nest's service token (HTTP ${status}). `
        + `Check that the service at ${XBOT_URL} is the one the process manager started with Nest`,
      );
      return this.startersRefusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
    }
    if (carriesSecret(text, secrets)) {
      this.logger.error('The agent starters quoted a credential of their own request; they were not passed on');
      return this.startersRefusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
    }
    const body = parseJson(text);
    if (status >= 200 && status < 300 && isStarters(body)) {
      return { status: 200, text: JSON.stringify({ ...body, thread_id: threadId }) };
    }
    if (isStartersError(body)) {
      this.logger.log(`The agent refused the starters: ${body.error.code} (HTTP ${status})`);
      return { status: relayedErrorStatus(status), text };
    }
    if (status === 404 || status === 405) {
      this.logger.warn(`The agent has no starters (HTTP ${status} on /v1/starters); it needs updating`);
      return this.startersRefusal(501, 'unsupported', XBOT_USER_ERRORS.startersNotOffered);
    }
    this.logger.warn(`The agent answered the starters with HTTP ${status} and neither starters nor a refusal`);
    return this.startersRefusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
  }

  /** Same status-first handling as the other relay methods. */
  private relaySuggest(status: number, text: string, secrets: (string | null)[]): XbotAnswer {
    if (status === 401 || status === 403) {
      this.logger.warn(
        `The agent at /v1/suggest did not accept Nest's service token (HTTP ${status}). `
        + `Check that the service at ${XBOT_URL} is the one the process manager started with Nest`,
      );
      return this.suggestRefusal(503, 'not_configured', XBOT_USER_ERRORS.notConfigured);
    }
    if (carriesSecret(text, secrets)) {
      this.logger.error('The agent suggestions quoted a credential of their own request; they were not passed on');
      return this.suggestRefusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
    }
    if (Buffer.byteLength(text, 'utf8') > MAX_SUGGEST_ANSWER_BYTES) {
      this.logger.warn(`The agent answered suggestions larger than ${MAX_SUGGEST_ANSWER_BYTES} bytes; they were not passed on`);
      return this.suggestRefusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
    }
    const body = parseJson(text);
    if (status >= 200 && status < 300 && isSuggestResponse(body)) {
      return { status: 200, text };
    }
    if (isSuggestError(body)) {
      this.logger.log(`The agent refused suggestions: ${body.error.code} (HTTP ${status})`);
      return { status: relayedErrorStatus(status), text };
    }
    if (status === 404 || status === 405) {
      this.invalidateCapabilities();
      this.logger.warn(`The agent has no suggestions (HTTP ${status} on /v1/suggest); it needs updating`);
      return this.suggestRefusal(501, 'unsupported', XBOT_USER_ERRORS.suggestNotOffered);
    }
    this.logger.warn(`The agent answered suggestions with HTTP ${status} and neither suggestions nor a refusal`);
    return this.suggestRefusal(502, 'bad_response', XBOT_USER_ERRORS.badResponse);
  }

  private suggestRefusal(status: number, code: string, message: string, detail?: string): XbotAnswer {
    const body: XbotSuggestError = {
      schema_version: SUGGEST_SCHEMA_VERSION,
      error: detail ? { code, message, detail } : { code, message },
    };
    return { status, text: JSON.stringify(body) };
  }

  private startersRefusal(status: number, code: string, message: string, detail?: string): XbotAnswer {
    const body: XbotStartersError = {
      schema_version: STARTERS_SCHEMA_VERSION,
      error: detail ? { code, message, detail } : { code, message },
    };
    return { status, text: JSON.stringify(body) };
  }

  private feedbackRefusal(status: number, code: string, message: string, detail?: string): XbotAnswer {
    const body: XbotFeedbackError = {
      schema_version: FEEDBACK_SCHEMA_VERSION,
      error: detail ? { code, message, detail } : { code, message },
    };
    return { status, text: JSON.stringify(body) };
  }

  private checkRefusal(status: number, code: string, message: string): XbotAnswer {
    const body: XbotModelCheckError = { schema_version: MODEL_CHECK_SCHEMA_VERSION, error: { code, message } };
    return { status, text: JSON.stringify(body) };
  }

  /** Nest's own refusal of an ask; `detail` is a sentence for whoever wrote the call, or the failing pick. */
  private refusal(status: number, code: string, message: string, detail?: unknown): XbotAnswer {
    const body: XbotAskError = {
      schema_version: ASK_SCHEMA_VERSION,
      error: detail === undefined || detail === '' ? { code, message } : { code, message, detail },
    };
    return { status, text: JSON.stringify(body) };
  }

  /** Only for a request Nest can tell is wrong; other failures use the ask envelope instead, like the agent itself does. */
  private pageRefusal(status: number, code: 'malformed_request', message: string): XbotAnswer {
    const body: XbotDataPageError = { schema_version: DATA_PAGE_SCHEMA_VERSION, error: { code, message } };
    return { status, text: JSON.stringify(body) };
  }
}
