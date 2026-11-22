import { Form } from "antd";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { llmProviderOptions } from "./llmProviders";
import {
  checkWorkspaceId,
  usesWorkspaceId,
  WORKSPACE_ID_ERROR,
  WORKSPACE_ID_HELP,
  WORKSPACE_ID_LABEL,
  WorkspaceIdField,
} from "./WorkspaceIdField";

function page(provider: string | undefined, disabled = false): string {
  return renderToStaticMarkup(createElement(Form, null, createElement(WorkspaceIdField, { provider, disabled })));
}

function check(value: string | null | undefined): Promise<void> {
  return checkWorkspaceId({}, value);
}

describe("the Workspace ID field", () => {
  it("is shown for Anthropic, with its label, help line and the settings key", () => {
    const html = page("anthropic");
    expect(html).toContain(WORKSPACE_ID_LABEL);
    expect(html).toContain("Workspace ID (optional)");
    expect(html).toContain(WORKSPACE_ID_HELP);
    expect(html).toContain('id="LLM_WORKSPACE_ID"');
  });

  it("is not there for any other provider, nor before a provider is chosen (counter-examples)", () => {
    const others = llmProviderOptions().map((option) => option.value).filter((value) => value !== "anthropic");
    expect(others).toEqual(["ollama", "openai", "deepseek", "watsonx"]);
    for (const provider of [...others, "", undefined, "Anthropic (Claude)"]) {
      expect(usesWorkspaceId(provider)).toBe(false);
      expect(page(provider)).not.toContain("Workspace ID");
    }
    expect(usesWorkspaceId("anthropic")).toBe(true);
  });

  it("is disabled with the rest of the AI chat settings", () => {
    expect(page("anthropic", true)).toMatch(/<input[^>]*disabled/);
    expect(page("anthropic", false)).not.toMatch(/<input[^>]*disabled/);
  });
});

describe("the Workspace ID check", () => {
  it("takes an empty field and a Workspace ID", async () => {
    for (const value of [undefined, null, "", "wrkspc_011CZkZaBF1tNoB5wlCeusgy", "wrkspc_a-b_c"]) {
      await expect(check(value)).resolves.toBeUndefined();
    }
  });

  it("refuses anything else with a message saying what is expected (counter-examples)", async () => {
    const wrong = ["org_011CZk", "wrkspc_", "WRKSPC_011C", "wrkspc_011C Zk", " wrkspc_011C", "wrkspc_0\nx", `wrkspc_${"a".repeat(65)}`];
    for (const value of wrong) {
      await expect(check(value)).rejects.toThrow(WORKSPACE_ID_ERROR);
    }
  });
});
