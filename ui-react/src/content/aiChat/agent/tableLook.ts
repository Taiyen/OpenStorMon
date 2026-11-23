import { STATUS } from "@const/healthStatus.constants";
import { XbotCell, XbotCellObject, XbotColumn, XbotNamedItem, XbotStatusPalette, XbotTableConfig } from "@dto/pyxbot-agent.dto";
import { amountText, cellText, clockParts, columnHead, isFiniteNumber, isSteppedUnit, labelOrKey, timeText } from "./format";
import { XbotLoadPage } from "./host";
import { readNextRows, rowQuery, RowPages, rowsFromStart, startOf } from "./pages";
import { inAppPath } from "./parts";

// How a table reads its columns and cells: where a column is shown, what a cell says, and what a column can
// say shorter or plainer once all of its values are known. Every rule here reads the rows the table holds.

// Column kind/place is declared by the tool, not guessed from the value; raw data is never drawn directly.
export type XbotColumnPlace = "row" | "detail" | "export";

// Never shown in a row/detail: id backs a link, json-only structures go to the export instead.
const EXPORT_ONLY_KINDS: ReadonlySet<string> = new Set(["id", "json"]);

export function columnPlace(column: XbotColumn | null | undefined): XbotColumnPlace {
  if (!column) {
    return "row";
  }
  if (EXPORT_ONLY_KINDS.has(column.kind)) {
    return "export";
  }
  return column.show === "detail" || column.show === "export" ? column.show : "row";
}

// ids, raw structures, and detail/export-only columns are never drawn in the rows.
export function rowColumnIndexes(columns: XbotColumn[], width: number): number[] {
  const shown: number[] = [];
  for (let index = 0; index < width; index += 1) {
    if (columnPlace(columns[index]) === "row") {
      shown.push(index);
    }
  }
  return shown;
}

export function tableHasDetails(columns: XbotColumn[]): boolean {
  return columns.some((column) => {
    const place = columnPlace(column);
    return place === "detail" || (place === "row" && column?.kind === "names");
  });
}

// Stepped units (bytes) show no unit in the head since each cell states its own ("78.3 GiB").
export function columnHeadText(column: XbotColumn): string {
  const unit = isSteppedUnit(column.unit_key) ? null : column.unit;
  return columnHead({ label: labelOrKey(column.label, column.key), unit });
}

function isCellObject(cell: XbotCell | undefined): cell is XbotCellObject {
  return typeof cell === "object" && cell !== null;
}

function said(text: unknown): string {
  return typeof text === "string" ? text.trim() : "";
}

export function typedCellWords(cell: XbotCellObject): string {
  return said(cell.text) || said(cell.status);
}

export function isEmptyCell(cell: XbotCell | undefined): boolean {
  if (cell === null || cell === undefined || cell === "") {
    return true;
  }
  if (isCellObject(cell)) {
    return !typedCellWords(cell) && typeof cell.time !== "number";
  }
  return false;
}

export function emptyText(column: XbotColumn | null | undefined): string | null {
  return said(column?.empty_text) || null;
}

export function columnPalette(column: XbotColumn | null | undefined, blockPalette: XbotStatusPalette | null | undefined): XbotStatusPalette | null {
  return column?.palette ?? blockPalette ?? null;
}

export function plainCellText(cell: string | number | boolean, column: XbotColumn | null, timezone: string | null): string {
  if (typeof cell === "number" && column?.kind !== "time") {
    // the head says the unit of any other column, so only a stepped amount says its own here
    return Number.isFinite(cell) ? amountText(cell, column?.unit_key, null, column?.precision).text : String(cell);
  }
  return cellText(cell, column, timezone);
}

// "2026-09-24 10:00 (Europe/Prague)"
export function fullTimeText(ms: number, timezone: string | null | undefined): string {
  const at = timeText(ms, timezone);
  const zone = said(timezone);
  return at && zone ? `${at} (${zone})` : at;
}

export function scheduleZone(cell: XbotCellObject, column: XbotColumn | null | undefined): string | null {
  return column?.kind === "schedule" ? said(cell.timezone) || null : null;
}

export interface XbotStateLook {
  word: string;
  palette: XbotStatusPalette | null;
  muted: boolean;
}

// Maps a switch state to health colors: enabled reads OK, unknown stays unknown, disabled/paused are muted.
const SWITCH_AS_HEALTH: Readonly<Record<string, string>> = { enabled: STATUS.OK, unknown: STATUS.UNKNOWN };
const SWITCH_MUTED: ReadonlySet<string> = new Set(["disabled", "paused"]);

