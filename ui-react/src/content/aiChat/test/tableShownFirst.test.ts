import { XbotCell, XbotColumn, XbotTableBlock, XbotTableConfig } from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { shownFirstOf, TableBlock, tableFootLine } from "../agent/blocks/TableBlock";
import { columnHeadText, plainCellText } from "../agent/tableLook";
import { tableExport } from "../agent/exportData";
import { firstRows } from "../agent/pages";

const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";

const COLUMNS: XbotColumn[] = [
  { key: "subject", label: "Object", unit: null, unit_key: null, kind: "link" },
  { key: "average", label: "Average", unit: "B", unit_key: "bytes", kind: "number" },
  { key: "highest", label: "Highest hourly average", unit: "B", unit_key: "bytes", kind: "number" },
  { key: "when", label: "When", unit: null, unit_key: null, kind: "time" },
];

function row(at: number): XbotCell[] {
  return [
    { text: `esxi-${String(at + 1).padStart(2, "0")}`, item_id: `id-${at + 1}`, link: `/virtualization/vmware/esxi?item_id=id-${at + 1}` },
    84083031528 + at,
    125285646336 + at,
    { text: "Sep 24 10:00", time: 1790200000000 },
  ];
}

function config(count: number, over: Partial<XbotTableConfig> = {}): XbotTableConfig {
  return {
    columns: COLUMNS,
    rows_inline: Array.from({ length: count }, (_, at) => row(at)),
    data_ref: { ref: "r_7", kind: "rows", total: count, series_index: null, page_size: 100, state: "present" },
    total_rows: count,
    order: null,
    status_palette: null,
    collapsed: false,
    window: null,
    shown_first: 5,
    ...over,
  };
}

function block(conf: XbotTableConfig): XbotTableBlock {
  return { id: "b_2", type: "table", state: "ready", title: "CPU", fallback_text: "", claim_ids: [], badges: [], error: null, tone: null, config: conf };
}

function drawn(conf: XbotTableConfig): string {
  return renderToStaticMarkup(createElement(TableBlock, { block: block(conf), host: { threadId: THREAD } }));
}

function namesIn(html: string): string[] {
  return html.split(">esxi-").slice(1).map((rest) => `esxi-${rest.slice(0, 2)}`);
}

describe("the first rows of a table", () => {
  it("are the rows the block names, with Show all over the rest it already holds", () => {
    const html = drawn(config(12));
    expect(namesIn(html)).toEqual(["esxi-01", "esxi-02", "esxi-03", "esxi-04", "esxi-05"]);
    expect(html).toContain("Show all 12 rows");
    expect(html).toContain("Showing 5 of 12 rows");
  });

  it("are all of them when the block holds no more than it shows first", () => {
    const html = drawn(config(5));
    expect(namesIn(html)).toHaveLength(5);
    expect(html).not.toContain("Show all");
    expect(html).toContain("5 rows");
  });

  it("are all of them when the block names no first rows (counter-example: every table before)", () => {
    const html = drawn(config(12, { shown_first: null }));
    expect(namesIn(html)).toHaveLength(12);
    expect(html).not.toContain("Show all");
    expect(drawn(config(12, { shown_first: undefined }))).not.toContain("Show all");
  });

  it("count only a whole number from 1, below the rows of the result", () => {
    expect(shownFirstOf(config(12), 12)).toBe(5);
    expect(shownFirstOf(config(12), 5)).toBeNull();
    expect(shownFirstOf(config(12, { shown_first: 0 }), 12)).toBeNull();
    expect(shownFirstOf(config(12, { shown_first: -3 }), 12)).toBeNull();
    expect(shownFirstOf(config(12, { shown_first: 2.5 }), 12)).toBeNull();
    expect(shownFirstOf(config(12, { shown_first: "5" as unknown as number }), 12)).toBeNull();
  });

  it("are said in the foot line as the rows drawn of the whole", () => {
    const pages = firstRows(config(12));
    expect(tableFootLine(pages, 5)).toBe("Showing 5 of 12 rows");
    expect(tableFootLine(pages)).toBe("12 rows");
  });
});

describe("a column of bytes", () => {
  it("reads every number on NG's ladder, and keeps the exact value on hover", () => {
    const html = drawn(config(2));
    expect(html).toContain(">78.3 GiB<");
    expect(html).toContain(">117 GiB<");
    expect(html).toContain('title="84083031528"');
    expect(plainCellText(84083031528, COLUMNS[1], null)).toBe("78.3 GiB");
  });

  it("has a head without a unit, since each cell says its own", () => {
    expect(columnHeadText(COLUMNS[1])).toBe("Average");
    expect(drawn(config(2))).toContain(">Average<");
  });

  it("keeps the raw numbers and the raw unit in Copy and the files", async () => {
    const exp = await tableExport(block(config(2)), { threadId: THREAD });
    expect(exp.header).toContain("Average (B)");
    expect(exp.rows[0]).toContain(84083031528);
  });

  it("leaves a column of percent as it was (counter-example)", () => {
    const cpu: XbotColumn = { key: "cpu", label: "CPU", unit: "%", unit_key: "percent", kind: "number", precision: 1 };
    expect(plainCellText(36.36, cpu, null)).toBe("36.4");
    expect(columnHeadText(cpu)).toBe("CPU (%)");
    const plain: XbotColumn = { key: "size", label: "Size", unit: "B", unit_key: null, kind: "number" };
    expect(plainCellText(84083031528, plain, null)).toBe("84,083,031,528");
    expect(columnHeadText(plain)).toBe("Size (B)");
  });
});
