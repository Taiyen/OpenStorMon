import { XbotStarters } from "@dto/pyxbot-agent.dto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, isValidElement, ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AIChatStarters, StarterPrompts, starterSet, WELCOME_LINK, WELCOME_TEXT } from "../components/StarterPrompts";
import { CAPABILITIES_QUESTION, HELP_URL, NEUTRAL_STARTERS, StarterQuestion } from "../components/starterQuestions";

// Stands in for the app store/globals (menu tree) and the server call for starter examples.
vi.mock("src/appGlobalStore", () => ({ useAppGlobStore: () => undefined }));
vi.mock("src/util/Glob", () => ({ GLOB: { menuService: { storagesBy: { device: { children: [] } } } } }));
const { asked } = vi.hoisted(() => ({ asked: [] as unknown[] }));
vi.mock("../agent/chatClient", () => ({
  loadXbotStarters: (...args: unknown[]) => {
    asked.push(args);
    return new Promise(() => undefined);
  },
}));

// No browser here: call the component as a function and search its element tree, or check static markup.
function elementsOf(node: ReactNode, found: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) {
    node.forEach((child) => elementsOf(child, found));
    return found;
  }
  if (!isValidElement(node)) {
    return found;
  }
  found.push(node);
  elementsOf((node.props as { children?: ReactNode }).children, found);
  return found;
}

const QUESTIONS: StarterQuestion[] = [
  { key: "count", label: "How many SAN switches are there?" },
  { key: "rank", label: "Top 5 VMware VMs by CPU over the last day" },
  { key: "list", label: "Show volumes under SC-9000-A" },
  { key: "trend", label: "Show the IOPS of FAS-8200 over the last 7 days" },
  { key: "status", label: "What is the health of brocade-core-01?" },
  { key: "relation", label: "What is connected to SC-9000-A?" },
];

function welcome(onPick: (question: string) => void, questions = QUESTIONS, fromEstate = true): ReactNode {
  return (StarterPrompts as (props: Parameters<typeof StarterPrompts>[0]) => ReactNode)({ questions, fromEstate, onPick });
}

/** The words a question's button shows. */
function labelOf(button: ReactElement): string | undefined {
  return elementsOf((button.props as { children?: ReactNode }).children)
    .map((one) => (one.props as { children?: ReactNode }).children)
    .find((text): text is string => typeof text === "string");
}

/** Clicks the native button that shows these words. */
function press(tree: ReactNode, label: string): void {
  const button = elementsOf(tree).find((one) => one.type === "button" && labelOf(one) === label);
  expect(button, label).toBeDefined();
  (button?.props as { onClick: () => void }).onClick();
}

describe("the welcome", () => {
  it("sends 'What can you do?' from the welcome's See what I can do link", () => {
    const onPick = vi.fn();
    const link = elementsOf(welcome(onPick)).find((one) => (one.props as { children?: ReactNode }).children === WELCOME_LINK);
    expect(link).toBeDefined();
    (link?.props as { onClick: () => void }).onClick();
    expect(onPick).toHaveBeenCalledWith(CAPABILITIES_QUESTION);
    expect(CAPABILITIES_QUESTION).toBe("What can you do?");
  });

  it("sends the example's own text when an example is picked", () => {
    const onPick = vi.fn();
    press(welcome(onPick), "Show volumes under SC-9000-A");
    expect(onPick).toHaveBeenCalledWith("Show volumes under SC-9000-A");
  });

  it("sends each question's own words even when two are of the same kind", () => {
    const onPick = vi.fn();
    const twins: StarterQuestion[] = [
      { key: "trend", label: "Show the IOPS of FAS-8200 over the last 7 days" },
      { key: "trend", label: "Show the CPU of esxi-04 over the last day" },
    ];
    const tree = welcome(onPick, twins);
    press(tree, twins[1].label);
    press(tree, twins[0].label);
    expect(onPick.mock.calls).toEqual([[twins[1].label], [twins[0].label]]);
  });

  it("makes every example a real button, so Tab and Enter reach it, with the icon kept out of its name", () => {
    const html = renderToStaticMarkup(createElement(StarterPrompts, { questions: QUESTIONS, fromEstate: true, onPick: () => undefined }));
    expect(html.split('<button type="button" class="xm-chat-starters-item"').length - 1).toBe(QUESTIONS.length);
    expect(html.split('<span class="xm-chat-starters-item-icon" aria-hidden="true">').length - 1).toBe(QUESTIONS.length);
    expect(html).toContain('<ul class="xm-chat-starters-list">');
    // the old list drew clickable divs a keyboard could not reach
    expect(html).not.toContain("ant-prompts-item");
  });

  it("draws the welcome with its link (not a chip) and all six examples", () => {
    const html = renderToStaticMarkup(createElement(StarterPrompts, { questions: QUESTIONS, fromEstate: true, onPick: () => undefined }));
    expect(html).toContain(WELCOME_TEXT);
    expect(html).toContain(WELCOME_LINK);
    expect(html).not.toContain("xm-chat-starters-capabilities");
    for (const one of QUESTIONS) {
      expect(html).toContain(one.label);
    }
    expect(html).toContain("about your installation");
  });

  it("says nothing about the installation over the neutral examples", () => {
    const html = renderToStaticMarkup(createElement(StarterPrompts, { questions: [...NEUTRAL_STARTERS], fromEstate: false, onPick: () => undefined }));
    expect(html).not.toContain("about your installation");
    for (const one of NEUTRAL_STARTERS) {
      expect(html).toContain(one.label);
    }
  });
});

