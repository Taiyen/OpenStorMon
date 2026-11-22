import {
  XbotCell, XbotColumn, XbotComparisonBlock, XbotDataRef, XbotDelta, XbotMeasureLabel, XbotPoint, XbotRefLabel, XbotRelationEdge,
  XbotRelationNode, XbotRelationsBlock, XbotSeries, XbotTableBlock, XbotTextBlock, XbotTimeseriesBlock, XbotValueBlock, XbotValueText,
  XbotWindowLabel,
} from "@dto/pyxbot-agent.dto";
import dayjs from "dayjs";
import { Label } from "src/data/Label";
import type { RelationBranch, RelationTree } from "./blocks/RelationsBlock";
import { columnHead, countText, isFiniteNumber, labelOrKey, numberText, timeText, wallClock } from "./format";
import type { XbotBlockHost } from "./host";
import { markdownPlainText, plainMarks } from "./markdownText";
import {
  CHART_POINTS_MAX, EXPORT_ROWS_MAX, PAGE_LIMIT_MAX, PointsRead, readAllPoints, readAllRows, restGoneText, RowPages,
  rowsFromStart, RowsRead,
} from "./pages";
import { columnInFiles, exportCellJson, valueOnlyInExport } from "./tableLook";

/** Builds what Copy/CSV/JSON need: always the whole result, reading any rest page by page via loadPage, up to a limit; a short file says so in its name. */
// A take-away (copy, CSV file) of a block's rows always says what the server left out, never hides that gap.

/** A cell of an exported table: text as the block shows it, a number with every digit, or nothing. */
export type ExportCell = string | number | null;

export interface XbotExport {
  /** What the block is about, from its title. It names the file and heads the clipboard text. */
  name: string;
  /** Column heads as the block shows them ("Average CPU (%)"). Empty for a block of sentences. */
  header: string[];
  rows: ExportCell[][];
  /** True when every row (or point) of the result is here. */
  complete: boolean;
  /** Rows the result has and the export does not, when that number is known. */
  missing: number;
  /** One sentence on completeness, written into the file and said when it is saved. */
  note: string;
  /** What JSON carries besides the title and the note: keys, raw values, units and the window. */
  json: Record<string, unknown>;
  /** For a block of sentences: what Copy puts on the clipboard instead of a table. */
  text?: string;
}

/** Gathers a block's whole result; called on a press, never while the block is drawn. */
export type ExportCollector = (signal: AbortSignal) => Promise<XbotExport>;

/** What an export needs from the chat to read the rest of a result. */
export type ExportSource = Pick<XbotBlockHost, "threadId" | "loadPage">;

export interface ExportLimits {
  signal?: AbortSignal;
  /** At most this many rows are read; the default is EXPORT_ROWS_MAX. */
  maxRows?: number;
}

/** Said when the chat gives the block no way to read the rest. */
const NOT_READABLE_HERE = "the rest cannot be read from here.";

/** A number in a file: every digit, no grouping, the reader's decimal separator. */
export function exportNumber(value: number, decimal = "."): string {
  if (!isFiniteNumber(value)) {
    return "";
  }
  const text = String(value);
  return decimal === "." ? text : text.replace(".", decimal);
}

/** What a spreadsheet reads as the start of a formula: "=", "+", "-", "@" (after any spaces), or a tab or line return. */
const FORMULA_START = /^\s*[=+\-@]|^[\t\r]/;

/** One signed number as a person reads it: a sign, a number, and at most a percent sign or a short unit. */
const NUMBER_SAID = String.raw` *[-+]?\d+(?:[.,]\d+)?(?: *[%‰°])?(?: *[A-Za-z/]{1,8})?`;

/**
 * A whole cell that is nothing but numbers said that way, one or several separated by commas. A delta says both at
 * once ("+18600 IOPS, +728 %"), a distribution bucket one ("-5.2 %"): values, not formulas, which a spreadsheet
 * reads as written.
 *
 * It is deliberately narrow, and anchored at both ends: every part must be a number of its own. "-1+2" and
 * "-2+3+cmd|' /C calc'!A0" carry an operator after the number, "+420 123" a second group of digits with no comma
 * between, "-1, =SUM(A1)" something that is no number at all - none of them match, so all of them stay guarded.
 * Only plain spaces may lead, never a tab or a line return, which stay guarded whatever follows them.
 */
