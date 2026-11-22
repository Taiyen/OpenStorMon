import { InitialZoom, type StateTimelineOptions } from "@dto/pageResponse.dto";
import { DateUtil } from "@dto/util/DateUtil";
import { ItemStateDefinition } from "@parts/stateTimeline/components/stateConfig";
import { MarkerDefinition } from "@parts/stateTimeline/components/TimeAxis";
import dayjs from "dayjs";
import type { Range, UsePanStrategy } from "dnd-timeline";
import { useLayoutEffect, useRef } from "react";

// Re-export for backward compatibility
export { InitialZoom };
export type { StateTimelineOptions };

// Constants
export const ROW_HEIGHT = 20;
export const DEFAULT_TIMELINE_MAX_HEIGHT = 300;
export const EMPTY_TIMELINE_HEIGHT = 90; // For showing empty data image
export const SIDEBAR_MIN_WIDTH = 80;
export const SIDEBAR_MAX_WIDTH = 175;
export const SIDEBAR_PADDING = 12;
export const SIDEBAR_BORDER_RIGHT_WIDTH = 3;
export const SIDEBAR_ACTION_WIDTH = 32; // For row action icon button
export const DEFAULT_REFRESH_INTERVAL_MS = 2 * 60 * 1000;
export const TIMELINE_ZOOM_MS = dayjs.duration(30, 'minutes').asMilliseconds();
// Items rendered narrower than this (in px) at the current zoom are coalesced into
// one block, so a far-out view doesn't render hundreds of sub-pixel DOM nodes.
export const MERGE_THRESHOLD_PX = 7;

export const getAccurateTime = (time?: number) => {
  return dayjs(time).format("DD.MM.YY - HH:mm");
};

// Loop-based bounds — `Math.max(...arr)` / `Math.min(...arr)` spread the whole
// array as call arguments and blow the stack ("Maximum call stack size exceeded")
// once a row has hundreds of thousands of items (very wide ranges).
export const maxItemEnd = (items: ItemStateDefinition<string | number>[]): number => {
  let max = -Infinity;
  for (const item of items) if (item.span.end > max) max = item.span.end;
  return max;
};

export const minItemStart = (items: ItemStateDefinition<string | number>[]): number => {
  let min = Infinity;
  for (const item of items) if (item.span.start < min) min = item.span.start;
  return min;
};

export const calculateVisibleRange = (availableRange: Range, items?: ItemStateDefinition<string | number>[], initialZoom?: InitialZoom) => {
  if (!items?.length) return {
    start: availableRange.start,
    end: availableRange.end
  };

  const end = maxItemEnd(items);

  if (!initialZoom) {
    return {
      start: availableRange.start,
      end
    };
  }

  const itemsStart = minItemStart(items);
  let range: Range;

  switch (initialZoom as InitialZoom) {
    case InitialZoom.LastHour:
      range = {
        start: Math.max(end - 60 * 60 * 1000, itemsStart),
        end
      };
      break;
    case InitialZoom.LastDay:
      range = {
        start: Math.max(end - 24 * 60 * 60 * 1000, itemsStart),
        end
      };
      break;
    case InitialZoom.LastTwoDays:
      range = {
        start: Math.max(end - 48 * 60 * 60 * 1000, itemsStart),
        end
      };
      break;
    case InitialZoom.Last4Hours:
      range = {
        start: Math.max(end - 4 * 60 * 60 * 1000, itemsStart),
        end
      };
      break;
    case InitialZoom.Last6Hours:
      range = {
        start: Math.max(end - 6 * 60 * 60 * 1000, itemsStart),
        end
      };
      break;
    case InitialZoom.Last12Hours:
      range = {
        start: Math.max(end - 12 * 60 * 60 * 1000, itemsStart),
        end
      };
      break;
    case InitialZoom.Full:
    default:
      // Show full available range (e.g., 00:00 - 23:59), not just from first data
      // Allow empty space before first data item
      range = {
        start: availableRange.start,
        end: availableRange.end
      };
      break;
  }

  return range;
};

// Merge a run of items into one block whose state is the one covering the most time
// (dominant), tagged with how many items it represents (for the tooltip).
function mergeRunIntoBlock<TState extends string | number>(
  members: ItemStateDefinition<TState>[]
): ItemStateDefinition<TState> {
  const start = members[0].span.start; // members are pre-sorted by start
  let end = members[0].span.end;
  const durationByState = new Map<TState, number>();

  for (const m of members) {
    if (m.span.end > end) end = m.span.end;
    const duration = m.span.end - m.span.start;
    durationByState.set(m.span.state, (durationByState.get(m.span.state) ?? 0) + duration);
  }

  let dominant = members[0].span.state;
  let maxDuration = -1;
  durationByState.forEach((duration, state) => {
    if (duration > maxDuration) {
      maxDuration = duration;
      dominant = state;
    }
  });

  return {
    id: `${members[0].rowId}__m${start}_${end}`,
    rowId: members[0].rowId,
    span: { start, end, state: dominant, mergedCount: members.length }
  };
}

