import { beforeEach, describe, expect, it, vi } from "vitest";

// Stands in for the browser globals the page context is read off of.
const { glob } = vi.hoisted(() => ({
  glob: { selectedItem: undefined, selectedClass: "", location: undefined },
}));

vi.mock("src/util/Glob", () => ({ GLOB: glob }));
vi.mock("src/model/MenuNode", () => ({
  MenuNode: {
    getHwTypeParent: (node: { hwType?: string; parent?: unknown }) => {
      let at: { hwType?: string; parent?: unknown } | undefined = node;
      while (at && !at.hwType) {
        at = at.parent;
      }
      return at;
    },
  },
}));
vi.mock("src/service/log.service", () => ({ Log: { warn: () => undefined, error: () => undefined } }));

import { askingAboutText, currentPageContext, objectNodeOf, PageNode } from "../pageContext";
import { setShownGraphWindow } from "src/component/graph/shownGraphWindow";

// The page is about the device, not its leaf pages ("Summary", "Totals") - unless a leaf names its own item (a port).
const X = "e8e2c1d0a1b2c3d4";

/** A little tree: LAN › lancisco › SCT-ACORP1-ALF (device) › Port (the device's ports) › Totals, and the Summary. */
function tree() {
  const lan: PageNode = { titleText: "LAN", itemId: "lan" };
  const platform: PageNode = { titleText: "lancisco", hwType: "lancisco", parent: lan };
  const device: PageNode = { titleText: "SCT-ACORP1-ALF", subsystem: "device", itemId: X, parent: platform };
  const summary: PageNode = { titleText: "Summary", isLeaf: true, itemId: X, parent: device };
  const grouped: PageNode = { titleText: "Summary", isLeaf: true, itemId: `${X}&group_id=3`, parent: device };
  const ports: PageNode = { titleText: "Port", subsystem: "physical", itemId: X, parent: device };
  const totals: PageNode = { titleText: "Totals", isLeaf: true, itemId: X, parent: ports };
  const port: PageNode = { titleText: "eth0", isLeaf: true, itemId: "p-17", parent: ports };
  return { lan, platform, device, summary, grouped, ports, totals, port };
}

function openOn(node: PageNode): void {
  glob.selectedItem = node;
  glob.selectedClass = "/lan";
  glob.location = { pathname: `/lan/lancisco/device-summary` };
}

describe("the object a page is about", () => {
  beforeEach(() => {
    glob.selectedItem = undefined;
    glob.selectedClass = "";
    glob.location = undefined;
    setShownGraphWindow(null);
  });

  it("is the device node for the device's Summary leaf: its name and kind, the item as the page names it", () => {
    const { summary } = tree();
    openOn(summary);
    expect(currentPageContext()).toMatchObject({ item_id: X, label: "SCT-ACORP1-ALF", kind: "device", platform: "lancisco" });
  });

  it("is the same when the device node itself is selected", () => {
    const { device } = tree();
    openOn(device);
    expect(currentPageContext()).toMatchObject({ item_id: X, label: "SCT-ACORP1-ALF", kind: "device", platform: "lancisco" });
  });

  it("is the device, not the folder of its ports, for a page under that folder", () => {
    const { totals, ports } = tree();
    expect(objectNodeOf(totals)?.titleText).toBe("SCT-ACORP1-ALF");
    openOn(ports);
    expect(currentPageContext()).toMatchObject({ item_id: X, label: "SCT-ACORP1-ALF", kind: "device" });
  });

  it("is the device for a leaf the tree shows in a group; the item travels as the page names it", () => {
    const { grouped } = tree();
    openOn(grouped);
    expect(currentPageContext()).toMatchObject({ item_id: `${X}&group_id=3`, label: "SCT-ACORP1-ALF", kind: "device" });
  });

  it("is a leaf's own item when the leaf names one of its own (counter-example: a port under a device)", () => {
    const { port } = tree();
    openOn(port);
    const context = currentPageContext();
    expect(context).toMatchObject({ item_id: "p-17", label: "eth0" });
    expect(context?.kind).toBeUndefined();
  });

  it("never takes a leaf's page name when the leaf's item is named above it (counter-example: the old bar)", () => {
    const { summary } = tree();
    openOn(summary);
    expect(currentPageContext()?.label).not.toBe("Summary");
  });

  it("is nothing without an item", () => {
    expect(objectNodeOf(undefined)).toBeUndefined();
    expect(objectNodeOf({ titleText: "All storage" })).toBeUndefined();
  });
});

describe("the bar above the thread", () => {
  const PAGE = { item_id: X, label: "SCT-ACORP1-ALF", platform: "lancisco", kind: "device", window: { preset: "day" } };
  const ABOUT = {
    item_id: "vmware:esxi:0042", name: "esxi-04.dr.lab.local", class: "virtualization", class_label: "Server",
    platform: "vmware", platform_label: "VMware", kind: "esxi", kind_label: "ESXi",
    ui_path: "/virtualization/vmware/esxi?item_id=vmware:esxi:0042",
  };

  it("names the object as NG answered it for the page, its kind and platform in NG's words", () => {
    expect(askingAboutText({ ...PAGE, item_id: ABOUT.item_id, label: "Summary" }, ABOUT))
      .toBe("Asking about: esxi-04.dr.lab.local (ESXi · VMware) · last day");
  });

  it("says the page's own keys until the service has answered", () => {
    expect(askingAboutText(PAGE)).toBe("Asking about: SCT-ACORP1-ALF (device · lancisco) · last day");
    expect(askingAboutText(PAGE, null)).toBe("Asking about: SCT-ACORP1-ALF (device · lancisco) · last day");
  });

  it("is not there at all when NG does not show the page's object to the person", () => {
    expect(askingAboutText(PAGE, null, "page_not_visible")).toBe("");
    // NG not answering just now is not a no: the page's own words stay
    expect(askingAboutText(PAGE, null, "page_not_read")).toBe("Asking about: SCT-ACORP1-ALF (device · lancisco) · last day");
  });
});
