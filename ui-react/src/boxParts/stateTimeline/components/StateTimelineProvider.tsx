import { SpanState, StateConfig } from "@parts/stateTimeline/components/stateConfig";
import { replaceTooltipValue } from "@parts/stateTimeline/components/utils";
import { measureTextWidth, XM_FONT_FAMILY } from "src/util/canvasUtils";
import { useTimelineContext } from "dnd-timeline";
import { createContext, useContext, useRef, useState } from "react";

type TimelineState = string | number;

interface TooltipData {
  text: string;
  span: SpanState<number | string>;
}

interface TimelineContextValue {
  stateConfig: StateConfig<TimelineState>;
  tooltip: TooltipData | null;
  showTooltip: (
    e: React.MouseEvent,
    text: string,
    span: SpanState<number | string>
  ) => void;
  hideTooltip: () => void;
  getStateColor: <TState extends string | number>(state: TState) => string;
  getStateLabel: <TState extends string | number>(state: TState) => string;
  getStateTooltip: <TState extends string | number>(state: TState) => string;
  tooltipRef: React.RefObject<HTMLDivElement | null>;
  isVisible: boolean;
}

const offsetPx = 15;

export const StateTimelineContext =
  createContext<TimelineContextValue | null>(null);

export const useStateTimelineContext = () => {
  const ctx = useContext(StateTimelineContext);
  if (!ctx) {
    throw new Error(
      "useStateTimelineContext must be used inside StateTimelineProvider"
    );
  }
  return ctx;
};

export const StateTimelineProvider: React.FC<{
  stateConfig: StateConfig<TimelineState>;
  children: React.ReactNode;
}> = ({ stateConfig, children }) => {
  const { timelineRef } = useTimelineContext();
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [isVisible, setIsVisible] = useState(false)
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const getStateColor = <TState extends string | number>(
    state: TState
  ) => stateConfig.info[state].color;

  const getStateLabel = <TState extends string | number>(
    state: TState
  ) => stateConfig.info[state].label;

  const getStateTooltip = <TState extends string | number>(
    state: TState
  ) => stateConfig.info[state].tooltip;

  const positionTooltip = (
    e: React.MouseEvent,
    tooltipText: string
  ) => {
    if (!tooltipRef.current || !timelineRef.current) return;

    const timelineRect =
      timelineRef.current.getBoundingClientRect();

    const x = e.clientX - timelineRect.left;
    const y = e.clientY - timelineRect.top;

    const tooltipTextWidth = measureTextWidth(
      tooltipText,
      XM_FONT_FAMILY
    );

    const showOnLeft =
      x + tooltipTextWidth + offsetPx > timelineRect.width;

    tooltipRef.current.style.transform = `translate3d(
    ${showOnLeft
        ? x - tooltipTextWidth - offsetPx
        : x + offsetPx}px,
    ${y + offsetPx}px,
    0
  )`;
  };

  const showTooltip = (
    e: React.MouseEvent,
    text: string,
    span: SpanState<number | string>
  ) => {
    let tooltipText = getStateTooltip(span.state);
    tooltipText = replaceTooltipValue(
      tooltipText,
      span.tooltipValue
    );

    positionTooltip(e, tooltipText);
    // mount tooltip pouze jednou
    setTooltip(prev =>
      prev ? prev : { text, span }
    );
    setIsVisible(true);
  };

  const hideTooltip = () => {
    setIsVisible(false);
    setTooltip(null);
  };

  return (
    <StateTimelineContext.Provider
      value={{
        stateConfig,
        tooltip,
        showTooltip,
        hideTooltip,
        getStateColor,
        getStateLabel,
        getStateTooltip,
        tooltipRef,
        isVisible
      }}
    >
      {children}
    </StateTimelineContext.Provider>
  );
};