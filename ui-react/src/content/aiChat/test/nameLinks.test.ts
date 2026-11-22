import { XbotMessage, XbotMessageBlock, XbotNameLink, XbotQuestionBlock, XbotTextBlock, XbotValueBlock } from "@dto/pyxbot-agent.dto";
import { createElement, isValidElement, MouseEvent, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { QuestionBlock } from "../agent/blocks/QuestionBlock";
import { TextBlock } from "../agent/blocks/TextBlock";
import { MarkdownText, namedNodes, nameStretches } from "../agent/markdownText";
import { inAppPath, NgLink, PageLink } from "../agent/parts";
import { NORMAL_TONE, TonedMarkdown } from "../agent/tone";
import { XBOT_BLOCK_REGISTRY, XbotBlockView } from "../agent/XbotBlockView";

// Plotly will not load without a browser; no chart is drawn here.
vi.mock("../agent/charts/plot", () => ({ SeriesPlot: () => null }));

// The names a block's words say (a sentence, a question, a title) open their object's page like a table's names; only
// the block's own `links` make a link, never the words, and only a path inside XorMon is one.

const MESSAGE = allBlocks as unknown as XbotMessage;
const COMPELLENT = "/storage/type/compellent/device?item_id=dev-1";
const APP01 = "/virtualization/vmware/vm?item_id=vm-app01";

function link(text: string, path: string | null, itemId: string | null = "id"): XbotNameLink {
  return { text, item_id: itemId, link: path };
}

function textBlock(markdown: string, links?: XbotNameLink[]): XbotTextBlock {
  return {
    id: "b_t", type: "text", state: "ready", title: null, fallback_text: markdown, claim_ids: ["c_1"], badges: [],
    error: null, tone: null, config: { markdown, citations: [], ...(links ? { links } : {}) },
  };
}

function drawText(block: XbotTextBlock, onOpenLink?: (path: string) => void): string {
  return renderToStaticMarkup(createElement(TextBlock, {
    block, host: { threadId: MESSAGE.thread_id, copyText: false, onOpenLink }, tone: NORMAL_TONE,
  }));
}

function anchors(html: string): string[] {
  return [...html.matchAll(/<a [^>]*>(.*?)<\/a>/g)].map((found) => found[0]);
}

describe("names in a text block", () => {
  it("draws a name the block links as an in-app link to its page, the words around it as they were", () => {
    const html = drawText(textBlock("CPU of app01 today: average 42.5 %.", [link("app01", APP01)]));
    expect(anchors(html)).toEqual([`<a class="xm-xbot-name-link" href="${APP01}">app01</a>`]);
    expect(html.replace(/<a [^>]*>(.*?)<\/a>/g, "$1")).toBe(drawText(textBlock("CPU of app01 today: average 42.5 %.")));
  });

  it("never links a shorter name inside a longer one, with or without the longer name sent beside it", () => {
    const words = "Free of SIM - compellent - 2 and of SIM - compellent.";
    for (const links of [[link("SIM - compellent", COMPELLENT), link("SIM - compellent - 2", null, null)],
      [link("SIM - compellent", COMPELLENT)]]) {
      expect(nameStretches(words, links)).toEqual([
        { text: "Free of SIM - compellent - 2 and of ", link: null },
        { text: "SIM - compellent", link: COMPELLENT },
        { text: ".", link: null },
      ]);
    }
    // the longer one linked itself is found first, the shorter keeps its own page where it stands whole
    const both = nameStretches(words, [link("SIM - compellent", COMPELLENT), link("SIM - compellent - 2", "/storage/2")]);
    expect(both.filter((one) => one.link)).toEqual([
      { text: "SIM - compellent - 2", link: "/storage/2" }, { text: "SIM - compellent", link: COMPELLENT },
    ]);
  });

  it("does not link a piece of a longer token or the person's own quoted words", () => {
    const links = [link("esxi-01", "/virtualization/esxi?item_id=h-1"), link("app01", APP01)];
    expect(nameStretches("LAN of esxi-01.lab.local and prod-esxi-01.", links).some((one) => one.link)).toBe(false);
    expect(nameStretches("No object named \"app01\" was found.", links).some((one) => one.link)).toBe(false);
    expect(nameStretches("CPU of app01's disks.", links).filter((one) => one.link)).toEqual([{ text: "app01", link: APP01 }]);
  });

  it("refuses a page outside XorMon: the name stays plain words", () => {
    for (const elsewhere of ELSEWHERE) {
      const html = drawText(textBlock("CPU of app01 today.", [link("app01", elsewhere)]));
      expect(anchors(html)).toEqual([]);
      expect(html).toContain("CPU of app01 today.");
    }
  });

  it("never links the person's own words in the quotes of another language, and links the offer after them", () => {
    const links = [link("app01", APP01), link("cluster-a", "/virtualization/cluster?item_id=c")];
    const czech = "Žádný objekt se nejmenuje „app01 old“. Mysleli jste app01 (VM, pod cluster-a)?";
    expect(nameStretches(czech, links).filter((one) => one.link)).toEqual([
      { text: "app01", link: APP01 }, { text: "cluster-a", link: "/virtualization/cluster?item_id=c" },
    ]);
    expect(nameStretches(czech, links)[0].text).toBe("Žádný objekt se nejmenuje „app01 old“. Mysleli jste ");
    for (const quoted of ["„app01“", "‚app01‘", "»app01«", "«app01»", "\"app01\"", "“app01”", "‘app01’"]) {
      expect(nameStretches(`Nic se nejmenuje ${quoted}.`, links).some((one) => one.link)).toBe(false);
    }
  });

  it("reads a name and the words with their spaces as one, so a longer name still holds a shorter one", () => {
    const links = [link("app01", APP01), link("app01  backup ", null, null)];
    for (const words of ["app01 backup has no snapshot; app01 has 2.", "app01  backup has no snapshot; app01 has 2."]) {
      expect(nameStretches(words, links)).toEqual([
        { text: "app01 backup has no snapshot; ", link: null }, { text: "app01", link: APP01 }, { text: " has 2.", link: null },
      ]);
    }
  });

  it("links inside strong and emphasis but never inside code", () => {
    const html = renderToStaticMarkup(createElement(MarkdownText, {
      markdown: "**app01** is busy; *app01* again; `app01` is a key.",
      names: { links: [link("app01", APP01)] },
    }));
    expect(html).toContain(`<strong><a class="xm-xbot-name-link" href="${APP01}">app01</a></strong>`);
    expect(html).toContain(`<em><a class="xm-xbot-name-link" href="${APP01}">app01</a></em>`);
    expect(html).toContain("<code>app01</code>");
  });

  it("links a name in a refusal's own opening, kept whole under the card's head, never in the head itself", () => {
    const names = { links: [link("vol_hr_backup_019", "/storage/type/netapp/volume?item_id=v-19")] };
    const refusal = renderToStaticMarkup(createElement(TonedMarkdown, {
      markdown: "I could not answer this for vol_hr_backup_019: NG relates no Snapshot to it.", tone: "cannot-answer", names,
    }));
    expect(refusal).toContain("<div class=\"xm-xbot-callout-head\">Couldn&#x27;t answer</div><p>I could not answer this for "
      + "<a class=\"xm-xbot-name-link\" href=\"/storage/type/netapp/volume?item_id=v-19\">vol_hr_backup_019</a>: NG relates");
    const nothing = renderToStaticMarkup(createElement(TonedMarkdown, {
      markdown: "NG has no value for vol_hr_backup_019.", tone: "nothing-found", names,
    }));
    expect(nothing).toContain("<div class=\"xm-xbot-callout-head\">Nothing found</div><p>NG has no value for <a ");
  });

  it("opens the page behind the chat on a plain click, as a table's name does", () => {
    const onOpen = vi.fn();
    const [, anchor] = namedNodes("CPU of app01.", { links: [link("app01", APP01)], onOpen });
    expect(isValidElement(anchor) && anchor.type).toBe(NgLink);
    const { path, ...props } = (anchor as ReactElement<Parameters<typeof NgLink>[0]>).props;
    expect(path).toBe(APP01);
    const drawn = PageLink({ ...props, href: APP01, target: APP01 }) as ReactElement<{
      onClick: (event: Partial<MouseEvent>) => void;
    }>;
    const preventDefault = vi.fn();
    drawn.props.onClick({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, preventDefault });
    expect(onOpen).toHaveBeenCalledWith(APP01);
    expect(preventDefault).toHaveBeenCalled();
  });
});

describe("a page's address when XorMon runs under a prefix", () => {
  it("opens the prefixed address in a new tab, and the bare page in the app", () => {
    const routed = renderToStaticMarkup(createElement(MemoryRouter, { basename: "/xormon", initialEntries: ["/xormon/home"] },
      createElement(NgLink, { path: APP01, children: "app01" })));
    expect(routed).toBe(`<a href="/xormon${APP01}">app01</a>`);
    const bare = renderToStaticMarkup(createElement(NgLink, { path: APP01, children: "app01" }));
    expect(bare).toBe(`<a href="${APP01}">app01</a>`);
  });
});

/** Paths a browser takes out of XorMon (a tab or a line break is dropped from an address) and other non-paths. */
const ELSEWHERE = ["https://evil.invalid/app01", "//evil.invalid/app01", "/\\evil.invalid/app01", "/\t/evil.invalid/x",
  "/\n/evil.invalid", "/\r\\evil.invalid", " /vm", "/vm\u00a0x", "javascript:alert(1)", "vm?item_id=1"];

describe("the one rule for a page's path", () => {
  it("keeps a path inside XorMon and refuses every other, for a table's name as for a sentence's", () => {
    expect(inAppPath("/storage/type/3par/pool?item_id=06d235c5b9")).toBe("/storage/type/3par/pool?item_id=06d235c5b9");
    // a plain space a browser encodes: one NG item id holds one (power/physicalvolume on .40)
    const spaced = "/virtualization/power/physicalvolume?item_id=3211000377ce-000000160ECompellent Vol08COMPELNTfcp";
    expect(inAppPath(spaced)).toBe(spaced);
    for (const elsewhere of ELSEWHERE) {
      expect(inAppPath(elsewhere)).toBeNull();
      expect(renderToStaticMarkup(createElement(NgLink, { path: elsewhere, children: "NL_r6" }))).toBe("<span>NL_r6</span>");
    }
  });
});

describe("names in the other blocks", () => {
  const SMOKE: XbotValueBlock = {
    id: "b_1", type: "value", state: "ready", title: "Sum capacity used Total", claim_ids: ["c_1"], badges: [],
    error: null, tone: null,
    fallback_text: "Sum capacity used Total of NL_r6 right now: latest 78 % as of Oct 5 09:10.",
    config: {
      subject: {
        ref: "o_3", label: "NL_r6", item_id: "06d235c5b9", platform: "3par", platform_label: "3PAR", kind: "pool",
        kind_label: "Pool", link: "/storage/type/3par/pool?item_id=06d235c5b9",
      },
      measure: { ref: "m_3", label: "Sum capacity used Total", key: "sum_capacity_used_percent", unit: "%", unit_key: "percent", precision: 0 },
      window: { label: "right now", from: 1791188231000, to: 1791191831000, timezone: "Etc/UTC", assumed: true },
      value: { number: 77.68, unit: "%", text: "78 %" },
      at: 1791191400000, delta: null, status: null, status_palette: null,
      links: [link("NL_r6", "/storage/type/3par/pool?item_id=06d235c5b9", "06d235c5b9")],
    },
  };

  function drawBlock(block: XbotMessageBlock): string {
    return renderToStaticMarkup(createElement(XbotBlockView, {
      block, host: { threadId: MESSAGE.thread_id, onOpenLink: vi.fn() }, registry: XBOT_BLOCK_REGISTRY, settled: true,
    }));
  }

  it("draws a value card's object as its page, and links a name its title says", () => {
    const card = drawBlock(SMOKE);
    expect(anchors(card)).toEqual(["<a class=\"xm-xbot-subject-name\" href=\"/storage/type/3par/pool?item_id=06d235c5b9\">NL_r6</a>"]);
    const titled = drawBlock({ ...SMOKE, title: "Sum capacity used Total of NL_r6" });
    expect(titled).toContain("<div class=\"xm-xbot-block-title\">Sum capacity used Total of "
      + "<a class=\"xm-xbot-name-link\" href=\"/storage/type/3par/pool?item_id=06d235c5b9\">NL_r6</a></div>");
  });

  it("links the names of a block's sentence where the window draws the sentence in its place", () => {
    const unknown = { ...SMOKE, type: "gauge" } as unknown as XbotMessageBlock;
    const html = drawBlock(unknown);
    expect(html).toContain("<div class=\"xm-xbot-fallback\">Sum capacity used Total of "
      + "<a class=\"xm-xbot-name-link\" href=\"/storage/type/3par/pool?item_id=06d235c5b9\">NL_r6</a> right now");
  });
});

describe("names in a question", () => {
  const QUESTION: XbotQuestionBlock = {
    id: "b_q", type: "question", state: "ready", title: null, claim_ids: ["c_q"], badges: [], error: null, tone: null,
    fallback_text: "Did you mean Scalar i6 (QTM2338A0042), under SIM - quantumscalar?",
    config: {
      question_id: "q_1",
      question: "No object is named \"Scalar i6 QTM\". Did you mean Scalar i6 (QTM2338A0042), under SIM - quantumscalar?",
      options: [{ id: "1", label: "Scalar i6 (QTM2338A0042) · Quantum Scalar Tape Library", hint: null }],
      allow_free_text: true,
      links: [link("Scalar i6 (QTM2338A0042)", "/tape/type/quantumscalar/library?item_id=t-1")],
    },
  };

  it("links a name of the sentence and leaves each option a button that answers", () => {
    const onAnswer = vi.fn();
    const html = renderToStaticMarkup(createElement(QuestionBlock, {
      block: QUESTION, host: { threadId: MESSAGE.thread_id, onAnswer, onOpenLink: vi.fn() },
    }));
    const sentence = html.slice(html.indexOf("xm-xbot-question-text"), html.indexOf("xm-xbot-question-rows"));
    expect(anchors(sentence)).toEqual([
      "<a class=\"xm-xbot-name-link\" href=\"/tape/type/quantumscalar/library?item_id=t-1\">Scalar i6 (QTM2338A0042)</a>",
    ]);
    const options = html.slice(html.indexOf("xm-xbot-question-rows"));
    expect(anchors(options)).toEqual([]);
    expect(options).toContain("<button");
  });

  it("draws a question without links exactly as before", () => {
    const plain = { ...QUESTION, config: { ...QUESTION.config, links: undefined } };
    const html = renderToStaticMarkup(createElement(QuestionBlock, { block: plain, host: { threadId: MESSAGE.thread_id } }));
    expect(html).toContain(`<div class="xm-xbot-question-text">${plain.config.question.replace(/"/g, "&quot;")}</div>`);
  });
});
