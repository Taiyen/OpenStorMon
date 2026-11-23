import type { XbotSuggestion } from "@dto/pyxbot-agent.dto";
import { describe, expect, it } from "vitest";
import {
  acceptSuggestion, applyEdit, insertSuggestionAt, caretAfterJump, caretOf, Draft, DraftBinding, EMPTY_DRAFT, finalizeDraft, fragmentAt,
  isWellFormedUtf16, pushHistory, redo, removeBinding, restoredDraft, startHistory, undo,
} from "../suggestions/draft";

// Placeholder objects: two namespaces of the same name in two clusters, and a second name.
const PROD_C1 = "k8s_ns_app-prod_c1";
const PROD_C2 = "k8s_ns_app-prod_c2";
const STAGING = "k8s_ns_app-staging_c1";

function picked(text: string, start: number, itemId: string, extra: Partial<DraftBinding> = {}): DraftBinding {
  return {
    range: { start, end: start + text.length },
    text,
    target: { item_id: itemId, platform: "kubernetes", kind: "namespace" },
    shown: { label: text, distinguish: ["Namespace", "Kubernetes", "SIM - kubernetes"], ui_path: null },
    ...extra,
  };
}

function offer(name: string, itemId: string, parent = "SIM - kubernetes"): XbotSuggestion {
  return {
    type: "object",
    label: name,
    insert_text: name,
    target: { item_id: itemId, platform: "kubernetes", kind: "namespace", class: "container" },
    labels: { platform_label: "Kubernetes", kind_label: "Namespace", class_label: "Container" },
    parent: { item_id: `${itemId}_parent`, name: parent, kind: "cluster" },
    distinguish: ["Namespace", "Kubernetes", parent],
    ui_path: `/container/kubernetes/namespace?item_id=${itemId}`,
    source: "last_answer",
    match: { field: "name", op: "prefix", text: "ap" },
    ref: null,
  };
}

/** The text each binding stands on, so a test sees at once whether a range still fits its words. */
function standing(draft: Draft): string[] {
  return draft.bindings.map((binding) => draft.text.slice(binding.range.start, binding.range.end));
}

describe("the word at the cursor", () => {
  // UTF-16: "show " 0-4, 🚀 5-6, " " 7, 𝔸 8-9, "pp" 10-11, " " 12, "cpu" 13-15, " " 16, "app-prod" 17-24.
  const TEXT = "show 🚀 𝔸pp cpu app-prod";

  it("is the run of non-blank characters around the cursor, in UTF-16 units", () => {
    expect(TEXT.length).toBe(25);
    expect(fragmentAt(TEXT, 25, 25)).toEqual({ start: 17, end: 25, fragment: "app-prod" });
    expect(fragmentAt(TEXT, 20, 20)).toEqual({ start: 17, end: 25, fragment: "app-prod" });
    expect(fragmentAt(TEXT, 13, 13)).toEqual({ start: 13, end: 16, fragment: "cpu" });
    expect(fragmentAt(TEXT, 12, 12)).toEqual({ start: 8, end: 12, fragment: "𝔸pp" });
  });

  it("never splits a surrogate pair, even with the cursor standing inside one", () => {
    expect(fragmentAt(TEXT, 9, 9)).toEqual({ start: 8, end: 12, fragment: "𝔸pp" });
    expect(fragmentAt(TEXT, 7, 7)).toEqual({ start: 5, end: 7, fragment: "🚀" });
    expect(fragmentAt(TEXT, 6, 6)).toEqual({ start: 5, end: 7, fragment: "🚀" });
  });

  it("is the selection when there is one, and nothing between two blanks or over a blank selection", () => {
    expect(fragmentAt(TEXT, 17, 20)).toEqual({ start: 17, end: 20, fragment: "app" });
    expect(fragmentAt("a  b", 2, 2)).toBeNull();
    expect(fragmentAt("a  b", 1, 3)).toBeNull();
    expect(fragmentAt("", 0, 0)).toBeNull();
    // a line break is a blank like any other
    expect(fragmentAt("cpu of\nesxi-0", 13, 13)).toEqual({ start: 7, end: 13, fragment: "esxi-0" });
  });

  it("is nothing past the service's 200 characters (counter-example: one long run)", () => {
    const long = "x".repeat(201);
    expect(fragmentAt(long, 201, 201)).toBeNull();
    expect(fragmentAt(long.slice(1), 200, 200)?.fragment).toHaveLength(200);
  });
});