export function stateLook(word: string, palette: XbotStatusPalette | null | undefined): XbotStateLook {
  if (palette !== "switch") {
    return { word, palette: palette ?? null, muted: false };
  }
  const state = word.trim().toLowerCase();
  if (SWITCH_MUTED.has(state)) {
    return { word, palette: null, muted: true };
  }
  const health = SWITCH_AS_HEALTH[state];
  return health ? { word: health, palette: "health", muted: false } : { word, palette: null, muted: false };
}

export function namedItems(cell: XbotCell | undefined): XbotNamedItem[] {
  if (!isCellObject(cell) || !Array.isArray(cell.items)) {
    return [];
  }
  return cell.items.filter((item) => Boolean(said(item?.text)));
}

// "+ 3 more"; 0 when the cell already names everyone.
export function namesLeftOut(cell: XbotCell | undefined): number {
  const more = isCellObject(cell) ? cell.more : undefined;
  return typeof more === "number" && Number.isInteger(more) && more > 0 ? more : 0;
}

export function namesSayMore(cell: XbotCell | undefined): boolean {
  const items = namedItems(cell);
  if (!items.length) {
    return false;
  }
  return namesLeftOut(cell) > 0 || items.some((item) => Boolean(inAppPath(item.link)) || Boolean(said(item.note)));
}

export interface XbotDetailLine {
  index: number;
  column: XbotColumn;
  cell: XbotCell | undefined;
  /** True when the line lists every named item of the cell. */
  list: boolean;
}

// Also includes "row"-placed cells when their names list says more than the cell text.
export function rowDetails(cells: XbotCell[] | null | undefined, columns: XbotColumn[]): XbotDetailLine[] {
  const row = Array.isArray(cells) ? cells : [];
  const lines: XbotDetailLine[] = [];
  columns.forEach((column, index) => {
    const cell = row[index];
    const place = columnPlace(column);
    if (place === "detail" && (!isEmptyCell(cell) || emptyText(column))) {
      lines.push({ index, column, cell, list: namedItems(cell).length > 0 });
    } else if (place === "row" && namesSayMore(cell)) {
      lines.push({ index, column, cell, list: true });
    }
  });
  return lines;
}

export function namesHover(cell: XbotCell | undefined): string | undefined {
  if (!namesLeftOut(cell)) {
    return undefined;
  }
  const names = namedItems(cell).map((item) => said(item.text));
  return names.length ? names.join(", ") : undefined;
}

// Id/raw-only columns have no reader-facing text, so only the JSON export carries them.
export function columnInFiles(column: XbotColumn | null | undefined): boolean {
  return !column || !EXPORT_ONLY_KINDS.has(column.kind);
}

// Kinds whose cell text already states the value in words (vs. only pointing to it).
const WORDED_KINDS: ReadonlySet<string> = new Set(["schedule", "names"]);

// True when the cell text is just a pointer to the value, not the value itself, so copy/CSV should skip it.
export function valueOnlyInExport(cell: XbotCell | undefined, column: XbotColumn | null | undefined): boolean {
  if (!isCellObject(cell) || cell.raw === undefined) {
    return false;
  }
  return !column || !WORDED_KINDS.has(column.kind);
}

/** Copies the fields that hold words onto `out`; an empty or missing one is left out. */
function withStrings<T extends object>(out: Record<string, unknown>, from: T, fields: readonly (keyof T & string)[]): Record<string, unknown> {
  for (const field of fields) {
    const value = from[field];
    if (typeof value === "string" && value) {
      out[field] = value;
    }
  }
  return out;
}

export function exportCellJson(cell: XbotCell | undefined): unknown {
  if (cell === undefined) {
    return null;
  }
  if (!isCellObject(cell)) {
    return cell;
  }
  const out: Record<string, unknown> = { text: typeof cell.text === "string" ? cell.text : "" };
  if (cell.status) {
    out.status = cell.status;
  }
  if (typeof cell.time === "number") {
    out.time = cell.time;
  }
  withStrings(out, cell, ["item_id", "key", "link", "timezone"]);
  if (Array.isArray(cell.items)) {
    out.items = namedItems(cell).map((item) => withStrings({ text: said(item.text) }, item, ["link", "item_id", "key", "note"]));
  }
  if (namesLeftOut(cell)) {
    out.more = namesLeftOut(cell);
  }
  if (cell.raw !== undefined) {
    out.raw = cell.raw;
  }
  return out;
}

