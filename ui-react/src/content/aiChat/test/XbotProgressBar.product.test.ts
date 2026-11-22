import { XbotStatusPhase } from "@dto/pyxbot-agent.dto";
import { Label } from "src/data/Label";
import { describe, expect, it } from "vitest";
import streamTurn from "./__fixtures__/stream-turn.json";
import { PHASE_WORDS, stepText } from "../agent/turnState";

/** Names the chat's own step words must not use: they name the product only as XorMon (Label.XORMON_NG). */
const OTHER_PRODUCT_NAMES = ["NG", "Xbot", "Xormon"];

/** The other names a sentence uses, word by word ("NG" in "Looking it up in NG…", not in "PNG"). */
function otherProductNames(text: string): string[] {
  const words = new Set(text.split(/[^A-Za-z0-9]+/).filter(Boolean));
  return OTHER_PRODUCT_NAMES.filter((name) => words.has(name));
}

describe("the product in the progress bar", () => {
  it("is named in every phase word of the chat's own as XorMon", () => {
    for (const [phase, words] of Object.entries(PHASE_WORDS)) {
      expect(otherProductNames(words), phase).toEqual([]);
    }
    expect(PHASE_WORDS.calling_tool).toContain(Label.XORMON_NG);
    expect(PHASE_WORDS.waiting_ng).toContain(Label.XORMON_NG);
    expect(stepText({ ...(streamTurn[1] as object), phase: "waiting_ng" as XbotStatusPhase, note: null } as never))
      .toBe(`Waiting for ${Label.XORMON_NG} to answer…`);
  });

  it("counterexample: a sentence with another name is caught", () => {
    expect(otherProductNames("Looking it up in NG…")).toEqual(["NG"]);
    expect(otherProductNames("Reading CPU for 5 objects from Xbot…")).toEqual(["Xbot"]);
    expect(otherProductNames(`Reading CPU for 5 objects from ${Label.XORMON_NG}…`)).toEqual([]);
    expect(OTHER_PRODUCT_NAMES).not.toContain(Label.XORMON_NG);
  });
});
