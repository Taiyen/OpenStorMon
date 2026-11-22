import { XbotCell, XbotColumn, XbotTableBlock, XbotTableConfig } from "@dto/pyxbot-agent.dto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CellState, RowDetails, TableBlock, TableCell } from "../agent/blocks/TableBlock";
import {
  columnHeadText, columnInFiles, columnPlace, exportCellJson, namesHover, rowColumnIndexes, rowDetails, tableHasDetails,
} from "../agent/tableLook";
import { statusColor } from "../agent/format";
import composerCells from "./__fixtures__/composer-cells.json";

const THREAD = "3b0f8c2e-6d41-4a57-9f0e-2c7d1a5b8e90";
const ZONE = "Europe/Prague";

function col(key: string, label: string, kind: XbotColumn["kind"], more: Partial<XbotColumn> = {}): XbotColumn {
  return { key, label, unit: null, unit_key: null, kind, ...more };
}

const REPORT_COLUMNS: XbotColumn[] = [
  col("name", "Report", "link"),
  col("id", "Id", "id"),
  col("schedule", "Schedule", "schedule"),
  col("status", "Status", "status", { palette: "switch" }),
  col("recipients", "Recipient groups", "names"),
  col("last_run", "Last run", "time", { empty_text: "No record" }),
  col("content", "Content", "json", { show: "export" }),
  col("shared", "Shared with", "names", { show: "detail" }),
];

/** The schedule cell exactly as the agent composer makes it (the agent checks the fixture against its own output). */
const SCHEDULE_CELL = composerCells.cells.schedule.cell as XbotCell;
const SCHEDULE_RAW = composerCells.cells.schedule.input;
const RECIPIENTS_RAW = [{ addresses: 1, mail_group_id: 2, name: "Test_mail" }];

const REPORT_ROW: XbotCell[] = [
  { text: "Repo_01", link: "/reporter/report/7c2d" },
  "7c2d9e40-1b7a-4f55-9a57-3e1f0c2d4b61",
  SCHEDULE_CELL,
  { text: "Enabled", status: "enabled" },
  { text: "Test_mail", items: [{ text: "Test_mail", note: "1 address" }], more: 0, raw: RECIPIENTS_RAW },
  null,
  { text: "in the JSON export", raw: { period: "last_month", items: 12 } },
  {
    text: "lukas, admins + 3 more",
    items: [
      { text: "lukas" }, { text: "admins", link: "/configuration/users/groups" }, { text: "ops" }, { text: "backup" },
      { text: "network" },
    ],
    more: 3,
    raw: ["lukas", "admins", "ops", "backup", "network"],
  },
];

function tableBlock(columns: XbotColumn[], rows: XbotCell[][], over: Partial<XbotTableConfig> = {}): XbotTableBlock {
  return {
    id: "b_1", type: "table", state: "ready", title: "2 reports with a daily schedule", fallback_text: "", claim_ids: [],
    badges: [], error: null, tone: null,
    config: {
      columns,
      rows_inline: rows,
      data_ref: { ref: "r_1", kind: "rows", total: rows.length, series_index: null, page_size: 50, state: "present" },
      total_rows: rows.length,
      order: null,
      status_palette: null,
      collapsed: false,
      window: null,
      ...over,
    },
  };
}

function drawTable(columns: XbotColumn[], rows: XbotCell[][], over: Partial<XbotTableConfig> = {}): string {
  return renderToStaticMarkup(createElement(TableBlock, { block: tableBlock(columns, rows, over), host: { threadId: THREAD } }));
}

function drawCell(cell: XbotCell | undefined, column: XbotColumn, over: { palette?: XbotTableConfig["status_palette"]; timezone?: string | null; full?: boolean } = {}): string {
  return renderToStaticMarkup(createElement(TableCell, {
    cell, column, palette: over.palette ?? null, timezone: over.timezone ?? null, full: over.full,
  }));
}

