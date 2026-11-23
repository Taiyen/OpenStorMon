import { XbotCell, XbotColumn, XbotTableBlock } from "@dto/pyxbot-agent.dto";
import { describe, expect, it } from "vitest";
import composerCells from "./__fixtures__/composer-cells.json";
import { cellOut, tableExport } from "../agent/exportData";

/** The JSON export gets every cell's value whole; the CSV file and the clipboard get only what a person reads, ids and structures left out. */

const cells = composerCells.cells;
const SCHEDULE = cells.schedule.cell as XbotCell;
const NAMES = cells.names.cell as XbotCell;
const STRUCTURE = cells.structure.cell as XbotCell;

function col(key: string, label: string, kind: XbotColumn["kind"], more: Partial<XbotColumn> = {}): XbotColumn {
  return { key, label, unit: null, unit_key: null, kind, ...more };
}

const COLUMNS: XbotColumn[] = [
  col("name", "Report", "link"),
  col("report_id", "Id", "id"),
  col("schedule", "Schedule", "schedule"),
  col("recipients", "Recipient groups", "names"),
  col("contents", "Contents", "json", { show: "export" }),
  col("range", "Time range", "text"),
  col("owner", "Owner", "text"),
];

const ROW: XbotCell[] = [
  { text: "Repo_01", link: "/reporter/report/7c2d", key: "7c2d9e40-1b7a-4f55-9a57-3e1f0c2d4b61" },
  "7c2d9e40-1b7a-4f55-9a57-3e1f0c2d4b61",
  SCHEDULE,
  NAMES,
  { text: "in the JSON export", raw: { items: ["cpu", "memory"], period: "last_month" } },
  STRUCTURE,
  "lukas",
];

function block(): XbotTableBlock {
  return {
    id: "b_1", type: "table", state: "ready", title: "Reports with a daily schedule", fallback_text: "", claim_ids: [],
    badges: [], error: null, tone: null,
    config: {
      columns: COLUMNS, rows_inline: [ROW], data_ref: { ref: "r_1", kind: "rows", total: 1, series_index: null, page_size: 25, state: "present" },
      total_rows: 1, order: null, status_palette: null, collapsed: false, window: null,
    },
  } as unknown as XbotTableBlock;
}

describe("a table's exports", () => {
  it("give the JSON export every cell whole, NG's own value behind the words included", async () => {
    const exp = await tableExport(block(), { threadId: "t", loadPage: undefined });
    const row = (exp.json.rows as Record<string, Record<string, unknown>>[])[0];
    expect(row.contents.raw).toEqual({ items: ["cpu", "memory"], period: "last_month" });
    expect(row.range.raw).toEqual(cells.structure.input);
    expect(row.schedule).toEqual({ text: "every day at 14:00 (Europe/Prague)", timezone: "Europe/Prague", raw: cells.schedule.input });
    expect((row.recipients.items as unknown[]).length).toBe(2);
    expect(row.recipients.raw).toEqual(cells.names.input);
    expect(row.name.key).toBe("7c2d9e40-1b7a-4f55-9a57-3e1f0c2d4b61");
    expect(row.name.link).toBe("/reporter/report/7c2d");
  });

  it("leave ids and structures out of the CSV file and the clipboard, and never write the pointer as a value", async () => {
    const exp = await tableExport(block(), { threadId: "t", loadPage: undefined });
    expect(exp.header).toEqual(["Report", "Schedule", "Recipient groups", "Time range", "Owner"]);
    const [row] = exp.rows;
    expect(row).toEqual(["Repo_01", "every day at 14:00 (Europe/Prague)", "Test_mail, Ops", null, "lukas"]);
    expect(JSON.stringify(exp.rows)).not.toContain("in the JSON export");
  });

  it("counter-example: a plain value of a plain column is exported as it always was", () => {
    expect(cellOut("lukas", col("owner", "Owner", "text"), null)).toBe("lukas");
    expect(cellOut(12.5, col("cpu", "CPU", "number"), null)).toBe(12.5);
    expect(cellOut({ text: "Repo_01", link: "/reporter/report/7c2d" }, col("name", "Report", "link"), null)).toBe("Repo_01");
    // A schedule and a list of names are said in words, so their words are the value in a file.
    expect(cellOut(SCHEDULE, col("schedule", "Schedule", "schedule"), null)).toBe("every day at 14:00 (Europe/Prague)");
    expect(cellOut(NAMES, col("recipients", "Recipients", "names"), null)).toBe("Test_mail, Ops");
  });
});
