import { XbotHistogram, XbotRefLabel, XbotRelationNode, XbotRelationsBlock, XbotTableBlock, XbotValueBlock } from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RelationsBlock, relationTree } from "../agent/blocks/RelationsBlock";
import { countsLine, histogramHead, histogramTable, distPanels, objectsOf, objectValues, valueScale } from "../agent/distribution";
import { relationsExport, tableExport, valueExport } from "../agent/exportData";
import { kindPlatformText, labelOrKey } from "../agent/format";
import { XbotLoadPage } from "../agent/host";
import { SubjectName } from "../agent/parts";

// NG's keys stay the identity everywhere; the page shows NG's label beside a key, falling back to the key when there's none

const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";

const LABELLED: XbotRefLabel = {
  ref: "o_1",
  label: "lnx-app-001",
  item_id: "50000000-1000-2000-3000-14b48a004000",
  platform: "vmware",
  platform_label: "VMware",
  kind: "vm",
  kind_label: "VM",
  link: "/virtualization/vmware/vm?item_id=50000000-1000-2000-3000-14b48a004000",
};

const BARE: XbotRefLabel = { ...LABELLED, platform_label: null, kind_label: null, link: null };

function histogram(over: Partial<XbotHistogram>): XbotHistogram {
  return {
    platform: "nutanix",
    platform_label: "Nutanix",
    kind: "vm",
    kind_label: "VM",
    key: "cpu_utilization_percent",
    label: "CPU %",
    unit: "%",
    item_count: 4,
    measured_count: 3,
    missing_count: 1,
    bins: [
      { lower: 0, upper: 50, upper_inclusive: false, count: 1 },
      { lower: 50, upper: 100, upper_inclusive: true, count: 2 },
    ],
    ...over,
  };
}

function node(over: Partial<XbotRelationNode>): XbotRelationNode {
  return {
    id: "o_1",
    label: "esx-07",
    kind: "esxi",
    kind_label: "ESXi",
    platform: "vmware",
    platform_label: "VMware",
    item_id: "host-207",
    link: "/virtualization/vmware/esxi-cpu?item_id=host-207",
    asked: true,
    muted: false,
    ...over,
  };
}

function relations(nodes: XbotRelationNode[]): XbotRelationsBlock {
  return {
    id: "b_1",
    type: "relations",
    state: "ready",
    title: null,
    fallback_text: "",
    claim_ids: [],
    badges: [],
    error: null,
    tone: null,
    config: { root: { ...LABELLED, ref: nodes[0].id, item_id: nodes[0].item_id }, direction: null, nodes, edges: [], data_ref: null },
  };
}

describe("a label beside a key", () => {
  it("is what the page shows, and the key is what it shows without one", () => {
    expect(labelOrKey("VMware", "vmware")).toBe("VMware");
    expect(labelOrKey(null, "vmware")).toBe("vmware");
    expect(labelOrKey(undefined, "vmware")).toBe("vmware");
  });

  it("never shows a blank label in place of the key", () => {
    expect(labelOrKey("   ", "vmware")).toBe("vmware");
    expect(labelOrKey("", "vmware")).toBe("vmware");
    expect(labelOrKey(null, null)).toBe("");
  });

  it("names what an object is in NG's words, the kind first; an answer without labels reads as before", () => {
    expect(kindPlatformText(LABELLED)).toBe("VM · VMware");
    expect(kindPlatformText(BARE)).toBe("vm · vmware");
    expect(kindPlatformText({ kind: "vm", kind_label: null, platform: null, platform_label: null })).toBe("vm");
    expect(kindPlatformText(null)).toBe("");
  });
});

describe("an object's name", () => {
  it("links to its page and says its platform and kind as XorMon's menu does, in NG's words", () => {
    const html = renderToStaticMarkup(createElement(SubjectName, { subject: LABELLED }));
    expect(html).toContain('href="/virtualization/vmware/vm?item_id=50000000-1000-2000-3000-14b48a004000"');
    expect(html).toContain(">lnx-app-001</a>");
    expect(html).toContain(">VMware VM<");
  });

  it("is plain text without a page, and names the keys as the menu does when NG gave no labels", () => {
    const html = renderToStaticMarkup(createElement(SubjectName, { subject: BARE }));
    expect(html).not.toContain("<a ");
    expect(html).toContain(">VMware VM<");
  });

  it("carries the item id only inside the link, never as text", () => {
    const html = renderToStaticMarkup(createElement(SubjectName, { subject: LABELLED }));
    const id = LABELLED.item_id;
    expect(html.split(id).length - 1).toBe(1);
    expect(html).toContain(`?item_id=${id}"`);
  });
});

describe("a relation node", () => {
  it("says its kind in NG's words, the platform every node shares once above the tree", () => {
    const labelled = renderToStaticMarkup(createElement(RelationsBlock, { block: relations([node({})]), host: { threadId: THREAD } }));
    expect(labelled).toContain('<div class="xm-xbot-muted">VMware</div>');
    expect(labelled).toContain(">ESXi<");
    const bare = renderToStaticMarkup(createElement(RelationsBlock, {
      block: relations([node({ kind_label: null, platform_label: null })]),
      host: { threadId: THREAD },
    }));
    // without labels the menu's names of the keys
    expect(bare).toContain(">ESXi host<");
  });

  it("goes into the file in NG's words, with the keys beside the labels in JSON", async () => {
    const block = relations([node({})]);
    const exp = await relationsExport(block, relationTree(block.config), { threadId: THREAD });
    expect(exp.rows[0].slice(0, 3)).toEqual(["esx-07", "ESXi", "VMware"]);
    const nodeJson = (exp.json.nodes as Record<string, unknown>[])[0];
    expect(nodeJson).toMatchObject({ kind: "esxi", kind_label: "ESXi", platform: "vmware", platform_label: "VMware" });
  });
});