describe("where a column is read", () => {
  it("is the tool's word: in the row, in the details a row opens to, or only in a copy or a file", () => {
    expect(columnPlace(col("a", "A", "text", { show: "row" }))).toBe("row");
    expect(columnPlace(col("a", "A", "text", { show: "detail" }))).toBe("detail");
    expect(columnPlace(col("a", "A", "text", { show: "export" }))).toBe("export");
    expect(columnPlace(col("a", "A", "text"))).toBe("row");
    expect(columnPlace(undefined)).toBe("row");
  });

  it("never puts an id or a structure NG gave before a person, whatever the tool said", () => {
    expect(columnPlace(col("id", "Id", "id", { show: "row" }))).toBe("export");
    expect(columnPlace(col("c", "Content", "json", { show: "row" }))).toBe("export");
    expect(columnPlace(col("c", "Content", "json", { show: "detail" }))).toBe("export");
    expect(columnPlace(col("s", "Schedule", "schedule"))).toBe("row");
    expect(columnPlace(col("r", "Recipients", "names", { show: "detail" }))).toBe("detail");
  });

  it("draws in the rows only the columns read there, and a cell beyond the last column in its own place", () => {
    expect(rowColumnIndexes(REPORT_COLUMNS, REPORT_COLUMNS.length)).toEqual([0, 2, 3, 4, 5]);
    expect(rowColumnIndexes(REPORT_COLUMNS, REPORT_COLUMNS.length + 1)).toEqual([0, 2, 3, 4, 5, 8]);
    const html = drawTable(REPORT_COLUMNS, [REPORT_ROW]);
    for (const head of ["Report", "Schedule", "Status", "Recipient groups", "Last run"]) {
      expect(html).toContain(`>${head}</th>`);
    }
    for (const hidden of [">Id<", ">Content<", ">Shared with<", "7c2d9e40", "lukas, admins + 3 more"]) {
      expect(html).not.toContain(hidden);
    }
  });
});

