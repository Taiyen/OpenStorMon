import dayjs from "dayjs";
import type { Range } from "dnd-timeline";
import { useTimelineContext } from "dnd-timeline";
import { memo, useMemo } from "react";
import { measureTextWidth, XM_FONT_FAMILY } from "src/util/canvasUtils";
import { GLOB } from "src/util/Glob";

interface Marker {
  label?: string;
  sideDelta: number;
  heightMultiplier: number;
  tier: number;
  isDate: boolean;
}

const ONE_DAY_MS = 86400000;

// Min horizontal gap (px) enforced between two rendered axis labels.
const LABEL_GAP_PX = 8;

export interface MarkerDefinition {
  value: number;
  minPx?: number;
  maxPx?: number;
  getLabel?: (time: Date) => string;
}

interface TimeAxisProps {
  range: Range;
  markers: MarkerDefinition[];
  sidebarWidth: number;
}

function alignToInterval(timestamp: number, intervalMs: number) {
  const tz = dayjs(timestamp).tz();

  const minutes = intervalMs / 60000;
  const hours = intervalMs / 3600000;
  const days = intervalMs / 86400000;

  // sub-hour steps (5m / 15m)
  if (minutes < 60) {
    return tz
      .startOf("minute")
      .minute(Math.floor(tz.minute() / minutes) * minutes)
      .valueOf();
  }

  // hour-based steps (1h / 6h) — snap to the right multiple within the day
  if (hours < 24) {
    return tz
      .startOf("day")
      .add(Math.floor(tz.hour() / hours) * hours, "hour")
      .valueOf();
  }

  // 1 day
  if (days === 1) {
    return tz.startOf("day").valueOf();
  }

  // weeks
  if (days < 28) {
    return tz.startOf("week").valueOf();
  }

  // months
  return tz.startOf("month").valueOf();
}

function TimeAxis(props: TimeAxisProps) {
  const { direction, valueToPixels } = useTimelineContext();

  const side = direction === "rtl" ? "right" : "left";

  const userTimezone = GLOB.userInfo?.timezone || "Etc/UTC";

  const markers = useMemo(() => {
    const sortedMarkers = [...props.markers].sort((a, b) => b.value - a.value);

    // Iterate by the smallest marker that is actually visible at the current
    // zoom — smaller markers are skipped per-tick anyway, so stepping by them
    // would only waste iterations (a year-wide range at 5min = ~105k ticks).
    const visibleMarkers = sortedMarkers.filter(marker => {
      const px = valueToPixels(marker.value, props.range);
      if (px < (marker.minPx ?? 0)) return false;
      if (marker.maxPx && px > marker.maxPx) return false;
      return true;
    });

    const visibleStep = (visibleMarkers.length
      ? visibleMarkers[visibleMarkers.length - 1]
      : sortedMarkers[sortedMarkers.length - 1]).value;

    // Cap the step at one day: week/month markers align to irregular calendar
    // boundaries (start-of-week, 1st-of-month), so stepping by a fixed week/month
    // duration would drift off them. Day-stepping hits every such boundary and
    // stays cheap even for multi-year ranges (~365 ticks/year).
    const smallestStep = Math.min(visibleStep, ONE_DAY_MS);

    const startTime = alignToInterval(props.range.start, smallestStep);
    const endTime = props.range.end;

    const markerSideDeltas: Marker[] = [];

    for (let time = startTime; time <= endTime; time += smallestStep) {
      const timeTz = dayjs(time).tz(userTimezone);

      const multiplierIndex = sortedMarkers.findIndex(marker => {
        const px = valueToPixels(marker.value, props.range);

        if (px < (marker.minPx ?? 0)) return false;
        if (marker.maxPx && px > marker.maxPx) return false;

        // Timezone adjustments

        const minutesStep = marker.value / 60000;
        const hoursStep = marker.value / 3600000;
        const daysStep = marker.value / 1440 / 60000;

        // 5 / 15 min
        if (minutesStep < 60) {
          return timeTz.minute() % minutesStep === 0;
        }

        // 1 hour
        if (hoursStep === 1) {
          return timeTz.minute() === 0;
        }

        // 6 hours
        if (hoursStep > 1 && hoursStep < 24) {
          return (
            timeTz.minute() === 0 &&
            timeTz.hour() % hoursStep === 0
          );
        }

        // 1 day
        if (daysStep === 1) {
          return (
            timeTz.hour() === 0 &&
            timeTz.minute() === 0
          );
        }

        // weeks — mark the start of each week
        if (daysStep > 1 && daysStep < 28) {
          return (
            timeTz.hour() === 0 &&
            timeTz.minute() === 0 &&
            timeTz.isSame(timeTz.startOf("week"), "day")
          );
        }

        // months — mark the 1st of each month
        if (daysStep >= 28) {
          return (
            timeTz.date() === 1 &&
            timeTz.hour() === 0 &&
            timeTz.minute() === 0
          );
        }

        return false;
      });

      if (multiplierIndex === -1) continue;

      const multiplier = sortedMarkers[multiplierIndex];

      const label = multiplier.getLabel?.(timeTz.toDate());

      markerSideDeltas.push({
        label,
        tier: multiplierIndex,
        // A marker whose unit is >= 1 day is a date (e.g. 18.06), otherwise a time
        // (e.g. 18:00) — used to render dates in bold so they stand out.
        isDate: multiplier.value >= ONE_DAY_MS,
        heightMultiplier: 1 / (multiplierIndex + 3),
        sideDelta: valueToPixels(time - props.range.start, props.range),
      });
    }

    // Drop labels that would visually overlap. Place larger tiers (lower index)
    // first so the more important label wins the space; a collided smaller label
    // keeps only its dot.
    const placed: { start: number; end: number; }[] = [];
    markerSideDeltas
      .filter(m => m.label)
      .sort((a, b) => a.tier - b.tier || a.sideDelta - b.sideDelta)
      .forEach(m => {
        const start = m.sideDelta;
        // Hide labels clipped by the left edge of the axis (tick sits before the
        // visible start, so the label would render cut off, e.g. ".03").
        if (start < 0) {
          m.label = undefined;
          return;
        }
        const end = start + measureTextWidth(m.label, XM_FONT_FAMILY);
        const collides = placed.some(p => start < p.end + LABEL_GAP_PX && end + LABEL_GAP_PX > p.start);
        if (collides) m.label = undefined;
        else placed.push({ start, end });
      });

    return markerSideDeltas;
  }, [props.range, valueToPixels, props.markers, userTimezone]);

  return (
    <div
      className="timeaxis"
      style={{
        [side === "right" ? "marginRight" : "marginLeft"]: `${props.sidebarWidth + 15}px`,
      }}
    >
      {markers.map((marker, index) => (
        <div
          key={`${marker.sideDelta}-${index}`}
          className="marker"
          style={{
            [side]: `${marker.sideDelta}px`,
          }}
        >
          <div
            className="dot"
          />
          {marker.label ? (
            <div
              className="label"
              style={{
                fontWeight: marker.isDate ? 700 : 400,
              }}
            >
              {marker.label}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

export default memo(TimeAxis);