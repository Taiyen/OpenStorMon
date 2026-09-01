
import { ItemStateDefinition } from "@parts/stateTimeline/components/stateConfig";
import { maxItemEnd, minItemStart } from "@parts/stateTimeline/components/utils";
import { Range } from "dnd-timeline";

export const useStateTimelineClamper = (items: ItemStateDefinition<number | string>[], range: Range) => {
  const dataStart = items.length ? minItemStart(items) : range.start;
  const dataEnd = items.length ? maxItemEnd(items) : range.end;

  // const padding = (dataEnd - dataStart) * 0.02;
  const padding = 0;

  const minRange = dataStart - padding;
  const maxRange = dataEnd + padding;

  const clampRange = (range: Range) => {
    const difference = range.end - range.start;

    if (range.start < minRange) {
      return {
        start: minRange,
        end: minRange + difference,
      };
    }

    if (range.end > maxRange) {
      return {
        start: maxRange - difference,
        end: maxRange,
      };
    }

    return range;
  };

  const MIN_ZOOM = 5 * 60 * 1000; // 5 minutes
  const MAX_ZOOM = maxRange - minRange;

  const clampZoom = (range: Range) => {
    const difference = range.end - range.start;

    if (difference < MIN_ZOOM) {
      const center = (range.start + range.end) / 2;
      return {
        start: center - MIN_ZOOM / 2,
        end: center + MIN_ZOOM / 2,
      };
    }

    if (difference > MAX_ZOOM) {
      return {
        start: minRange,
        end: maxRange,
      };
    }

    return range;
  };

  const normalizeRange = (range: Range) => {
    let next = clampZoom(range);
    next = clampRange(next);
    return next;
  };

  return {
    normalizeRange
  };
};