describe("the cells a person reads", () => {
  it("never shows NG's value behind the words: no JSON in any cell, in the rows or the details", () => {
    const html = drawTable(REPORT_COLUMNS, [REPORT_ROW]);
    const details = renderToStaticMarkup(createElement(RowDetails, {
      lines: rowDetails(REPORT_ROW, REPORT_COLUMNS), palette: null, timezone: ZONE,
    }));
    for (const drawn of [html, details]) {
      expect(drawn).not.toMatch(/freq|rrule|tzid|mail_group_id|addresses|last_month|&quot;/);
      expect(drawn).not.toContain("in the JSON export");
    }
    const loose = drawCell({ text: "in the JSON export", raw: { period: "last_month" } }, col("c", "Content", "text"));
    expect(loose).toContain("in the JSON export");
    expect(loose).not.toContain("last_month");
    expect(drawCell({ text: "", raw: { period: "last_month" } }, col("c", "Content", "text"))).toContain(">–<");
  });

  it("says a schedule with the zone it runs in once: the composer's words carry it, the cell adds nothing", () => {
    const html = drawTable(REPORT_COLUMNS, [REPORT_ROW]);
    expect(html).toContain(`>every day at 14:00 (${ZONE})<`);
    expect(html).toContain(`title="every day at 14:00 (${ZONE})"`);
    expect(html).not.toContain(`> (${ZONE})</span>`);
    expect(html).not.toContain(`(${ZONE}) (${ZONE})`);
    const drawn = drawCell(SCHEDULE_CELL, col("schedule", "Schedule", "schedule"));
    expect(drawn.split(`(${ZONE})`).length - 1).toBe(2); // once in the words, once in the hover
    expect(drawCell({ text: "Repo_01", timezone: ZONE }, col("name", "Report", "link"))).not.toContain(ZONE);
  });

  it("links a report's name to its page though NG gives the report no item id", () => {
    const html = drawTable(REPORT_COLUMNS, [REPORT_ROW]);
    expect(html).toContain('href="/reporter/report/7c2d"');
    expect(html).toContain(">Repo_01</a>");
    expect(drawCell({ text: "Repo_01", link: "https://example.invalid/r" }, col("name", "Report", "link"))).not.toContain("href");
  });

  it("draws a switch in the product's health colours: on as OK, unknown as unknown, off and paused muted", () => {
    expect(statusColor("ok", "health")).not.toBe("");
    expect(statusColor("unknown", "health")).not.toBe("");
    const on =renderToStaticMarkup(createElement(CellState, { word: "enabled", label: "Enabled", palette: "switch" }));
    expect(on).toContain(`background-color:${statusColor("ok", "health")}`);
    expect(on).toContain(">Enabled<");
    const unknown = renderToStaticMarkup(createElement(CellState, { word: "unknown", label: "Unknown", palette: "switch" }));
    expect(unknown).toContain(`background-color:${statusColor("unknown", "health")}`);
    for (const [word, label] of [["disabled", "Disabled"], ["paused", "Paused"]]) {
      const off = renderToStaticMarkup(createElement(CellState, { word, label, palette: "switch" }));
      expect(off).toContain("xm-xbot-muted");
      expect(off).toContain(`>${label}<`);
      expect(off).not.toContain("xm-xbot-status-dot");
    }
    expect(renderToStaticMarkup(createElement(CellState, { word: "enabled", palette: "health" }))).not.toContain("xm-xbot-status-dot");
    expect(renderToStaticMarkup(createElement(CellState, { word: "ok", palette: "health" })))
      .toContain(`background-color:${statusColor("ok", "health")}`);
  });

  it("takes a column's own palette before the block's", () => {
    const status = col("status", "Status", "status", { palette: "switch" });
    expect(drawCell({ text: "Enabled", status: "enabled" }, status, { palette: "health" }))
      .toContain(`background-color:${statusColor("ok", "health")}`);
    expect(drawCell("enabled", status, { palette: "health" })).toContain(`background-color:${statusColor("ok", "health")}`);
    expect(drawCell("ok", col("status", "Status", "status"), { palette: "health" }))
      .toContain(`background-color:${statusColor("ok", "health")}`);
    expect(drawCell("enabled", col("status", "Status", "status"), { palette: "health" })).not.toContain("xm-xbot-status-dot");
  });

  it("says an empty cell in its column's words, else the table's dash, and a nought is no empty cell", () => {
    const lastRun = col("last_run", "Last run", "time", { empty_text: "No record" });
    expect(drawCell(null, lastRun)).toContain(">No record<");
    expect(drawCell(undefined, lastRun)).toContain(">No record<");
    expect(drawCell(null, col("last_run", "Last run", "time"))).toContain(">–<");
    expect(drawCell(0, col("errors", "Errors", "number", { empty_text: "No record" }))).toContain(">0<");
    expect(drawCell(false, col("on", "On", "text", { empty_text: "No record" }))).toContain(">no<");
  });

  it("shows a number with the decimals of its measure's definition and keeps its exact value on hover", () => {
    const cpu = (precision?: number) => col("cpu", "CPU", "number", { unit: "%", precision });
    expect(drawCell(36.36, cpu(1))).toContain('title="36.36">36.4<');
    expect(drawCell(36.36, cpu(0))).toContain('title="36.36">36<');
    expect(drawCell(2, cpu(2))).toContain(">2.00<");
    expect(drawCell(36.36, cpu())).toContain(">36.36<");
    expect(drawCell(1234.56, cpu())).toContain(">1,234.6<");
    expect(drawCell(Date.UTC(2026, 8, 23, 23, 0), col("at", "At", "time", { precision: 1 }), { timezone: ZONE }))
      .toContain(">2026-09-24 01:00<");
  });

  it("heads a column with NG's key when it has no label, and with its label when it has one", () => {
    expect(columnHeadText(col("power", " ", "number", { unit: "W" }))).toBe("power (W)");
    expect(columnHeadText(col("power", "", "number"))).toBe("power");
    expect(columnHeadText(col("power", "Power", "number", { unit: "W" }))).toBe("Power (W)");
  });
});

