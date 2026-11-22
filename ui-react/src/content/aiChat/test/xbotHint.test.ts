import { describe, expect, it } from "vitest";
import { HINT_DELAY_MS, HINT_SHOWN_COOKIE, HINT_SHOWN_MS, hasCookie, hintWanted } from "../components/xbotHintRule";

// The hint next to the chat icon comes once each time the browser opens, until the chat has been opened in this
// browser, and never over an open chat (XbotHint.tsx). It is drawn only beside the working chat: App.tsx mounts the
// chat icon (and with it the hint) only while an AI model is set up.
describe("the hint next to the chat icon", () => {
  it("comes when the browser opened and the chat was never opened in it", () => {
    expect(hintWanted(false, false, false)).toBe(true);
  });

  it("comes once each time the browser opens", () => {
    expect(hintWanted(false, true, false)).toBe(false);
  });

  it("no longer comes once the chat was opened in this browser", () => {
    expect(hintWanted(true, false, false)).toBe(false);
  });

  it("never comes over an open chat", () => {
    expect(hintWanted(false, false, true)).toBe(false);
  });

  it("comes a moment after the page and goes by itself after a while", () => {
    expect(HINT_DELAY_MS).toBeGreaterThan(0);
    expect(HINT_SHOWN_MS).toBeGreaterThan(HINT_DELAY_MS);
  });

  it("reads its mark among the page's other cookies, and only its own", () => {
    expect(hasCookie(`theme=dark; ${HINT_SHOWN_COOKIE}=1; other=2`, HINT_SHOWN_COOKIE)).toBe(true);
    expect(hasCookie(`${HINT_SHOWN_COOKIE}=1`, HINT_SHOWN_COOKIE)).toBe(true);
    expect(hasCookie("", HINT_SHOWN_COOKIE)).toBe(false);
    expect(hasCookie(`${HINT_SHOWN_COOKIE}_old=1`, HINT_SHOWN_COOKIE)).toBe(false);
  });
});
