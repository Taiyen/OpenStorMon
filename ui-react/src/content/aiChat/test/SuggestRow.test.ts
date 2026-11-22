import { XbotMessageSuggestion } from "@dto/pyxbot-agent.dto";
import { describe, expect, it } from "vitest";
import { suggestionItems } from "../components/SuggestRow";

const SUGGESTIONS: XbotMessageSuggestion[] = [
  { text: "its alerts" },
  { text: "what runs on it?" },
  { text: "CPU over the last day" },
  { text: "one sentence too many" },
];

describe("the next questions", () => {
  it("keeps three whole sentences and drops the rest", () => {
    expect(suggestionItems(SUGGESTIONS)).toEqual(["its alerts", "what runs on it?", "CPU over the last day"]);
  });

  it("is empty when the turn suggested nothing", () => {
    expect(suggestionItems(null)).toEqual([]);
    expect(suggestionItems([{ text: "  " }])).toEqual([]);
  });
});