describe("the details a row opens to", () => {
  it("hold the columns kept for the details and every name behind a list that says more than its cell", () => {
    const lines = rowDetails(REPORT_ROW, REPORT_COLUMNS);
    expect(lines.map((line) => [line.column.key, line.list])).toEqual([["recipients", true], ["shared", true]]);
    const html = renderToStaticMarkup(createElement(RowDetails, { lines, palette: null, timezone: ZONE }));
    expect(html).toContain(">Recipient groups</dt>");
    expect(html).toContain(">Test_mail<");
    expect(html).toContain("> · 1 address</span>");
    expect(html).toContain(">Shared with</dt>");
    for (const name of ["lukas", "ops", "backup", "network"]) {
      expect(html).toContain(`>${name}<`);
    }
    expect(html).toContain('href="/configuration/users/groups"');
  });

  it("are offered by a small button at the start of a row, closed until pressed", () => {
    const html = drawTable(REPORT_COLUMNS, [REPORT_ROW]);
    expect(html).toContain('aria-label="Show the details of this row"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("xm-xbot-table-details");
  });

  it("are not offered for a row they would say nothing more about, nor by a table without any", () => {
    const plain: XbotCell[] = [
      { text: "ReportMorpheus", link: "/reporter/report/91aa" }, "91aa", { text: `every day at 01:00 (${ZONE})`, timezone: ZONE },
      { text: "Enabled", status: "enabled" }, { text: "Test_mail", items: [{ text: "Test_mail" }], more: 0 }, null, null, null,
    ];
    expect(rowDetails(plain, REPORT_COLUMNS)).toEqual([]);
    const both = drawTable(REPORT_COLUMNS, [plain, REPORT_ROW]);
    expect(both.match(/aria-label="Show the details of this row"/g)).toHaveLength(1);
    const flat = [col("name", "VM", "link"), col("cpu", "CPU", "number", { unit: "%" })];
    expect(tableHasDetails(flat)).toBe(false);
    expect(drawTable(flat, [[{ text: "vm-01" }, 12]])).not.toContain("xm-xbot-cell-open");
  });

  it("say an empty column kept for them only when the column gives it words", () => {
    const columns = [col("name", "Report", "link"), col("period", "Period", "text", { show: "detail", empty_text: "Not set" })];
    const lines = rowDetails([{ text: "Repo_01" }, null], columns);
    expect(lines).toHaveLength(1);
    expect(renderToStaticMarkup(createElement(RowDetails, { lines, palette: null, timezone: null }))).toContain(">Not set<");
    const silent = [col("name", "Report", "link"), col("period", "Period", "text", { show: "detail" })];
    expect(rowDetails([{ text: "Repo_01" }, null], silent)).toEqual([]);
  });

  it("say a time in full with its date and zone, where the row says it short", () => {
    const at = Date.UTC(2026, 8, 23, 23, 0);
    const columns = [col("name", "Report", "link"), col("created", "Created", "time", { show: "detail" }), col("last", "Last run", "time")];
    const row: XbotCell[] = [{ text: "Repo_01" }, { text: "Sep 24 01:00", time: at }, { text: "Sep 24 01:00", time: at }];
    const details = renderToStaticMarkup(createElement(RowDetails, { lines: rowDetails(row, columns), palette: null, timezone: ZONE }));
    expect(details).toContain(`>2026-09-24 01:00 (${ZONE})<`);
    const html = drawTable(columns, [row], { window: { label: "today", from: at - 3600000, to: at, timezone: ZONE, assumed: false } });
    // every time of the column is on one day, so the row says the time alone; the hover says it whole
    expect(html).toContain(`title="2026-09-24 01:00 (${ZONE})">01:00<`);
  });

  it("name on hover every name a list cell leaves out", () => {
    expect(namesHover(REPORT_ROW[7])).toBe("lukas, admins, ops, backup, network");
    expect(namesHover(REPORT_ROW[4])).toBeUndefined();
  });
});

describe("Copy and the files", () => {
  it("give a program each cell whole, with NG's own value behind the words", () => {
    expect(exportCellJson(REPORT_ROW[2])).toEqual({ text: `every day at 14:00 (${ZONE})`, timezone: ZONE, raw: SCHEDULE_RAW });
    expect(exportCellJson(REPORT_ROW[4])).toEqual({
      text: "Test_mail", items: [{ text: "Test_mail", note: "1 address" }], raw: RECIPIENTS_RAW,
    });
    expect(exportCellJson(REPORT_ROW[0])).toEqual({ text: "Repo_01", link: "/reporter/report/7c2d" });
    expect((exportCellJson(REPORT_ROW[7]) as { more: number }).more).toBe(3);
    expect(exportCellJson(12.5)).toBe(12.5);
    expect(exportCellJson(null)).toBeNull();
    expect(exportCellJson(undefined)).toBeNull();
  });

  it("carry in the clipboard and the CSV file every column that has words, and ids and structures only in JSON", () => {
    expect(REPORT_COLUMNS.filter(columnInFiles).map((column) => column.key))
      .toEqual(["name", "schedule", "status", "recipients", "last_run", "shared"]);
    expect(columnInFiles(col("sharing", "Sharing", "text", { show: "export" }))).toBe(true);
    expect(columnInFiles(null)).toBe(true);
  });
});
