import { theme } from "antd";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { THEMES } from "src/styles/variables";
import { describe, expect, it } from "vitest";
import { chartTheme } from "../agent/charts/chartLook";

// the folder of the code this test reads (the tests sit in their own folder)

const CODE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../agent");

/** The cards' rules in the answer's stylesheet: from `.xm-xbot-callout {` to the end of the `.xm-xbot-answer` block around it. */
function calloutRules(): string {
  const less = readFileSync(path.join(CODE, "xbot.less"), "utf8");
  const start = less.indexOf(".xm-xbot-callout {");
  for (let at = start, depth = 1; start >= 0 && at < less.length; at += 1) {
    depth += less[at] === "{" ? 1 : less[at] === "}" ? -1 : 0;
    if (depth === 0) {
      return less.slice(start, at);
    }
  }
  return "";
}

/** Every stylesheet of the agent window; the copies kept beside them end otherwise and are left out. */
function stylesheets(dir: string = CODE): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...stylesheets(at));
    } else if (entry.name.endsWith(".less")) {
      found.push(at);
    }
  }
  return found;
}

/** The text without its comments, which may name colours in words. */
/** The variant of the answer's bubble, read from the chat that draws it. */
function answerBubbleVariant(): string | null {
  const source = readFileSync(path.join(CODE, "..", "AIChatConversation.tsx"), "utf8");
  const role = source.slice(source.indexOf("const ANSWER_ROLE"));
  return /variant: "(\w+)"/.exec(role)?.[1] ?? null;
}

function withoutComments(text: string): string {
  let out = "";
  let at = 0;
  while (at < text.length) {
    if (text.startsWith("/*", at)) {
      const end = text.indexOf("*/", at + 2);
      at = end < 0 ? text.length : end + 2;
    } else if (text.startsWith("//", at)) {
      const end = text.indexOf("\n", at);
      at = end < 0 ? text.length : end;
    } else {
      out += text[at];
      at += 1;
    }
  }
  return out;
}

const HEX_DIGITS = "0123456789abcdefABCDEF";
const COLOUR_FUNCTIONS = ["rgb(", "rgba(", "hsl(", "hsla("];
const COLOUR_NAMES = ["white", "black", "gray", "grey", "lightgray", "lightgrey", "silver", "red", "orange", "blue", "green", "yellow"];

function writtenColours(text: string): string[] {
  const found: string[] = [];
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === "#") {
      let end = at + 1;
      while (end < text.length && HEX_DIGITS.includes(text[end])) {
        end += 1;
      }
      if (end - at - 1 >= 3) {
        found.push(text.slice(at, end));
      }
    }
  }
  const lower = text.toLowerCase();
  return found.concat(COLOUR_FUNCTIONS.filter((fn) => lower.includes(fn)));
}

/** Colours a stylesheet declares for itself: hex, rgb/hsl, or a colour name, a var() fallback included. */
function ownColours(less: string): string[] {
  const found: string[] = [];
  for (const declaration of withoutComments(less).split(/[;{}]/)) {
    const colon = declaration.indexOf(":");
    if (colon < 0) {
      continue;
    }
    const value = declaration.slice(colon + 1);
    found.push(...writtenColours(value));
    const words = value.toLowerCase().split(/[^a-z-]+/).filter(Boolean);
    found.push(...words.filter((word) => COLOUR_NAMES.includes(word)));
  }
  return found;
}

describe("the stylesheets of the agent window", () => {
  const sheets = stylesheets();

  it("are all read here: blocks, cards, progress, distribution and charts", () => {
    expect(sheets.map((sheet) => path.basename(sheet)).sort())
      .toEqual(["xbot.less"]);
  });

  it("name every colour through an Ant Design token, with no colour of their own, not even as a fallback", () => {
    for (const sheet of sheets) {
      expect({ sheet: path.basename(sheet), colours: ownColours(readFileSync(sheet, "utf8")) })
        .toEqual({ sheet: path.basename(sheet), colours: [] });
    }
  });

  it("would be caught with a colour of its own wherever it stands (the check checked)", () => {
    expect(ownColours(".a { color: #fff; }")).toEqual(["#fff"]);
    expect(ownColours(".a { background: var(--ant-color-bg-container, #ffffff); }")).toEqual(["#ffffff"]);
    expect(ownColours(".a { border: 1px solid rgba(128, 128, 128, 0.35); }")).toEqual(["rgba("]);
    expect(ownColours(".a { background-color: lightgray; }")).toEqual(["lightgray"]);
    // tokens, transparency and inheritance don't count as a colour of its own
    expect(ownColours(".a { color: var(--ant-color-text); background: transparent; border-color: inherit; }")).toEqual([]);
    expect(ownColours("// the old white card\n.a { color: currentColor; }")).toEqual([]);
    expect(ownColours(".red-thing:hover { color: var(--ant-color-error); border-color: var(--ant-color-info-border); }")).toEqual([]);
  });
});