describe("a picked object while the text around it changes", () => {
  it("moves with an edit before it (T5)", () => {
    const draft: Draft = { text: "show cpu app-prod", bindings: [picked("app-prod", 9, PROD_C1)] };
    const next = applyEdit(draft, "show the cpu app-prod");
    expect(next.bindings.map((binding) => binding.range)).toEqual([{ start: 13, end: 21 }]);
    expect(standing(next)).toEqual(["app-prod"]);
  });

  it("stays where it is after an edit behind it", () => {
    const draft: Draft = { text: "show cpu app-prod", bindings: [picked("app-prod", 9, PROD_C1)] };
    const next = applyEdit(draft, "show cpu app-prod today");
    expect(next.bindings.map((binding) => binding.range)).toEqual([{ start: 9, end: 17 }]);
  });

  it("goes when the edit touches its inside, and the text stays as typed (T6)", () => {
    const draft: Draft = { text: "show cpu app-prod", bindings: [picked("app-prod", 9, PROD_C1)] };
    const next = applyEdit(draft, "show cpu appprod");
    expect(next.text).toBe("show cpu appprod");
    expect(next.bindings).toEqual([]);
    expect(finalizeDraft(next)).toEqual({ message: "show cpu appprod", bindings: [] });
  });

  it("goes when a letter, digit, - or _ sticks to it; a full stop or comma at the end of a sentence keeps it (T7)", () => {
    const draft: Draft = { text: "show cpu app-prod", bindings: [picked("app-prod", 9, PROD_C1)] };
    expect(applyEdit(draft, "show cpu app-prods").bindings).toEqual([]);
    expect(applyEdit(draft, "show cpu app-prod2").bindings).toEqual([]);
    expect(applyEdit(draft, "show cpu app-prod-x").bindings).toEqual([]);
    expect(applyEdit(draft, "show cpu app-prod_x").bindings).toEqual([]);
    expect(applyEdit(draft, "show cpu xapp-prod").bindings).toEqual([]);
    expect(applyEdit(draft, "show cpu čapp-prod").bindings).toEqual([]);

    const stop = applyEdit(draft, "show cpu app-prod.");
    expect(standing(stop)).toEqual(["app-prod"]);
    expect(applyEdit(stop, "show cpu app-prod.x").bindings).toEqual([]);
    expect(standing(applyEdit(draft, "show cpu app-prod,"))).toEqual(["app-prod"]);
    expect(standing(applyEdit(draft, "show cpu app-prod!"))).toEqual(["app-prod"]);
    const opened = applyEdit(draft, "show cpu (app-prod");
    expect(standing(opened)).toEqual(["app-prod"]);
    expect(standing(applyEdit(opened, "show cpu (app-prod)"))).toEqual(["app-prod"]);
    // a full stop before it belongs to a name only when a letter or digit stands in front of it
    expect(applyEdit(draft, "show cpu x.app-prod").bindings).toEqual([]);
    expect(standing(applyEdit(draft, "show cpu .app-prod"))).toEqual(["app-prod"]);
  });

  it("keeps the first of two equal names when the second is edited (T8)", () => {
    const draft: Draft = {
      text: "app-prod app-prod",
      bindings: [picked("app-prod", 0, PROD_C1), picked("app-prod", 9, PROD_C2)],
    };
    const next = applyEdit(draft, "app-prod appprod");
    expect(next.bindings).toHaveLength(1);
    expect(next.bindings[0].range).toEqual({ start: 0, end: 8 });
    expect(next.bindings[0].target.item_id).toBe(PROD_C1);
  });

  it("moves by the whole of a pasted block of lines, and undo and redo bring back text and picks together (T9)", () => {
    const draft: Draft = { text: "show cpu app-prod", bindings: [picked("app-prod", 9, PROD_C1)] };
    const pasted = "line one\nline two\n";
    const next = applyEdit(draft, pasted + draft.text, pasted.length);
    expect(pasted.length).toBe(18);
    expect(next.bindings[0].range).toEqual({ start: 27, end: 35 });
    expect(standing(next)).toEqual(["app-prod"]);

    let history = startHistory(draft);
    history = pushHistory(history, next, { now: 1000, small: false });
    history = undo(history);
    expect(history.present).toEqual(draft);
    history = redo(history);
    expect(history.present).toEqual(next);
  });

  it("follows the cursor when the same words are pasted in front of a picked name", () => {
    const draft: Draft = { text: "app-prod", bindings: [picked("app-prod", 0, PROD_C1)] };
    // the new words end where the cursor stands, so the picked name is the one behind them
    const next = applyEdit(draft, "app-prod app-prod", 9);
    expect(next.bindings.map((binding) => binding.range)).toEqual([{ start: 9, end: 17 }]);
    expect(next.bindings[0].target.item_id).toBe(PROD_C1);
  });

  it("is the same draft when nothing changed", () => {
    const draft: Draft = { text: "show cpu app-prod", bindings: [picked("app-prod", 9, PROD_C1)] };
    expect(applyEdit(draft, "show cpu app-prod")).toBe(draft);
  });
});

