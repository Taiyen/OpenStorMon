import type { XbotHistory } from "@dto/pyxbot-agent.dto";
import { afterEach, describe, expect, it } from "vitest";
import { historyKey, loadPyxbotHistory, removePyxbotHistory, savePyxbotHistory, upsertPyxbotHistory } from "../chatService";

/** Nobody known yet: just after a sign-in, before XorMon has read the person. */
const NOBODY = undefined;
const conversation = (localId: string) => ({ localId, topic: localId, messages: [] }) as unknown as XbotHistory;

describe("the chat's history", () => {
  afterEach(() => sessionStorage.clear());

  it("is the signed-in person's own: whoever signs in next in the tab does not see it", () => {
    savePyxbotHistory([conversation("a")], 7);
    expect(loadPyxbotHistory(7).map((one) => one.localId)).toEqual(["a"]);
    expect(loadPyxbotHistory(8)).toEqual([]);
    expect(loadPyxbotHistory(7).map((one) => one.localId)).toEqual(["a"]);
  });

  it("drops the history once kept for everyone under one key", () => {
    sessionStorage.setItem("xm-pyxbot-threads-agent", JSON.stringify([conversation("old")]));
    expect(loadPyxbotHistory(7)).toEqual([]);
    expect(sessionStorage.getItem("xm-pyxbot-threads-agent")).toBeNull();
    expect(historyKey(7)).toBe("xm-pyxbot-threads-agent:7");
  });

  it("is neither read nor written while the signed-in person is not known yet", () => {
    // nothing may land under a key every such moment shares
    savePyxbotHistory([conversation("early")], NOBODY);
    expect(sessionStorage.length).toBe(0);
    sessionStorage.setItem("xm-pyxbot-threads-agent:none", JSON.stringify([conversation("someone-else")]));
    expect(loadPyxbotHistory(NOBODY)).toEqual([]);
    expect(historyKey(NOBODY)).toBeNull();
    expect(historyKey(Number.NaN)).toBeNull();
  });

  it("keeps the person's conversations when the chat read the list before they were known", () => {
    savePyxbotHistory([conversation("kept-1"), conversation("kept-2")], 7);
    const early = loadPyxbotHistory(NOBODY);
    expect(early).toEqual([]);
    const after = upsertPyxbotHistory(early, conversation("new"), 7);
    expect(after.map((one) => one.localId)).toEqual(["new", "kept-1", "kept-2"]);
    expect(loadPyxbotHistory(7).map((one) => one.localId)).toEqual(["new", "kept-1", "kept-2"]);
    // the newest copy of a conversation wins, and it is listed once
    const changed = { ...conversation("kept-2"), topic: "changed" };
    expect(upsertPyxbotHistory(after, changed, 7).map((one) => `${one.localId}:${one.topic}`)).toEqual(["kept-2:changed", "new:new", "kept-1:kept-1"]);
    // a deleted conversation does not come back from the browser
    expect(upsertPyxbotHistory(removePyxbotHistory(after, "kept-1", 7), conversation("next"), 7).map((one) => one.localId)).toEqual(["next", "new", "kept-2"]);
  });

  it("reads the browser only for a list that is empty, not once a turn", () => {
    // Both the question and the answer are kept, so an upsert runs twice a turn; re-parsing the whole history each
    // time bought nothing, because a list that holds anything already carries what the browser has.
    savePyxbotHistory([conversation("mine")], 7);
    let reads = 0;
    const storage = sessionStorage.getItem.bind(sessionStorage);
    sessionStorage.getItem = (key: string) => {
      reads++;
      return storage(key);
    };
    try {
      const first = upsertPyxbotHistory([], conversation("q"), 7);
      expect(first.map((one) => one.localId)).toEqual(["q", "mine"]);
      const readsAfterFirst = reads;
      upsertPyxbotHistory(first, conversation("a"), 7);
      expect(reads).toBe(readsAfterFirst);
    } finally {
      sessionStorage.getItem = storage;
    }
  });
});
