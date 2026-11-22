import { HomeOutlined, ZoomInOutlined, ZoomOutOutlined } from "@ant-design/icons";
import { InitialZoom, StateTimelineMetadata } from "@dto/pageResponse.dto";
import LegendDrawer from "@parts/stateTimeline/components/LegendDrawer";
import { ItemStateDefinition, StateConfig } from "@parts/stateTimeline/components/stateConfig";
import { StateTimelineProvider } from "@parts/stateTimeline/components/StateTimelineProvider";
import Timeline from "@parts/stateTimeline/components/Timeline";
import ToolbarButton from "@parts/stateTimeline/components/ToolbarButton";
import { calculateVisibleRange, DEFAULT_REFRESH_INTERVAL_MS, maxItemEnd, minItemStart, StateTimelineData, StateTimelineOptions, TIMELINE_ZOOM_MS, useDragStrategy } from "@parts/stateTimeline/components/utils";
import { useStateTimelineClamper } from "@parts/stateTimeline/useStateTimelineClamper";
import type { RangePickerProps } from "antd/es/date-picker";
import dayjs from "dayjs";
import { Range, RowDefinition, TimelineContext } from "dnd-timeline";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { FaList } from "react-icons/fa";
import { PiArrowsOutLineHorizontalFill } from "react-icons/pi";
import { useAppGlobStore } from "src/appGlobalStore";
import { XmButton } from "src/component/button/XmButton";
import XmRangeDatePicker from "src/component/dataTimePicker/XmRangeDatePicker";
import { XmHelp } from "src/component/help/XmHelp";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import "./components/StateTimeline.less";

interface Props<TState extends string | number> {
  data: StateTimelineData<TState>;
  stateConfig: StateConfig<TState>;
  range?: Range;
  onDateChange: (start: number, end: number) => void;
  isLoading?: boolean;
  metadata?: StateTimelineMetadata<TState>;
  rows?: RowDefinition[];
  items?: ItemStateDefinition<number | string>[];
  options?: StateTimelineOptions;
  onRowAction?: (rowId: string, range: Range, label: string) => void; // Optional row action icon (e.g. open a graph modal)
  rowActionTitle?: string;
  helpUrl?: string;
}

function getRows(data: Record<string, string>): RowDefinition[] {
  return Object.keys(data).map(x => { return { id: x }; });
}

function getItems<TState extends string | number>(data: StateTimelineData<TState>): ItemStateDefinition<number | string>[] {
  const result: ItemStateDefinition<number | string>[] = [];
  Object.entries(data).forEach(([item, value]) => {
    value.forEach(x => {
      // push one-by-one — `push(...hugeArray)` spreads the array as call args and
      // overflows the stack once a row has hundreds of thousands of items.
      result.push({
        id: x.id,
        rowId: item,
        span: {
          start: x.start,
          end: x.end,
          state: x.state,
          tooltipValue: x.tooltipValue // Pass tooltipValue from backend
        }
      });
    });
  });

  return result;
}

