import type { XbotSuggestion, XbotSuggestSourceState } from "@dto/pyxbot-agent.dto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DraftBinding } from "../suggestions/draft";
import type { Offer } from "../suggestions/flow";
import { OBJECT_SEARCH_TEXTS, ObjectSearch } from "../suggestions/ObjectSearch";
import { matchParts, optionId, searchAllId, SelectedRow, selectedText, SuggestButton, SuggestionList } from "../suggestions/SuggestionList";

const LIST = "xm-chat-suggest-list-test";

function offered(name: string, itemId: string, source: XbotSuggestion["source"], parent: string): XbotSuggestion {
  return {
    type: "object",
    label: name,
    insert_text: name,
    target: { item_id: itemId, platform: "kubernetes", kind: "namespace", class: "container" },
    labels: { platform_label: "Kubernetes", kind_label: "Namespace", class_label: "Container" },
    parent: { item_id: `${itemId}_parent`, name: parent, kind: "cluster" },
    distinguish: ["Namespace", "Kubernetes", parent],
    ui_path: null,
    source,
    match: { field: "name", op: "prefix", text: "ap" },
    ref: null,
  };
}

const OK: XbotSuggestSourceState = { state: "ok", reason: null, searched: null, read: null, total: null, turn_seq: null, name_filter: null };

const OFFER: Offer = {
  requestId: 4,
  fragment: "ap",
  range: { start: 9, end: 11 },
  items: [offered("app-prod", "ns_c1", "last_answer", "SIM - kubernetes"), offered("app-prod", "ns_c2", "ng", "SIM - kubernetes DR")],
  sources: { last_answer: OK, thread: OK, ng: OK },
  partial: true,
  manual: false,
  scope: "last_answer",
};

function draw(node: Parameters<typeof renderToStaticMarkup>[0]): string {
  return renderToStaticMarkup(node);
}

describe("the offer above the editor", () => {
  it("is a listbox of options under headings, the second one active, and the search of all NG last", () => {
    const html = draw(createElement(SuggestionList, { listId: LIST, offer: OFFER, active: 1, searchAll: true, onPick: () => undefined, onSearchAll: () => undefined }));
    expect(html).toContain(`id="${LIST}" role="listbox"`);
    expect(html).toContain("From the last answer");
    expect(html).toContain("Found in XorMon");
    expect(html).toContain(`id="${optionId(LIST, 0)}" role="option" aria-selected="false"`);
    expect(html).toContain(`id="${optionId(LIST, 1)}" role="option" aria-selected="true"`);
    expect(html).toContain("Namespace · Kubernetes · SIM - kubernetes DR");
    expect(html).toContain(`id="${searchAllId(LIST)}" role="option" aria-selected="false"`);
    expect(html).toContain("Search all of XorMon");
    expect(html).toContain("…and more, type more");
    expect(html.indexOf("From the last answer")).toBeLessThan(html.indexOf("Found in XorMon"));
  });

  it("has no active option when it opens, and no search row once all of NG was searched", () => {
    const html = draw(createElement(SuggestionList, { listId: LIST, offer: { ...OFFER, scope: "all" }, active: -1, searchAll: false, onPick: () => undefined, onSearchAll: () => undefined }));
    expect(html).not.toContain('aria-selected="true"');
    expect(html).not.toContain("Search all of XorMon");
  });
});

describe("the Objects search", () => {
  it("opens with its own field, the word at the cursor already in it", () => {
    const html = draw(createElement(ObjectSearch, {
      listId: "l", prefill: "SCT", start: 4, selected: null, getThreadId: () => "t",
      onThreadAsked: () => undefined, onPick: () => undefined, onClose: () => undefined,
    }));
    expect(html).toContain(`placeholder="${OBJECT_SEARCH_TEXTS.placeholder}"`);
    expect(html).toContain('value="SCT"');
    expect(html).toContain("xm-chat-object-search");
    expect(html).toContain('role="listbox"');
  });

  it("marks where the asked words stand in a name, case aside", () => {
    expect(matchParts("esxi-07.lab", "07")).toEqual({ before: "esxi-", hit: "07", after: ".lab" });
    expect(matchParts("SCT1ESXP001", "esxp")).toEqual({ before: "SCT1", hit: "ESXP", after: "001" });
    expect(matchParts("vol_hr_backup_019", " backup ")).toEqual({ before: "vol_hr_", hit: "backup", after: "_019" });
    expect(matchParts("app01", "db")).toBeNull();
    expect(matchParts("app01", "")).toBeNull();
  });
});

describe("the picked names under the editor", () => {
  const pick = (extra: Partial<DraftBinding> = {}): DraftBinding => ({
    range: { start: 9, end: 17 },
    text: "app-prod",
    target: { item_id: "ns_c1", platform: "kubernetes", kind: "namespace" },
    shown: { label: "app-prod", distinguish: ["Namespace", "Kubernetes", "SIM - kubernetes"], ui_path: "/container/kubernetes/namespace?item_id=ns_c1" },
    ...extra,
  });

  it("say which object each name means, each with × to drop it", () => {
    expect(selectedText(pick())).toBe("app-prod (Namespace · Kubernetes · SIM - kubernetes)");
    const html = draw(createElement(SelectedRow, { bindings: [pick()], onRemove: () => undefined, onPickAgain: () => undefined }));
    expect(html).toContain("Selected:");
    expect(html).toContain("app-prod (Namespace · Kubernetes · SIM - kubernetes)");
    expect(html).toContain('aria-label="Remove the selection of app-prod"');
    // the page path is kept with the pick, not drawn as a link
    expect(html).not.toContain("<a");
    expect(html).not.toContain("pick again");
  });

  it("strike a refused pick through and offer to pick it again", () => {
    const html = draw(createElement(SelectedRow, { bindings: [pick({ struck: true })], onRemove: () => undefined, onPickAgain: () => undefined }));
    expect(html).toContain("<s>app-prod (Namespace · Kubernetes · SIM - kubernetes)</s>");
    expect(html).toContain("pick again");
  });

  it("are not drawn at all without a pick", () => {
    expect(draw(createElement(SelectedRow, { bindings: [], onRemove: () => undefined, onPickAgain: () => undefined }))).toBe("");
  });
});

describe("the button that asks for objects", () => {
  it("is named for what it does, and is off when the service cannot offer objects", () => {
    const on = draw(createElement(SuggestButton, { disabled: false, reason: "Find an object by name and add it to your question (Ctrl+Space)", onPress: () => undefined }));
    expect(on).toContain('aria-label="Add an object to the question"');
    expect(on).toContain(">Add object<");
    expect(on).not.toContain("disabled");
    const off = draw(createElement(SuggestButton, { disabled: true, reason: "Xbot service needs updating", onPress: () => undefined }));
    expect(off).toContain("disabled");
  });
});

describe("the editor the offer reads the cursor from", () => {
  it("is a plain text box in the installed Ant Design X, so its selection can be read", () => {
    // Guards Sender's inputElement/selectionStart API; if it ever moves to slots, this fails loudly
    // instead of the offer going silently quiet.
    const require = createRequire(import.meta.url);
    const senderDir = path.dirname(require.resolve("@ant-design/x/lib/sender/Sender.js"));
    const sender = readFileSync(path.join(senderDir, "Sender.js"), "utf8");
    const textArea = readFileSync(path.join(senderDir, "components", "TextArea.js"), "utf8");
    expect(sender).toContain("inputElement: inputRef.current?.nativeElement");
    expect(sender).toContain("isSlotMode ?");
    expect(textArea).toContain("nativeElement: inputRef.current?.resizableTextArea?.textArea");
  });
});
