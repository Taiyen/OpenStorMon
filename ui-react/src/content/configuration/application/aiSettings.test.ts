import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { McpToolList } from "./McpToolList";
import { TextWithLinks } from "./TextWithLinks";
import {
  AREA_TITLES, checkChatModel, groupedByArea, loadMcpTools, loadModelHints, loadModelList, MCP_TOOLS_UNAVAILABLE, MCP_TOOLS_URL,
  McpToolLine, mcpToolsOf, MODEL_CHECK_ERRORS,
  MODEL_CHECK_URL, MODEL_LIST_ERRORS, MODEL_LIST_URL, modelCheckOutcome, modelFilter, modelHintsOf, modelListKey, modelListOutcome,
  modelListRequestOf, modelOptions, modelPlaceholder, MODELS_URL, NO_HINTS, toolsCountText,
} from "./aiSettings";
import { askTestQuestion, ModelTestResult, secondsOf, smokeOf, smokeSummary, TEST_QUESTION_URL } from "./modelTest";
import type { XbotModelSmoke } from "@dto/pyxbot-agent.dto";

const HERE = path.dirname(new URL(import.meta.url).pathname);

function reply(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as Response;
}

const VERSION = "agent.model-check/1";

function answer(status: number, body: unknown): Response {
  return new Response(body === undefined ? "" : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("what the check says", () => {
  it("passes a model the chat can use, with the service's sentence", () => {
    const outcome = modelCheckOutcome(200, {
      schema_version: VERSION,
      admitted: true,
      code: null,
      message: "The model 'claude-sonnet-4-5' (Anthropic (Claude) at api.anthropic.com) can run the chat.",
      checks: [],
    });
    expect(outcome).toEqual({
      kind: "passed",
      message: "The model 'claude-sonnet-4-5' (Anthropic (Claude) at api.anthropic.com) can run the chat.",
    });
  });

  it("fails a model the chat cannot use, with what the model could not do", () => {
    const message = "The model 'tiny' (Ollama at gpu01:11434) did not call a tool as it was asked to.";
    expect(modelCheckOutcome(200, { schema_version: VERSION, admitted: false, code: "unsupported", message, checks: [] }))
      .toEqual({ kind: "failed", message });
  });

  it("decides by admitted alone: a failing verdict whose words sound fine still fails", () => {
    expect(modelCheckOutcome(200, { schema_version: VERSION, admitted: false, code: "unsupported", message: "passed", checks: [] }).kind)
      .toBe("failed");
  });

  it("says why when the check could not run", () => {
    const refusal = { schema_version: VERSION, error: { code: "unsupported", message: "This Xbot service cannot check a model yet." } };
    expect(modelCheckOutcome(501, refusal)).toEqual({ kind: "failed", message: "This Xbot service cannot check a model yet." });
  });

  it("says a signed-out session and a missing right in its own words", () => {
    expect(modelCheckOutcome(401, undefined)).toEqual({ kind: "failed", message: MODEL_CHECK_ERRORS.signedOut });
    expect(modelCheckOutcome(403, { statusCode: 403 })).toEqual({ kind: "failed", message: MODEL_CHECK_ERRORS.notAllowed });
  });

  it("says NG's own error page as it is, and anything else as unreadable", () => {
    expect(modelCheckOutcome(500, { statusCode: 500, message: "Internal server error" }))
      .toEqual({ kind: "failed", message: "Internal server error" });
    expect(modelCheckOutcome(200, { hello: "world" })).toEqual({ kind: "failed", message: MODEL_CHECK_ERRORS.unreadable });
    expect(modelCheckOutcome(200, undefined)).toEqual({ kind: "failed", message: MODEL_CHECK_ERRORS.unreadable });
  });
});

describe("the request", () => {
  it("posts to the chat's model check with no body", async () => {
    const sent: { url: string; init: RequestInit | undefined }[] = [];
    const send = ((input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ url: String(input), init });
      return Promise.resolve(answer(200, { schema_version: VERSION, admitted: true, code: null, message: "ok", checks: [] }));
    }) as typeof fetch;
    const outcome = await checkChatModel(undefined, send);
    expect(outcome.kind).toBe("passed");
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(MODEL_CHECK_URL);
    expect(sent[0].init?.method).toBe("POST");
    expect(sent[0].init?.body).toBeUndefined();
  });

  it("never rejects: a lost connection is a failure with a sentence, a stopped request is aborted", async () => {
    const broken = (() => Promise.reject(new TypeError("fetch failed"))) as typeof fetch;
    expect(await checkChatModel(undefined, broken)).toEqual({ kind: "failed", message: MODEL_CHECK_ERRORS.unreachable });
    const stop = new AbortController();
    stop.abort();
    expect(await checkChatModel(stop.signal, broken)).toEqual({ kind: "aborted" });
  });
});

