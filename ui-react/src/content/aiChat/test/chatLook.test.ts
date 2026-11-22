import less from "less";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The chat's stylesheets as the browser gets them: compiled by LESS, as the build compiles them.

// the folder of the code this test reads (the tests sit in their own folder)

const CODE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

interface CssRule {
  selector: string;
  body: string;
}

async function compiled(file: string): Promise<CssRule[]> {
  const full = path.join(CODE, file);
  const { css } = await less.render(readFileSync(full, "utf8"), { filename: full, javascriptEnabled: true });
  // innermost rules only: a media query's head never stands in a selector
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((found) => ({ selector: found[1].trim(), body: found[2] }));
}

describe("the chat's look", () => {
  it("keeps the offer and the Objects search under the window's top on a short browser window", async () => {
    const popup = (await compiled("aiChat.less")).filter((rule) => rule.selector.split(",").some((one) => one.trim().endsWith(" .xm-chat-suggest-popup")));
    expect(popup.map((rule) => rule.body.match(/max-height:\s*([^;]+);/)?.[1])).toEqual(["min(260px, 40vh)"]);
  });

  it("rings the keyboard's place on every part of an answer that takes it, not only a change of colour", async () => {
    const rules = await compiled("agent/xbot.less");
    const focused = rules.filter((rule) => rule.selector.includes(":focus-visible"));
    expect(focused.length).toBeGreaterThan(0);
    // nothing takes the browser's ring away while the keyboard is there
    expect(focused.filter((rule) => /outline:\s*(none|0)\s*;/.test(rule.body)).map((rule) => rule.selector)).toEqual([]);
    // and every part that changes its look for the keyboard draws a ring of its own
    const ringed = new Set(focused.filter((rule) => /outline:\s*\d+px solid/.test(rule.body))
      .flatMap((rule) => rule.selector.split(",").map((one) => one.trim())));
    const withFocus = focused.flatMap((rule) => rule.selector.split(",").map((one) => one.trim()))
      .filter((one) => one.endsWith(":focus-visible"));
    expect(withFocus.filter((one) => !ringed.has(one))).toEqual([]);
  });
});
