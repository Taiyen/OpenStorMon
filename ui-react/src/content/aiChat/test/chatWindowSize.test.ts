import { describe, expect, it } from "vitest";
import {
  AI_CHAT_MIN_HEIGHT, AI_CHAT_MIN_WIDTH, CHAT_SIZE_KEY, coversPage, DEFAULT_CHAT_SIZE, fitChatSize, forgetChatSize, keepChatSize, overlayOpen,
  readChatSize,
} from "../components/chatWindowSize";

function memoryStore() {
  const kept = new Map<string, string>();
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
}

describe("the chat window's size", () => {
  it("is kept, read back and forgotten", () => {
    const store = memoryStore();
    expect(readChatSize(store)).toBeNull();
    keepChatSize({ width: 612.4, height: 701.6 }, store);
    expect(readChatSize(store)).toEqual({ width: 612, height: 702 });
    forgetChatSize(store);
    expect(readChatSize(store)).toBeNull();
  });

  it("reads nothing from a broken or foreign value, and survives a browser that keeps nothing", () => {
    const store = memoryStore();
    store.kept.set(CHAT_SIZE_KEY, "{not json");
    expect(readChatSize(store)).toBeNull();
    store.kept.set(CHAT_SIZE_KEY, JSON.stringify({ width: "wide" }));
    expect(readChatSize(store)).toBeNull();
    const refusing = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => { throw new Error("blocked"); },
    };
    expect(readChatSize(refusing)).toBeNull();
    expect(() => keepChatSize({ width: 400, height: 560 }, refusing)).not.toThrow();
    expect(() => forgetChatSize(refusing)).not.toThrow();
  });

  it("fits a kept size to a smaller screen, and never below the minimum", () => {
    expect(fitChatSize({ width: 1400, height: 1000 }, { width: 1280, height: 720 })).toEqual({ width: 1232, height: 600 });
    expect(fitChatSize({ width: 100, height: 100 }, { width: 1920, height: 1080 }))
      .toEqual({ width: AI_CHAT_MIN_WIDTH, height: AI_CHAT_MIN_HEIGHT });
  });

  it("gives way to a screen smaller than the minimum, so the head and the close button stay on it", () => {
    expect(fitChatSize(DEFAULT_CHAT_SIZE, { width: 1280, height: 420 })).toEqual({ width: 400, height: 300 });
    expect(fitChatSize(DEFAULT_CHAT_SIZE, { width: 300, height: 640 })).toEqual({ width: 252, height: 520 });
    // a screen too small to use still leaves a window that can be read and closed
    expect(fitChatSize(DEFAULT_CHAT_SIZE, { width: 120, height: 200 })).toEqual({ width: 200, height: 160 });
  });
});

describe("a window that covers the page", () => {
  const SCREEN = { width: 1600, height: 900 };

  it("is an enlarged one, one wider than half the screen, or one over 40 % of its area", () => {
    expect(coversPage(DEFAULT_CHAT_SIZE, SCREEN, true)).toBe(true);
    expect(coversPage({ width: 900, height: 500 }, SCREEN, false)).toBe(true);
    expect(coversPage({ width: 760, height: 800 }, SCREEN, false)).toBe(true);
  });

  it("is not the default window, nor a tall narrow one beside the page (counter-examples)", () => {
    expect(coversPage(DEFAULT_CHAT_SIZE, SCREEN, false)).toBe(false);
    expect(coversPage({ width: 500, height: 780 }, SCREEN, false)).toBe(false);
    expect(coversPage({ width: 900, height: 500 }, { width: 0, height: 0 }, false)).toBe(false);
  });
});

interface FakeLayer {
  style: { display: string };
  closest: (selector: string) => unknown;
}

function page(layers: FakeLayer[]): ParentNode {
  return { querySelectorAll: () => layers } as unknown as ParentNode;
}

const layer = (display: string, insideHidden = false): FakeLayer => ({ style: { display }, closest: () => (insideHidden ? {} : null) });

describe("Escape and the layers over the chat", () => {
  it("is the chat's when nothing stands over it", () => {
    expect(overlayOpen(page([]))).toBe(false);
  });

  it("is the open window's or picture's", () => {
    expect(overlayOpen(page([layer("")]))).toBe(true);
  });

  it("is the chat's again once the window is closed (antd keeps it, hidden)", () => {
    expect(overlayOpen(page([layer("none")]))).toBe(false);
    expect(overlayOpen(page([layer("", true)]))).toBe(false);
  });

  it("is an open page drawer's, not a closed one's", () => {
    // the page answers only what the selector asks for, so a drawer counts only when it is asked about
    const withClasses = (...classes: string[]): ParentNode => ({
      querySelectorAll: (selector: string) => classes
        .filter((name) => selector.split(",").some((one) => one.trim() === `.${name}`))
        .map(() => layer("")),
    }) as unknown as ParentNode;
    expect(overlayOpen(withClasses("ant-drawer-open"))).toBe(true);
    expect(overlayOpen(withClasses("ant-drawer"))).toBe(false);
  });
});