const REPLY = {
  schema_version: "agent.models/1",
  providers: [
    { provider: "openai", recommended: "gpt-4.1", models: ["gpt-4.1", "gpt-5"] },
    { provider: "ollama", recommended: "qwen3:32b", models: ["qwen3:32b", "qwen3:8b"] },
    { provider: "anthropic", recommended: "claude-sonnet-4-5", models: ["claude-sonnet-4-5"] },
    { provider: "deepseek", recommended: "deepseek-chat", models: ["deepseek-chat"] },
  ],
};

describe("the hint in the Model field", () => {
  const hints = modelHintsOf(REPLY);

  it("follows the chosen provider", () => {
    expect(modelPlaceholder(hints, "openai")).toBe("e.g. gpt-4.1");
    expect(modelPlaceholder(hints, "ollama")).toBe("e.g. qwen3:32b");
    expect(modelPlaceholder(hints, "anthropic")).toBe("e.g. claude-sonnet-4-5");
    expect(modelPlaceholder(hints, "deepseek")).toBe("e.g. deepseek-chat");
  });

  it("is not there for a provider the chat names no model for, nor before a provider is chosen (counter-examples)", () => {
    expect(modelPlaceholder(hints, "watsonx")).toBeUndefined();
    expect(modelPlaceholder(hints, "")).toBeUndefined();
    expect(modelPlaceholder(hints, undefined)).toBeUndefined();
    expect(modelPlaceholder(NO_HINTS, "openai")).toBeUndefined();
  });

  it("takes only a provider with a recommended model; anything else in the reply is ignored", () => {
    const read = modelHintsOf({
      providers: [
        { provider: "openai", recommended: "gpt-4.1" },
        { provider: "openai", recommended: "gpt-5" },
        { provider: "ollama", models: ["qwen3:32b"] },
        { provider: "", recommended: "x" },
        "deepseek",
        null,
      ],
    });
    expect([...read.entries()]).toEqual([["openai", "gpt-4.1"]]);
    // A model list without a recommendation is not a recommendation: its first model is not taken.
    expect(modelPlaceholder(read, "ollama")).toBeUndefined();
    expect(modelHintsOf(null).size).toBe(0);
    expect(modelHintsOf({ providers: "openai" }).size).toBe(0);
  });
});

describe("asking the chat for its recommendations", () => {
  it("reads them from the chat's own route", async () => {
    const send = vi.fn((_at: string, _init: RequestInit) => Promise.resolve(reply(200, REPLY)));
    const read = await loadModelHints(undefined, send);
    expect(send.mock.calls[0][0]).toBe("/api/pyxbot/v1/models");
    expect(MODELS_URL).toBe("/api/pyxbot/v1/models");
    expect(send.mock.calls[0][1].method).toBe("GET");
    expect(modelPlaceholder(read, "openai")).toBe("e.g. gpt-4.1");
  });

  it("gives no hints when the route gives nothing: an error, a missing route, no connection, no JSON", async () => {
    for (const status of [404, 500, 503]) {
      const send = vi.fn(() => Promise.resolve(reply(status, { error: { code: "unsupported", message: "no" } })));
      expect((await loadModelHints(undefined, send as unknown as typeof fetch)).size).toBe(0);
    }
    const lost = vi.fn(() => Promise.reject(new Error("offline")));
    expect((await loadModelHints(undefined, lost as unknown as typeof fetch)).size).toBe(0);
    const garbled = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new Error("not JSON")) } as Response));
    expect((await loadModelHints(undefined, garbled as unknown as typeof fetch)).size).toBe(0);
  });

  it("keeps no list of models of its own on the settings page", () => {
    for (const file of ["AIChatOptions.tsx", "aiSettings.ts"]) {
      const source = readFileSync(path.join(HERE, file), "utf8");
      expect(source).not.toContain("gpt-4.1");
      expect(source).not.toContain("qwen3");
    }
    expect(readFileSync(path.join(HERE, "AIChatOptions.tsx"), "utf8"))
      .toContain("placeholder={modelPlaceholder(modelHints, data.LLM_PROVIDER)}");
  });
});

const MODELS = [
  { id: "gpt-4.1", measured: true, recommended: true },
  { id: "gpt-4o-mini", measured: true, recommended: false },
  { id: "o3", measured: false, recommended: false },
];

