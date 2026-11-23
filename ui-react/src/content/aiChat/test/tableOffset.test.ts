import { XbotCell, XbotColumn, XbotDataPage, XbotDataPageRequest, XbotTableBlock, XbotTableConfig } from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TableBlock, tableFootLine } from "../agent/blocks/TableBlock";
import { rowColumnIndexes } from "../agent/tableLook";
import { tableExport } from "../agent/exportData";
import { XbotLoadPage } from "../agent/host";
import {
  canShowFromStart, firstRows, readNextRows, rowQuery, rowsFromStart, startOf, tableOffset, withRowPage,
} from "../agent/pages";

const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";
const TOTAL = 80;

const COLUMNS: XbotColumn[] = [
  { key: "name", label: "VM", unit: null, unit_key: null, kind: "link" },
  { key: "item_id", label: "Id", unit: null, unit_key: null, kind: "id" },
  { key: "cpu", label: "CPU", unit: "%", unit_key: "percent", kind: "number" },
];

function row(at: number): XbotCell[] {
  return [{ text: `vm-${String(at + 1).padStart(2, "0")}`, item_id: `id-${at + 1}` }, `id-${at + 1}`, at];
}

const ALL: XbotCell[][] = Array.from({ length: TOTAL }, (_, at) => row(at));

function config(over: Partial<XbotTableConfig>): XbotTableConfig {
  return {
    columns: COLUMNS,
    rows_inline: ALL.slice(20, 40),
    offset: 20,
    data_ref: { ref: "r_3", kind: "rows", total: TOTAL, series_index: null, page_size: 25, state: "present" },
    total_rows: TOTAL,
    order: null,
    status_palette: null,
    collapsed: false,
    window: null,
    ...over,
  };
}

function block(over: Partial<XbotTableConfig>): XbotTableBlock {
  return {
    id: "b_1", type: "table", state: "ready", title: "VMs", fallback_text: "", claim_ids: [], badges: [], error: null, tone: null,
    config: config(over),
  };
}

function page(query: XbotDataPageRequest): XbotDataPage {
  const next = query.offset + query.limit < TOTAL ? query.offset + query.limit : null;
  return {
    schema_version: "agent.data-page/1",
    ref: "r_3",
    kind: "rows",
    offset: query.offset,
    limit: query.limit,
    total: TOTAL,
    next_offset: next,
    state: "present",
    access_checked_at: 0,
    rows: ALL.slice(query.offset, query.offset + query.limit),
    columns: COLUMNS,
  };
}

function service() {
  const asked: XbotDataPageRequest[] = [];
  const load: XbotLoadPage = (_thread, _ref, query) => {
    asked.push(query);
    return Promise.resolve(page(query));
  };
  return { load, asked };
}

describe("where a table's rows stand", () => {
  it("is its offset when it shows a later page of the result", () => {
    const first = firstRows(config({}));
    expect(startOf(first)).toBe(20);
    expect(first.total).toBe(80);
    expect(first.nextOffset).toBe(40);
  });

  it("is the first row without an offset, as before", () => {
    const first = firstRows(config({ offset: undefined, rows_inline: ALL.slice(0, 20) }));
    expect(startOf(first)).toBe(0);
    expect(first.nextOffset).toBe(20);
  });

  it("is the first row for an offset that is not a whole number above 0", () => {
    expect(tableOffset(config({ offset: -5 }))).toBe(0);
    expect(tableOffset(config({ offset: 2.5 }))).toBe(0);
    expect(tableOffset(config({ offset: 0 }))).toBe(0);
    expect(tableOffset(config({ offset: 20 }))).toBe(20);
  });

  it("reads on from right after its own rows, never from row 21 again", async () => {
    const { load, asked } = service();
    const next = await readNextRows(firstRows(config({})), config({}).data_ref, THREAD, load);
    expect(asked).toEqual([{ offset: 40, limit: 25, series_index: null }]);
    expect(next.rows).toHaveLength(45);
    expect((next.rows[20][0] as { text: string }).text).toBe("vm-41");
    expect(next.nextOffset).toBe(65);
  });

  it("refuses a page that does not continue where its rows end", () => {
    const first = firstRows(config({}));
    const query = rowQuery(first, config({}).data_ref);
    expect(query?.offset).toBe(40);
    const wrong = withRowPage(first, { offset: 20, limit: 25, series_index: null }, page({ offset: 20, limit: 25, series_index: null }));
    expect(wrong.rows).toHaveLength(20);
    expect(wrong.problem).toBe("The next rows could not be read.");
  });

  it("has nothing more to read when its rows reach the end of the result", () => {
    const last = firstRows(config({ rows_inline: ALL.slice(60, 80), offset: 60 }));
    expect(last.nextOffset).toBeNull();
    expect(last.problem).toBeNull();
  });
});