export function timeOf(cell: XbotCell | undefined): number | null {
  if (isFiniteNumber(cell)) {
    return cell;
  }
  return cell && typeof cell === "object" && isFiniteNumber(cell.time) ? cell.time : null;
}

function numberOf(cell: XbotCell | undefined): number | null {
  return isFiniteNumber(cell) ? cell : null;
}

/** True when every time of the column falls on one day: the table then says the time alone ("10:10"). */
export function sameDayColumn(column: XbotColumn, rows: XbotCell[][], index: number, timezone: string | null): boolean {
  if (column.kind !== "time") {
    return false;
  }
  const days = new Set<string>();
  for (const row of rows) {
    const at = timeOf(row?.[index]);
    if (at !== null) {
      days.add(clockParts(at, timezone).date);
    }
  }
  return days.size === 1;
}

/** Decimals as written: 19.75 has two, 25 none. */
function decimalsIn(value: number): number {
  const text = String(value);
  const dot = text.indexOf(".");
  return dot < 0 || text.includes("e") ? 0 : text.length - dot - 1;
}

/**
 * One count of decimal places for a whole numeric column, so its numbers line up: none when every value is
 * whole, one for a column with values of 10 and more, two otherwise. A precision the column states wins; a
 * column whose cells step their own unit (bytes) is left alone. Null when nothing is to be changed.
 */
export function columnDecimals(column: XbotColumn, rows: XbotCell[][], index: number): number | null {
  if (column.kind !== "number" || typeof column.precision === "number" || column.unit_key === "bytes") {
    return null;
  }
  const values = rows.map((row) => numberOf(row?.[index])).filter((value): value is number => value !== null);
  if (values.length < 2) {
    return null;
  }
  if (values.every((value) => decimalsIn(value) === 0)) {
    return 0;
  }
  // a loop, not Math.max(...values): a column of a hundred thousand values would overflow the stack
  let largest = 0;
  for (const value of values) {
    largest = Math.max(largest, Math.abs(value));
  }
  return largest >= 10 ? 1 : 2;
}

/** The first column of percentages between 0 and 100: its cells draw a bar under the number. */
export function barColumnIndex(columns: XbotColumn[], rows: XbotCell[][], shown: number[]): number | null {
  for (const index of shown) {
    const column = columns[index];
    if (column?.kind !== "number" || (column.unit || "").trim() !== "%") {
      continue;
    }
    const values = rows.map((row) => numberOf(row?.[index])).filter((value): value is number => value !== null);
    if (values.length && values.every((value) => value >= 0 && value <= 100)) {
      return index;
    }
  }
  return null;
}

/** A table ordered from the top ("…, highest first"): its rows are a ranking, numbered 1, 2, 3. */
export function isRanking(order: string | null | undefined): boolean {
  return /\b(highest|lowest|largest|smallest|most|least) first\b/i.test(order || "");
}

/** A state column where "ok" is the rule: "ok" is drawn quietly so the exceptions stand out. */
export function quietOkColumn(column: XbotColumn, rows: XbotCell[][], index: number): boolean {
  if (column.kind !== "status") {
    return false;
  }
  const words = rows.map((row) => {
    const cell = row?.[index];
    return typeof cell === "string" ? cell : cell && typeof cell === "object" ? (cell.status || cell.text || "") : "";
  }).filter(Boolean);
  return words.length >= 2 && words.filter((word) => word.toLowerCase() === "ok").length * 2 >= words.length;
}

/**
 * Names in the order localeCompare(…, "en", { numeric: true, sensitivity: "base" }) gives them ("web9" before
 * "web10"), from one collator made once: localeCompare builds one per pair, which made a sort of 5,000 rows take
 * about 400 ms.
 */
const WORD_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** The sort order of two cells: numbers and times as numbers, anything else as text; empty cells last. */
export function compareCells(a: XbotCell | undefined, b: XbotCell | undefined): number {
  const x = numberOf(a) ?? timeOf(a);
  const y = numberOf(b) ?? timeOf(b);
  if (x !== null || y !== null) {
    if (x === null) {
      return 1;
    }
    if (y === null) {
      return -1;
    }
    return x - y;
  }
  const words = (cell: XbotCell | undefined) => (cell && typeof cell === "object" ? cell.text || cell.status || "" : String(cell ?? ""));
  return WORD_ORDER.compare(words(a), words(b));
}

