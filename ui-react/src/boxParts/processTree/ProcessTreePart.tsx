import { ColumnHeightOutlined, LeftOutlined, RightOutlined } from "@ant-design/icons";
import { ProcessSnapshotBox } from "@dto/pageResponse.dto";
import { ProcessSnapshotsResponseDTO } from "@dto/processSnapshot.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { Button, DatePicker, Select, Tag } from "antd";
import { PresetColorType, PresetStatusColorType } from "antd/es/_util/colors";
import { TableProps } from "antd/es/table";
import dayjs, { Dayjs } from "dayjs";
import { FC, useEffect, useMemo, useState } from "react";
import { XmTableScope } from "src/component/table/XmTable";
import { ColProps } from "src/component/table/tableTypes";
import { getApi } from "src/util/apiCalls";
import { GLOB } from "src/util/Glob";
import { TextUtil } from "src/util/TextUtil";
import {
  buildProcessTree,
  collectKeys,
  countProcesses,
  ProcessNode,
  ProcessSample,
} from "./process-data";
import "./ProcessTreePart.less";

const COMMAND_MAX_CHARS = 40;

/** Compact human string for a KiB value (VSZ / RSS come from `ps` in KiB). */
function fmtKb(kb: number): string {
  if (kb >= 1024 * 1024) return (kb / (1024 * 1024)).toFixed(1) + "g";
  if (kb >= 1024) return (kb / 1024).toFixed(1) + "m";
  return kb + "k";
}

/** Heat class for a percentage (cpu / mem): hot >= 20%, warm >= 5%. */
function pctClass(v: number): string {
  if (v >= 60) return "xm-pt-num xm-pt-hot";
  if (v >= 30) return "xm-pt-num xm-pt-warm";
  return "xm-pt-num";
}

type StatColor = PresetColorType | PresetStatusColorType;

/** Map the primary STAT letter to an antd Tag preset colour + label. */
function statMeta(stat: string): { color: StatColor; label: string; } {
  switch (stat[0]) {
    case "R": return { color: "success", label: "running" };
    case "S": return { color: "processing", label: "sleeping" };
    case "I": return { color: "default", label: "idle" };
    case "D": return { color: "warning", label: "uninterruptible" };
    case "T": return { color: "warning", label: "stopped" };
    case "Z": return { color: "error", label: "zombie" };
    default: return { color: "default", label: stat };
  }
}

function StatTag({ stat }: { stat: string; }) {
  const { color, label } = statMeta(stat);
  return (
    <Tag color={color} title={label} style={{ fontFamily: "monospace", marginInlineEnd: 0 }}>
      {stat}
    </Tag>
  );
}

/** Flatten the whole forest into a single list (no `children`). */
function flatten(nodes: ProcessNode[], acc: ProcessNode[] = []): ProcessNode[] {
  for (const n of nodes) {
    acc.push({ ...n, children: undefined });
    if (n.children) flatten(n.children, acc);
  }
  return acc;
}


export interface ProcessTreeProps {
  box: ProcessSnapshotBox;
}