const JUST_NUMBERS = new RegExp(String.raw`^${NUMBER_SAID}(?: *,${NUMBER_SAID})* *$`);

/**
 * Words from monitored objects (a VM's name, a note) as a spreadsheet takes them as text, never as a formula: one
 * that would start a formula ("=HYPERLINK(…)", "@SUM(…)", "-1+2") gets a leading apostrophe. Numbers are written as
 * numbers and never pass here - but a number already turned into words does ("+18600 IOPS, +728 %" from a delta),
 * and those are let through, since the apostrophe is part of the text in a CSV and the reader sees it in the cell.
 */
export function spreadsheetText(text: string): string {
  return FORMULA_START.test(text) && !JUST_NUMBERS.test(text) ? `'${text}` : text;
}

export function exportCellText(cell: ExportCell, decimal = "."): string {
  if (cell === null || cell === undefined) {
    return "";
  }
  return typeof cell === "number" ? exportNumber(cell, decimal) : spreadsheetText(String(cell));
}

/** The rows as the CSV file and the clipboard write them: the head, then each row's cells as text. */
function textRows(exp: XbotExport, decimal: string): string[][] {
  return [exp.header.map(spreadsheetText), ...exp.rows.map((row) => row.map((cell) => exportCellText(cell, decimal)))];
}

/**
 * One field of the clipboard's table. A tab or line break inside a name would otherwise start a new cell or row
 * (where "=HYPERLINK(…)" would be a live formula), so such a field is quoted with its quotes doubled, as Excel and
 * LibreOffice read a paste; a field with a quote is quoted too, so a quote never opens a field of its own.
 */
