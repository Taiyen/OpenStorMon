import { SHORTCUT } from "@const/subsystemMetricsResponse.constants";
import { XbotClaim, XbotDataRef, XbotDistributionBlock, XbotHistogram, XbotHistogramBin, XbotWindowLabel } from "@dto/pyxbot-agent.dto";
import { Unit } from "@dto/subsystemMetricsResponse.dto";
import { UnitUtil } from "@dto/util/UnitUtil";
import { parseUnitToken } from "src/common/util/PropertyCoerce";
import { ColorUtil } from "src/util/ColorUtil";
import { ExportCell, XbotExport, windowJson } from "./exportData";
import { isFiniteNumber, labelOrKey, momentText, numberText, timeText } from "./format";
import type { ItemsRead } from "./pages";

/** Draws a distribution block: head, counts, bars, heatmap tiles and the Copy/CSV/JSON tables - no re-binning, so a real zero never looks like a hole. */

export type DistView = "histogram" | "heatmap";

/** How the values of one histogram are printed: one prefix for all of them, the way XorMon graphs size a series. */
export interface ValueScale {
  /** The dictionary unit, when the unit is one XorMon knows. */
  unit?: Unit;
  /** The unit as the numbers are printed ("GiB", "%", "IOPS"); "" when the values have none. */
  shortcut: string;
  /** What a value is divided by before it is printed. */
  magnitude: number;
}

/** Sizes bytes like GraphPlotUtil does (0-8 GiB, not eleven raw digits); a unit already carrying a prefix is left alone. */
export function valueScale(unit: string | null | undefined, maxAbs: number): ValueScale {
  const text = (unit || "").trim();
  if (!text) {
    return { shortcut: "", magnitude: 1 };
  }
  const parsed = parseUnitToken(text);
  const known = parsed?.unit ?? undefined;
  if (parsed?.prefix) {
    return { unit: known, shortcut: text, magnitude: 1 };
  }
  if (!known) {
    return { shortcut: text, magnitude: 1 };
  }
  // A unit written as its dictionary key ("bytes") is printed with its shortcut ("B").
  const core = (text === known ? SHORTCUT[known] : "") || text;
  const sized = UnitUtil.sizeUnit(Math.abs(maxAbs) || 0, core, known);
  return { unit: known, shortcut: sized.unitSizedShortcut || core, magnitude: sized.magnitude || 1 };
}

/** The number alone, rounded the way XorMon rounds that unit (whole percent, one decimal for bytes). */
export function scaledNumber(value: number, scale: ValueScale): string {
  if (scale.unit) {
    const rounded = Number(UnitUtil.roundValue(value, scale.magnitude, scale.unit));
    if (Number.isFinite(rounded)) {
      return numberText(rounded);
    }
  }
  return numberText(value / scale.magnitude);
}

/** "25 %", "7.9 GiB". */
export function valueText(value: number, scale: ValueScale): string {
  const number = scaledNumber(value, scale);
  return scale.shortcut ? `${number} ${scale.shortcut}` : number;
}

/** "0–8 GiB". When rounding would make both ends the same, the ends keep their decimals instead. */
export function rangeText(lower: number, upper: number, scale: ValueScale): string {
  let low = scaledNumber(lower, scale);
  let high = scaledNumber(upper, scale);
  if (lower !== upper && low === high) {
    low = numberText(lower / scale.magnitude);
    high = numberText(upper / scale.magnitude);
  }
  const range = lower === upper ? low : `${low}–${high}`;
  return scale.shortcut ? `${range} ${scale.shortcut}` : range;
}

/** "34.05 ≤ value < 37.31 %" - whether the upper edge belongs to the range is said, not guessed. */
export function exactRange(bin: XbotHistogramBin, scale: ValueScale): string {
  const tail = scale.shortcut ? ` ${scale.shortcut}` : "";
  const low = numberText(bin.lower / scale.magnitude);
  const high = numberText(bin.upper / scale.magnitude);
  return `${low} ≤ value ${bin.upper_inclusive ? "≤" : "<"} ${high}${tail}`;
}

