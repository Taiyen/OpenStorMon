import { ItemStateDefinition } from "@parts/stateTimeline/components/stateConfig";
import { useStateTimelineContext } from "@parts/stateTimeline/components/StateTimelineProvider";
import TimeAxis from "@parts/stateTimeline/components/TimeAxis";
import TimeCursor from "@parts/stateTimeline/components/TimeCursor";
import Tooltip from "@parts/stateTimeline/components/Tooltip";
import { axisMarkers, coalesceRowItems, DEFAULT_TIMELINE_MAX_HEIGHT, EMPTY_TIMELINE_HEIGHT, getTimelineHeaderLabel, MERGE_THRESHOLD_PX, ROW_HEIGHT, SIDEBAR_ACTION_WIDTH, SIDEBAR_BORDER_RIGHT_WIDTH, SIDEBAR_MAX_WIDTH, SIDEBAR_MIN_WIDTH, SIDEBAR_PADDING, StateTimelineOptions } from "@parts/stateTimeline/components/utils";
import {
  useVirtualizer
} from "@tanstack/react-virtual";
import { Empty } from "antd";
import type { Range, RowDefinition } from "dnd-timeline";
import { groupItemsToRows, useTimelineContext } from "dnd-timeline";
import { memo, useDeferredValue, useEffect, useMemo, useState } from "react";
import { GLOB } from "src/util/Glob";
import { TextUtil } from "src/util/TextUtil";
import Item from "./Item";
import Row from "./Row";
import SidebarHeader, { EMPTY_SEARCH_FILTER, SortOrder } from "./SidebarHeader";

interface TimelineProps {
  rows: RowDefinition[];
  items: ItemStateDefinition<number | string>[];
  range: Range;
  isLoading: boolean;
  options?: StateTimelineOptions;
  labels?: Record<string, string>;
  itemUrls?: Record<string, string>; // URLs for each row/item
  primaryRowIds?: string[]; // Rows to visually emphasize (bold label + divider)
  fillHeight?: boolean;
  onRowAction?: (rowId: string) => void;
  rowActionTitle?: string;
}

