import { Color } from "@const/color.constants";
import { COLORS, COLORS_DIM, STATUS } from "@const/healthStatus.constants";
import { XbotCell, XbotColumn, XbotMeasureLabel, XbotStatusPalette, XbotWindowLabel } from "@dto/pyxbot-agent.dto";
import { ThemeUtil } from "src/util/ThemeUtil";

/** How numbers, times and state words look in an agent answer; numbers the composer already spoke are drawn as spoken, unchanged. */
// The units' steps (KiB, MiB, Mb/s) mirror the Xbot service's own (Python), not XorMon's graph formatting: a number
// in a table or chart must read the same as the answer's sentence about it.

/** A raw number for a table cell: grouped, and rounded only as far as the eye needs. */
export function numberText(value: number): string {
  if (!Number.isFinite(value)) {
    return String(value);
  }
  if (Number.isInteger(value)) {
    return value.toLocaleString("en-US");
  }
  const size = Math.abs(value);
  const options: Intl.NumberFormatOptions = size >= 100
    ? { maximumFractionDigits: 1 }
    : size >= 1
      ? { maximumFractionDigits: 2 }
      : { maximumSignificantDigits: 3 };
  return value.toLocaleString("en-US", options);
}

/** The most decimals a precision may ask for; the browser's number formatting stops at 20. */
const MOST_DECIMALS = 20;

/** A number of decimals when `said` is a whole number from 0 to 20, else null. */
function decimalsOf(said: unknown): number | null {
  return typeof said === "number" && Number.isInteger(said) && said >= 0 && said <= MOST_DECIMALS ? said : null;
}

/** The measure's own decimal precision ("Default Precision"), or null when it has none; anything outside 0-20 is read as none. */
export function precisionOf(measure: XbotMeasureLabel | null | undefined): number | null {
  return decimalsOf((measure as unknown as { precision?: unknown } | null | undefined)?.precision);
}

