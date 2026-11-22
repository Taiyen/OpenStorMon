import {
  XbotCell, XbotDataPage, XbotDataPageError, XbotDataPageRequest, XbotDataRef, XbotMessage, XbotTableBlock,
} from "@dto/pyxbot-agent.dto";
import { describe, expect, it } from "vitest";
import allBlocks from "./__fixtures__/message-all-blocks.json";
import { XbotLoadPage } from "../agent/host";
import { firstRows, readAllPoints, readNextRows, retryRows, rowQuery } from "../agent/pages";

const MESSAGE = allBlocks as unknown as XbotMessage;
const THREAD = MESSAGE.thread_id;
const TABLE = MESSAGE.blocks.find((block) => block.type === "table") as XbotTableBlock;
const REF = TABLE.config.data_ref;
const CHECKED = 1790237705000;

function rowsFrom(offset: number, count: number): XbotCell[][] {
  return Array.from({ length: count }, (_, index) => [`vm ${offset + index + 1}`, offset + index]);
}

/** A stored result of 57 rows, served the way the service serves it. */
function storedRows(asked: [string, string, XbotDataPageRequest][]): XbotLoadPage {
  return (threadId, ref, query) => {
    asked.push([threadId, ref, query]);
    const count = Math.max(0, Math.min(query.limit, 57 - query.offset));
    const next = query.offset + count >= 57 ? null : query.offset + count;
    const page: XbotDataPage = {
      schema_version: "agent.data-page/1", ref, kind: "rows", offset: query.offset, limit: query.limit, total: 57,
      next_offset: next, state: "present", rows: rowsFrom(query.offset, count), access_checked_at: CHECKED,
    };
    return Promise.resolve(page);
  };
}

describe("a table's further rows", () => {
  it("are asked for after the inline ones, a page at a time, until the last", async () => {
    const asked: [string, string, XbotDataPageRequest][] = [];
    const load = storedRows(asked);
    let pages = firstRows(TABLE.config);
    expect(pages.rows).toHaveLength(6);
    expect(rowQuery(pages, REF)).toEqual({ offset: 6, limit: 25, series_index: null });

    pages = await readNextRows(pages, REF, THREAD, load);
    pages = await readNextRows(pages, REF, THREAD, load);
    pages = await readNextRows(pages, REF, THREAD, load);
    expect(asked).toEqual([
      [THREAD, "r_2", { offset: 6, limit: 25, series_index: null }],
      [THREAD, "r_2", { offset: 31, limit: 25, series_index: null }],
      [THREAD, "r_2", { offset: 56, limit: 25, series_index: null }],
    ]);
    expect(pages.rows).toHaveLength(57);
    expect(pages.rows[6]).toEqual(["vm 7", 6]);
    expect(pages.rows[56]).toEqual(["vm 57", 56]);
    expect(pages.problem).toBeNull();

    // Everything is here: nothing more is asked for.
    expect(rowQuery(pages, REF)).toBeNull();
    await readNextRows(pages, REF, THREAD, load);
    expect(asked).toHaveLength(3);
  });

  it("are not asked for once the stored result is gone, and the table says so", () => {
    const expired: XbotDataRef = { ...REF, state: "expired" };
    const pages = firstRows({ ...TABLE.config, data_ref: expired });
    expect(pages.rows).toHaveLength(6);
    expect(rowQuery(pages, expired)).toBeNull();
    expect(pages.problem).toBe("The rest of the table is no longer kept; ask again to read it anew.");
  });

  it("stop with the reason the service gave, and offer another try only when it may help", async () => {
    const forbidden: XbotDataPageError = {
      schema_version: "agent.data-page/1", error: { code: "forbidden", message: "No access." },
    };
    const refused = await readNextRows(firstRows(TABLE.config), REF, THREAD, () => Promise.resolve(forbidden));
    expect(refused.problem).toContain("can no longer see some of the objects");
    expect(refused.canRetry).toBe(false);
    expect(rowQuery(retryRows(refused), REF)).toBeNull();

    const lost = await readNextRows(firstRows(TABLE.config), REF, THREAD, () => Promise.reject(new Error("offline")));
    expect(lost.problem).toBe("The next rows could not be read.");
    expect(lost.canRetry).toBe(true);
    expect(rowQuery(retryRows(lost), REF)).toEqual({ offset: 6, limit: 25, series_index: null });
  });
});

describe("a chart's further points", () => {
  it("takes a page larger than one call can spread, point by point", async () => {
    const many: [number, number][] = Array.from({ length: 200000 }, (_, at) => [at, at]);
    const series: XbotDataRef = { ref: "r_5", kind: "points", total: many.length, series_index: 0, page_size: 1000, state: "present" };
    const load: XbotLoadPage = (_threadId, ref, query) => Promise.resolve({
      schema_version: "agent.data-page/1", ref, kind: "points", offset: query.offset, limit: query.limit, total: many.length,
      next_offset: null, state: "present", points: many, access_checked_at: CHECKED,
    } as XbotDataPage);
    // counter-example: list.push(...page) throws a RangeError for a page this long
    const read = await readAllPoints(THREAD, series, load);
    expect(read.points).toHaveLength(200000);
    expect(read.complete).toBe(true);
  });

  it("are read from the first point to the last before the chart is drawn again", async () => {
    const series: XbotDataRef = { ref: "r_4", kind: "points", total: 5, series_index: 0, page_size: 3, state: "present" };
    const stored: [number, number | null][] = [[0, 1], [1, 2], [2, null], [3, 4], [4, 5]];
    const asked: XbotDataPageRequest[] = [];
    const load: XbotLoadPage = (_threadId, ref, query) => {
      asked.push(query);
      const got = stored.slice(query.offset, query.offset + query.limit);
      const next = query.offset + got.length >= stored.length ? null : query.offset + got.length;
      const page: XbotDataPage = {
        schema_version: "agent.data-page/1", ref, kind: "points", offset: query.offset, limit: query.limit, total: 5,
        next_offset: next, state: "present", points: got, access_checked_at: CHECKED,
      };
      return Promise.resolve(page);
    };
    const read = await readAllPoints(THREAD, series, load);
    expect(asked).toEqual([{ offset: 0, limit: 3, series_index: 0 }, { offset: 3, limit: 3, series_index: 0 }]);
    expect(read).toEqual({ points: stored, complete: true, problem: null });
  });
});