export function tsvField(text: string): string {
  const s = text ?? "";
  return /[\t\r\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Tab-separated so Excel/Word/Outlook paste it as real cells (markdown pastes as pipes, CSV as one column). */
// Copy takes the whole result, as the files do: ExportBar starts reading on the press and hands the clipboard the
// text while it is still on its way (copyWhenReady), so the press still counts as the person's own.
// Every field, the title and the note lines too, is one cell that cannot start a formula.
export function toTsv(exp: XbotExport, decimal = "."): string {
  const line = (text: string) => tsvField(spreadsheetText(text));
  return [
    line(`${Label.XORMON_NG} ${Label.XORBOT} - ${collapse(exp.name)}`),
    line(collapse(exp.note)),
    "",
    ...textRows(exp, decimal).map((row) => row.map(tsvField).join("\t")),
  ].join("\n");
}

// Leading BOM stops Excel mangling diacritics; the `sep=` line makes the file obey a different locale's list separator.
// Provenance/completeness lines are quoted fields, since a question can itself contain a comma and would otherwise spill into extra columns.
export function toCsv(exp: XbotExport, sep = ";", decimal = ".", now = new Date()): string {
  const cell = (v: string) => csvCell(v, sep);
  const lines = [
    `sep=${sep}`,
    cell(`# ${Label.XORMON_NG} ${Label.XORBOT} export - ${collapse(exp.name)}`),
    cell(`# Generated ${localStamp(now)}`),
    cell(`# ${exp.note}`),
    ...textRows(exp, decimal).map((row) => row.map(cell).join(sep)),
  ];
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** RFC 4180 quoting: anything with the separator, a quote or a newline is quoted, quotes doubled. */
export function csvCell(value: string, sep = ";"): string {
  const s = value ?? "";
  return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Filename that still means something later: question slug, date, and INCOMPLETE if rows were dropped. */
export function csvFileName(question: string, incomplete: boolean, now = new Date()): string {
  const slug = collapse(question)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `xbot-${slug || "answer"}-${localStamp(now).slice(0, 10)}${incomplete ? "-INCOMPLETE" : ""}.csv`;
}

function collapse(text: string): string {
  return (text || "").replace(/\s+/g, " ").trim();
}

/** Local wall clock, `YYYY-MM-DD HH:mm` - the date the reader was looking at the answer. */
function localStamp(now: Date): string {
  return dayjs(now).format("YYYY-MM-DD HH:mm");
}

/** The JSON file: the title, the block's own data, and whether it is complete. */
export function exportJson(exp: XbotExport, now = new Date()): string {
  return JSON.stringify({
    title: exp.name,
    ...exp.json,
    complete: exp.complete,
    note: exp.note,
    exported_at: now.toISOString(),
  }, null, 2);
}

function numberOrNull(value: unknown): number | null {
  return isFiniteNumber(value) ? value : null;
}

/**
 * Tells names that repeat apart: the second "x" is written `x${mark}2`, or the next number no other name has, so
 * "a, a, a_2" are "a, a_3, a_2" and no JSON key takes another's place.
 */
export function distinctNames(names: string[], mark: string): string[] {
  const taken = new Set(names);
  const given = new Set<string>();
  return names.map((name) => {
    if (!given.has(name)) {
      given.add(name);
      return name;
    }
    let times = 2;
    while (taken.has(`${name}${mark}${times}`) || given.has(`${name}${mark}${times}`)) {
      times += 1;
    }
    const distinct = `${name}${mark}${times}`;
    given.add(distinct);
    return distinct;
  });
}

/** A cell of a stored result as the table shows it: a state or link as words, a time in the answer's zone, yes/no, or a full-precision number. */
export function cellOut(cell: XbotCell | undefined, column: XbotColumn | null, timezone: string | null): ExportCell {
  if (cell === null || cell === undefined || cell === "" || valueOnlyInExport(cell, column)) {
    return null;
  }
  if (typeof cell === "boolean") {
    return cell ? "yes" : "no";
  }
  if (typeof cell === "number") {
    return column?.kind === "time" ? timeText(cell, timezone) : numberOrNull(cell);
  }
  if (typeof cell === "string") {
    return cell;
  }
  if (typeof cell.text === "string" && cell.text) {
    return cell.text;
  }
  if (cell.status) {
    return cell.status;
  }
  return typeof cell.time === "number" ? timeText(cell.time, timezone) : null;
}

/** One key per column, never empty and never twice, so every cell of a row keeps its place in JSON. */
function columnKeys(columns: (XbotColumn | null)[]): string[] {
  return distinctNames(columns.map((column, index) => column?.key || column?.label || `column_${index + 1}`), "_");
}

function columnJson(column: XbotColumn | null, key: string): Record<string, unknown> {
  return {
    key,
    label: column?.label ?? key,
    unit: column?.unit ?? null,
    unit_key: column?.unit_key ?? null,
    kind: column?.kind ?? "text",
  };
}

function rowJson(row: XbotCell[] | undefined, keys: string[]): Record<string, unknown> {
  const cells = Array.isArray(row) ? row : [];
  const out: Record<string, unknown> = {};
  keys.forEach((key, index) => {
    out[key] = exportCellJson(cells[index]);
  });
  return out;
}

/** Leaves out columns that are empty in every row (a value without a change has no "Change"). */
function withoutEmptyColumns(header: string[], rows: ExportCell[][], keep: string[]): { header: string[]; rows: ExportCell[][] } {
  const used = header.map((name, index) => keep.includes(name) || rows.some((row) => exportCellText(row[index]) !== ""));
  return {
    header: header.filter((_, index) => used[index]),
    rows: rows.map((row) => row.filter((_, index) => used[index])),
  };
}

export function windowJson(window: XbotWindowLabel | null | undefined): Record<string, unknown> | null {
  if (!window) {
    return null;
  }
  return {
    label: window.label,
    from: window.from,
    to: window.to,
    timezone: window.timezone,
    assumed: Boolean(window.assumed),
  };
}

/** An object in JSON: its keys as NG has them, and NG's labels beside them only when NG gave them. */
function subjectJson(subject: XbotRefLabel | null | undefined): Record<string, unknown> | null {
  if (!subject) {
    return null;
  }
  return withLabels(
    { label: subject.label, item_id: subject.item_id ?? null, kind: subject.kind ?? null, platform: subject.platform ?? null },
    subject,
  );
}

/** Adds kind_label and platform_label next to the keys, only when there is a label to add. */
function withLabels(
  json: Record<string, unknown>,
  thing: { kind_label?: string | null; platform_label?: string | null },
): Record<string, unknown> {
  const out = { ...json };
  if (thing.kind_label) {
    out.kind_label = thing.kind_label;
  }
  if (thing.platform_label) {
    out.platform_label = thing.platform_label;
  }
  return out;
}

/** A measure in JSON: its label and printed unit, and NG's keys of the measure and the unit when the block has them. */
function measureJson(measure: XbotMeasureLabel | null | undefined): Record<string, unknown> | null {
  if (!measure) {
    return null;
  }
  const out: Record<string, unknown> = { label: measure.label, unit: measure.unit ?? null };
  if (measure.key) {
    out.key = measure.key;
  }
  if (measure.unit_key) {
    out.unit_key = measure.unit_key;
  }
  return out;
}

function valueJson(value: XbotValueText | null | undefined): Record<string, unknown> | null {
  return value ? { number: numberOrNull(value.number), unit: value.unit ?? null, text: value.text } : null;
}

function deltaJson(delta: XbotDelta | null | undefined): Record<string, unknown> | null {
  if (!delta) {
    return null;
  }
  return {
    number: numberOrNull(delta.number),
    unit: delta.unit ?? null,
    percent: numberOrNull(delta.percent),
    direction: delta.direction,
    text: delta.text,
  };
}

function wholeNote(count: number, one: string, many: string): string {
  return `${countText(count, one, many)} (complete)`;
}

/** "20 of 57 rows - INCOMPLETE: the rest of the table is no longer kept." The word marks the file name too. */
function shortNote(count: number, total: number, one: string, many: string, reason: string): string {
  return `${numberText(count)} of ${countText(total, one, many)} - INCOMPLETE: ${reason}`;
}

/** A sentence from the page reader, turned into the tail of the note. */
function reasonText(sentence: string): string {
  const text = (sentence || "").trim();
  if (!text) {
    return "the rest could not be read.";
  }
  const lower = text[0].toLowerCase() + text.slice(1);
  return lower.endsWith(".") ? lower : `${lower}.`;
}

const VALUE_HEADER = ["Object", "Measure", "Window", "Value", "Unit", "Shown as", "State", "Change", "At"];

export function valueExport(block: XbotValueBlock): XbotExport {
  const config = block.config;
  const value = config.value;
  const window = config.window ?? null;
  const at = typeof config.at === "number" ? timeText(config.at, window?.timezone) : "";
  const row: ExportCell[] = [
    config.subject?.label ?? "",
    config.measure?.label ?? "",
    window?.label ?? "",
    numberOrNull(value?.number),
    value?.unit ?? config.measure?.unit ?? "",
    value?.text ?? "",
    config.status ?? "",
    config.delta?.text ?? "",
    at,
  ];
  const { header, rows } = withoutEmptyColumns(VALUE_HEADER, [row], ["Object"]);
  return {
    name: block.title || config.subject?.label || "value",
    header,
    rows,
    complete: true,
    missing: 0,
    note: wholeNote(1, "value", "values"),
    json: {
      block: "value",
      subject: subjectJson(config.subject),
      measure: measureJson(config.measure),
      window: windowJson(window),
      value: valueJson(value),
      status: config.status ?? null,
      at: numberOrNull(config.at),
      delta: deltaJson(config.delta),
    },
  };
}

const COMPARISON_HEADER = ["Object", "Window", "Measure", "Value", "Unit", "Shown as"];

export function comparisonExport(block: XbotComparisonBlock): XbotExport {
  const config = block.config;
  const sides = Array.isArray(config.sides) ? config.sides : [];
  const measure = config.measure;
  const rows: ExportCell[][] = sides.map((side) => [
    side.subject?.label ?? "",
    side.window?.label ?? "",
    measure?.label ?? "",
    numberOrNull(side.value?.number),
    side.value?.unit ?? measure?.unit ?? "",
    side.value?.text ?? "",
  ]);
  if (config.delta?.text) {
    rows.push([
      "Difference",
      "",
      measure?.label ?? "",
      numberOrNull(config.delta.number),
      config.delta.unit ?? measure?.unit ?? "",
      config.delta.text,
    ]);
  }
  const kept = withoutEmptyColumns(COMPARISON_HEADER, rows, ["Object"]);
  return {
    name: block.title || measure?.label || "comparison",
    header: kept.header,
    rows: kept.rows,
    complete: true,
    missing: 0,
    note: wholeNote(sides.length, "side", "sides"),
    json: {
      block: "comparison",
      measure: measureJson(measure),
      sides: sides.map((side) => ({
        subject: subjectJson(side.subject),
        window: windowJson(side.window),
        value: valueJson(side.value),
      })),
      delta: deltaJson(config.delta),
    },
  };
}

/** Every row from where the block's own rows end, or the block's rows alone when nothing more is kept. */
async function wholeRows(first: RowPages, dataRef: XbotDataRef | null, source: ExportSource, limits: ExportLimits): Promise<RowsRead> {
  if (first.nextOffset === null || !dataRef) {
    return { ...first, columns: null, capped: false };
  }
  if (!source.loadPage) {
    return { ...first, nextOffset: null, problem: NOT_READABLE_HERE, columns: null, capped: false };
  }
  return readAllRows(first, dataRef, source.threadId, source.loadPage, limits.signal, limits.maxRows ?? EXPORT_ROWS_MAX);
}

interface RowsOut {
  header: string[];
  rows: ExportCell[][];
  columns: Record<string, unknown>[];
  json: Record<string, unknown>[];
}

/** Rows for CSV/clipboard leave out id and structure columns, as the table does; JSON keeps every column and cell whole. */
function rowsOut(columns: XbotColumn[], read: XbotCell[][], timezone: string | null): RowsOut {
  // A loop, not Math.max(...rows): tens of thousands of arguments would overflow the stack.
  let width = columns.length;
  for (const row of read) {
    width = Math.max(width, Array.isArray(row) ? row.length : 0);
  }
  const slots: (XbotColumn | null)[] = [];
  for (let index = 0; index < width; index += 1) {
    slots.push(columns[index] ?? null);
  }
  const keys = columnKeys(slots);
  const readable = slots.map((_, index) => index).filter((index) => columnInFiles(slots[index]));
  return {
    header: readable.map((index) => (slots[index] ? columnHead(slots[index]) : `Column ${index + 1}`)),
    rows: read.map((row) => readable.map((index) => cellOut(Array.isArray(row) ? row[index] : undefined, slots[index], timezone))),
    columns: slots.map((column, index) => columnJson(column, keys[index])),
    json: read.map((row) => rowJson(row, keys)),
  };
}

/** How complete a list of rows read from a stored result is, and in which words. */
function rowsNote(read: RowsRead, total: number, one: string, many: string, limit: number): { complete: boolean; missing: number; note: string } {
  const count = read.rows.length;
  const whole = Math.max(total, count);
  if (read.capped) {
    return {
      complete: false,
      missing: Math.max(0, whole - count),
      note: shortNote(count, whole, one, many, `the export stops at ${countText(limit, one, many)}.`),
    };
  }
  if (read.problem) {
    return { complete: false, missing: Math.max(0, whole - count), note: shortNote(count, whole, one, many, reasonText(read.problem)) };
  }
  if (count < whole) {
    return { complete: false, missing: whole - count, note: shortNote(count, whole, one, many, "the service sent no more.") };
  }
  return { complete: true, missing: 0, note: wholeNote(count, one, many) };
}

/** The whole table from its first row, even when the block itself shows a later page (rows 21-40), so a file is never mistaken for the whole result. */
export async function tableExport(block: XbotTableBlock, source: ExportSource, limits: ExportLimits = {}): Promise<XbotExport> {
  const config = block.config;
  const columns = Array.isArray(config.columns) ? config.columns : [];
  const timezone = config.window?.timezone ?? null;
  const first = rowsFromStart(config);
  const read = await wholeRows(first, config.data_ref ?? null, source, limits);
  const out = rowsOut(columns, read.rows, timezone);
  const said = rowsNote(read, first.total, "row", "rows", limits.maxRows ?? EXPORT_ROWS_MAX);
  return {
    name: block.title || "table",
    header: out.header,
    rows: out.rows,
    ...said,
    json: {
      block: "table",
      window: windowJson(config.window),
      order: config.order ?? null,
      columns: out.columns,
      rows: out.json,
      total_rows: Math.max(first.total, read.rows.length),
    },
  };
}

interface SeriesPoints {
  points: XbotPoint[];
  /** Points the series has, as far as anyone knows. */
  total: number;
  /** Why some points are not here; null when all are. */
  reason: string | null;
}

function inlinePoints(series: XbotSeries): XbotPoint[] {
  return Array.isArray(series.points_inline) ? series.points_inline : [];
}

async function seriesPoints(
  series: XbotSeries,
  known: PointsRead | undefined,
  source: ExportSource,
  signal: AbortSignal | undefined,
): Promise<SeriesPoints> {
  const inline = inlinePoints(series);
  const dataRef = series.data_ref;
  if (!dataRef || dataRef.total <= inline.length) {
    return { points: inline, total: inline.length, reason: null };
  }
  const total = Math.max(dataRef.total, inline.length);
  if (known?.complete) {
    return { points: known.points, total: Math.max(dataRef.total, known.points.length), reason: null };
  }
  if (dataRef.state !== "present") {
    return { points: inline, total, reason: reasonText(restGoneText(dataRef.state, "series")) };
  }
  if (!source.loadPage) {
    return { points: inline, total, reason: NOT_READABLE_HERE };
  }
  let got: PointsRead;
  try {
    got = await readAllPoints(source.threadId, { ...dataRef, page_size: PAGE_LIMIT_MAX }, source.loadPage, signal);
  } catch {
    got = { points: [], complete: false, problem: "The rest of the series could not be read." };
  }
  if (got.complete) {
    return { points: got.points, total: Math.max(dataRef.total, got.points.length), reason: null };
  }
  const points = got.points.length >= inline.length ? got.points : inline;
  if (got.points.length >= CHART_POINTS_MAX) {
    return { points, total, reason: `the export stops at ${countText(CHART_POINTS_MAX, "point", "points")} of a series.` };
  }
  return { points, total, reason: reasonText(got.problem || "") };
}

/** Points of every series, one row per moment and one column per series; a missing sample is an empty cell, never a zero. */
function pointRows(read: SeriesPoints[], timezone: string | null): ExportCell[][] {
  const byTime = new Map<number, ExportCell[]>();
  read.forEach((one, column) => {
    for (const point of one.points) {
      if (!Array.isArray(point) || !isFiniteNumber(point[0])) {
        continue;
      }
      let row = byTime.get(point[0]);
      if (!row) {
        row = read.map((): ExportCell => null);
        byTime.set(point[0], row);
      }
      row[column] = numberOrNull(point[1]);
    }
  });
  const times = [...byTime.keys()].sort((a, b) => a - b);
  const wholeMinutes = times.every((at) => at % 60000 === 0);
  return times.map((at) => [wholeMinutes ? timeText(at, timezone) : wallClock(at, timezone), ...byTime.get(at)]);
}

/** Every point of every series; a series the chart already read in full is taken as-is, any other is read here up to its limit. */
export async function seriesExport(
  block: XbotTimeseriesBlock,
  source: ExportSource,
  known: Readonly<Record<number, PointsRead>> = {},
  limits: ExportLimits = {},
): Promise<XbotExport> {
  const config = block.config;
  const series = Array.isArray(config.series) ? config.series : [];
  const timezone = config.window?.timezone ?? null;
  const read = await Promise.all(series.map((one, index) => seriesPoints(one, known[index], source, limits.signal)));
  // heads that tell the series apart even when two carry the same label; the unit said once, in the head
  const heads = distinctNames(series.map((one) => columnHead({ label: one.label, unit: one.measure?.unit })), " #");
  const count = read.reduce((sum, one) => sum + one.points.length, 0);
  const total = read.reduce((sum, one) => sum + Math.max(one.total, one.points.length), 0);
  const reasons = read
    .map((one, index) => (one.reason ? `${series[index].label}: ${one.reason}` : ""))
    .filter(Boolean);
  const complete = reasons.length === 0;
  return {
    name: block.title || series[0]?.label || "chart",
    header: [timezone ? `Time (${timezone})` : "Time", ...heads],
    rows: pointRows(read, timezone),
    complete,
    missing: Math.max(0, total - count),
    note: complete
      ? `${countText(count, "point", "points")} in ${countText(series.length, "series", "series")} (complete)`
      : shortNote(count, total, "point", "points", reasons.join(" ")),
    json: {
      block: "timeseries",
      window: windowJson(config.window),
      bucket_minutes: numberOrNull(config.bucket_minutes),
      stats: config.stats ?? null,
      series: series.map((one, index) => ({
        label: one.label,
        subject: subjectJson(one.subject),
        measure: measureJson(one.measure),
        points: read[index].points.map((point) => ({ time: point[0], value: numberOrNull(point[1]) })),
        points_total: Math.max(read[index].total, read[index].points.length),
        complete: read[index].reason === null,
      })),
    },
  };
}

const TREE_HEADER = ["Object", "Kind", "Platform", "Asked about", "Level", "From", "Relation", "To"];

/** The tree as rows, drawn order: each object with the edge that led to it ("app01 · runs on · esx-07"); unreached objects come last. */
export function treeRows(tree: RelationTree): ExportCell[][] {
  const rows: ExportCell[][] = [];
  const nodeCells = (node: XbotRelationNode): ExportCell[] => [
    node.label,
    labelOrKey(node.kind_label, node.kind),
    labelOrKey(node.platform_label, node.platform),
    node.asked ? "yes" : "",
  ];
  const walk = (branch: RelationBranch, above: XbotRelationNode | null, level: number) => {
    const node = branch.node;
    const from = above ? (branch.outward ? above.label : node.label) : "";
    const to = above ? (branch.outward ? node.label : above.label) : "";
    rows.push([...nodeCells(node), level, from, above ? (branch.edge ?? "") : "", to]);
    branch.children.forEach((child) => walk(child, node, level + 1));
  };
  if (tree.root) {
    walk(tree.root, null, 0);
  }
  tree.loose.forEach((node) => rows.push([...nodeCells(node), null, "", "", ""]));
  return rows;
}

function nodeJson(node: XbotRelationNode): Record<string, unknown> {
  return withLabels({
    id: node.id,
    label: node.label,
    kind: node.kind ?? null,
    platform: node.platform ?? null,
    item_id: node.item_id ?? null,
    asked: Boolean(node.asked),
  }, node);
}

function edgeJson(edge: XbotRelationEdge): Record<string, unknown> {
  return { from: edge.from, to: edge.to, kind: edge.kind ?? null };
}

/** When the block shows fewer objects than the result holds, reads the whole stored list; otherwise the drawn tree is the whole result. */
export async function relationsExport(
  block: XbotRelationsBlock,
  tree: RelationTree,
  source: ExportSource,
  limits: ExportLimits = {},
): Promise<XbotExport> {
  const config = block.config;
  const nodes = (Array.isArray(config.nodes) ? config.nodes : []).filter((node) => typeof node?.id === "string");
  const edges = (Array.isArray(config.edges) ? config.edges : []).filter(Boolean);
  const shown = Array.isArray(config.nodes) ? config.nodes.length : 0;
  const dataRef = config.data_ref ?? null;
  const total = Math.max(dataRef?.total ?? shown, shown);
  const name = block.title || (config.root?.label ? `Related to ${config.root.label}` : "relations");
  const json: Record<string, unknown> = {
    block: "relations",
    root: subjectJson(config.root),
    direction: config.direction ?? null,
    nodes: nodes.map(nodeJson),
    edges: edges.map(edgeJson),
    related: null,
    related_total: total,
  };
  let reason: string | null = null;
  if (total > shown && dataRef) {
    if (dataRef.state !== "present") {
      reason = "the rest of the list is no longer kept; ask again to read it anew.";
    } else if (!source.loadPage) {
      reason = NOT_READABLE_HERE;
    } else {
      const start: RowPages = { rows: [], start: 0, total: dataRef.total, nextOffset: 0, problem: null, canRetry: false };
      const limit = limits.maxRows ?? EXPORT_ROWS_MAX;
      const read = await readAllRows(start, dataRef, source.threadId, source.loadPage, limits.signal, limit);
      if (read.rows.length) {
        const out = rowsOut(read.columns ?? [], read.rows, null);
        const said = rowsNote({ ...read, problem: read.problem ? "the rest of the list could not be read." : null }, total,
          "related object", "related objects", limit);
        return {
          name,
          header: out.header,
          rows: out.rows,
          ...said,
          json: { ...json, related: { columns: out.columns, rows: out.json } },
        };
      }
      reason = "the list of related objects could not be read.";
    }
  } else if (total > shown) {
    reason = "the rest of the list was not kept.";
  }
  const rows = treeRows(tree);
  return {
    name,
    header: TREE_HEADER,
    rows,
    complete: reason === null,
    missing: reason === null ? 0 : total - shown,
    note: reason === null
      ? wholeNote(rows.length, "object", "objects")
      : shortNote(shown, total, "related object", "related objects", reason),
    json,
  };
}

/** The sentences as plain text, with their sources below them; Copy is the only way out for them. */
export function textExport(block: XbotTextBlock): XbotExport {
  const config = block.config;
  const markdown = typeof config.markdown === "string" ? config.markdown : "";
  const citations = (Array.isArray(config.citations) ? config.citations : []).filter((citation) => citation?.title);
  const sources = citations.map((citation) => (citation.url ? `- ${citation.title}: ${citation.url}` : `- ${citation.title}`));
  const body = markdownPlainText(markdown);
  const text = sources.length ? `${body}\n\nSources:\n${sources.join("\n")}` : body;
  return {
    name: block.title || "answer",
    header: [],
    rows: [],
    complete: true,
    missing: 0,
    note: "the text",
    json: { block: "text", markdown, citations: citations.map((citation) => ({ title: citation.title, url: citation.url ?? null })) },
    text,
  };
}

/** Every text of an answer as one text, each under its title: what the answer's corner Copy takes. */
export function answerTextExport(blocks: readonly unknown[] | null | undefined): XbotExport {
  const texts = (Array.isArray(blocks) ? blocks : [])
    .filter((block): block is XbotTextBlock => (block as XbotTextBlock | null)?.type === "text" && (block as XbotTextBlock).state === "ready")
    .map((block) => {
      const text = textExport(block).text ?? "";
      const title = plainMarks(block.title || "");
      return title ? `${title}\n${text}` : text;
    })
    .filter(Boolean);
  return {
    name: "answer", header: [], rows: [], complete: true, missing: 0, note: "the text", json: { block: "text", texts }, text: texts.join("\n\n"),
  };
}

/** A base64 data URL, as Plotly hands back a picture, as the bytes a file needs; null when it is not one. */
export function dataUrlBlob(url: string, type = "image/png"): Blob | null {
  const text = typeof url === "string" ? url : "";
  const comma = text.indexOf(",");
  if (!text.startsWith("data:") || comma < 0 || !text.slice(0, comma).endsWith(";base64")) {
    return null;
  }
  let bytes: string;
  try {
    bytes = atob(text.slice(comma + 1));
  } catch {
    return null;
  }
  const out = new Uint8Array(bytes.length);
  for (let at = 0; at < bytes.length; at += 1) {
    out[at] = bytes.charCodeAt(at);
  }
  return new Blob([out], { type });
}
