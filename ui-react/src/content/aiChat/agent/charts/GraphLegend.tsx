import { Table, TableColumnsType, Tooltip } from "antd";
import { FC, useMemo, useRef } from "react";
import { isFiniteNumber, measureNumberText } from "../format";
import { XbotOnOpenLink } from "../host";
import { NgLink, pressable } from "../parts";

// The legend of XorMon's own graphs (component/graph/GraphTable.tsx), for the chat's chart: a small bordered
// table under the plot - a square in the line's colour, the name, Avg and Max
// with the unit once in the heading. A click on the square hides or shows the line, a double click keeps only
// it (and again shows them all). Built after the product's standalone copy, boxParts/netflow/NetflowLegend.tsx.

export interface LegendLine {
  name: string;
  /** The page of the line's object; its name is then a link, as on XorMon's graph pages. */
  link?: string | null;
  color: string;
  /** In the axis's unit (already divided by its step, as the plot draws it); NaN when the line has no value. */
  avg: number;
  max: number;
  min: number;
  last: number;
  /** When the line was highest and lowest ("07:00"), said on hover of its number; "" when not known. */
  maxAt?: string;
  minAt?: string;
}

interface LegendRow extends LegendLine {
  key: string;
  index: number;
}

const COLOR_SQUARE_WIDTH = 18;

const TITLES: Record<"avg" | "max" | "min" | "last", string> = { avg: "Avg", max: "Max", min: "Min", last: "Last" };
/** A second click within this time is a double click, which keeps only the line clicked. */
const DOUBLE_CLICK_MS = 400;

export interface LineStats {
  avg: number;
  max: number;
  min: number;
  last: number;
  /** Where in the samples the highest and lowest value stand; -1 when the line has none. */
  maxIndex: number;
  minIndex: number;
}

/** Avg, max, min and the last value of a line's samples; a missing sample counts for none of them. */
export function lineStats(values: readonly (number | null)[]): LineStats {
  let sum = 0;
  let count = 0;
  let maxIndex = -1;
  let minIndex = -1;
  let last = Number.NaN;
  values.forEach((value, index) => {
    if (!isFiniteNumber(value)) {
      return;
    }
    sum += value;
    count += 1;
    last = value;
    if (maxIndex < 0 || value > (values[maxIndex])) {
      maxIndex = index;
    }
    if (minIndex < 0 || value < (values[minIndex])) {
      minIndex = index;
    }
  });
  if (!count) {
    return { avg: Number.NaN, max: Number.NaN, min: Number.NaN, last: Number.NaN, maxIndex: -1, minIndex: -1 };
  }
  return { avg: sum / count, max: values[maxIndex], min: values[minIndex], last, maxIndex, minIndex };
}

/** The lines left shown after a double click on one: only it, or all of them again when it already stood alone. */
export function isolate(hidden: readonly boolean[], index: number): boolean[] {
  const alone = hidden.every((off, at) => (at === index ? !off : off));
  return hidden.map((_, at) => (alone ? false : at !== index));
}

export const GraphLegend: FC<{
  lines: LegendLine[];
  /** The axis's unit, said once in the name column's heading ("Name [GiB]"). */
  unit: string;
  /** Decimals of Avg and Max, as XorMon's graphs print them. */
  decimals: number;
  hidden: boolean[];
  onHidden: (hidden: boolean[]) => void;
  onOpenLink?: XbotOnOpenLink;
}> = ({ lines, unit, decimals, hidden, onHidden, onOpenLink }) => {
  // One line: every number of it (the row the chart used to say in words). More lines: Avg and Max, as XorMon's.
  const keys = lines.length === 1 ? (["avg", "max", "min", "last"] as const) : (["avg", "max"] as const);
  const lastClick = useRef<{ index: number; at: number } | null>(null);
  const rows = useMemo<LegendRow[]>(() => lines.map((line, index) => ({ ...line, key: `${index}`, index })), [lines]);

  const press = (index: number) => {
    const now = Date.now();
    const twice = lastClick.current?.index === index && now - lastClick.current.at < DOUBLE_CLICK_MS;
    lastClick.current = twice ? null : { index, at: now };
    const toggled = hidden.map((off, at) => (at === index ? !off : off));
    // the first click of a double one already toggled the line; the double click then decides from the start
    onHidden(twice ? isolate(toggled, index) : toggled);
  };

  const number = (value: number) => (Number.isFinite(value) ? measureNumberText(value, decimals) : "-");
  const columns: TableColumnsType<LegendRow> = [
    {
      key: "color",
      className: "square-td",
      width: COLOR_SQUARE_WIDTH,
      render: (_, row) => <Tooltip
        mouseLeaveDelay={0}
        mouseEnterDelay={0.2}
        title="Click to show/hide this line · double-click to show only this line"
      >
        <div
          role="button"
          aria-label={`${hidden[row.index] ? "Show" : "Hide"} ${row.name}`}
          aria-pressed={!hidden[row.index]}
          className="xm-xbot-legend-square"
          onClick={() => press(row.index)}
          {...pressable(() => press(row.index))}
          style={{ backgroundColor: row.color, opacity: hidden[row.index] ? 0.4 : 1 }}
        />
      </Tooltip>,
    },
    {
      key: "name",
      title: unit ? `Name [${unit}]` : "Name",
      dataIndex: "name",
      ellipsis: true,
      render: (name: string, row: LegendRow) => (row.link
        ? <NgLink path={row.link} onOpen={onOpenLink}>{name}</NgLink>
        : name),
      sorter: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
    },
    ...keys.map((key) => ({
      key,
      title: TITLES[key],
      dataIndex: key,
      align: "right" as const,
      // four numbers of one line leave the name room in the narrow bubble only when each is a little narrower
      width: lines.length === 1 ? 48 : 64,
      sorter: lines.length > 1
        ? (a: LegendRow, b: LegendRow) => (Number.isFinite(a[key]) ? a[key] : -1) - (Number.isFinite(b[key]) ? b[key] : -1)
        : undefined,
      sortDirections: ["descend", "ascend"] as ("descend" | "ascend")[],
      render: (value: number, row: LegendRow) => {
        const at = key === "max" ? row.maxAt : key === "min" ? row.minAt : "";
        return at ? <span title={`at ${at}`}>{number(value)}</span> : number(value);
      },
    })),
  ];

  return <div className="xm-xbot-graph-legend">
    <Table<LegendRow>
      size="small"
      tableLayout="fixed"
      dataSource={rows}
      columns={columns}
      pagination={false}
      bordered
      scroll={{ y: 90 }}
    />
  </div>;
};
