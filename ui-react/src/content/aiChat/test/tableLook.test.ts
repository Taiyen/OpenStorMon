import { XbotCell, XbotColumn } from "@dto/pyxbot-agent.dto";
import { describe, expect, it } from "vitest";
import { XbotLoadPage } from "../agent/host";
import { firstRows } from "../agent/pages";
import {
  barColumnIndex, columnDecimals, compareCells, isRanking, quietOkColumn, readAllRows, sameDayColumn, sortCells, sortedOrder, SORT_ROWS_MAX,
} from "../agent/tableLook";

const column = (kind: XbotColumn["kind"], unit: string | null = null, more: Partial<XbotColumn> = {}): XbotColumn =>
  ({ key: kind, label: kind, kind, unit, unit_key: null, ...more });
const at = (hour: number, day = 24) => Date.UTC(2026, 8, day, hour, 10);

describe("the proposed table reads its columns", () => {
  it("says the time alone when every time of a column is on one day", () => {
    expect(sameDayColumn(column("time"), [[at(8)], [at(10)], [null]], 0, "Etc/UTC")).toBe(true);
    expect(sameDayColumn(column("time"), [[at(8)], [at(10, 25)]], 0, "Etc/UTC")).toBe(false);
    expect(sameDayColumn(column("number"), [[at(8)], [at(10)]], 0, "Etc/UTC")).toBe(false);
  });

  it("gives a numeric column one count of decimals: none for whole numbers, one from 10 up, two below", () => {
    const rows = (values: number[]): XbotCell[][] => values.map((value) => [value]);
    expect(columnDecimals(column("number", "%"), rows([25, 22.4, 19.75, 3.25]), 0)).toBe(1);
    expect(columnDecimals(column("number"), rows([0.25, 0.4, 3.125]), 0)).toBe(2);
    expect(columnDecimals(column("number"), rows([25, 12, 3]), 0)).toBe(0);
    // a precision of its own, a stepped unit or a single value is left as it is
    expect(columnDecimals(column("number", null, { precision: 3 }), rows([1.5, 2.25]), 0)).toBeNull();
    expect(columnDecimals(column("number", null, { unit_key: "bytes" }), rows([1.5, 2.25]), 0)).toBeNull();
    expect(columnDecimals(column("number"), rows([1.5]), 0)).toBeNull();
  });

  it("draws a bar in the first column of percentages between 0 and 100", () => {
    const columns = [column("link"), column("number", "GiB"), column("number", "%")];
    expect(barColumnIndex(columns, [[null, 4, 25], [null, 9, 12]], [0, 1, 2])).toBe(2);
    expect(barColumnIndex(columns, [[null, 4, 140], [null, 9, 12]], [0, 1, 2])).toBeNull();
  });

  it("numbers a ranking, and quiets ok where it is the rule", () => {
    expect(isRanking("average CPU, highest first")).toBe(true);
    expect(isRanking("in the order NG listed them")).toBe(false);
    expect(quietOkColumn(column("status"), [["ok"], ["ok"], ["warning"]], 0)).toBe(true);
    expect(quietOkColumn(column("status"), [["warning"], ["critical"], ["ok"]], 0)).toBe(false);
  });

  it("sorts numbers as numbers, names as names, and empty cells last", () => {
    const cells: XbotCell[] = [10, null, 9, 100];
    expect([...cells].sort(compareCells)).toEqual([9, 10, 100, null]);
    const names: XbotCell[] = [{ text: "web10" }, { text: "web9" }, { text: "app01" }];
    expect([...names].sort(compareCells).map((cell) => (cell as { text: string }).text)).toEqual(["app01", "web9", "web10"]);
  });

  it("gives a column of a hundred thousand numbers its decimals without overflowing the stack", () => {
    // counter-example: Math.max(...values) throws a RangeError for this many values
    const many: XbotCell[][] = Array.from({ length: 200000 }, (_, at) => [at + 0.5]);
    expect(columnDecimals(column("number"), many, 0)).toBe(1);
  });

  it("orders names as localeCompare did, quickly enough to sort thousands of rows on a click", () => {
    const names = Array.from({ length: 5000 }, (_, at) => `Vm-${(at * 7919) % 5000} ${["éta", "Eta", "web9", "web10", "ä"][at % 5]}`);
    const rows: XbotCell[][] = names.map((name) => [{ text: name }]);
    const asBefore = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
    const started = performance.now();
    const order = sortedOrder(rows, 0, false);
    const took = performance.now() - started;
    const baseStarted = performance.now();
    const before = [...names].sort(asBefore);
    const baseTook = performance.now() - baseStarted;
    expect(order.map((at) => names[at])).toEqual(before);
    expect(sortedOrder(rows, 0, true).map((at) => names[at])).toEqual([...names].sort((a, b) => -asBefore(a, b)));
    // counter-example: localeCompare per pair (the sort before) takes about 400 ms for these rows; one collator a few
    expect(took).toBeLessThan(baseTook / 3);
  });

  it("puts empty cells last also when sorted highest first", () => {
    const cells: XbotCell[] = [10, null, 9, { text: "" }, 100];
    expect([...cells].sort((a, b) => sortCells(a, b, true))).toEqual([100, 10, 9, null, { text: "" }]);
    expect([...cells].sort((a, b) => sortCells(a, b, false))).toEqual([9, 10, 100, null, { text: "" }]);
  });
});