// Coalesce adjacent items that would render narrower than `thresholdPx` at the current
// zoom into a single block. Wide items are kept as-is, so zooming in naturally splits
// the blocks back apart (the threshold in ms shrinks as pixelsPerMs grows).
export function coalesceRowItems<TState extends string | number>(
  items: ItemStateDefinition<TState>[],
  pixelsPerMs: number,
  thresholdPx: number = MERGE_THRESHOLD_PX
): ItemStateDefinition<TState>[] {
  // No reliable scale yet (e.g. viewport not measured) — render as-is.
  if (!Number.isFinite(pixelsPerMs) || pixelsPerMs <= 0 || items.length < 2) {
    return items;
  }

  const sorted = [...items].sort((a, b) => a.span.start - b.span.start);
  const result: ItemStateDefinition<TState>[] = [];
  let pending: ItemStateDefinition<TState>[] = [];

  const flush = () => {
    if (pending.length === 0) return;
    result.push(pending.length === 1 ? pending[0] : mergeRunIntoBlock(pending));
    pending = [];
  };

  for (const item of sorted) {
    const widthPx = (item.span.end - item.span.start) * pixelsPerMs;
    if (widthPx >= thresholdPx) {
      flush();
      result.push(item);
      continue;
    }
    // Don't merge across a visible empty gap — otherwise a merged block would
    // bridge a period that has no data.
    if (pending.length) {
      const gapPx = (item.span.start - pending[pending.length - 1].span.end) * pixelsPerMs;
      if (gapPx >= thresholdPx) flush();
    }
    pending.push(item);
  }
  flush();

  return result;
}

// NEW
export interface ItemSpan<TState extends string | number> {
  id: string,
  start: number;
  end: number;
  state: TState;
  tooltipValue?: string; // Additional value for tooltip display (e.g., Cartridge name, Device name)
}
export type StateTimelineData<TState extends string | number> =
  Record<string, ItemSpan<TState>[]>;

export const useDragStrategy: UsePanStrategy = (timelineBag, onPanEnd) => {
  const lastDragX = useRef<number | null>(null);
  const lastDragY = useRef<number | null>(null);

  const rafPending = useRef(false);
  const pendingDeltaX = useRef(0);

  const pointers = useRef<Map<number, PointerEvent>>(new Map());
  const pinchStartDistance = useRef<number | null>(null);

  const getDistance = (a: PointerEvent, b: PointerEvent) =>
    Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

  const emitPan = () => {
    if (rafPending.current) return;
    rafPending.current = true;

    requestAnimationFrame(() => {
      onPanEnd({
        deltaX: pendingDeltaX.current,
        deltaY: 0,
      });
      pendingDeltaX.current = 0;
      rafPending.current = false;
    });
  };

  const applyZoom = (deltaY: number, clientX: number, clientY: number) => {
    onPanEnd({
      deltaX: 0,
      deltaY,
      clientX,
      clientY,
    });
  };

  useLayoutEffect(() => {
    const element = timelineBag.timelineRef.current;
    if (!element) return;

    const pointerWheelHandler = (event: WheelEvent) => {
      const WHEEL_SENSITIVITY = 0.5;

      if (event.shiftKey) {
        element.scrollLeft = -event.deltaX * WHEEL_SENSITIVITY * 100;
        return onPanEnd({
          deltaX: -event.deltaX * WHEEL_SENSITIVITY || -event.deltaY * WHEEL_SENSITIVITY,
          deltaY: 0
        });
      }

      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();

      applyZoom(
        event.deltaY * WHEEL_SENSITIVITY,
        event.clientX,
        event.clientY
      );
    };

    element.addEventListener("wheel", pointerWheelHandler, { passive: false });

    return () => {
      element.removeEventListener("wheel", pointerWheelHandler);
    };
  }, [onPanEnd, timelineBag.timelineRef]);

  useLayoutEffect(() => {
    const element = timelineBag.timelineRef.current;
    if (!element) return;

    const isSidebar = (event: MouseEvent) => {
      return !!(event.target as HTMLElement | null)?.closest('.state-timeline-sidebar');
    };

    const pointerdownHandler = (event: PointerEvent) => {
      if (isSidebar(event)) return;

      element.setPointerCapture(event.pointerId);
      pointers.current.set(event.pointerId, event);

      if (pointers.current.size === 1) {
        lastDragX.current = event.clientX;
        lastDragY.current = event.clientY;
      }

      if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        pinchStartDistance.current = getDistance(a, b);
      }
    };


    const pointerupHandler = (event: PointerEvent) => {
      pointers.current.delete(event.pointerId);

      if (pointers.current.size < 2) {
        pinchStartDistance.current = null;
      }

      if (pointers.current.size === 0) {
        lastDragX.current = null;
        lastDragY.current = null;
      }
    };

    const pointermoveHandler = (event: PointerEvent) => {
      if (isSidebar(event)) return;
      if (!pointers.current.has(event.pointerId)) return;

      pointers.current.set(event.pointerId, event);

      // PINCH (2 fingers)
      if (pointers.current.size === 2 && pinchStartDistance.current) {
        const [a, b] = [...pointers.current.values()];
        const currentDistance = getDistance(a, b);

        const delta = currentDistance - pinchStartDistance.current;
        pinchStartDistance.current = currentDistance;

        const ZOOM_SENSITIVITY = 4;

        applyZoom(
          -delta * ZOOM_SENSITIVITY,
          (a.clientX + b.clientX) / 2,
          (a.clientY + b.clientY) / 2
        );

        return;
      }

      // PAN (1 finger / mouse)
      if (pointers.current.size !== 1) return;
      if (lastDragX.current == null || lastDragY.current == null) return;

      const deltaX = event.clientX - lastDragX.current;
      const deltaY = event.clientY - lastDragY.current;

      lastDragX.current = event.clientX;
      lastDragY.current = event.clientY;

      element.scrollTop -= deltaY;
      pendingDeltaX.current -= deltaX;
      emitPan();
    };

    element.addEventListener("pointerdown", pointerdownHandler);
    element.addEventListener("pointermove", pointermoveHandler);
    element.addEventListener("pointerup", pointerupHandler);
    element.addEventListener("pointercancel", pointerupHandler);
    element.addEventListener("pointerleave", pointerupHandler);

    return () => {
      element.removeEventListener("pointerdown", pointerdownHandler);
      element.removeEventListener("pointermove", pointermoveHandler);
      element.removeEventListener("pointerup", pointerupHandler);
      element.removeEventListener("pointercancel", pointerupHandler);
      element.removeEventListener("pointerleave", pointerupHandler);
    };
  }, [onPanEnd, timelineBag.timelineRef]);
};