function Timeline(props: TimelineProps) {
  const { setTimelineRef, timelineRef, style, range, valueToPixels } = useTimelineContext();
  const { showTooltip, hideTooltip } = useStateTimelineContext();
  const [search, setSearch] = useState(EMPTY_SEARCH_FILTER);
  const searchDeffered = useDeferredValue(search);
  const [sortOrder, setSortOrder] = useState<SortOrder>(null);

  const cycleSortOrder = () =>
    setSortOrder(prev => (prev === null ? "asc" : prev === "asc" ? "desc" : null));

  const filteredData = useMemo(() => {
    const getLabel = (id: string) => (props.labels ? props.labels[id] ?? id : id);
    const { term, isRegex, isCaseSensitive } = searchDeffered;

    // Mirrors the table string filter: regex / case-sensitive / case-insensitive contains.
    const matches = (() => {
      if (!term) return () => true;
      if (isRegex) {
        try {
          const re = new RegExp(term);
          return (label: string) => re.test(label);
        } catch {
          return () => true; // invalid regex — don't filter anything out
        }
      }
      if (isCaseSensitive) return (label: string) => label.includes(term);
      const lower = term.toLowerCase();
      return (label: string) => label.toLowerCase().includes(lower);
    })();

    const rows = props.rows.filter(x => matches(getLabel(x.id)));
    if (sortOrder) {
      rows.sort((a, b) => {
        const cmp = GLOB.naturalSort(getLabel(a.id), getLabel(b.id));
        return sortOrder === "asc" ? cmp : -cmp;
      });
    }

    return {
      rows,
      items: props.items.filter(x => matches(getLabel(x.rowId)))
    };
  }, [searchDeffered, props, sortOrder]);

  const groupedRowItems = useMemo(
    () => {
      const grouped = groupItemsToRows(filteredData.items, range);
      // pixelsPerMs at the current zoom — coalesce sub-threshold runs so a far-out
      // view doesn't render hundreds of ~1px blocks per row.
      const pixelsPerMs = valueToPixels(1, range);
      Object.keys(grouped).forEach(rowId => {
        grouped[rowId] = coalesceRowItems(grouped[rowId], pixelsPerMs, MERGE_THRESHOLD_PX);
      });
      return grouped;
    },
    [filteredData.items, range, valueToPixels],
  );

  const rowVirtualizer = useVirtualizer({
    count: filteredData.rows.length,
    getScrollElement: () => timelineRef.current,
    estimateSize: () => ROW_HEIGHT, // Fixed height
    overscan: 0,
  });

  useEffect(() => {
    if (filteredData.rows.length) rowVirtualizer.scrollToIndex(0);
  }, [searchDeffered, sortOrder]);

  useEffect(() => {
    hideTooltip();
  }, [props.isLoading, filteredData]);

  const timelineHeight = useMemo(() => {
    if (!timelineRef.current) return 0;
    if (!filteredData.rows.length) return EMPTY_TIMELINE_HEIGHT;

    const rect = timelineRef.current.getBoundingClientRect();
    const availableSpace = props.fillHeight
      ? window.innerHeight - rect.top - 50
      : props.options?.maxHeight ?? DEFAULT_TIMELINE_MAX_HEIGHT;

    return Math.min(
      ROW_HEIGHT * filteredData.rows.length + 2,
      availableSpace
    );
  }, [filteredData.rows.length, timelineRef, window.innerHeight, props.fillHeight]);

  const sidebarWidth = useMemo(() => {
    const antApp = document.querySelector<HTMLElement>(".ant-app") ?? undefined;
    const largestWidth = Object.values(props.labels).reduce((acc, cur) => {
      const labelWidth = TextUtil.measureText(cur, undefined, antApp) ?? 0;
      return labelWidth > acc ? labelWidth : acc;
    }, 0);
    const boxWidth = largestWidth + SIDEBAR_PADDING + SIDEBAR_BORDER_RIGHT_WIDTH + (props.onRowAction ? SIDEBAR_ACTION_WIDTH : 0);
    return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, boxWidth));
  }, [props.labels, props.onRowAction]);

  const primaryRowIdSet = useMemo(() => new Set(props.primaryRowIds ?? []), [props.primaryRowIds]);

  const label = getTimelineHeaderLabel(range.start, range.end);

  return (
    <div className="dnd-state-timeline">
      <div className="timeline-header">
        <SidebarHeader
          title="Name"
          search={search}
          onSearchChange={setSearch}
          sortOrder={sortOrder}
          onSortToggle={cycleSortOrder}
          width={sidebarWidth}
        />
        <div className="timeline-date" style={{ paddingLeft: sidebarWidth + 15 + 4 }}>
          {label}
        </div>
        <TimeAxis markers={axisMarkers} range={props.range} sidebarWidth={sidebarWidth} />
      </div>

      {props.options?.showCursor ? <TimeCursor height={timelineHeight} /> : <></>}
      <div
        className="content"
        ref={setTimelineRef}
        style={{
          ...style,
          height: timelineHeight,
        }}
      >
        <div
          className="timeline"
          style={{
            minHeight: `${rowVirtualizer.getTotalSize()}px`
          }}
        >
          {!filteredData.rows.length
            ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
            : rowVirtualizer.getVirtualItems().map((virtualRow) => {
              const row = filteredData.rows[virtualRow.index];

              return (
                <Row
                  key={row.id}
                  id={row.id}
                  label={props.labels ? props.labels[row.id] : row.id}
                  url={props.itemUrls?.[row.id]}
                  sidebarWidth={sidebarWidth}
                  onAction={props.onRowAction ? () => props.onRowAction(row.id) : undefined}
                  actionTitle={props.rowActionTitle}
                  primary={primaryRowIdSet.has(row.id)}
                  style={{
                    transform: `translateY(${virtualRow.start}px)`,
                  }}
                >
                  {(groupedRowItems[row.id] || []).map((item, index) => (
                    <Item
                      key={item.id}
                      {...item}
                      onHover={(e, text, span) => showTooltip(e, text, span)}
                      onLeave={hideTooltip}
                    >
                    </Item>
                  ))}
                </Row>
              );
            })}
        </div>
        <Tooltip />
      </div>
    </div>
  );
}

export default memo(Timeline, (prev, next) => {
  return prev.range.start === next.range.start &&
    prev.range.end === next.range.end &&
    prev.items.length === next.items.length &&
    prev.rows.length === next.rows.length &&
    prev.fillHeight === next.fillHeight;
});