const StateTimeline = <TState extends string | number>({ data, onDateChange, metadata, range, isLoading, options, stateConfig, onRowAction, rowActionTitle, helpUrl = "https://xormon.com/timeline.php" }: Props<TState>) => {
  const isMobile = useAppGlobStore(s => s.isMobile);
  const rows = useMemo(
    () => getRows(metadata.itemLabels),
    [metadata.itemLabels]
  );

  const items = useMemo(
    () => getItems(data),
    [data]
  );

  const [visibleRange, setVisibleRange] = useState(calculateVisibleRange(range, items, options.initialZoom ?? InitialZoom.LastTwoDays));
  const defferedVisibleRange = useDeferredValue(visibleRange);
  const { normalizeRange } = useStateTimelineClamper(items, range);

  // Kept fresh every render so handleRowAction (stable via useCallback) always reads the
  // currently visible/zoomed range at click time, rather than closing over a stale value.
  const visibleRangeRef = useRef(visibleRange);
  visibleRangeRef.current = visibleRange;
  const handleRowAction = useCallback((rowId: string) => {
    onRowAction?.(rowId, visibleRangeRef.current, metadata?.itemLabels?.[rowId] ?? rowId);
  }, [onRowAction, metadata]);
  const [isLegendDrawerOpen, setIsLegendDrawerOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [isDateChanged, setIsDateChanged] = useState(false);
  const hasReceivedData = useRef(items.length > 0);

  useEffect(() => {
    if (!isMounted) return setIsMounted(true);

    // First data arrival after a lazy-shell mount — reset to the initial zoom
    // window so the timeline lays out the same way the datepicker path does.
    if (!hasReceivedData.current && items.length > 0) {
      hasReceivedData.current = true;
      setInitialVisibleRange();
      return;
    }

    if (isDateChanged) {
      setIsDateChanged(false);
      setVisibleRange(normalizeRange(calculateVisibleRange(range, items, InitialZoom.Full)));
      return;
    }
    if (showingLatestData) {
      setVisibleRange(normalizeRange(calculateVisibleRange(visibleRange, items)));
    }
  }, [items]);

  useEffect(() => {
    const reloadInterval = setInterval(() => {
      onDateChange(range.start / 1000, range.end / 1000);
    }, options.refreshIntervalMs ?? DEFAULT_REFRESH_INTERVAL_MS);

    return () => {
      clearInterval(reloadInterval);
    };
  }, [range]);

  const displayedItems = useMemo(() => {
    const buffer = (visibleRange.end - visibleRange.start) * 0.33;

    const start = visibleRange.start - buffer;
    const end = visibleRange.end + buffer;

    return items.filter(item =>
      item.span.end >= start &&
      item.span.start <= end
    );
  }, [items, visibleRange.start, visibleRange.end]);

  const dataRangeStart = useMemo(() => minItemStart(items), [items]);
  const dataRangeEnd = useMemo(() => maxItemEnd(items), [items]);

  const showingLatestData: boolean = useMemo(() => visibleRange.end === dataRangeEnd, [visibleRange]);
  const isMaxZoomIn: boolean = useMemo(() => visibleRange.end - visibleRange.start <= dayjs.duration(5, "minutes").milliseconds(), [visibleRange]);
  const isMaxZoomOut: boolean = useMemo(() => visibleRange.start === dataRangeStart && visibleRange.end === dataRangeEnd, [visibleRange]);
  const isDefaultZoom: boolean = useMemo(() => {
    const defaultRange = calculateVisibleRange(range, items, options.initialZoom ?? InitialZoom.LastTwoDays);
    return visibleRange.start === defaultRange.start && visibleRange.end === defaultRange.end;
  }, [visibleRange]);
  const [isInFillSpaceMode, setIsInFillSpaceMode] = useState(true);
  // const canEnableFillSpaceMode = useMemo(() => rows.length > (options.maxHeight ?? DEFAULT_TIMELINE_MAX_HEIGHT) / ROW_HEIGHT, [rows]);

  function setFullVisibleRange() {
    setVisibleRange({
      start: dataRangeStart,
      end: dataRangeEnd
    });
  }

  function setInitialVisibleRange() {
    setVisibleRange(calculateVisibleRange(range, items, options.initialZoom ?? InitialZoom.LastTwoDays));
  }

  function zoomIn() {
    if (isMaxZoomIn) return;
    const newRange: Range = {
      start: visibleRange.start + TIMELINE_ZOOM_MS,
      end: visibleRange.end - TIMELINE_ZOOM_MS
    };
    setVisibleRange(normalizeRange(calculateVisibleRange(newRange)));
  }
  function zoomOut() {
    const newRange: Range = {
      start: visibleRange.start - TIMELINE_ZOOM_MS,
      end: visibleRange.end + TIMELINE_ZOOM_MS
    };
    setVisibleRange(normalizeRange(calculateVisibleRange(newRange)));
  }

  const handleRangeChange: RangePickerProps["onChange"] = (values) => {
    if (!values?.[0] || !values?.[1]) return;
    setIsDateChanged(true);
    onDateChange(values[0].unix(), values[1].unix());
  };

  function toggleFillAvailableSpaceMode() {
    setIsInFillSpaceMode((val) => !val);
  }

  return (
    <TimelineContext
      range={defferedVisibleRange}
      onResizeEnd={() => ""}
      onRangeChanged={(updater) => {
        setVisibleRange(prev => normalizeRange(updater(prev)));
      }}
      usePanStrategy={useDragStrategy}
    >
      <StateTimelineProvider stateConfig={stateConfig}>
        {!isMounted
          ? <XmSpinner />
          : <div className={`state-timeline ${isMobile ? "mobile" : ""}`}>
            <div className="header">
              <div className="center">
                <XmRangeDatePicker
                  value={[dayjs(range.start), dayjs(range.end)]}
                  onChange={handleRangeChange}
                  disabled={isLoading}
                  allowClear={false}
                  size={"middle"}
                />
                <XmButton onClick={() => setIsLegendDrawerOpen(true)} className="legend-btn" size={"middle"}>
                  <FaList /> <span>Legend</span>
                </XmButton>
              </div>

              <div className="toolbar">
                <XmHelp href={helpUrl} />
                {/* {canEnableFillSpaceMode && <ToolbarButton
                  icon={isInFillSpaceMode ? <AiOutlineFullscreenExit /> : <AiOutlineFullscreen />}
                  tooltip={isInFillSpaceMode ? "Restore default height" : "Dynamic height (Performance Heavy)"}
                  onClick={toggleFillAvailableSpaceMode}
                />} */}
                <ToolbarButton icon={<PiArrowsOutLineHorizontalFill />} tooltip="Full Zoom OUT" onClick={setFullVisibleRange} disabled={isMaxZoomOut} />
                <ToolbarButton icon={<ZoomOutOutlined />} tooltip="Zoom OUT" onClick={zoomOut} disabled={visibleRange.start === dataRangeStart && visibleRange.end === dataRangeEnd} />
                <ToolbarButton icon={<ZoomInOutlined />} tooltip="Zoom IN" onClick={zoomIn} disabled={isMaxZoomIn} />
                <ToolbarButton icon={<HomeOutlined />} tooltip="Default" onClick={setInitialVisibleRange} disabled={isDefaultZoom} />
              </div>
            </div>
            <Timeline
              items={displayedItems}
              rows={rows}
              range={visibleRange}
              isLoading={isLoading}
              options={options}
              labels={metadata?.itemLabels}
              itemUrls={metadata?.itemUrls}
              primaryRowIds={metadata?.primaryRowIds}
              fillHeight={isInFillSpaceMode}
              onRowAction={onRowAction ? handleRowAction : undefined}
              rowActionTitle={rowActionTitle}
            />
            <LegendDrawer stateConfig={stateConfig} open={isLegendDrawerOpen} setOpen={setIsLegendDrawerOpen} />
            <div className="footer">
              <div className="help">
                <span>
                  <strong>Ctrl + mouse scroll</strong>&nbsp;to ZOOM |&nbsp;<strong>SHIFT + mouse scroll</strong>&nbsp;to PAN
                </span>
              </div>
            </div>
          </div>
        }
      </StateTimelineProvider>
    </TimelineContext>
  );
};

export default StateTimeline;