export function isPercentUnit(unit: string | null | undefined): boolean {
  const text = (unit || "").trim().toLowerCase();
  return text === "%" || text === "percent";
}

/** True when the measure's own name already says its unit ("CPU %", "CPU (%)", "Memory GiB"). */
export function labelCarriesUnit(label: string, units: string[]): boolean {
  const said = units.map((unit) => unit.trim()).filter(Boolean);
  if (!said.length) {
    return false;
  }
  // the label's words, split at spaces, brackets and commas
  return label.split(/[ \t()[\],]/).filter(Boolean).some((word) => said.some((unit) => word === unit || (unit === "%" && word.endsWith("%"))));
}

/** "Nutanix · VM · Usage · %", but "Nutanix · VM · CPU %" - the unit is said once; falls back to keys without NG's labels. */
export function histogramHead(histogram: XbotHistogram, scale: ValueScale): string {
  const measure = (histogram.label || histogram.key || "").trim();
  const unit = labelCarriesUnit(measure, [scale.shortcut, histogram.unit || ""]) ? "" : scale.shortcut;
  const platform = labelOrKey(histogram.platform_label, histogram.platform);
  const kind = labelOrKey(histogram.kind_label, histogram.kind);
  return [platform, kind, measure, unit].map((part) => (part || "").trim()).filter(Boolean).join(" · ");
}

/** "VM"/"VMs": pluralises the kind; an abbreviation of up to 3 letters (vm, lun) is capitalised. */
export function kindNoun(kind: string | null | undefined, count: number): string {
  const words = (kind || "").trim().split("_").filter(Boolean);
  if (!words.length) {
    return count === 1 ? "object" : "objects";
  }
  const said = words.length === 1 && words[0].length <= 3 ? words[0].toUpperCase() : words.join(" ");
  if (count === 1 || said.endsWith("s") || said.endsWith("S")) {
    return said;
  }
  return `${said}s`;
}

/** "146 VMs · 1 without data" - named by kind only when every histogram shares one (told apart by key, not label). */
export function countsLine(histograms: XbotHistogram[]): string {
  const kinds = [...new Set(histograms.map((histogram) => (histogram.kind || "").trim()))];
  const one = kinds.length === 1 ? histograms.find((histogram) => (histogram.kind || "").trim() === kinds[0]) : undefined;
  const kind = one ? labelOrKey(one.kind_label, one.kind) : "";
  const measured = histograms.reduce((sum, histogram) => sum + countOf(histogram.measured_count), 0);
  const missing = histograms.reduce((sum, histogram) => sum + countOf(histogram.missing_count), 0);
  const head = `${numberText(measured)} ${kindNoun(kind, measured)}`;
  return missing > 0 ? `${head} · ${numberText(missing)} without data` : head;
}

// The words of a claim's values_mode, as the old chat's distribution block said them.
const VALUES_WORD: Record<string, string> = {
  avg: "average",
  max: "maximum",
  min: "minimum",
  last: "latest sample",
  sum: "sum",
};

/** "average per object" - read from the block's claims (the block itself carries no such field); blank when claims disagree. */
export function valuesModeText(block: XbotDistributionBlock, claims: ReadonlyMap<string, XbotClaim> | null | undefined): string {
  const word = valuesModeWord(block, claims);
  return word ? `${word} per object` : "";
}

/** "average", "maximum", "latest sample" - how a block's value was made, from its claims; blank when they disagree. */
export function valuesModeWord(block: { claim_ids?: string[] | null }, claims: ReadonlyMap<string, XbotClaim> | null | undefined): string {
  if (!claims) {
    return "";
  }
  const modes = new Set<string>();
  for (const id of Array.isArray(block.claim_ids) ? block.claim_ids : []) {
    const mode = claims.get(id)?.values_mode;
    if (typeof mode === "string" && mode) {
      modes.add(mode);
    }
  }
  if (modes.size !== 1) {
    return "";
  }
  const [mode] = modes;
  return VALUES_WORD[mode] || mode;
}