const ms = {
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000,
  month: 2_592_000_000, // 30d
  year: 31_536_000_000, // 365d
};

export function getTimelineHeaderLabel(
  start: number,
  end: number
): string {
  const range = end - start;
  const from = dayjs(start).tz(); // použije default timezone
  const to = dayjs(end).tz();

  // YEARS
  if (range >= ms.month * 6) {
    return from.format("YYYY");
  }

  // MONTHS
  if (range >= ms.month) {
    return from.format("MMMM YYYY");
  }

  // WEEKS
  if (range >= ms.week) {
    return from.isSame(to, "day")
      ? from.format("D. MMMM")
      : `${from.format("D.")}–${to.format("D. MMMM")}`;
  }

  // DAYS
  if (range >= ms.day) {
    return from.format("ddd D. MMMM YYYY");
  }

  // HOURS
  if (range >= ms.hour) {
    return from.format("D. MMMM");
  }

  // MINUTES
  return from.format("D. MMMM - H:mm");
}

export const axisMarkers: MarkerDefinition[] = [
  {
    value: dayjs.duration(1, 'month').asMilliseconds(),
    minPx: 80,
    getLabel: d => dayjs(d).tz().format("MMM YYYY"),
  },
  {
    value: dayjs.duration(1, 'week').asMilliseconds(),
    minPx: 70,
    getLabel: d => dayjs(d).tz().format("D MMM"),
  },
  {
    value: dayjs.duration(1, 'day').asMilliseconds(),
    minPx: 60,
    getLabel: d => dayjs(d).tz().format("D MMM"),
  },
  {
    value: dayjs.duration(6, 'h').asMilliseconds(),
    minPx: 70,
    getLabel: d => dayjs(d).tz().format(DateUtil.TIME_FORMAT),
  },
  {
    value: dayjs.duration(1, 'h').asMilliseconds(),
    minPx: 70,
    getLabel: d => dayjs(d).tz().format(DateUtil.TIME_FORMAT),
  },
  {
    value: dayjs.duration(15, 'm').asMilliseconds(),
    minPx: 40,
    getLabel: d => dayjs(d).tz().format(DateUtil.TIME_FORMAT),
  },
  {
    value: dayjs.duration(5, 'm').asMilliseconds(),
    minPx: 40,
    getLabel: d => dayjs(d).tz().format(DateUtil.TIME_FORMAT),
  },
];

export const replaceTooltipValue = (tooltipText: string, tooltipValue?: string) => {
  if (tooltipText.includes('#')) {
    return tooltipText.replace('#', tooltipValue ?? "");
  }
  return tooltipText;
};