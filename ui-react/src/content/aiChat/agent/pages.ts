import {
  XbotCell, XbotColumn, XbotDataPage, XbotDataPageError, XbotDataPageErrorCode, XbotDataPageRequest, XbotDataRef, XbotDataState,
  XbotPoint, XbotTableConfig,
} from "@dto/pyxbot-agent.dto";
import { useEffect, useEffectEvent } from "react";
import { isFiniteNumber } from "./format";
import { XbotLoadPage } from "./host";

// Bulk data behind a block is paged in via loadPage; only the first page ships inline.

/** The largest page the service serves. */
export const PAGE_LIMIT_MAX = 1000;

/** A chart stops reading after this many points of one series and says so. */
export const CHART_POINTS_MAX = 20000;

export function pageLimit(pageSize: number | null | undefined): number {
  if (!isFiniteNumber(pageSize)) {
    return 100;
  }
  return Math.min(PAGE_LIMIT_MAX, Math.max(1, Math.floor(pageSize)));
}

export function isPageError(answer: XbotDataPage | XbotDataPageError | null | undefined): answer is XbotDataPageError {
  return Boolean(answer) && typeof answer === "object" && "error" in answer && Boolean(answer.error);
}

export function restGoneText(state: XbotDataState | null | undefined, what: string): string {
  return state === "purged"
    ? `The rest of the ${what} was removed; ask again to read it anew.`
    : `The rest of the ${what} is no longer kept; ask again to read it anew.`;
}

export function pageErrorText(code: XbotDataPageErrorCode, what: string): string {
  if (code === "expired" || code === "purged" || code === "unknown_ref") {
    return restGoneText(code === "purged" ? "purged" : "expired", what);
  }
  if (code === "forbidden") {
    return `You can no longer see some of the objects in this ${what}, so the rest is not shown.`;
  }
  if (code === "thread_not_found") {
    return `This conversation is no longer kept, so the rest of the ${what} cannot be read.`;
  }
  return `The rest of the ${what} could not be read.`;
}

export interface RowPages {
  rows: XbotCell[][];
  /** Row index in the whole result where rows[0] sits; absent means 0. */
  start?: number;
  total: number;
  nextOffset: number | null;
  problem: string | null;
  /** True when the failure was the connection, so asking again may help. */
  canRetry: boolean;
}

/** The table's own offset, or 0 if not a positive integer. */
export function tableOffset(config: XbotTableConfig | null | undefined): number {
  const offset = config?.offset;
  return typeof offset === "number" && Number.isInteger(offset) && offset > 0 ? offset : 0;
}

export function startOf(pages: RowPages): number {
  return typeof pages.start === "number" && pages.start > 0 ? pages.start : 0;
}

function endOf(pages: RowPages): number {
  return startOf(pages) + pages.rows.length;
}

// Rows continue from the block's own offset, never restart at row 0.
export function firstRows(config: XbotTableConfig): RowPages {
  const rows = Array.isArray(config.rows_inline) ? config.rows_inline : [];
  const start = tableOffset(config);
  const total = Math.max(typeof config.total_rows === "number" ? config.total_rows : 0, start + rows.length);
  if (start + rows.length >= total) {
    return { rows, start, total, nextOffset: null, problem: null, canRetry: false };
  }
  const state = config.data_ref?.state;
  if (state !== "present") {
    return { rows, start, total, nextOffset: null, problem: restGoneText(state, "table"), canRetry: false };
  }
  return { rows, start, total, nextOffset: start + rows.length, problem: null, canRetry: false };
}

// Full result from row 0, for "Show all"/Copy/export; falls back to what's already loaded if the rest expired.
export function rowsFromStart(config: XbotTableConfig): RowPages {
  const first = firstRows(config);
  if (startOf(first) === 0) {
    return first;
  }
  const state = config.data_ref?.state;
  if (state !== "present") {
    return { ...first, nextOffset: null, problem: first.problem ?? restGoneText(state, "table"), canRetry: false };
  }
  return { rows: [], start: 0, total: first.total, nextOffset: 0, problem: null, canRetry: false };
}