describe("the ground of a card in both themes", () => {
  const light = theme.getDesignToken({ token: THEMES.blue.token });
  const dark = theme.getDesignToken({ algorithm: theme.darkAlgorithm, token: THEMES.dark.token });
  const less = withoutComments(calloutRules());

  /** "--ant-color-bg-container" is the token colorBgContainer. */
  function tokenOf(variable: string): string {
    const words = variable.replace("--ant-", "").split("-");
    return words[0] + words.slice(1).map((word) => word[0].toUpperCase() + word.slice(1)).join("");
  }

  function groundTokens(): string[] {
    const found: string[] = [];
    for (const declaration of less.split(/[;{}]/)) {
      const [name, value] = declaration.split(":").map((part) => part.trim());
      if (name === "background" && value.startsWith("var(")) {
        found.push(tokenOf(value.slice(4, value.indexOf(")"))));
      }
    }
    return found;
  }

  it("is the bubble's own ground in both themes: no card paints one of its own, not even a failure", () => {
    // the card is a coloured edge and an icon; what is behind it is the answer's bubble
    expect(groundTokens()).toEqual([]);
    expect(less).toContain("background: transparent;");
    for (const tokens of [light, dark]) {
      expect(tokens.colorFillAlter).not.toBe(tokens.colorBgContainer);
    }
    // the answer is one outlined bubble on the card ground, so its parts are never a different shade of grey
    expect(answerBubbleVariant()).toBe("outlined");
  });

  it("would be caught grey (counter-example: the fill the answer without data had)", () => {
    expect(tokenOf("--ant-color-fill-alter")).toBe("colorFillAlter");
    expect(dark.colorFillAlter).not.toBe(dark.colorBgContainer);
  });
});

describe("the colours of a chart", () => {
  const light = theme.getDesignToken({ token: THEMES.blue.token });
  const dark = theme.getDesignToken({ algorithm: theme.darkAlgorithm, token: THEMES.dark.token });

  it("follow the dark theme: the words, the grid, the ground and the hover bubble are the dark theme's own", () => {
    expect(chartTheme(dark)).toEqual({
      ink: dark.colorText,
      paper: dark.colorBgContainer,
      grid: dark.colorBorderSecondary,
      tip: dark.colorBgElevated,
      tipEdge: dark.colorBorder,
    });
  });

  it("sit on the ground of the block around them, so a chart is never a rectangle of another grey", () => {
    // the answer's bubble is outlined (the card ground), and its blocks draw no ground of their own
    expect(answerBubbleVariant()).toBe("outlined");
    expect(withoutComments(readFileSync(path.join(CODE, "xbot.less"), "utf8"))).not.toMatch(/\.xm-xbot-block \{[^}]*background/);
    expect(chartTheme(dark).paper).toBe(dark.colorBgContainer);
    expect(chartTheme(light).paper).toBe(light.colorBgContainer);
  });

  it("are not the light theme's in the dark (counter-example: the two themes give two different charts)", () => {
    expect(chartTheme(dark).ink).not.toBe(chartTheme(light).ink);
    expect(chartTheme(dark).paper).not.toBe(chartTheme(light).paper);
  });

  it("are never written into the chart module itself", () => {
    const plot = withoutComments(readFileSync(path.join(CODE, "charts", "plot.tsx"), "utf8"));
    expect(plot).not.toContain("ThemeUtil");
    expect(writtenColours(plot)).toEqual([]);
    // Counter-example: the chart module as it was would have been caught.
    expect(writtenColours('ink: ThemeUtil.getColor() ?? "#1f1f1f", bordercolor: "rgba(128,128,128,0.22)"')).toEqual(["#1f1f1f", "rgba("]);
  });
});
