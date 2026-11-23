import type { XbotModelSmoke, XbotSmokeVerdict } from "@dto/pyxbot-agent.dto";
import { Alert, Descriptions } from "antd";
import { FC } from "react";
import { askXbot, errorMessageOf, isObject, messageOf, postJson, readJson, xbotFetch, XbotSend } from "src/content/aiChat/xbotFetch";
import { API_URL } from "src/data/Api";
import { MODEL_CHECK_ERRORS } from "./aiSettings";

// The Test button's second step, once the check passed: Nest asks the saved model one question about this XorMon as
// the administrator who pressed it. Loaded only then (through TestQuestion), so the settings page's bundle stays as it was.

export const TEST_QUESTION_URL = `${API_URL.XBOT}/model/question`;

const SMOKE_VERDICTS: readonly XbotSmokeVerdict[] = ["right", "differs", "unchecked", "unanswered", "failed"];

// Anything that is not the question's outcome is left out, never guessed at.
export function smokeOf(value: unknown): XbotModelSmoke | null {
  if (!isObject(value) || !SMOKE_VERDICTS.includes(value.verdict as XbotSmokeVerdict) || typeof value.sentence !== "string"
      || !Array.isArray(value.models) || !Array.isArray(value.tools)) {
    return null;
  }
  return value as unknown as XbotModelSmoke;
}

/** The question's outcome, or a failed one saying why when Nest could not ask it; null when the request was stopped. */
export async function askTestQuestion(signal?: AbortSignal, send: XbotSend = xbotFetch): Promise<XbotModelSmoke | null> {
  const response = await askXbot(TEST_QUESTION_URL, postJson(undefined, signal), send);
  const payload = response && await readJson(response);
  if (signal?.aborted) {
    return null;
  }
  const smoke = smokeOf(payload);
  if (smoke) {
    return smoke;
  }
  const note = !response ? MODEL_CHECK_ERRORS.unreachable : errorMessageOf(payload) || messageOf(payload) || MODEL_CHECK_ERRORS.unreadable;
  return {
    sentence: "", verdict: "failed", answer: null, said_count: null, ng_count: null, models: [], tools: [],
    model_calls: null, input_tokens: null, output_tokens: null, total_ms: 0, model_ms: null, note,
  };
}

/** How the settings page says the question's outcome: a tone and one sentence. */
export function smokeSummary(smoke: XbotModelSmoke): { tone: "success" | "warning" | "error"; text: string } {
  const asked = smoke.sentence ? `Asked "${smoke.sentence}"` : "The test question";
  switch (smoke.verdict) {
    case "right":
      return { tone: "success", text: `${asked}: the answer matches XorMon (${smoke.ng_count} devices).` };
    case "differs":
      return { tone: "warning", text: `${asked}: the chat said a different count (${smoke.said_count}) than XorMon has (${smoke.ng_count} devices).` };
    case "unchecked":
      return { tone: "warning", text: `${asked}: the chat said ${smoke.said_count}; XorMon's own count could not be read to compare.` };
    case "unanswered":
      return { tone: "warning", text: `${asked}: the chat gave no count. ${smoke.note ?? ""}`.trim() };
    default:
      return { tone: "error", text: `${asked}: the question did not run. ${smoke.note ?? ""}`.trim() };
  }
}

/** Seconds with one decimal, as the result says times. */
export function secondsOf(ms: number | null): string {
  return ms === null ? "-" : `${(ms / 1000).toFixed(1)} s`;
}

// What the question showed: the answer, which model really answered, and how long.
export const ModelTestResult: FC<{ smoke: XbotModelSmoke }> = ({ smoke }) => {
  const summary = smokeSummary(smoke);
  const tokens = smoke.input_tokens === null ? "-" : `${smoke.input_tokens} in / ${smoke.output_tokens ?? "-"} out`;
  return <>
    <Alert type={summary.tone} showIcon message={summary.text} style={{ marginBottom: "0.5rem" }} />
    <Descriptions size="small" column={1} bordered items={[
      { key: "model", label: "Model that answered", children: smoke.models.join(", ") || "-" },
      { key: "answer", label: "Answer", children: smoke.answer ?? "-" },
      { key: "tools", label: "Read with", children: smoke.tools.join(" → ") || "-" },
      { key: "time", label: "Time", children: `${secondsOf(smoke.total_ms)} (model ${secondsOf(smoke.model_ms)}, ${smoke.model_calls ?? "-"} calls)` },
      { key: "tokens", label: "Tokens", children: tokens },
    ]} />
  </>;
};