describe("picking an offered object", () => {
  it("replaces exactly the words it was asked for and binds the object to them", () => {
    const draft: Draft = { text: "show cpu ap today", bindings: [] };
    const next = acceptSuggestion(draft, { start: 9, end: 11 }, "ap", offer("app-prod", PROD_C2, "SIM - kubernetes DR"));
    expect(next).not.toBeNull();
    expect(next?.text).toBe("show cpu app-prod today");
    expect(next?.bindings).toEqual([{
      range: { start: 9, end: 17 },
      text: "app-prod",
      target: { item_id: PROD_C2, platform: "kubernetes", kind: "namespace" },
      shown: {
        label: "app-prod",
        distinguish: ["Namespace", "Kubernetes", "SIM - kubernetes DR"],
        ui_path: `/container/kubernetes/namespace?item_id=${PROD_C2}`,
      },
    }]);
  });

  it("moves a pick behind it and leaves one in front alone", () => {
    const draft: Draft = { text: "app-prod or ap and app-staging", bindings: [picked("app-prod", 0, PROD_C1), picked("app-staging", 19, STAGING)] };
    const next = acceptSuggestion(draft, { start: 12, end: 14 }, "ap", offer("app-prod", PROD_C2));
    expect(next.text).toBe("app-prod or app-prod and app-staging");
    expect(standing(next)).toEqual(["app-prod", "app-prod", "app-staging"]);
    expect(next.bindings.map((binding) => binding.target.item_id)).toEqual([PROD_C1, PROD_C2, STAGING]);
  });

  it("does nothing when the words are no longer there (counter-example)", () => {
    const draft: Draft = { text: "show cpu ax", bindings: [] };
    expect(acceptSuggestion(draft, { start: 9, end: 11 }, "ap", offer("app-prod", PROD_C1))).toBeNull();
    expect(acceptSuggestion(draft, { start: 9, end: 40 }, "ax", offer("app-prod", PROD_C1))).toBeNull();
  });

  it("does nothing when the name would stick to the words beside it (counter-example: a selection inside a word)", () => {
    const draft: Draft = { text: "show cpu apx", bindings: [] };
    expect(acceptSuggestion(draft, { start: 9, end: 11 }, "ap", offer("app-prod", PROD_C1))).toBeNull();
  });

  it("takes the place of a pick that was refused, when picked again over it", () => {
    const draft: Draft = { text: "show cpu app-prod", bindings: [picked("app-prod", 9, PROD_C1, { struck: true })] };
    const next = acceptSuggestion(draft, { start: 9, end: 17 }, "app-prod", offer("app-prod", PROD_C2));
    expect(next.bindings).toHaveLength(1);
    expect(next.bindings[0].target.item_id).toBe(PROD_C2);
    expect(next.bindings[0].struck).toBeUndefined();
  });

  it("can be undone by the person: the pick goes and the words stay", () => {
    const draft: Draft = { text: "show cpu app-prod", bindings: [picked("app-prod", 9, PROD_C1)] };
    const next = removeBinding(draft, 0);
    expect(next).toEqual({ text: "show cpu app-prod", bindings: [] });
    expect(removeBinding(draft, 5)).toBe(draft);
  });
});