export function canShowFromStart(config: XbotTableConfig, pages: RowPages, readable: boolean): boolean {
  return readable && startOf(pages) > 0 && config.data_ref?.state === "present";
}

export function rowQuery(pages: RowPages, dataRef: XbotDataRef): XbotDataPageRequest | null {
  if (pages.nextOffset === null || pages.problem !== null || !dataRef) {
    return null;
  }
  return { offset: pages.nextOffset, limit: pageLimit(dataRef.page_size), series_index: dataRef.series_index ?? null };
}

export function withRowPage(pages: RowPages, query: XbotDataPageRequest, answer: XbotDataPage | XbotDataPageError): RowPages {
  if (isPageError(answer)) {
    return { ...pages, nextOffset: null, problem: pageErrorText(answer.error.code, "table"), canRetry: false };
  }
  if (answer?.state !== "present") {
    return { ...pages, nextOffset: null, problem: restGoneText(answer?.state, "table"), canRetry: false };
  }
  if (answer.offset !== query.offset || query.offset !== endOf(pages)) {
    // A page that does not continue where the table ends would put rows in the wrong place.
    return withRowFailure(pages);
  }
  const got = Array.isArray(answer.rows) ? answer.rows : [];
  const rows = pages.rows.concat(got);
  const start = startOf(pages);
  const total = Math.max(typeof answer.total === "number" ? answer.total : pages.total, start + rows.length);
  const more = answer.next_offset !== null && got.length > 0 && start + rows.length < total;
  return { rows, start, total, nextOffset: more ? start + rows.length : null, problem: null, canRetry: false };
}

export function withRowFailure(pages: RowPages): RowPages {
  return { ...pages, problem: "The next rows could not be read.", canRetry: true };
}

export function retryRows(pages: RowPages): RowPages {
  return pages.canRetry ? { ...pages, problem: null, canRetry: false } : pages;
}

// Never rejects: a failed read is folded in as a problem instead of throwing.
export async function readNextRows(
  pages: RowPages,
  dataRef: XbotDataRef,
  threadId: string,
  load: XbotLoadPage,
  signal?: AbortSignal,
): Promise<RowPages> {
  const query = rowQuery(pages, dataRef);
  if (!query) {
    return pages;
  }
  try {
    const answer = await load(threadId, dataRef.ref, query, signal);
    return withRowPage(pages, query, answer);
  } catch {
    return withRowFailure(pages);
  }
}

/** An export stops reading rows after this many and says so in the file. */
export const EXPORT_ROWS_MAX = 50000;

export interface RowsRead extends RowPages {
  /** The columns the pages came with; a list read from its first row has no other source of them. */
  columns: XbotColumn[] | null;
  /** True when reading stopped at the limit with rows still left behind. */
  capped: boolean;
}

// Repeats the table's paging step at max page size until done, failed, or capped; never rejects.
export async function readAllRows(
  from: RowPages,
  dataRef: XbotDataRef,
  threadId: string,
  load: XbotLoadPage,
  signal?: AbortSignal,
  max: number = EXPORT_ROWS_MAX,
): Promise<RowsRead> {
  let columns: XbotColumn[] | null = null;
  const reading: XbotLoadPage = async (thread, ref, query, stop) => {
    const answer = await load(thread, ref, query, stop);
    if (!columns && !isPageError(answer) && Array.isArray(answer?.columns)) {
      columns = answer.columns;
    }
    return answer;
  };
  const whole: XbotDataRef = { ...dataRef, page_size: PAGE_LIMIT_MAX };
  let pages = from;
  while (pages.rows.length < max) {
    const next = await readNextRows(pages, whole, threadId, reading, signal);
    if (next === pages) {
      break;
    }
    pages = next;
  }
  const left = pages.nextOffset !== null && pages.problem === null;
  if (pages.rows.length > max || (pages.rows.length === max && left)) {
    return { ...pages, rows: pages.rows.slice(0, max), nextOffset: null, columns, capped: true };
  }
  return { ...pages, columns, capped: false };
}

export interface PointsRead {
  points: XbotPoint[];
  complete: boolean;
  problem: string | null;
}

