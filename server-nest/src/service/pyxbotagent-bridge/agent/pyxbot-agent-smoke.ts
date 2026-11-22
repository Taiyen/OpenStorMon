import { XBOT_SMOKE_SENTENCE, XbotModelSmoke, XbotSmokeVerdict } from '@dto/pyxbot-agent.dto';
import { MESSAGE_SCHEMA_VERSION } from './pyxbot-agent.types';

// What the Test button's one real question showed: the chat's answer beside NG's own device count.

/** At most this much of what the chat said goes to the settings page. */
const ANSWER_CHARS = 300;

const SMOKE_NOTES = {
  timeout: 'The question did not finish in time. The model may still be loading; try again in a minute.',
  unavailable: 'The Xbot service could not be reached.',
  unreadable: 'The chat answered with something the test cannot read.',
  noCount: 'The chat gave no verified count of the devices.',
};

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.filter(isRow) : [];
}

function numberOr(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function textOr(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, ANSWER_CHARS) : null;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The Test question's outcome, from the agent's reply (or why there is none) and NG's count for the same user. */
export function smokeOf(reply: { status: number; text: string } | { failed: string }, ngCount: number | null,
                        totalMs: number): XbotModelSmoke {
  const none: XbotModelSmoke = {
    sentence: XBOT_SMOKE_SENTENCE, verdict: 'failed', answer: null, said_count: null, ng_count: ngCount, models: [],
    tools: [], model_calls: null, input_tokens: null, output_tokens: null, total_ms: totalMs, model_ms: null, note: null,
  };
  if ('failed' in reply) {
    return { ...none, note: reply.failed === 'timeout' ? SMOKE_NOTES.timeout : SMOKE_NOTES.unavailable };
  }
  const message = parsed(reply.text);
  if (reply.status !== 200 || !isRow(message) || message.schema_version !== MESSAGE_SCHEMA_VERSION) {
    const error = isRow(message) && isRow(message.error) ? textOr(message.error.message) : null;
    return { ...none, note: error ?? SMOKE_NOTES.unreadable };
  }
  const claims = rows(message.claims);
  const trace = rows(message.trace);
  const usage = isRow(message.usage) ? message.usage : {};
  const counted = claims.find((claim) => claim.kind === 'count' && isRow(claim.verification)
    && claim.verification.passed === true && numberOr(claim.count) !== null);
  const said = counted ? numberOr(counted.count) : null;
  const verdict: XbotSmokeVerdict = said === null ? 'unanswered' : ngCount === null ? 'unchecked'
    : said === ngCount ? 'right' : 'differs';
  const first = claims.map((claim) => textOr(claim.text)).find((text) => text !== null) ?? null;
  const error = isRow(message.error) ? textOr(message.error.message) : null;
  const modelSteps = trace.filter((step) => step.kind === 'model').map((step) => numberOr(step.ms) ?? 0);
  return {
    ...none,
    verdict,
    answer: (counted ? textOr(counted.text) : null) ?? first ?? error,
    said_count: said,
    models: Array.isArray(usage.models_seen) ? usage.models_seen.filter((one): one is string => typeof one === 'string') : [],
    tools: [...new Set(trace.filter((step) => step.kind === 'tool' && typeof step.tool === 'string'
      && step.tool !== 'compose_answer').map((step) => step.tool as string))],
    model_calls: numberOr(usage.model_calls),
    input_tokens: numberOr(usage.input_tokens),
    output_tokens: numberOr(usage.output_tokens),
    model_ms: modelSteps.length ? modelSteps.reduce((sum, ms) => sum + ms, 0) : null,
    note: verdict === 'unanswered' ? error ?? SMOKE_NOTES.noCount : null,
  };
}