describe("the message as it is sent", () => {
  it("is trimmed once, here, and the picks move with it", () => {
    expect(finalizeDraft({ text: "  top 10 vms by cpu  ", bindings: [] })).toEqual({ message: "top 10 vms by cpu", bindings: [] });
    const draft: Draft = { text: "  show cpu app-prod ", bindings: [picked("app-prod", 11, PROD_C1)] };
    expect(finalizeDraft(draft)).toEqual({
      message: "show cpu app-prod",
      bindings: [{
        type: "object",
        range: { start: 9, end: 17 },
        text: "app-prod",
        target: { item_id: PROD_C1, platform: "kubernetes", kind: "namespace" },
      }],
    });
  });

  it("measures in UTF-16 units, as the server checks it (the T4 message)", () => {
    const text = "show 🚀 𝔸pp cpu app-prod";
    const sent = finalizeDraft({ text, bindings: [picked("app-prod", 17, PROD_C1)] });
    expect(sent).toMatchObject({ message: text, bindings: [{ range: { start: 17, end: 25 }, text: "app-prod" }] });
  });

  it("is not sent too long, with a lone half of a character, or with a pick that no longer fits", () => {
    expect(finalizeDraft({ text: "x".repeat(2001), bindings: [] })).toEqual({ problem: expect.stringContaining("2000") });
    expect(finalizeDraft({ text: "x".repeat(2000), bindings: [] })).toMatchObject({ message: "x".repeat(2000) });
    expect(finalizeDraft({ text: "show \ud83d cpu", bindings: [] })).toEqual({
      problem: "The message holds a character the chat cannot send. Remove it and try again.",
    });
    const moved: Draft = { text: "show cpu app-prod", bindings: [picked("app-prod", 8, PROD_C1)] };
    expect(finalizeDraft(moved)).toEqual({ problem: expect.stringContaining("app-prod") });
    const blankEdge: Draft = { text: "app-prod  ", bindings: [{ ...picked("app-prod", 0, PROD_C1), range: { start: 0, end: 10 }, text: "app-prod  " }] };
    expect(finalizeDraft(blankEdge)).toEqual({ problem: expect.stringContaining("app-prod") });
    const many: Draft = { text: "a ".repeat(17).trim(), bindings: Array.from({ length: 17 }, (_, i) => picked("a", i * 2, `id_${i}`)) };
    expect(finalizeDraft(many)).toEqual({ problem: expect.stringContaining("16") });
  });

  it("leaves a refused pick out and sends the words", () => {
    const draft: Draft = {
      text: "not app-prod but app-staging",
      bindings: [picked("app-prod", 4, PROD_C1, { struck: true }), picked("app-staging", 17, STAGING)],
    };
    expect(finalizeDraft(draft)).toMatchObject({ message: "not app-prod but app-staging", bindings: [{ text: "app-staging" }] });
  });

  it("knows a well formed text from one with a lone surrogate", () => {
    expect(isWellFormedUtf16("")).toBe(true);
    expect(isWellFormedUtf16("show 🚀 𝔸pp")).toBe(true);
    expect(isWellFormedUtf16("\ud83d")).toBe(false);
    expect(isWellFormedUtf16("\ude80")).toBe(false);
    expect(isWellFormedUtf16("a\ud83db")).toBe(false);
    expect(isWellFormedUtf16("\ude80\ud83d")).toBe(false);
  });
});

describe("a refused message back in the editor", () => {
  const sent = {
    message: "not app-prod but app-staging",
    bindings: [picked("app-prod", 4, PROD_C1), picked("app-staging", 17, STAGING)],
  };

  it("strikes the pick the service named by its place (invalid_binding)", () => {
    const back = restoredDraft(sent, { code: "invalid_binding", message: "m", detail: { index: 1, reason: "text_mismatch", item_id: STAGING } });
    expect(back.text).toBe(sent.message);
    expect(back.bindings.map((binding) => Boolean(binding.struck))).toEqual([false, true]);
  });

  it("strikes every pick NG no longer shows (binding_not_visible), and nothing else", () => {
    const back = restoredDraft(sent, {
      code: "binding_not_visible",
      message: "m",
      detail: { reason: "not_visible", bindings: [{ index: 0, item_id: PROD_C1 }] },
    });
    expect(back.bindings.map((binding) => Boolean(binding.struck))).toEqual([true, false]);
  });

  it("strikes nothing for any other refusal, or for a detail it cannot read (counter-examples)", () => {
    expect(restoredDraft(sent, { code: "timeout", message: "m" }).bindings.some((binding) => binding.struck)).toBe(false);
    expect(restoredDraft(sent, { code: "invalid_binding", message: "m", detail: "index 1" }).bindings.some((binding) => binding.struck)).toBe(false);
    expect(restoredDraft(sent, { code: "invalid_binding", message: "m", detail: { index: 9 } }).bindings.some((binding) => binding.struck)).toBe(false);
  });
});