/** The order of two cells in a sort by a heading, highest first or not; an empty cell goes last either way. */
export function sortCells(a: XbotCell | undefined, b: XbotCell | undefined, desc: boolean): number {
  // empty as the sort has always read it: words of blanks are not trimmed away (unlike isEmptyCell)
  const empty = (cell: XbotCell | undefined) => cell === null || cell === undefined || cell === ""
    || (typeof cell === "object" && !cell.text && !cell.status && typeof cell.time !== "number");
  const emptyA = empty(a);
  const emptyB = empty(b);
  if (emptyA || emptyB) {
    return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
  }
  const by = compareCells(a, b);
  return desc ? -by : by;
}

/** The places of the rows in a sort by one column, highest first or not. */
export function sortedOrder(rows: readonly XbotCell[][], index: number, desc: boolean): number[] {
  return rows.map((_, at) => at).sort((a, b) => sortCells(rows[a]?.[index], rows[b]?.[index], desc));
}

/** The most rows the enlarged table reads in to sort them; a bigger table is not sorted here. */
export const SORT_ROWS_MAX = 1000;

/**
 * Every row of the result from row 0, read page by page, so a sort sees the whole table and not only the
 * rows that came with the answer. Stops at the first problem (the rows read so far, with the problem said).
 */
export async function readAllRows(
  config: XbotTableConfig,
  pages: RowPages,
  threadId: string,
  load: XbotLoadPage,
  signal?: AbortSignal,
): Promise<RowPages> {
  let at = startOf(pages) > 0 ? rowsFromStart(config) : pages;
  while (!signal?.aborted && rowQuery(at, config.data_ref) !== null) {
    const next = await readNextRows(at, config.data_ref, threadId, load, signal);
    if (next === at || next.rows.length <= at.rows.length) {
      return next;
    }
    at = next;
  }
  return at;
}

// A narrow chat bubble is not a screen: a column that says the same word in every row compares
// nothing, so it is said once above the table ("Subsystem: vm") and the table gets that room back.
// Carried over from the chat's earlier markdown tables (vr-xbot-chat answerShape.compactColumns);
// the unit already sits in the heading here (columnHeadText).

export interface HoistedColumn {
  index: number;
  label: string;
  value: string;
}

/** The table keeps at least this many columns of its own. */
const KEEP_COLUMNS = 2;

const NUMBER = /^[+-]?(?:\d[\d\s.,]*|\.\d+)(?:\s*\S{0,3})?$/;

/** The words of a cell that says nothing but words; null for a link, an object, a status, a time or a number. */
function plainWords(cell: XbotCell | undefined): string | null {
  if (typeof cell === "string") {
    return cell.trim();
  }
  if (typeof cell !== "object" || cell === null) {
    return null;
  }
  const extra = cell.item_id || cell.link || cell.status || typeof cell.time === "number" || (cell.items?.length ?? 0) > 0;
  return extra ? null : (cell.text || "").trim();
}

/**
 * The columns said once above the table. Only when every row of the result is here (a later page
 * could differ), at least two rows, never the first column (the name a row is about), never a number
 * (a constant number is still data), and the table keeps at least two columns.
 */
export function constantColumns(
  columns: XbotColumn[],
  rows: XbotCell[][],
  total: number,
  shown: number[],
): HoistedColumn[] {
  if (rows.length < 2 || rows.length < total) {
    return [];
  }
  const hoisted: HoistedColumn[] = [];
  for (const index of shown.slice(1)) {
    if (shown.length - hoisted.length <= KEEP_COLUMNS) {
      break;
    }
    if (columns[index]?.kind !== "text") {
      continue;
    }
    const first = plainWords(rows[0]?.[index]);
    if (!first || first === "—" || first === "-" || NUMBER.test(first)) {
      continue;
    }
    if (rows.every((row) => plainWords(row?.[index]) === first)) {
      hoisted.push({ index, label: (columns[index].label || columns[index].key || "").trim(), value: first });
    }
  }
  return hoisted;
}

/** "Subsystem: vm · Source: configuration" */
export function hoistedLine(hoisted: HoistedColumn[]): string {
  return hoisted.map((one) => (one.label ? `${one.label}: ${one.value}` : one.value)).join(" · ");
}