describe("the Model menu", () => {
  it("asks the server with what the form holds, sending a key only when one is typed", async () => {
    const send = vi.fn((_at: string, _init: RequestInit) => Promise.resolve(reply(200, { models: MODELS })));
    const request = modelListRequestOf({
      LLM_PROVIDER: "openai", LLM_ENDPOINT: "https://api.openai.com/v1/chat/completions", LLM_API_KEY: null,
    });
    expect(request).toEqual({ provider: "openai", endpoint: "https://api.openai.com/v1/chat/completions" });

    const outcome = await loadModelList(request, undefined, send);
    expect(send.mock.calls[0][0]).toBe(MODEL_LIST_URL);
    expect(send.mock.calls[0][1].method).toBe("POST");
    expect(JSON.parse(String(send.mock.calls[0][1].body))).toEqual(request);
    expect(outcome).toEqual({ kind: "ok", models: MODELS });

    expect(modelListRequestOf({ LLM_PROVIDER: "openai", LLM_ENDPOINT: "x", LLM_API_KEY: " sk-typed " })?.apiKey).toBe("sk-typed");
  });

  it("asks nothing until the provider and its endpoint are filled in", () => {
    expect(modelListRequestOf({ LLM_PROVIDER: "openai", LLM_ENDPOINT: "" })).toBeNull();
    expect(modelListRequestOf({ LLM_ENDPOINT: "https://api.openai.com/v1/chat/completions" })).toBeNull();
    expect(modelListRequestOf(undefined)).toBeNull();
  });

  it("marks the recommended and the tested models in the menu and keeps the server's order", () => {
    expect(modelOptions(MODELS)).toEqual([
      { value: "gpt-4.1", label: "gpt-4.1 · recommended" },
      { value: "gpt-4o-mini", label: "gpt-4o-mini · tested" },
      { value: "o3", label: "o3" },
    ]);
  });

  it("shows the provider's message, or says the list could not be read", () => {
    expect(modelListOutcome(200, { models: [], error: { code: "unauthorized", message: "The provider refused the key." } }))
      .toEqual({ kind: "error", message: "The provider refused the key." });
    expect(modelListOutcome(200, { models: [] })).toEqual({ kind: "error", message: MODEL_LIST_ERRORS.unreadable });
    expect(modelListOutcome(500, "boom")).toEqual({ kind: "error", message: MODEL_LIST_ERRORS.unreadable });
    expect(modelListOutcome(403, {})).toEqual({ kind: "error", message: MODEL_LIST_ERRORS.notAllowed });
  });

  it("says the server could not be reached, and nothing once the menu closed the request", async () => {
    const lost = vi.fn(() => Promise.reject(new Error("offline")));
    expect(await loadModelList({ provider: "openai", endpoint: "x" }, undefined, lost as unknown as typeof fetch))
      .toEqual({ kind: "error", message: MODEL_LIST_ERRORS.unreachable });
    const stopped = new AbortController();
    stopped.abort();
    expect(await loadModelList({ provider: "openai", endpoint: "x" }, stopped.signal, lost as unknown as typeof fetch))
      .toEqual({ kind: "aborted" });
  });

  it("filters by what is typed, but a filled-in model name still shows the whole list", () => {
    const options = modelOptions(MODELS);
    expect(modelFilter("gpt-4o-mini", "o3", options)).toBe(true);
    expect(modelFilter("4o", "o3", options)).toBe(false);
    expect(modelFilter("4o", "gpt-4o-mini", options)).toBe(true);
    expect(modelFilter("", "o3", options)).toBe(true);
  });

  it("asks again when the provider, endpoint or key changes", () => {
    const one = modelListKey({ provider: "openai", endpoint: "a" });
    expect(modelListKey({ provider: "openai", endpoint: "a" })).toBe(one);
    expect(modelListKey({ provider: "openai", endpoint: "a", apiKey: "k" })).not.toBe(one);
    expect(modelListKey({ provider: "deepseek", endpoint: "a" })).not.toBe(one);
  });
});

describe('the MCP card', () => {
  it('shows no client JSON, no older address, and keeps no tool list of its own', () => {
    const card = readFileSync(path.join(HERE, 'AIChatOptions.tsx'), 'utf8');
    expect(card).not.toContain('MCP_ALIAS_PATH');
    expect(card).not.toContain('still reaches this same server');
    expect(card).not.toContain('pyxbot/mcp');
    expect(card).toContain('loadMcpTools');
    expect(card).not.toContain('Client JSON');
    expect(card).not.toContain('Cursor');
    const settings = readFileSync(path.join(HERE, 'aiSettings.ts'), 'utf8');
    expect(settings).not.toContain('propose_ticket');
    expect(settings).not.toContain('MCP_ALIAS_PATH');
    expect(settings).not.toContain('buildMcpClientJson');
  });
});

