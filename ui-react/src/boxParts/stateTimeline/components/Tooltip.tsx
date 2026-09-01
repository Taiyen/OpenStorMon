import { DateUtil } from "@dto/util/DateUtil";
import { useStateTimelineContext } from "@parts/stateTimeline/components/StateTimelineProvider";
import { replaceTooltipValue } from "@parts/stateTimeline/components/utils";
import dayjs from "dayjs";
import useDebounce from "src/hook/useDebounce";

const Tooltip = () => {
  const { getStateColor, getStateLabel, getStateTooltip, tooltip, tooltipRef, isVisible } = useStateTimelineContext();

  const optimizedTooltip = useDebounce(tooltip, 50);

  const renderTooltipTime = (start: number, end: number) => {
    const startDay = dayjs(start).tz();
    const endDay = dayjs(end).tz();

    const startStr = startDay.format(DateUtil.DATETIME_FORMAT);
    // Show the full date on the end only when it falls on a different day.
    const endStr = endDay.isSame(startDay, "day")
      ? endDay.format(DateUtil.TIME_FORMAT)
      : endDay.format(DateUtil.DATETIME_FORMAT);

    return `${startStr} – ${endStr}`;
  };

  const renderTooltipText = (state: string | number, tooltipValue?: string) => {
    const tooltipTemplate = getStateTooltip(state);
    if (!tooltipTemplate) return null;

    return replaceTooltipValue(tooltipTemplate, tooltipValue);
  };

  return (
    <div ref={tooltipRef} className={`tooltip-wrapper ${isVisible ? "is-visible" : ""}`}>
      {
        isVisible && optimizedTooltip &&
        <div className="tooltip">
          <div className="state">
            <div className="box" style={{ backgroundColor: getStateColor(optimizedTooltip.span.state) }} />
            <span>
              {getStateLabel(optimizedTooltip.span.state)}
              {optimizedTooltip.span.mergedCount ? " (Most Frequent)" : ""}
            </span>
          </div>
          <div>{renderTooltipTime(optimizedTooltip.span.start, optimizedTooltip.span.end)}</div>
          {optimizedTooltip.span.mergedCount
            ? <div>{`${optimizedTooltip.span.mergedCount} events merged — zoom in for detail`}</div>
            : <div>{renderTooltipText(optimizedTooltip.span.state, optimizedTooltip.span.tooltipValue)}</div>}
        </div>
      }
    </div>
  );
};

export default Tooltip;