// Reads the whole series up front; a partial series would draw a misleadingly short time range.
export async function readAllPoints(
  threadId: string,
  dataRef: XbotDataRef,
  load: XbotLoadPage,
  signal?: AbortSignal,
): Promise<PointsRead> {
  const { list, ...read } = await readWholeList(threadId, dataRef, load, signal, (page) => page.points, CHART_POINTS_MAX, "points", {
    gone: (state) => restGoneText(state, "series"),
    failed: (code) => pageErrorText(code, "series"),
    stalled: "The rest of the series did not come.",
  });
  return { points: list, ...read };
}

/** A heatmap stops reading after this many objects and says so. */
export const ITEMS_MAX = 10000;

export interface ItemsRead {
  /** Rows read, in the order the service keeps them. */
  items: Record<string, unknown>[];
  complete: boolean;
  problem: string | null;
}

export function itemsProblemText(code: XbotDataPageErrorCode | XbotDataState | null | undefined): string {
  if (code === "expired" || code === "purged" || code === "unknown_ref") {
    return "The values per object are no longer kept; ask again to draw the heatmap.";
  }
  if (code === "forbidden") {
    return "You can no longer see some of these objects, so their values are not shown.";
  }
  if (code === "thread_not_found") {
    return "This conversation is no longer kept, so the values per object cannot be read.";
  }
  return "The values per object could not be read.";
}

// Reads every object up front; a partial set would look like the whole distribution.
export async function readAllItems(
  threadId: string,
  dataRef: XbotDataRef,
  load: XbotLoadPage,
  signal?: AbortSignal,
): Promise<ItemsRead> {
  const { list, ...read } = await readWholeList(threadId, dataRef, load, signal, (page) => page.items, ITEMS_MAX, "objects", {
    gone: itemsProblemText,
    failed: itemsProblemText,
    stalled: "Not all values per object came.",
  });
  return { items: list, ...read };
}

// Every page of a stored list from its start, until the service says it is done, a page fails, or `max` of them
// (`noun`) are read. The words say why it stopped short: the list gone by its state, a failed page, a page that
// brought nothing or did not move on.
async function readWholeList<T>(
  threadId: string,
  dataRef: XbotDataRef,
  load: XbotLoadPage,
  signal: AbortSignal | undefined,
  take: (page: XbotDataPage) => T[] | null | undefined,
  max: number,
  noun: string,
  words: { gone: (state: XbotDataState | null | undefined) => string; failed: (code: XbotDataPageErrorCode) => string; stalled: string },
): Promise<{ list: T[]; complete: boolean; problem: string | null }> {
  if (dataRef.state !== "present") {
    return { list: [], complete: false, problem: words.gone(dataRef.state) };
  }
  const list: T[] = [];
  let offset = 0;
  while (list.length < max) {
    const query = { offset, limit: pageLimit(dataRef.page_size), series_index: dataRef.series_index ?? null };
    const answer = await load(threadId, dataRef.ref, query, signal);
    if (isPageError(answer)) {
      return { list, complete: false, problem: words.failed(answer.error.code) };
    }
    if (answer?.state !== "present") {
      return { list, complete: false, problem: words.gone(answer?.state) };
    }
    const got = take(answer);
    const page = Array.isArray(got) ? got : [];
    // one by one: a page is the service's to size, and spread into one call it could be more arguments than fit
    for (const one of page) {
      list.push(one);
    }
    if (answer.next_offset === null) {
      return { list, complete: true, problem: null };
    }
    if (page.length === 0 || answer.next_offset <= offset) {
      return { list, complete: false, problem: words.stalled };
    }
    offset = answer.next_offset;
  }
  return { list, complete: false, problem: `Only the first ${list.length.toLocaleString("en-US")} ${noun} are drawn.` };
}

/**
 * Reads while a block is shown and `needed` holds, again when `key` changes; the read is stopped once the block
 * goes away or no longer needs it. `read` always sees the latest render, and a new `read` alone starts no new read.
 */
export function useReadWhile(needed: boolean, key: unknown, read: (signal: AbortSignal) => void): void {
  const start = useEffectEvent(read);
  useEffect(() => {
    if (!needed) {
      return undefined;
    }
    const aborter = new AbortController();
    start(aborter.signal);
    return () => aborter.abort();
  }, [needed, key]);
}