/** "2026-09-25 08:42 – 09:42" in the window's own time zone; the date is said once for a one-day window. */
export function windowRange(window: XbotWindowLabel | null | undefined): string {
  if (!window || !isFiniteNumber(window.from) || !isFiniteNumber(window.to)) {
    return "";
  }
  return `${timeText(window.from, window.timezone)} – ${momentText(window.to, window)}`;
}

/** A range never breaks across lines in a sentence: "0–20 %" stays one word. */
export function unbroken(text: string): string {
  return text.replace(/ /g, "\u00a0").replace(/–/g, "\u2060–\u2060");
}

/** "00:00–10:15" for a window within one day, the whole span with its dates otherwise (the block's quiet line). */
export function windowTimes(window: XbotWindowLabel | null | undefined): string {
  const range = windowRange(window);
  const oneDay = /^\d{4}-\d{2}-\d{2} (\d{1,2}:\d{2}) – (\d{1,2}:\d{2})$/.exec(range);
  return oneDay ? `${oneDay[1]}–${oneDay[2]}` : range;
}

/**
 * What the bars say in one sentence (from vr-xbot-chat binsHeadline): up to
 * three ranges are all named; with more, the largest one - "most" only when it really holds more than half.
 * Blank when nothing was measured.
 */
export function distHeadline(bars: BarRow[], kind: string | null | undefined): string {
  const full = bars.filter((bar) => bar.count > 0);
  const total = full.reduce((sum, bar) => sum + bar.count, 0);
  if (!full.length || total <= 0) {
    return "";
  }
  const counted = (n: number) => `${numberText(n)} ${kindNoun(kind, n)}`;
  const at = (bar: BarRow) => unbroken(bar.range);
  if (full.length === 1) {
    return total === 1 ? `The one ${kindNoun(kind, 1)} is at ${at(full[0])}.` : `All ${counted(total)} are at ${at(full[0])}.`;
  }
  if (full.length <= 3) {
    const parts = full.map((bar, index) => `${counted(bar.count)} (${bar.share}) ${index === 0 ? `${bar.count === 1 ? "is" : "are"} ` : ""}at ${at(bar)}`);
    return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}.`;
  }
  const largest = full.reduce((best, bar) => (bar.count > best.count ? bar : best));
  return largest.count * 2 > total
    ? `Most ${kindNoun(kind, 2)}, ${numberText(largest.count)} of ${numberText(total)} (${largest.share}), are at ${at(largest)}.`
    : `The largest group, ${counted(largest.count)} of ${numberText(total)} (${largest.share}), is at ${at(largest)}.`;
}

export interface BarRow {
  key: string;
  /** "0–8 GiB" */
  range: string;
  /** "0 ≤ value < 8 GiB", on hover. */
  exact: string;
  count: number;
  /** "96 %" of the objects that sent a value. */
  share: string;
  /** Bar length, 0–100, against the fullest range. */
  width: number;
  /** The range's own edges, in the objects' unit, for telling which object falls into it. */
  lower: number;
  upper: number;
  upperInclusive: boolean;
}

/** "96 %", "<1 %" for a few objects of many, ">99 %" for all but a few - never "0 %" for a range that holds one. */
export function shareText(count: number, base: number): string {
  if (!(base > 0)) {
    return "";
  }
  const percent = (count / base) * 100;
  if (count > 0 && percent < 1) {
    return "<1 %";
  }
  if (count < base && percent > 99) {
    return ">99 %";
  }
  return `${Math.round(percent)} %`;
}

export function binsOf(histogram: XbotHistogram): XbotHistogramBin[] {
  const bins = Array.isArray(histogram.bins) ? histogram.bins : [];
  return bins.filter((bin) => bin && isFiniteNumber(bin.lower) && isFiniteNumber(bin.upper) && isFiniteNumber(bin.count));
}

export function histogramBars(histogram: XbotHistogram, scale: ValueScale): BarRow[] {
  const bins = binsOf(histogram);
  const inBins = bins.reduce((sum, bin) => sum + bin.count, 0);
  const measured = countOf(histogram.measured_count);
  const base = measured > 0 ? measured : inBins;
  const most = Math.max(0, ...bins.map((bin) => bin.count));
  return bins.map((bin, index) => ({
    key: `${bin.lower}-${bin.upper}-${index}`,
    range: rangeText(bin.lower, bin.upper, scale),
    exact: exactRange(bin, scale),
    count: bin.count,
    share: shareText(bin.count, base),
    width: most > 0 ? (bin.count / most) * 100 : 0,
    lower: bin.lower,
    upper: bin.upper,
    upperInclusive: Boolean(bin.upper_inclusive),
  }));
}

/** One object with its one value, as a row of the stored result reads. */
export interface ObjectValue {
  itemId: string | null;
  name: string;
  platform: string;
  kind: string;
  /** Only when the objects were answered in more than one unit. */
  unit: string | null;
  /** null: the object sent no value. */
  value: number | null;
  /** The object's page in XorMon, when the service sent it; null otherwise. */
  link?: string | null;
}

function linkOf(item: Record<string, unknown>): string | null {
  const name = item.name;
  const fromName = name && typeof name === "object" ? (name as { link?: unknown }).link : null;
  const link = typeof fromName === "string" ? fromName : item.link;
  return typeof link === "string" && link.trim() ? link : null;
}

function textOf(cell: unknown): string {
  if (typeof cell === "string") {
    return cell;
  }
  if (cell && typeof cell === "object" && typeof (cell as { text?: unknown }).text === "string") {
    return (cell as { text: string }).text;
  }
  return "";
}

/** NG's key from a row's cell ({text, key}, or a plain string); histograms match objects by this, never by the label. */
function keyOf(cell: unknown): string {
  if (cell && typeof cell === "object" && typeof (cell as { key?: unknown }).key === "string") {
    return (cell as { key: string }).key;
  }
  return textOf(cell);
}

function itemIdOf(item: Record<string, unknown>): string | null {
  const name = item.name;
  if (name && typeof name === "object" && typeof (name as { item_id?: unknown }).item_id === "string") {
    return (name as { item_id: string }).item_id;
  }
  const itemId = item.item_id;
  return typeof itemId === "string" ? itemId : null;
}

/** Parses stored rows into keys and values; platform/kind stay as NG's keys, and a non-number value means missing, never 0. */
export function objectValues(items: Record<string, unknown>[] | null | undefined): ObjectValue[] {
  if (!Array.isArray(items)) {
    return [];
  }
  return items.filter((item) => item && typeof item === "object").map((item) => {
    const itemId = itemIdOf(item);
    const rawUnit = item.unit;
    const unit = typeof rawUnit === "string" ? rawUnit.trim() : "";
    const value = item.value;
    return {
      itemId,
      name: textOf(item.name).trim() || itemId || "",
      platform: keyOf(item.platform).trim(),
      kind: keyOf(item.kind).trim(),
      unit: unit || null,
      value: isFiniteNumber(value) ? value : null,
      link: linkOf(item),
    };
  });
}

/** The objects of one histogram: all of them when there is one histogram, else those of its platform, kind and unit. */
export function objectsOf(histogram: XbotHistogram, all: ObjectValue[], only: boolean): ObjectValue[] {
  if (only) {
    return all;
  }
  return all.filter((object) => (!object.platform || object.platform === histogram.platform)
    && (!object.kind || object.kind === histogram.kind)
    && (!object.unit || !histogram.unit || object.unit === histogram.unit));
}

/** 0-100 heatmap position, matching the VM heatmap page: percent maps to itself; other units span from zero (or the lowest, if negative) to the highest. */
export function scalePoint(value: number, percent: boolean, lo: number, hi: number): number {
  if (percent) {
    return Math.min(100, Math.max(0, value));
  }
  // equal values still stand at their height from zero; only an all-zero scale has nothing to measure
  const start = lo < 0 ? lo : 0;
  const span = hi - start;
  if (span === 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, ((value - start) / span) * 100));
}

/**
 * The colour of one square: XorMon's heatmap scale, or the heatmap's own grey for no value. With `dark`
 * given, the scale of that theme, so a light/dark switch redraws it.
 */
export function tileColor(value: number | null, percent: boolean, lo: number, hi: number, dark?: boolean): string {
  if (!isFiniteNumber(value)) {
    return ColorUtil.NO_DATA_COLOR;
  }
  const point = scalePoint(value, percent, lo, hi);
  return ColorUtil.colorArray2rgba(dark === undefined ? ColorUtil.scaleColor(point) : ColorUtil.scaleColorFor(point, dark));
}

/** The colour ramp of the legend, the same stops the VM heatmap page draws its colour bar with. */
export function rampGradient(dark?: boolean): string {
  const stops = (ColorUtil.getColorScale(dark) as [number, string][])
    .map(([stop, color]) => `${color} ${stop * 100}%`)
    .join(", ");
  return `linear-gradient(to right, ${stops})`;
}

export interface HeatTile {
  key: string;
  name: string;
  value: number | null;
  link: string | null;
  /** "vm-erp-prod-001 · 25 %" - what the square says on hover. */
  title: string;
  color: string;
  measured: boolean;
}

export interface HeatLegend {
  low: string;
  high: string;
}

export interface DistPanel {
  key: string;
  /** The values are percentages (0-100). */
  percent: boolean;
  histogram: XbotHistogram;
  head: string;
  counts: string;
  scale: ValueScale;
  bars: BarRow[];
  objects: ObjectValue[];
  tiles: HeatTile[];
  legend: HeatLegend;
  /** "Highest: vm-sql-prod-01 · 33 %", or "" before the values per object are read. */
  highest: string;
}

/** Highest value first; only objects that have a value are sorted. */
const highestFirst = (a: ObjectValue, b: ObjectValue) => b.value - a.value;

/** The objects with the highest values, highest first (the block names three of them). */
export function topObjects(objects: ObjectValue[], count: number): ObjectValue[] {
  return objects.filter((object) => object.value !== null).sort(highestFirst).slice(0, count);
}

/** The objects whose value falls into a range, highest first; the upper edge belongs to it only when the range says so. */
export function objectsInBar(objects: ObjectValue[], bar: Pick<BarRow, "lower" | "upper" | "upperInclusive">): ObjectValue[] {
  return objects.filter((object) => object.value !== null && object.value >= bar.lower
    && (bar.upperInclusive ? object.value <= bar.upper : object.value < bar.upper))
    .sort(highestFirst);
}

export function highestText(objects: ObjectValue[], scale: ValueScale): string {
  const [top] = topObjects(objects, 1);
  return top ? `Highest: ${top.name} · ${valueText(top.value, scale)}` : "";
}

/**
 * The lowest and highest value, and the largest size of any value or bin edge. Loops, not Math.min(...values): every
 * object of a platform would be more arguments than one call can take.
 */
function valueSpan(values: number[], bins: XbotHistogramBin[]): { lo: number; hi: number; maxAbs: number } {
  let lo = values.length ? Number.POSITIVE_INFINITY : 0;
  let hi = values.length ? Number.NEGATIVE_INFINITY : 0;
  let maxAbs = 0;
  for (const value of values) {
    lo = Math.min(lo, value);
    hi = Math.max(hi, value);
    maxAbs = Math.max(maxAbs, Math.abs(value));
  }
  for (const bin of bins) {
    maxAbs = Math.max(maxAbs, Math.abs(bin.lower), Math.abs(bin.upper));
  }
  return { lo, hi, maxAbs };
}

export function distPanels(histograms: XbotHistogram[], all: ObjectValue[], dark?: boolean): DistPanel[] {
  const only = histograms.length === 1;
  return histograms.map((histogram, index) => {
    const objects = objectsOf(histogram, all, only);
    const values = objects.map((object) => object.value).filter((value): value is number => value !== null);
    const bins = binsOf(histogram);
    const { lo, hi, maxAbs } = valueSpan(values, bins);
    const scale = valueScale(histogram.unit, maxAbs);
    const percent = isPercentUnit(histogram.unit) || scale.shortcut === "%";
    const tiles = objects.map((object, at) => ({
      key: object.itemId || `${object.name}-${at}`,
      name: object.name,
      title: `${object.name} · ${object.value === null ? "no data" : valueText(object.value, scale)}`,
      color: tileColor(object.value, percent, lo, hi, dark),
      measured: object.value !== null,
      value: object.value,
      link: object.link ?? null,
    }));
    const legend: HeatLegend = percent
      ? { low: "0 %", high: "100 %" }
      : values.length
        ? { low: valueText(lo < 0 ? lo : 0, scale), high: valueText(hi, scale) }
        : { low: "", high: "" };
    return {
      key: `${histogram.platform}-${histogram.kind}-${histogram.key}-${index}`,
      percent,
      histogram,
      head: histogramHead(histogram, scale),
      counts: countsLine([histogram]),
      scale,
      bars: histogramBars(histogram, scale),
      objects,
      tiles,
      legend,
      highest: highestText(objects, scale),
    };
  });
}

/** Where the values per object stand: not to be had, on their way, read, or failed. */
export type ItemsState =
  | { state: "none"; reason: string }
  | { state: "reading" }
  | { state: "read"; objects: ObjectValue[]; total: number; complete: boolean; problem: string | null }
  | { state: "failed"; reason: string };

export const NO_ITEMS_KEPT = "No values per object were kept for this answer, so there is no heatmap.";
export const ITEMS_NOT_READABLE = "The values per object cannot be read here, so there is no heatmap.";
export const ITEMS_READING = "Reading the values per object…";

export function initialItems(dataRef: XbotDataRef | null | undefined, canLoad: boolean): ItemsState {
  if (!dataRef?.ref) {
    return { state: "none", reason: NO_ITEMS_KEPT };
  }
  if (dataRef.state !== "present") {
    return { state: "none", reason: "The values per object are no longer kept; ask again to draw the heatmap." };
  }
  if (!canLoad) {
    return { state: "none", reason: ITEMS_NOT_READABLE };
  }
  return { state: "reading" };
}

export function itemsFromRead(read: ItemsRead, total: number): ItemsState {
  if (!read.items.length && read.problem) {
    return { state: "failed", reason: read.problem };
  }
  const objects = objectValues(read.items);
  return { state: "read", objects, total: Math.max(total || 0, objects.length), complete: read.complete, problem: read.problem };
}

/** Why the heatmap cannot be shown, or null when it can (or soon will). */
export function heatmapBlocked(items: ItemsState): string | null {
  return items.state === "none" || items.state === "failed" ? items.reason : null;
}

/** A table of the block for Copy, CSV and JSON, with what it leaves out: rows missing and the sentence about it. */
export interface DistTable {
  header: string[];
  /** Numbers are numbers, so the file writes them the reader's way. */
  rows: ExportCell[][];
  missing: number;
  note: string;
}

/** Objects the histograms count, whether or not they sent a value. */
function itemCount(panels: DistPanel[]): number {
  return panels.reduce((sum, panel) => sum + countOf(panel.histogram.item_count), 0);
}

/** One row per range, as the bars show them. The column names follow the old chat's block. */
export function histogramTable(panels: DistPanel[]): DistTable {
  const header = ["group", "metric", "platform", "kind", "unit", "interval", "objects", "percent"];
  const rows = panels.flatMap((panel) => panel.bars.map((bar) => [
    panel.head,
    panel.histogram.label || panel.histogram.key,
    labelOrKey(panel.histogram.platform_label, panel.histogram.platform),
    labelOrKey(panel.histogram.kind_label, panel.histogram.kind),
    panel.scale.shortcut,
    bar.range,
    bar.count,
    bar.share,
  ]));
  return { header, rows, missing: 0, note: `${numberText(itemCount(panels))} objects (complete)` };
}

/** One row per object, as the squares show them; a table short of objects says so. */
export function heatmapTable(panels: DistPanel[], items: ItemsState): DistTable {
  const header = ["id", "name", "metric", "value", "unit"];
  const rows = panels.flatMap((panel) => panel.objects.map((object) => [
    object.itemId || "",
    object.name,
    panel.histogram.label || panel.histogram.key,
    object.value === null ? "no data" : exportNumber(object.value, panel.scale),
    panel.scale.shortcut,
  ]));
  if (items.state === "reading") {
    const objects = itemCount(panels);
    return {
      header, rows, missing: objects,
      note: `0 of ${numberText(objects)} objects - INCOMPLETE: the values per object are still being read; try again in a moment.`,
    };
  }
  if (items.state !== "read" || items.complete) {
    return { header, rows, missing: 0, note: `${numberText(rows.length)} objects (complete)` };
  }
  const missing = Math.max(0, items.total - rows.length);
  return {
    header,
    rows,
    missing,
    note: `${numberText(rows.length)} of ${numberText(items.total)} objects - INCOMPLETE: `
      + `${numberText(missing)} objects could not be read and are not included.`,
  };
}

/** The block for Copy, CSV and JSON: rows match the view on screen; JSON always carries every histogram and, once read, every object. */
export function distributionExport(
  block: XbotDistributionBlock,
  panels: DistPanel[],
  items: ItemsState,
  view: DistView,
  perObject = "",
): XbotExport {
  const table = view === "heatmap" ? heatmapTable(panels, items) : histogramTable(panels);
  const read = items.state === "read" ? items : null;
  return {
    name: block.title || (panels.length === 1 ? panels[0].head : "Distribution across objects"),
    header: table.header,
    rows: table.rows,
    complete: table.missing === 0 && !table.note.includes("INCOMPLETE"),
    missing: table.missing,
    note: table.note,
    json: {
      block: "distribution",
      view,
      window: windowJson(block.config?.window),
      values: perObject || null,
      histograms: panels.map((panel) => ({
        platform: panel.histogram.platform,
        platform_label: panel.histogram.platform_label ?? null,
        kind: panel.histogram.kind,
        kind_label: panel.histogram.kind_label ?? null,
        key: panel.histogram.key,
        label: panel.histogram.label ?? null,
        unit: panel.histogram.unit ?? null,
        item_count: panel.histogram.item_count,
        measured_count: panel.histogram.measured_count,
        missing_count: panel.histogram.missing_count,
        bins: binsOf(panel.histogram).map((bin) => ({
          lower: bin.lower,
          upper: bin.upper,
          upper_inclusive: Boolean(bin.upper_inclusive),
          count: bin.count,
        })),
      })),
      objects: read ? read.objects.map((object) => ({
        item_id: object.itemId,
        name: object.name,
        platform: object.platform || null,
        kind: object.kind || null,
        unit: object.unit,
        value: object.value,
      })) : null,
      objects_total: read ? read.total : null,
    },
  };
}

/** A value in the file: the unit's own rounding, as a number without thousands separators. */
function exportNumber(value: number, scale: ValueScale): number {
  return scale.unit ? Number(UnitUtil.roundValue(value, scale.magnitude, scale.unit)) : value / scale.magnitude;
}

function countOf(value: unknown): number {
  return isFiniteNumber(value) && value > 0 ? value : 0;
}