describe("the look of the examples in both themes", () => {
  // the folder of the code this test reads (the tests sit in their own folder)
  const CODE = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../components");
  const less = readFileSync(path.join(CODE, "..", "aiChat.less"), "utf8")
    .split("\n").map((line) => line.replace(/\/\/.*$/, "")).join("\n");

  /** The declarations of the first rule with this selector, optionally inside the block of another one. */
  function rule(selector: string, within?: string): string {
    const from = within ? less.indexOf(`${within} {`) : 0;
    const start = less.indexOf(`${selector} {`, from);
    expect(start, selector).toBeGreaterThan(-1);
    return less.slice(start, less.indexOf("}", start));
  }

  it("names every colour through a theme token, so the dark theme needs no rules of its own", () => {
    expect(less.match(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/gi)).toBeNull();
    expect(less.match(/var\(--ant-[a-z-]+,/g)).toBeNull();
  });

  it("draws the questions as quiet rows with room inside, no frame of their own", () => {
    expect(rule(".xm-chat-starters-item")).toContain("padding: 5px 8px;");
    expect(rule(".xm-chat-starters-item")).toContain("border: none;");
    expect(rule(".xm-chat-starters-item")).toContain("background: transparent;");
  });

  it("shows where the keyboard is, and answers the pointer", () => {
    expect(rule("&:focus-visible", ".xm-chat-starters-item")).toContain("outline: 2px solid var(--xm-chat-starter-accent);");
    expect(rule("&:focus-visible", ".xm-chat-welcome-link")).toContain("outline: 2px solid var(--xm-chat-starter-accent);");
    expect(rule("&:hover", ".xm-chat-starters-item")).toContain("color: var(--ant-color-primary);");
  });

  it("draws the welcome's link in the theme's link colour, with no colour of its own", () => {
    expect(rule(".xm-chat-welcome-link")).toContain("color: var(--ant-color-link);");
  });

  it("lays the examples out in two columns only in a wide window", () => {
    expect(rule(".xm-chat-starters-list")).toContain("grid-template-columns: minmax(0, 1fr);");
    expect(less).toMatch(/@container xm-chat-starters \(min-width: 560px\) \{\s*body \.xm-chat-starters \.xm-chat-starters-list \{\s*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
  });
});

describe("the help icon in the chat header", () => {
  // the header is drawn only in the open window, so its source is read rather than drawn
  const header = readFileSync(path.join(path.resolve(path.dirname(new URL(import.meta.url).pathname), "../components"), "AIChatPopover.tsx"), "utf8");

  it("links to the assistant's documentation in a new tab, labelled Help in its tooltip", () => {
    expect(HELP_URL).toBe("https://xormon.com/AI.php");
    expect(header).toContain('<Tooltip title="Help">');
    expect(header).toMatch(/aria-label="Help" href=\{HELP_URL\} target="_blank" rel="noopener noreferrer"/);
  });
});

const FALLBACK: StarterQuestion[] = [
  { key: "count", label: "How many SAN switches are there?" },
  { key: "list", label: "Show volumes under SC-9000-A" },
];

const STARTERS: XbotStarters = {
  schema_version: "agent.starters/1",
  about: {
    item_id: "vmware:esxi:0042", name: "esxi-04.dr.lab.local", class: "virtualization", class_label: "Server",
    platform: "vmware", platform_label: "VMware", kind: "esxi", kind_label: "ESXi", ui_path: null,
  },
  page_examples: [
    { key: "trend", label: "show the CPU usage of esxi-04.dr.lab.local over the last 7 days" },
    { key: "value", label: "what was the average CPU usage of esxi-04.dr.lab.local yesterday?" },
    { key: "alerts", label: "which alerts are firing on esxi-04.dr.lab.local?" },
  ],
  examples: [
    { key: "list", label: "list all VMware VMs" },
    { key: "rank", label: "top 5 VMware VMs by CPU usage this week" },
  ],
  thread_id: "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90",
};

function drawn(starters: XbotStarters | null): string {
  return renderToStaticMarkup(createElement(StarterPrompts, { ...starterSet(starters, FALLBACK), onPick: () => undefined }));
}

describe("the welcome of a chat opened on an object's page", () => {
  it("says the object's name over the questions about it, and puts them first", () => {
    const set = starterSet(STARTERS, FALLBACK);
    expect(set.about?.title).toBe("About esxi-04.dr.lab.local:");
    expect(set.about?.questions).toEqual(STARTERS.page_examples);
    expect(set.questions).toEqual(STARTERS.examples);
    const html = drawn(STARTERS);
    const at = (text: string) => html.indexOf(text);
    expect(at("About esxi-04.dr.lab.local:")).toBeGreaterThan(-1);
    expect(at("About esxi-04.dr.lab.local:")).toBeLessThan(at(STARTERS.page_examples[0].label));
    expect(at(STARTERS.page_examples[2].label)).toBeLessThan(at("Or about your whole installation:"));
    expect(at("Or about your whole installation:")).toBeLessThan(at("list all VMware VMs"));
    expect(html).not.toContain(FALLBACK[0].label);
  });

  it("sends the question picked, from either list", () => {
    const onPick = vi.fn();
    const tree = StarterPrompts({ ...starterSet(STARTERS, FALLBACK), onPick }) as ReactNode;
    const lists = elementsOf(tree).filter((one) => (one.props as { className?: string }).className === "xm-chat-starters-group");
    expect(lists).toHaveLength(2);
    const buttons = (list: ReactElement) => elementsOf((list.props as { children?: ReactNode }).children).filter((one) => one.type === "button");
    expect(buttons(lists[0])).toHaveLength(STARTERS.page_examples.length);
    expect(buttons(lists[1])).toHaveLength(STARTERS.examples.length);
    (buttons(lists[0])[2].props as { onClick: () => void }).onClick();
    (buttons(lists[1])[0].props as { onClick: () => void }).onClick();
    expect(onPick.mock.calls).toEqual([["which alerts are firing on esxi-04.dr.lab.local?"], ["list all VMware VMs"]]);
  });

  it("gives every kind of question an icon, and one of its own to a kind it does not know", () => {
    const html = drawn({ ...STARTERS, page_examples: [...STARTERS.page_examples, { key: "forecast", label: "what will fill up first?" }] });
    expect(html.split("xm-chat-starters-item-icon").length - 1).toBe(6);
    expect(html.split("<svg").length - 1).toBeGreaterThanOrEqual(6);
  });
});

describe("the welcome without the object", () => {
  it("has no heading about an object without a page, or when NG does not show it", () => {
    expect(starterSet({ ...STARTERS, about: null, page_examples: [] }, FALLBACK).about).toBeNull();
    const hidden = starterSet({ ...STARTERS, about: null, page_examples: [], note: "page_not_visible" }, FALLBACK);
    expect(hidden.about).toBeNull();
    expect(hidden.questions).toEqual(STARTERS.examples);
    // an object with no question about it gets no empty heading either
    expect(starterSet({ ...STARTERS, page_examples: [] }, FALLBACK).about).toBeNull();
  });

  it("shows the examples from the menu tree while the service has not answered, or when it could not", () => {
    expect(starterSet(null, FALLBACK)).toEqual({ about: null, questions: FALLBACK, fromEstate: true });
    expect(starterSet(null, [...NEUTRAL_STARTERS]).fromEstate).toBe(false);
    expect(starterSet({ ...STARTERS, examples: [] }, FALLBACK).questions).toEqual(FALLBACK);
  });

  it("asks the server once it is on screen, and shows today's examples meanwhile", () => {
    const html = renderToStaticMarkup(createElement(AIChatStarters, { onPick: () => undefined, pageContext: null, threadId: "t-1" }));
    for (const one of NEUTRAL_STARTERS) {
      expect(html).toContain(one.label);
    }
    expect(html).not.toContain("About ");
    // a page drawn on the server runs no effect: the question to the server goes once the welcome is on screen
    expect(asked).toEqual([]);
  });
});