describe("the whole result from its first row", () => {
  it("starts empty at row 1 for a table that shows a later page", () => {
    const whole = rowsFromStart(config({}));
    expect(startOf(whole)).toBe(0);
    expect(whole.rows).toEqual([]);
    expect(whole.nextOffset).toBe(0);
  });

  it("is the table itself when it already starts at the first row", () => {
    const own = config({ offset: undefined, rows_inline: ALL.slice(0, 20) });
    expect(rowsFromStart(own)).toEqual(firstRows(own));
  });

  it("is only the table's own rows, with the reason, when the result is no longer kept", () => {
    const gone = config({ data_ref: { ref: "r_3", kind: "rows", total: TOTAL, series_index: null, page_size: 25, state: "expired" } });
    const whole = rowsFromStart(gone);
    expect(whole.rows).toHaveLength(20);
    expect(whole.nextOffset).toBeNull();
    expect(whole.problem).toBe("The rest of the table is no longer kept; ask again to read it anew.");
  });

  it("is offered only for a later page whose result is still kept and can be read", () => {
    const later = config({});
    expect(canShowFromStart(later, firstRows(later), true)).toBe(true);
    expect(canShowFromStart(later, firstRows(later), false)).toBe(false);
    const own = config({ offset: undefined, rows_inline: ALL.slice(0, 20) });
    expect(canShowFromStart(own, firstRows(own), true)).toBe(false);
    const gone = config({ data_ref: { ref: "r_3", kind: "rows", total: TOTAL, series_index: null, page_size: 25, state: "purged" } });
    expect(canShowFromStart(gone, firstRows(gone), true)).toBe(false);
  });
});

describe("the table drawn", () => {
  it("numbers a later page's rows from where they stand, says which rows they are, and offers all of them", () => {
    const html = renderToStaticMarkup(createElement(TableBlock, { block: block({}), host: { threadId: THREAD, loadPage: service().load } }));
    expect(html).toContain('<td class="xm-xbot-cell-rownum">21</td>');
    expect(html).toContain('<td class="xm-xbot-cell-rownum">25</td>');
    expect(html).not.toContain('<td class="xm-xbot-cell-rownum">1</td>');
    expect(html).toContain("Rows 21–40 of 80");
    expect(html).toContain("Show all 80 rows");
  });

  it("has no numbers and no Show all when it starts at the first row", () => {
    const own = block({ offset: undefined, rows_inline: ALL.slice(0, 20) });
    const html = renderToStaticMarkup(createElement(TableBlock, { block: own, host: { threadId: THREAD, loadPage: service().load } }));
    expect(html).not.toContain("xm-xbot-cell-rownum");
    expect(html).not.toContain("Show all");
    expect(html).toContain("Showing 20 of 80 rows");
  });

  it("never draws a column of ids, and every other cell stays under its own head", () => {
    const html = renderToStaticMarkup(createElement(TableBlock, { block: block({}), host: { threadId: THREAD } }));
    expect(html).not.toContain(">Id<");
    expect(html).not.toContain(">id-21<");
    expect(html).toContain(">vm-21<");
    expect(html).toContain(">CPU (%)<");
    expect(rowColumnIndexes(COLUMNS, 3)).toEqual([0, 2]);
    expect(rowColumnIndexes(COLUMNS, 4)).toEqual([0, 2, 3]);
  });

  it("says the rows of a later page in its foot line, and the count of a whole table as before", () => {
    expect(tableFootLine(firstRows(config({})))).toBe("Rows 21–40 of 80");
    expect(tableFootLine(firstRows(config({ offset: undefined, rows_inline: ALL.slice(0, 80) })))).toBe("80 rows");
  });
});

describe("Copy and the files", () => {
  it("take the whole result from its first row, also from a table that shows rows 21-40", async () => {
    const { load, asked } = service();
    const exp = await tableExport(block({}), { threadId: THREAD, loadPage: load });
    expect(asked[0].offset).toBe(0);
    expect(exp.rows).toHaveLength(80);
    expect(exp.rows[0][0]).toBe("vm-01");
    expect(exp.complete).toBe(true);
    expect(exp.note).toBe("80 rows (complete)");
  });

  it("leave the column of ids out of what a person reads and keep it in JSON", async () => {
    const exp = await tableExport(block({}), { threadId: THREAD, loadPage: service().load });
    expect(exp.header).toEqual(["VM", "CPU (%)"]);
    const json = exp.json as { columns: { key: string }[]; rows: Record<string, unknown>[] };
    expect(json.columns.map((column) => column.key)).toEqual(["name", "item_id", "cpu"]);
    expect(json.rows[0].item_id).toBe("id-1");
  });

  it("say they are short when the result is no longer kept", async () => {
    const gone = block({ data_ref: { ref: "r_3", kind: "rows", total: TOTAL, series_index: null, page_size: 25, state: "expired" } });
    const exp = await tableExport(gone, { threadId: THREAD, loadPage: service().load });
    expect(exp.rows).toHaveLength(20);
    expect(exp.complete).toBe(false);
    expect(exp.note).toBe("20 of 80 rows - INCOMPLETE: the rest of the table is no longer kept; ask again to read it anew.");
  });
});