describe('the tools of the MCP card', () => {
  const LISTED = {
    tools: [
      {
        name: 'begin_context', area: 'help', summary: 'Starts the context of one conversation.',
        description: 'Start the tool context of one conversation. Answers its context_id.',
      },
      {
        name: 'search_objects', area: 'objects', summary: 'Finds a monitored object by its name.',
        description: 'Find objects by name: give the name as the person wrote it, whole. Answers refs (o_).',
      },
    ],
  };

  it('reads them from the server\'s own route and shows them as listed', async () => {
    const send = vi.fn((_at: string, _init: RequestInit) => Promise.resolve(reply(200, LISTED)));
    const state = await loadMcpTools(undefined, send);
    expect(send.mock.calls[0][0]).toBe('/api/pyxbot/mcp/tools');
    expect(MCP_TOOLS_URL).toBe('/api/pyxbot/mcp/tools');
    expect(send.mock.calls[0][1].method).toBe('GET');
    expect(state).toEqual({ kind: 'listed', tools: LISTED.tools });
  });

  it('says the tools are unavailable, in the server\'s words, when the server cannot list them', async () => {
    const message = 'Tools unavailable: the XBot service is not answering.';
    const send = vi.fn(() => Promise.resolve(reply(503, { error: { code: 'tools_unavailable', message } })));
    await expect(loadMcpTools(undefined, send as unknown as typeof fetch)).resolves.toEqual({ kind: 'unavailable', message });
  });

  it('says the tools are unavailable when there is no answer, no JSON or no list - never shows a list of its own', async () => {
    const failures = [
      () => Promise.reject(new TypeError('Failed to fetch')),
      () => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('no json')) } as Response),
      () => Promise.resolve(reply(200, { tools: [] })),
      () => Promise.resolve(reply(404, 'not found')),
    ];
    for (const failure of failures) {
      const state = await loadMcpTools(undefined, vi.fn(failure));
      expect(state).toEqual({ kind: 'unavailable', message: MCP_TOOLS_UNAVAILABLE });
    }
  });

  it('takes only lines with a name; anything else in the reply is ignored', () => {
    expect(mcpToolsOf({ tools: [{ name: 'about' }, { summary: 'no name' }, 'x', null] }))
      .toEqual([{ name: 'about', area: '', summary: '', description: '' }]);
    expect(mcpToolsOf(null)).toBeNull();
    expect(mcpToolsOf({ tools: 'about' })).toBeNull();
  });
});

describe('the tools as the card shows them', () => {
  function tool(name: string, area: string, summary = `${name} in a sentence.`): McpToolLine {
    return { name, area, summary, description: `${name}: the whole description for the model, refs (o_) and all.` };
  }

  const TOOLS: McpToolLine[] = [
    tool('begin_context', 'help'),
    tool('search_objects', 'objects'),
    tool('read_metrics', 'metrics'),
    tool('list_objects', 'objects'),
    tool('alerts_active', 'alerts'),
    tool('read_series', 'metrics'),
    tool('relations', 'relations'),
    tool('read_result', 'results'),
  ];

  it('are grouped by area, the groups in the order their first tool comes, each tool in its own order', () => {
    const groups = groupedByArea(TOOLS);
    expect(groups.map((group) => group.area)).toEqual(['help', 'objects', 'metrics', 'alerts', 'relations', 'results']);
    expect(groups[1].tools.map((one) => one.name)).toEqual(['search_objects', 'list_objects']);
    expect(groups[2].tools.map((one) => one.name)).toEqual(['read_metrics', 'read_series']);
  });

  it('have a heading for a person from the one table of words the card keeps', () => {
    expect(groupedByArea(TOOLS).map((group) => group.title)).toEqual([
      'Help', 'Objects and search', 'Metrics', 'Alerts and health', 'Relations and topology', 'Results and selections',
    ]);
    expect(Object.keys(AREA_TITLES).sort()).toEqual(['alerts', 'help', 'metrics', 'objects', 'relations', 'results']);
  });

  it('keep a tool of an area the card does not know under the area as the service named it, and one without an area apart', () => {
    const groups = groupedByArea([tool('forecast', 'capacity'), tool('old_tool', '')]);
    expect(groups.map((group) => group.title)).toEqual(['capacity', 'Other']);
  });

  it('are folded at first: only how many there are, in a panel that opens', () => {
    const html = renderToStaticMarkup(createElement(McpToolList, { tools: TOOLS }));
    expect(toolsCountText(32)).toBe('32 tools available');
    expect(toolsCountText(1)).toBe('1 tool available');
    expect(html).toContain('8 tools available');
    expect(html).toContain('ant-collapse');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('search_objects');
    expect(html).not.toContain('Objects and search');
  });

  it('when shown, name each tool as a tag with its sentence beside it, under its area, all areas in one grid', () => {
    const html = renderToStaticMarkup(createElement(McpToolList, { tools: TOOLS, open: true }));
    expect(html).toContain('aria-expanded="true"');
    expect(html.match(/display:grid/g)).toHaveLength(1);
    const at = (text: string) => html.indexOf(text);
    expect(at('Objects and search')).toBeLessThan(at('search_objects'));
    expect(at('search_objects')).toBeLessThan(at('search_objects in a sentence.'));
    expect(at('Metrics')).toBeGreaterThan(at('list_objects'));
    expect(html).toContain('ant-tag');
    // full description (with refs) is in the tooltip, not directly in the html
    expect(html).not.toContain('refs (o_)');
  });

  it('shows just the name of a tool whose service gave no sentence for it', () => {
    const html = renderToStaticMarkup(createElement(McpToolList, { tools: [tool('old_tool', '', '')], open: true }));
    expect(html).toContain('old_tool');
    expect(html).toContain('Other');
  });

  it('is drawn by the card from the list the server gave', () => {
    const card = readFileSync(path.join(HERE, 'AIChatOptions.tsx'), 'utf8');
    expect(card).toContain('<McpToolList tools={mcpTools.tools} />');
  });
});

