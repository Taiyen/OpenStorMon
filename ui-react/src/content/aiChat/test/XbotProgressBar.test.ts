import { XbotMessage, XbotStatusEvent, XbotStreamEvent } from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pending from "./__fixtures__/message-pending.json";
import streamTurn from "./__fixtures__/stream-turn.json";
import { applyEvent, stepText, XbotTurn, XbotTurnProgress } from "../agent/turnState";
import { XbotAnswer } from "../agent/XbotAnswer";
import { elapsedText, slowText, XbotProgressBar } from "../agent/XbotProgressBar";

// Plotly draws into a browser and will not load without one; these tests are about the bar, not the charts.
vi.mock("../agent/charts/plot", async () => {
  const { createElement: h } = await import("react");
  return { SeriesPlot: () => h("div", null, "series") };
});

const NOW = 1_790_237_760_000;
const EVENTS = streamTurn as unknown as XbotStreamEvent[];

function status(phase: XbotStatusEvent["phase"], note: string | null): XbotStatusEvent {
  return { ...(EVENTS[1] as XbotStatusEvent), phase, note };
}

function progress(phase: XbotStatusEvent | null, startedAt?: number): XbotTurnProgress {
  return { outcome: "running", phase, cancelled: null, lastSeq: 2, startedAt };
}

function bar(props: { progress?: XbotTurnProgress | null; since?: number }): string {
  return renderToStaticMarkup(createElement(XbotProgressBar, props));
}

describe("the progress bar", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("says the step in the sentence the turn sent with it", () => {
    expect(stepText(status("calling_tool", "Finding win-app-036…"))).toBe("Finding win-app-036…");
    expect(stepText(status("calling_tool", "Reading CPU for 5 objects from NG…"))).toBe("Reading CPU for 5 objects from NG…");
  });

  it("says a step that came without a sentence as its phase, and a turn that said nothing as working", () => {
    expect(stepText(status("composing", null))).toBe("Putting the answer together…");
    expect(stepText(status("calling_tool", "   "))).toBe("Looking it up in XorMon…");
    expect(stepText(null)).toBe("Working on it…");
  });

  it("counts the seconds, then minutes and seconds", () => {
    expect(elapsedText(0)).toBe("0 s");
    expect(elapsedText(12_400)).toBe("12 s");
    expect(elapsedText(75_000)).toBe("1 min 15 s");
    expect(elapsedText(-5)).toBe("0 s");
  });

  it("shows the step and the time, and after ten seconds who is slow", () => {
    const step = status("calling_tool", "Finding db01…");
    const html = bar({ progress: progress(step), since: NOW - 12_000 });
    expect(html).toContain("Finding db01…");
    expect(html).toContain("12 s");
    expect(html).toContain(slowText(step));
    expect(html).toContain('role="status"');
  });

  it("does not say it is slow before ten seconds have passed", () => {
    const step = status("calling_tool", "Finding db01…");
    const html = bar({ progress: progress(step), since: NOW - 9_000 });
    expect(html).toContain("9 s");
    expect(html).not.toContain(slowText(step));
  });

  it("counts from when the turn started when it is not told otherwise", () => {
    expect(bar({ progress: progress(null, NOW - 11_000) })).toContain(slowText(null));
    expect(bar({ progress: null })).toContain("0 s");
  });
});

describe("the bar in an answer", () => {
  const MESSAGE = pending as unknown as XbotMessage;

  function fold(events: XbotStreamEvent[]): XbotTurn {
    return events.reduce<XbotTurn | null>((turn, event) => applyEvent(turn, event), null);
  }

  it("stands under an answer that is still being worked on, with the step the turn sent", () => {
    const turn = fold([EVENTS[0], { ...EVENTS[1], note: "Reading CPU for app01 from NG…" } as XbotStreamEvent]);
    const html = renderToStaticMarkup(createElement(XbotAnswer, { message: turn.message, progress: turn.progress }));
    expect(html).toContain("xm-xbot-progress");
    expect(html).toContain("Reading CPU for app01 from NG…");
    expect(html).not.toContain("Looking it up in XorMon… Reading");
  });

  it("is gone once the answer is done", () => {
    const turn = fold(EVENTS);
    const html = renderToStaticMarkup(createElement(XbotAnswer, { message: turn.message, progress: turn.progress }));
    expect(turn.progress.outcome).toBe("done");
    expect(html).not.toContain("xm-xbot-progress");
  });

  it("stands under a pending answer read back without its progress", () => {
    const html = renderToStaticMarkup(createElement(XbotAnswer, { message: MESSAGE }));
    expect(html).toContain("xm-xbot-progress");
    expect(html).toContain("Working on it…");
  });
});