/** A value with exactly the measure's own precision ("36.4" for one decimal), else rounded the way numberText rounds any number. */
export function measureNumberText(value: number, precision: number | null | undefined): string {
  const decimals = decimalsOf(precision);
  if (!Number.isFinite(value) || decimals === null) {
    return numberText(value);
  }
  return value.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Bytes step by 1024 ("78.3 GiB"), bits and rates by 1000 ("55.5 Mb/s"); the service's BYTE_LADDER, entry for entry (its test checks). */
export const AMOUNT_LADDERS: Readonly<Record<string, { step: number; units: readonly string[] }>> = {
  bytes: { step: 1024, units: ["B", "KiB", "MiB", "GiB", "TiB", "PiB"] },
  bytes_per_second: { step: 1000, units: ["B/s", "kB/s", "MB/s", "GB/s", "TB/s", "PB/s"] },
  bit: { step: 1000, units: ["b", "kb", "Mb", "Gb", "Tb", "Pb"] },
  bits_per_second: { step: 1000, units: ["b/s", "kb/s", "Mb/s", "Gb/s", "Tb/s", "Pb/s"] },
};

/** Whether NG's key of a unit has a ladder its amounts are stepped on (bytes, bits and their rates). */
export function isSteppedUnit(unitKey: string | null | undefined): unitKey is string {
  return typeof unitKey === "string" && Object.prototype.hasOwnProperty.call(AMOUNT_LADDERS, unitKey);
}

/** The step of a ladder an amount is read in: what the amount is divided by, and the unit said after it. */
export interface AmountStep {
  divisor: number;
  unit: string;
}

/** The ladder step an amount of this size reads on, chosen from the unit key alone; null for a key with no ladder. */
export function amountStep(size: number, unitKey: string | null | undefined): AmountStep | null {
  const ladder = isSteppedUnit(unitKey) ? AMOUNT_LADDERS[unitKey] : null;
  if (!ladder) {
    return null;
  }
  const magnitude = Math.abs(size);
  let index = 0;
  while (index + 1 < ladder.units.length && magnitude >= ladder.step ** (index + 1)) {
    index += 1;
  }
  return { divisor: ladder.step ** index, unit: ladder.units[index] };
}

/** Rounds like the service does: an exact half rounds to the even digit, unlike the browser's away-from-zero default. */
function fixedAsSaid(value: number, decimals: number): string {
  const text = value.toFixed(decimals);
  const longer = value.toFixed(decimals + 1);
  if (!longer.endsWith("5") || Number(longer) !== value) {
    return text;
  }
  const toward = withoutEnd(longer.slice(0, -1), ".");
  const last = toward.charCodeAt(toward.length - 1) - 48;
  return last % 2 === 0 ? toward : text;
}

/** The text without the one character it may end with. */
function withoutEnd(text: string, end: string): string {
  return text.endsWith(end) ? text.slice(0, -end.length) : text;
}

/** A stepped amount rounded by its size, three significant digits as a rule: "117", "78.3", "1.54". */
function steppedNumber(value: number): string {
  const size = Math.abs(value);
  let text = fixedAsSaid(value, size >= 100 ? 0 : size >= 10 ? 1 : 2);
  if (text.includes(".")) {
    while (text.endsWith("0")) {
      text = text.slice(0, -1);
    }
    text = withoutEnd(text, ".");
  }
  return text === "-0" ? "0" : text;
}

/** An amount as a person reads it: the words, the number in the unit said, and that unit ("" for none). */
export interface AmountText {
  text: string;
  number: number;
  unit: string;
}

/** A number and its unit as a person reads it: stepped and rounded by size for a laddered unit (bytes, bits, their rates), else kept as-is with NG's precision. */
export function amountText(
  value: number,
  unitKey: string | null | undefined,
  unit: string | null | undefined,
  precision?: number | null,
): AmountText {
  const said = typeof unit === "string" ? unit.trim() : "";
  if (!isFiniteNumber(value)) {
    return { text: "", number: value, unit: said };
  }
  const step = amountStep(value, unitKey);
  if (!step) {
    const number = measureNumberText(value, precision);
    return { text: said ? `${number} ${said}` : number, number: value, unit: said };
  }
  const scaled = step.divisor === 1 ? value : value / step.divisor;
  return { text: `${steppedNumber(scaled)} ${step.unit}`, number: scaled, unit: step.unit };
}

/** "57 rows", "1 row". */
export function countText(count: number, one: string, many: string): string {
  return `${numberText(count)} ${count === 1 ? one : many}`;
}

const clocks = new Map<string, Intl.DateTimeFormat>();

function clockFor(timezone: string | null | undefined): Intl.DateTimeFormat {
  const zone = timezone || "";
  let clock = clocks.get(zone);
  if (!clock) {
    const options: Intl.DateTimeFormatOptions = {
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    };
    try {
      clock = new Intl.DateTimeFormat("en-GB", zone ? { ...options, timeZone: zone } : options);
    } catch {
      // A zone this browser does not know: the browser's own time is still a time.
      clock = new Intl.DateTimeFormat("en-GB", options);
    }
    clocks.set(zone, clock);
  }
  return clock;
}

interface ClockParts {
  date: string;
  minute: string;
  second: string;
}

export function clockParts(ms: number, timezone: string | null | undefined): ClockParts {
  const part: Record<string, string> = {};
  for (const piece of clockFor(timezone).formatToParts(new Date(ms))) {
    part[piece.type] = piece.value;
  }
  return {
    date: `${part.year}-${part.month}-${part.day}`,
    minute: `${part.hour}:${part.minute}`,
    second: `${part.hour}:${part.minute}:${part.second}`,
  };
}

/** A number that is one: not NaN, not infinite, not anything else. */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** "YYYY-MM-DD HH:mm" in the answer's own time zone. */
export function timeText(ms: number, timezone?: string | null): string {
  if (!isFiniteNumber(ms)) {
    return "";
  }
  const at = clockParts(ms, timezone);
  return `${at.date} ${at.minute}`;
}

/** A moment inside a window: just "07:00" when the whole window is one day, the full date otherwise. */
export function momentText(ms: number, window: XbotWindowLabel | null | undefined): string {
  if (!isFiniteNumber(ms)) {
    return "";
  }
  if (!window || !isFiniteNumber(window.from) || !isFiniteNumber(window.to)) {
    // a window without its edges still names the zone its moments are said in
    return timeText(ms, window?.timezone);
  }
  const at = clockParts(ms, window.timezone);
  const first = clockParts(window.from, window.timezone).date;
  const last = clockParts(Math.max(window.from, window.to - 1), window.timezone).date;
  return first === last && at.date === first ? at.minute : `${at.date} ${at.minute}`;
}

/** Wall-clock time in the window's zone, for a chart axis, which has no notion of zones. */
export function wallClock(ms: number, timezone: string | null | undefined): string {
  const at = clockParts(ms, timezone);
  return `${at.date} ${at.second}`;
}

/** The text a raw (untyped) cell shows; a typed cell brings its own text. */
export function cellText(cell: XbotCell, column: XbotColumn | null, timezone: string | null): string {
  if (cell === null || cell === undefined) {
    return "";
  }
  if (typeof cell === "boolean") {
    return cell ? "yes" : "no";
  }
  if (typeof cell === "number") {
    return column?.kind === "time" ? timeText(cell, timezone) : numberText(cell);
  }
  if (typeof cell === "string") {
    return cell;
  }
  return typeof cell.text === "string" ? cell.text : "";
}

/** What the page shows for one of NG's keys: NG's label when it gave one, else the key itself; a blank label counts as none. */
export function labelOrKey(label: string | null | undefined, key: string | null | undefined): string {
  const said = typeof label === "string" ? label.trim() : "";
  if (said) {
    return said;
  }
  return typeof key === "string" ? key.trim() : "";
}

/** The kind and platform of an object as a block names them, each with NG's label beside its key. */
export interface XbotKindAndPlatform {
  kind?: string | null;
  kind_label?: string | null;
  platform?: string | null;
  platform_label?: string | null;
}

/** "VM · VMware": what an object is, in NG's words, kind first; falls back to "vm · vmware" without labels. */
export function kindPlatformText(thing: XbotKindAndPlatform | null | undefined): string {
  if (!thing) {
    return "";
  }
  return [labelOrKey(thing.kind_label, thing.kind), labelOrKey(thing.platform_label, thing.platform)]
    .filter(Boolean)
    .join(" · ");
}

// The names XorMon's menu gives the platforms, for an answer whose agent sent only the keys.
const PLATFORM_NAMES: Record<string, string> = {
  vmware: "VMware", nutanix: "Nutanix", hyperv: "Hyper-V", proxmox: "Proxmox", ovirt: "oVirt", xen: "XenServer",
  oraclevm: "Oracle VM", oracle: "Oracle", kubernetes: "Kubernetes", openshift: "OpenShift", docker: "Docker",
  aws: "AWS", azure: "Azure", gcp: "GCP", power: "IBM Power", linux: "Linux", windows: "Windows", solaris: "Solaris",
  sqlserver: "SQL Server", postgres: "PostgreSQL", db2: "Db2", netapp: "NetApp", purestorage: "Pure Storage",
  "3par": "3PAR", cisco: "Cisco", brocade: "Brocade", hitachi: "Hitachi", unity: "Unity", vmax: "VMAX",
};

const KIND_NAMES: Record<string, string> = { vm: "VM", lpar: "LPAR", lun: "LUN", vios: "VIOS", esxi: "ESXi host", ldom: "LDOM" };

/** True for a platform key XorMon's menu names ("vmware"), so a label's "vm · vmware" can be read as kind and platform. */
export function isPlatformKey(word: string): boolean {
  return Object.hasOwn(PLATFORM_NAMES, (word || "").trim().toLowerCase());
}

/** "VMware VM" instead of "vm · vmware": the agent's labels when it sends them, the menu's names of the keys otherwise. */
export function humanKindPlatform(thing: XbotKindAndPlatform | null | undefined): string {
  if (!thing) {
    return "";
  }
  const platformKey = (thing.platform || "").trim();
  const kindKey = (thing.kind || "").trim();
  const platform = (thing.platform_label || "").trim()
    || PLATFORM_NAMES[platformKey.toLowerCase()]
    || (platformKey ? platformKey[0].toUpperCase() + platformKey.slice(1) : "");
  const kindWords = kindKey.replace(/_/g, " ");
  const kind = (thing.kind_label || "").trim()
    || KIND_NAMES[kindKey.toLowerCase()]
    || (kindWords.length <= 3 ? kindWords.toUpperCase() : kindWords);
  return [platform, kind].filter(Boolean).join(" ");
}

/** "Average CPU (%)": a column's or a measure's label with its unit. */
export function columnHead(column: { label: string; unit?: string | null }): string {
  return column.unit ? `${column.label} (${column.unit})` : column.label;
}

const HEALTH_WORDS: string[] = [STATUS.OK, STATUS.WARNING, STATUS.CRITICAL, STATUS.UNKNOWN, STATUS.IGNORED];

/** The colour XorMon paints a state word with (health/advisor palettes, read at draw time for the dark theme), or "" if unknown. */
export function statusColor(word: string | null | undefined, palette: XbotStatusPalette | null | undefined, dark?: boolean): string {
  const state = (word || "").trim();
  if (!state || !palette) {
    return "";
  }
  if (palette === "health") {
    // `dark` given: the palette of that theme, so a light/dark switch repaints the dot
    const colors = dark === undefined ? ThemeUtil.getHsColors() : dark ? COLORS_DIM : COLORS;
    return HEALTH_WORDS.includes(state) ? (colors as Record<string, string>)[state] || "" : "";
  }
  if (palette === "advisor") {
    const colors = Color.advisor as Record<string, string>;
    return Object.prototype.hasOwnProperty.call(colors, state) ? colors[state] : "";
  }
  return "";
}
