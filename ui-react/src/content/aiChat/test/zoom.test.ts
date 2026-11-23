import { describe, expect, it } from "vitest";
import { CHART_CONFIG, ZOOM_RESET, zoomedAfter } from "../agent/charts/chartLook";

describe("zooming a chart of an answer", () => {
  it("is zoomed after a drag and back out after a reset or a double click", () => {
    expect(zoomedAfter(false, { "xaxis.range[0]": 1, "xaxis.range[1]": 2 })).toBe(true);
    expect(zoomedAfter(false, { "yaxis.range[0]": 1, "yaxis.range[1]": 2 })).toBe(true);
    expect(zoomedAfter(true, { "xaxis.autorange": true, "yaxis.autorange": true })).toBe(false);
    expect(zoomedAfter(true, { autosize: true })).toBe(true);
    expect(zoomedAfter(false, { hovermode: "closest" })).toBe(false);
    expect(zoomedAfter(true, null)).toBe(true);
  });

  it("resets both axes, and a double click resets too", () => {
    expect(ZOOM_RESET).toEqual({ "xaxis.autorange": true, "yaxis.autorange": true });
    expect(CHART_CONFIG.doubleClick).toBe("reset+autosize");
    expect(CHART_CONFIG.displayModeBar).toBe(false);
  });
});
