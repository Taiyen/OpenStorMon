import { XbotPageContext } from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Stands in for the browser globals (URL, menu tree, logger) the chat reads the page off of.
const { glob } = vi.hoisted(() => ({
  glob: { selectedItem: undefined, selectedClass: "", location: undefined },
}));

vi.mock("src/util/Glob", () => ({ GLOB: glob }));
vi.mock("src/model/MenuNode", () => ({
  MenuNode: { getHwTypeParent: (node: { hwType?: string }) => (node?.hwType ? node : undefined) },
}));
vi.mock("src/service/log.service", () => ({ Log: { warn: () => undefined, error: () => undefined } }));

import { AskingAboutBar } from "../components/AskingAboutBar";
import { askingAboutText, currentPageContext } from "../pageContext";
import { setShownGraphWindow } from "src/component/graph/shownGraphWindow";
import { sendXbotChat } from "../agent/chatClient";

/** The plain text of a rendered bar, the way a person reads it off the screen. */
function words(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

const PAGE: XbotPageContext = {
  item_id: "pve001",
  label: "pve001",
  platform: "Proxmox",
  kind: "node",
  class: "virtualization",
  window: { preset: "day" },
};

describe("the bar above the thread", () => {
  it("says what the page is about in one sentence, with no chips", () => {
    const html = renderToStaticMarkup(createElement(AskingAboutBar, { context: PAGE, onForget: () => undefined }));
    // the kind first, then the platform, as a block names an object ("VM · VMware")
    expect(words(html)).toBe("Asking about: pve001 (node · Proxmox) · last day forget");
    expect(html).not.toContain("xm-chat-suggest");
    expect(html).not.toContain("xm-chat-chip");
  });

  it("names only what the page named", () => {
    expect(askingAboutText({ item_id: "vm11-1", label: "vm11-1" })).toBe("Asking about: vm11-1");
    expect(askingAboutText({ item_id: "esxi-04", label: "esxi-04", platform: "VMware" }))
      .toBe("Asking about: esxi-04 (VMware)");
    expect(askingAboutText({ item_id: "x", label: "x", window: { start: 1758000000, end: 1758086400 } }))
      .toBe("Asking about: x · custom range");
    expect(askingAboutText(null)).toBe("");
  });

  it("shows nothing at all when the chat was opened with no page", () => {
    expect(renderToStaticMarkup(createElement(AskingAboutBar, { context: null }))).toBe("");
  });
});

describe("the page the chat was opened on", () => {
  beforeEach(() => {
    glob.selectedItem = undefined;
    glob.selectedClass = "";
    glob.location = undefined;
    setShownGraphWindow(null);
  });

  it("is read off the item page, with the window the graph controls are showing", () => {
    glob.selectedItem = { itemId: "pve001", titleText: "pve001", hwType: "Proxmox", subsystem: "node" };
    glob.selectedClass = "/virtualization";
    glob.location = { pathname: "/virtualization/PROXMOX/pve001" };
    setShownGraphWindow({ preset: "week" });

    expect(currentPageContext()).toEqual({
      item_id: "pve001",
      label: "pve001",
      class: "virtualization",
      platform: "Proxmox",
      kind: "node",
      page: "/virtualization/PROXMOX/pve001",
      window: { preset: "week" },
    });
  });

  it("is nothing on a page with no item to ask about", () => {
    glob.selectedClass = "/settings";
    glob.selectedItem = { itemId: "backend", titleText: "Backend" };
    expect(currentPageContext()).toBeUndefined();

    glob.selectedClass = "/storage";
    glob.selectedItem = { titleText: "All storage" };
    expect(currentPageContext()).toBeUndefined();
  });
});

describe("a message the person has already replaced", () => {
  function answer(thread: string, text: string): Response {
    const message = { schema_version: "agent.message/1", thread_id: thread, state: "ready", blocks: [{ fallback_text: text }] };
    return new Response(JSON.stringify(message), { status: 200, headers: { "Content-Type": "application/json" } });
  }

  it("is dropped when its answer comes in after all", async () => {
    let out: AbortController | undefined;
    const thread: string[] = [];
    const pending: ((response: Response) => void)[] = [];
    globalThis.fetch = () => new Promise<Response>((resolve) => pending.push(resolve));

    // As the chat sends: a new message aborts the one still out, and an answer whose signal was aborted is not shown.
    const ask = (sentence: string) => {
      out?.abort();
      out = new AbortController();
      const signal = out.signal;
      return sendXbotChat({ message: sentence, thread_id: "t-3", turn_token: sentence, page_context: null, answer_to: null }, signal)
        .then((outcome) => {
          if (!signal.aborted && outcome.kind === "message") {
            thread.push(outcome.message.blocks[0].fallback_text);
          }
        });
    };

    // The second was asked while the first was still out; the first answer arrives last and loses.
    const first = ask("top 10 vms by cpu");
    const second = ask("and memory?");
    pending[1](answer("t-3", "Memory of pve001 is 61 %."));
    pending[0](answer("t-3", "3 of 10 VMs above 90 %"));
    await Promise.all([first, second]);

    expect(thread).toEqual(["Memory of pve001 is 61 %."]);
  });
});