describe("undo and redo of the draft", () => {
  const one: Draft = { text: "a", bindings: [] };
  const two: Draft = { text: "ab", bindings: [] };
  const three: Draft = { text: "abc", bindings: [] };

  it("step back and forth through whole drafts, and a new edit forgets what was undone", () => {
    let history = startHistory(EMPTY_DRAFT);
    history = pushHistory(history, one, { now: 0, small: false });
    history = pushHistory(history, two, { now: 5000, small: false });
    history = undo(undo(history));
    expect(history.present).toBe(EMPTY_DRAFT);
    expect(undo(history)).toBe(history);
    history = redo(history);
    expect(history.present).toBe(one);
    history = pushHistory(history, three, { now: 9000, small: false });
    expect(redo(history)).toBe(history);
  });

  it("gather quick typing into one step, but never across a pick", () => {
    let history = startHistory(EMPTY_DRAFT);
    history = pushHistory(history, one, { now: 0, small: true });
    history = pushHistory(history, two, { now: 300, small: true });
    history = pushHistory(history, three, { now: 600, small: true });
    expect(undo(history).present).toBe(EMPTY_DRAFT);

    const pick: Draft = { text: "abc app-prod", bindings: [picked("app-prod", 4, PROD_C1)] };
    history = pushHistory(history, pick, { now: 700, small: false });
    const typed: Draft = { ...pick, text: "abc app-prod " };
    history = pushHistory(history, typed, { now: 800, small: true });
    expect(undo(history).present).toBe(pick);
  });

  it("put the cursor back at the edit they undo or redo, not at the end of the message", () => {
    const before = "cpu of esxi-01\nlast week\nas a table";
    const after = "cpu of esxi-02\nlast week\nas a table";
    // the word in the middle of the first line changed; undo puts the cursor right after the restored "1"
    expect(caretAfterJump(after, before)).toBe(14);
    expect(caretAfterJump(before, after)).toBe(14);
    // undoing typed words leaves the cursor where they began, redoing them right after them
    const typed = "cpu of esxi-01 today\nlast week\nas a table";
    expect(caretAfterJump(typed, before)).toBe(14);
    expect(caretAfterJump(before, typed)).toBe(20);
    // undoing a deletion puts the cursor after the words that came back
    expect(caretAfterJump("cpu of\nlast week", "cpu of esxi-01\nlast week")).toBe(14);
    // a whole character is never split
    expect(caretAfterJump("a 𝔸 b", "a 𝔹 b")).toBe(4);
    expect(caretAfterJump("𝔸", "𝔹𝔸")).toBe(2);
    // only the picks changed: the cursor stays where it is
    expect(caretAfterJump(before, before)).toBeNull();
  });
});

describe("reading the cursor", () => {
  it("takes the selection of a text box and nothing else", () => {
    expect(caretOf({ selectionStart: 3, selectionEnd: 5 })).toEqual({ start: 3, end: 5 });
    expect(caretOf({ selectionStart: 4, selectionEnd: 4 })).toEqual({ start: 4, end: 4 });
    // an editor that is not a plain text box has no selection to read; the offer then says so rather than guess
    expect(caretOf({})).toBeNull();
    expect(caretOf(null)).toBeNull();
    expect(caretOf({ selectionStart: null, selectionEnd: null })).toBeNull();
  });
});

describe("an object found by name, put at the cursor", () => {
  it("goes into an empty editor as the only pick, the cursor after it", () => {
    const put = insertSuggestionAt(EMPTY_DRAFT, 0, offer(PROD_C1, "ns-1"));
    expect(put?.draft.text).toBe(PROD_C1);
    expect(put && standing(put.draft)).toEqual([PROD_C1]);
    expect(put?.caret).toBe(PROD_C1.length);
  });

  it("gets a space where a word would touch it, so it stands alone and holds", () => {
    const draft: Draft = { text: "cpu ofyesterday", bindings: [] };
    const put = insertSuggestionAt(draft, 6, offer(PROD_C1, "ns-1"));
    expect(put?.draft.text).toBe(`cpu of ${PROD_C1} yesterday`);
    expect(put && standing(put.draft)).toEqual([PROD_C1]);
    expect(put?.caret).toBe(`cpu of ${PROD_C1}`.length);
    // between spaces it needs none
    expect(insertSuggestionAt({ text: "cpu of  today", bindings: [] }, 7, offer(PROD_C1, "ns-1"))?.draft.text)
      .toBe(`cpu of ${PROD_C1} today`);
  });

  it("moves the picks after it and keeps the ones before; never lands inside a pick", () => {
    const text = `${PROD_C1} and ${PROD_C2}`;
    const draft: Draft = { text, bindings: [picked(PROD_C1, 0, "ns-1"), picked(PROD_C2, PROD_C1.length + 5, "ns-2")] };
    const put = insertSuggestionAt(draft, PROD_C1.length + 4, offer(STAGING, "ns-3"));
    expect(put && standing(put.draft)).toEqual([PROD_C1, STAGING, PROD_C2]);
    // a cursor inside the first pick puts the new one after it
    const after = insertSuggestionAt(draft, 3, offer(STAGING, "ns-3"));
    expect(after?.draft.text.startsWith(`${PROD_C1} ${STAGING} and`)).toBe(true);
    expect(after && standing(after.draft)).toEqual([PROD_C1, STAGING, PROD_C2]);
  });
});