describe("reading every row for a sort", () => {
  const all: XbotCell[][] = Array.from({ length: 57 }, (_, at) => [`vm-${at}`, at]);
  const config = (inline: number, offset = 0) => ({
    columns: [column("text"), column("number")],
    rows_inline: all.slice(offset, offset + inline),
    offset,
    data_ref: { ref: "r_1", kind: "rows" as const, total: 57, series_index: null, page_size: 25, state: "present" as const },
    total_rows: 57, order: null, status_palette: null, collapsed: false, window: null,
  });
  const service = () => {
    const asked: number[] = [];
    const load = (_thread: string, ref: string, query: { offset: number; limit: number }) => {
      asked.push(query.offset);
      const next = query.offset + query.limit < all.length ? query.offset + query.limit : null;
      return Promise.resolve({
        schema_version: "agent.data-page/1", ref, kind: "rows", offset: query.offset, limit: query.limit, total: all.length,
        next_offset: next, state: "present", access_checked_at: 0, rows: all.slice(query.offset, query.offset + query.limit),
      });
    };
    return { asked, load: load as unknown as XbotLoadPage };
  };

  it("reads page by page until the whole result is held", async () => {
    const table = config(6);
    const { asked, load } = service();
    const read = await readAllRows(table, firstRows(table), "t", load);
    expect(read.rows).toHaveLength(57);
    expect(read.rows[56]).toEqual(["vm-56", 56]);
    expect(asked[0]).toBe(6);
  });

  it("starts from row 0 when the table came as a later page", async () => {
    const table = config(6, 20);
    const { asked, load } = service();
    const read = await readAllRows(table, firstRows(table), "t", load);
    expect(asked[0]).toBe(0);
    expect(read.rows).toHaveLength(57);
    expect(read.rows[0]).toEqual(["vm-0", 0]);
  });

  it("stops reading once the table is gone (its signal aborted)", async () => {
    const table = config(6);
    const { asked, load } = service();
    const aborter = new AbortController();
    const stopping = ((thread: string, ref: string, query: { offset: number; limit: number }, signal?: AbortSignal) => {
      // the table closes while the first page is on its way
      aborter.abort();
      return (load as unknown as (...args: unknown[]) => Promise<unknown>)(thread, ref, query, signal);
    }) as unknown as XbotLoadPage;
    const read = await readAllRows(table, firstRows(table), "t", stopping, aborter.signal);
    // counter-example: without a signal (as the sort called it) it read on to the last page
    expect(asked).toEqual([6]);
    expect(read.rows.length).toBeLessThan(57);
  });

  it("reads nothing for a table it already holds whole", async () => {
    const table = { ...config(57), data_ref: { ...config(57).data_ref } };
    const { asked, load } = service();
    await readAllRows(table, firstRows(table), "t", load);
    expect(asked).toEqual([]);
    expect(SORT_ROWS_MAX).toBe(1000);
  });
});