describe("a histogram", () => {
  it("heads its panel with NG's words for the platform and the kind", () => {
    expect(histogramHead(histogram({}), valueScale("%", 100))).toBe("Nutanix · VM · CPU %");
  });

  it("heads it with the keys when NG gave no words", () => {
    expect(histogramHead(histogram({ platform_label: null, kind_label: null }), valueScale("%", 100))).toBe("nutanix · vm · CPU %");
  });

  it("counts objects by NG's word for their kind", () => {
    expect(countsLine([histogram({ kind: "datastore", kind_label: "Datastore", measured_count: 140, missing_count: 0 })]))
      .toBe("140 Datastores");
  });

  it("tells two kinds apart by key even when they share a label, and then names neither", () => {
    const vm = histogram({ kind: "vm", kind_label: "VM", measured_count: 3, missing_count: 0 });
    const hostVm = histogram({ kind: "host_vm", kind_label: "VM", measured_count: 2, missing_count: 0 });
    expect(countsLine([vm, hostVm])).toBe("5 objects");
  });

  it("writes NG's words into the table of ranges a person reads", () => {
    const panels = distPanels([histogram({})], []);
    const table = histogramTable(panels);
    expect(table.rows[0].slice(2, 4)).toEqual(["Nutanix", "VM"]);
  });
});

describe("the values per object", () => {
  it("match a histogram by NG's key, whether a row holds the key or the label with the key beside it", () => {
    const objects = objectValues([
      { name: { text: "vm-a", item_id: "i-a" }, platform: { text: "Nutanix", key: "nutanix" }, kind: { text: "VM", key: "vm" }, value: 12 },
      { name: { text: "vm-b", item_id: "i-b" }, platform: "nutanix", kind: "vm", value: 30 },
      { name: { text: "hv-c", item_id: "i-c" }, platform: { text: "Nutanix", key: "nutanix" }, kind: { text: "VM", key: "host_vm" }, value: 50 },
    ]);
    expect(objects.map((one) => [one.platform, one.kind])).toEqual([["nutanix", "vm"], ["nutanix", "vm"], ["nutanix", "host_vm"]]);
    const mine = objectsOf(histogram({ kind: "vm" }), objects, false).map((one) => one.name);
    expect(mine).toEqual(["vm-a", "vm-b"]);
  });

  it("never match by the label a person reads", () => {
    const objects = objectValues([{ name: { text: "x", item_id: "i-x" }, platform: { text: "nutanix", key: "other" }, kind: "vm", value: 1 }]);
    expect(objectsOf(histogram({}), objects, false)).toEqual([]);
  });
});

describe("the files of a block", () => {
  it("keep NG's keys of the measure and its unit, and the labels of the object beside its keys", () => {
    const value: XbotValueBlock = {
      id: "b_1", type: "value", state: "ready", title: null, fallback_text: "", claim_ids: [], badges: [], error: null, tone: null,
      config: {
        subject: LABELLED,
        measure: { ref: "m_1", label: "CPU usage", key: "cpu_utilization_percent", unit: "%", unit_key: "percent" },
        window: null,
        value: { number: 37.2, unit: "%", text: "37.2 %" },
        at: null, delta: null, status: null, status_palette: null,
      },
    };
    const exp = valueExport(value);
    expect(exp.json.measure).toEqual({ label: "CPU usage", unit: "%", key: "cpu_utilization_percent", unit_key: "percent" });
    expect(exp.json.subject).toEqual({
      label: "lnx-app-001", item_id: LABELLED.item_id, kind: "vm", platform: "vmware", kind_label: "VM", platform_label: "VMware",
    });
  });

  it("write a cell of NG's label as its text and keep its key in JSON; a unit key goes with its column", async () => {
    const table: XbotTableBlock = {
      id: "b_2", type: "table", state: "ready", title: "Datastores", fallback_text: "", claim_ids: [], badges: [], error: null, tone: null,
      config: {
        columns: [
          { key: "name", label: "Name", unit: null, unit_key: null, kind: "link" },
          { key: "platform", label: "Platform", unit: null, unit_key: null, kind: "text" },
          { key: "free_capacity", label: "Free", unit: "GiB", unit_key: "bytes", kind: "number" },
        ],
        rows_inline: [[{ text: "vmfs-prod-01", item_id: "ds-1", link: "/virtualization/vmware/datastore?item_id=ds-1" },
          { text: "VMware", key: "vmware" }, 812.4]],
        data_ref: { ref: "r_1", kind: "rows", total: 1, series_index: null, page_size: 100, state: "present" },
        total_rows: 1,
        order: null,
        status_palette: null,
        collapsed: false,
        window: null,
      },
    };
    const never: XbotLoadPage = () => Promise.reject(new Error("nothing more is read"));
    const exp = await tableExport(table, { threadId: THREAD, loadPage: never });
    expect(exp.rows[0]).toEqual(["vmfs-prod-01", "VMware", 812.4]);
    const json = exp.json as { columns: Record<string, unknown>[]; rows: Record<string, unknown>[] };
    expect(json.rows[0].platform).toEqual({ text: "VMware", key: "vmware" });
    expect(json.columns[2]).toMatchObject({ unit: "GiB", unit_key: "bytes" });
  });
});