describe('the agent message of the MCP card', () => {
  it('shows a web address in it as a link that opens in a new tab', () => {
    const html = renderToStaticMarkup(createElement(TextWithLinks, { text: 'The XBot agent is not installed on this '
      + 'server: its Python environment is missing (see https://xormon.com/AI.php#agent).' }));
    expect(html).toContain('href="https://xormon.com/AI.php#agent"');
    expect(html).toContain('target="_blank"');
    // the closing bracket and full stop stay text after the link
    expect(html).toContain('</a>).');
  });
});

const SMOKE: XbotModelSmoke = {
  sentence: "How many devices does XorMon monitor?", verdict: "right", answer: "135 devices (OS Agent Server: 36, ...).",
  said_count: 135, ng_count: 135, models: ["xbot-trained-v1:latest"], tools: ["devices"], model_calls: 2,
  input_tokens: 10783, output_tokens: 86, total_ms: 13472, model_ms: 5000, note: null,
};

describe("the question the Test button asked", () => {
  it("is asked as a request of its own, and anything that is not its outcome says why it failed", async () => {
    const send = vi.fn((_at: string, _init: RequestInit) => Promise.resolve(answer(200, SMOKE)));
    expect(await askTestQuestion(undefined, send)).toEqual(SMOKE);
    expect(send.mock.calls.map(([at]) => at)).toEqual([TEST_QUESTION_URL]);
    expect(smokeOf({ ...SMOKE, verdict: "maybe" })).toBeNull();
    expect(smokeOf({ ...SMOKE, models: "xbot" })).toBeNull();
    const refused = await askTestQuestion(undefined, vi.fn(() => Promise.resolve(answer(403, { message: "Only an administrator." }))));
    expect(refused).toMatchObject({ verdict: "failed", note: expect.stringContaining("administrator") });
  });

  it("says a right count as a pass and any other outcome as a warning or an error, never as a pass", () => {
    expect(smokeSummary(SMOKE).tone).toBe("success");
    const differs = smokeSummary({ ...SMOKE, verdict: "differs", said_count: 63 });
    expect(differs).toEqual({ tone: "warning", text: expect.stringContaining("a different count (63) than XorMon has (135 devices)") });
    expect(smokeSummary({ ...SMOKE, verdict: "unanswered", said_count: null, note: "The chat gave no verified count of the devices." }).tone)
      .toBe("warning");
    expect(smokeSummary({ ...SMOKE, verdict: "failed", note: "The Xbot service could not be reached." }))
      .toEqual({ tone: "error", text: expect.stringContaining("could not be reached") });
  });

  it("shows the model that answered, the answer, the tools and the times", () => {
    const html = renderToStaticMarkup(createElement(ModelTestResult, { smoke: SMOKE }));
    for (const shown of ["xbot-trained-v1:latest", "135 devices", "devices", "13.5 s", "model 5.0 s", "10783 in / 86 out"]) {
      expect(html).toContain(shown);
    }
    expect(secondsOf(null)).toBe("-");
  });
});