const ProcessTreePart: FC<ProcessTreeProps> = ({ box }) => {
  const [gs] = useState(() => new XmTableScope<ProcessNode>());

  // The day currently shown; defaults to the day of the most recent snapshot,
  // in the user's timezone (dayjs default tz is set by DateUtil from the profile).
  const [selectedDay, setSelectedDay] = useState<Dayjs>(() => dayjs(box.latestTimestamp).tz());
  const [samples, setSamples] = useState<ProcessSample[]>([]);
  const [loading, setLoading] = useState(false);

  // Lazy-fetch just the selected day's snapshots (bounds the payload). The day's
  // [start, end] are resolved in the user's timezone, then sent as absolute unix
  // ms so the server needs no timezone logic.
  useEffect(() => {
    const ac = new AbortController();
    const dayStr = selectedDay.format("YYYY-MM-DD");
    const start = dayjs.tz(dayStr).valueOf();
    const end = dayjs.tz(dayStr).endOf("day").valueOf();
    setLoading(true);
    getApi<ProcessSnapshotsResponseDTO>(
      `/api/configuration/v1/process_snapshots?item_id=${encodeURIComponent(box.item_id)}&start=${start}&end=${end}`,
      ac.signal,
    ).then(
      resp => setSamples(resp.data.data ?? []),
      () => { /* aborted or failed */ },
    ).finally(() => setLoading(false));
    return () => ac.abort();
  }, [box.item_id, selectedDay]);

  // Snapshots newest-first for the picker.
  const ordered = useMemo(() => [...samples].sort((a, b) => b.timestamp - a.timestamp), [samples]);
  const [selectedTs, setSelectedTs] = useState<number | undefined>();

  const selectedIdx = Math.max(0, ordered.findIndex(s => s.timestamp === selectedTs));
  const current = ordered[selectedIdx] ?? ordered[0];

  const tree = useMemo(() => buildProcessTree(current?.processes ?? []), [current]);
  const flat = useMemo(() => flatten(tree), [tree]);
  const allKeys = useMemo(() => collectKeys(tree), [tree]);
  const rootKeys = useMemo(() => tree.map(n => n.key), [tree]);
  const total = useMemo(() => countProcesses(tree), [tree]);

  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [flatMode, setFlatMode] = useState(false);

  // When the day's data (re)loads, snap the picker to the newest snapshot and expand it.
  useEffect(() => { setSelectedTs(ordered[0]?.timestamp); }, [ordered]);
  useEffect(() => { setExpanded(new Set(allKeys)); }, [allKeys]);

  const sampleOptions = ordered.map(s => ({
    value: s.timestamp,
    label: DateUtil.getShortDateTime(s.timestamp) + (s.reason ? ` — ${s.reason}` : ""),
  }));
  // Newest is index 0, so "older" steps forward in the array, "newer" steps back.
  const stepSample = (delta: number) => {
    const next = ordered[selectedIdx + delta];
    if (next) setSelectedTs(next.timestamp);
  };

  const allOpen = expanded.size >= allKeys.length;
  const toggleAll = () => setExpanded(allOpen ? new Set(rootKeys) : new Set(allKeys));

  const handleChange: TableProps<ProcessNode>["onChange"] = (_pagination, filters, sorter) => {
    const hasFilter = Object.values(filters).some(v => Array.isArray(v) && v.length > 0);
    const hasSort = (Array.isArray(sorter) ? sorter : [sorter]).some(s => s?.order);
    setFlatMode(hasFilter || hasSort);
  };

  const commandTitle = (
    <span>
      <ColumnHeightOutlined
        title="Expand / collapse all"
        style={{ marginRight: 8, cursor: "pointer" }}
        onClick={e => {
          e.stopPropagation();
          toggleAll();
        }}
      />
      COMMAND
    </span>
  );

  const columns: ColProps<ProcessNode>[] = [
    {
      title: commandTitle,
      dataIndex: "command",
      key: "command",
      width: 400,
      ellipsis: { showTitle: false },
      filter: { field: ["command"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.command, b.command),
      render: (cmd: string) => <span className="xm-pt-cmd">{TextUtil.trimEnd(cmd, COMMAND_MAX_CHARS)}</span>,
    },
    {
      title: "USER",
      dataIndex: "user",
      key: "user",
      minWidth: 90,
      filter: { field: ["user"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.user, b.user),
      noTooltip: true,
    },
    {
      title: "PID",
      dataIndex: "pid",
      key: "pid",
      minWidth: 70,
      filter: { field: ["pid"], type: "number" },
      sorter: (a, b) => a.pid - b.pid,
      render: (pid: number) => <span className="xm-pt-num">{pid}</span>,
      noTooltip: true,
    },
    {
      title: "%CPU",
      dataIndex: "cpu",
      key: "cpu",
      minWidth: 70,
      filter: { field: ["cpu"], type: "number" },
      sorter: (a, b) => a.cpu - b.cpu,
      render: (cpu: number) => <span className={pctClass(cpu)}>{cpu.toFixed(1)}</span>,
      noTooltip: true,
    },
    {
      title: "%MEM",
      dataIndex: "mem",
      key: "mem",
      minWidth: 75,
      filter: { field: ["mem"], type: "number" },
      sorter: (a, b) => a.mem - b.mem,
      render: (mem: number) => <span className={pctClass(mem)}>{mem.toFixed(1)}</span>,
      noTooltip: true,
    },
    {
      title: "VSZ",
      dataIndex: "vsz",
      key: "vsz",
      minWidth: 72,
      filter: { field: ["vsz"], type: "number" },
      sorter: (a, b) => a.vsz - b.vsz,
      render: (vsz: number) => <span className="xm-pt-num">{fmtKb(vsz)}</span>,
      noTooltip: true,
    },
    {
      title: "RSS",
      dataIndex: "rss",
      key: "rss",
      minWidth: 72,
      filter: { field: ["rss"], type: "number" },
      sorter: (a, b) => a.rss - b.rss,
      render: (rss: number) => <span className="xm-pt-num">{fmtKb(rss)}</span>,
      noTooltip: true,
    },
    {
      title: "TTY",
      dataIndex: "tty",
      key: "tty",
      minWidth: 70,
      filter: { field: ["tty"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.tty, b.tty),
      noTooltip: true,
    },
    {
      title: "STAT",
      dataIndex: "stat",
      key: "stat",
      minWidth: 76,
      filter: { field: ["stat"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.stat, b.stat),
      render: (stat: string) => <StatTag stat={stat} />,
      noTooltip: true,
    },
    {
      title: "START",
      dataIndex: "start",
      key: "start",
      minWidth: 74,
      filter: { field: ["start"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.start, b.start),
      noTooltip: true,
    },
    {
      title: "TIME",
      dataIndex: "time",
      key: "time",
      minWidth: 70,
      filter: { field: ["time"], type: "string" },
      sorter: (a, b) => GLOB.naturalSort(a.time, b.time),
      noTooltip: true,
    },
  ];

  return (
    <section className="xm-process-tree">
      {/* day + snapshot picker */}
      <div className="xm-pt-toolbar">
        <span className="xm-pt-toolbar-label">Day</span>
        <DatePicker
          size="small"
          value={selectedDay}
          onChange={d => d && setSelectedDay(d)}
          allowClear={false}
          disabledDate={d => d.valueOf() > Date.now()}
        />
        <span className="xm-pt-toolbar-label">Snapshot</span>
        <Button
          size="small"
          icon={<LeftOutlined />}
          title="Older snapshot"
          disabled={selectedIdx >= ordered.length - 1}
          onClick={() => stepSample(1)}
        />
        <Select
          size="small"
          value={current?.timestamp}
          onChange={setSelectedTs}
          options={sampleOptions}
          disabled={!ordered.length}
          style={{ minWidth: 200 }}
        />
        <Button
          size="small"
          icon={<RightOutlined />}
          title="Newer snapshot"
          disabled={selectedIdx <= 0}
          onClick={() => stepSample(-1)}
        />

      </div>

      {ordered.length ? (
        <gs.XmTable
          rowKey="key"
          className="xm-pt-grid"
          tableLayout="fixed"
          forceVirtual
          fillHeight
          dataSource={flatMode ? flat : tree}
          columns={columns}
          onChange={handleChange}
          expandable={{
            expandedRowKeys: [...expanded],
            onExpand: (open, record) =>
              setExpanded(prev => {
                const next = new Set(prev);
                if (open) next.add(record.key);
                else next.delete(record.key);
                return next;
              }),
          }}
        />
      ) : (
        <div className="xm-pt-empty">
          {loading ? "Loading…" : "No snapshots for the selected day — pick another day."}
        </div>
      )}

      {/* footer legend */}
      <footer className="xm-pt-footer">
        <span className="xm-pt-legend-title">STAT</span>
        <span><StatTag stat="R" /> running</span>
        <span><StatTag stat="S" /> sleeping</span>
        <span><StatTag stat="D" /> uninterruptible / stopped</span>
        <span><StatTag stat="Z" /> zombie</span>
        <span className="xm-pt-count">{total} processes</span>
      </footer>
    </section>
  );
};

export default ProcessTreePart;
