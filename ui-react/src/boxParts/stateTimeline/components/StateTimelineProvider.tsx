import { SpanState, StateConfig } from "@parts/stateTimeline/components/stateConfig";
import { replaceTooltipValue } from "@parts/stateTimeline/components/utils";
import { createContext, useContext, useRef, useState } from "react";
import { measureTextWidth, XM_FONT_FAMILY } from "src/util/canvasUtils";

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
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [isVisible, setIsVisible] = useState(false);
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
    if (!tooltipRef.current) return;

    const rect = tooltipRef.current.getBoundingClientRect();
    const tooltipWidth = rect.width || measureTextWidth(tooltipText, XM_FONT_FAMILY);
    const tooltipHeight = rect.height;

    // Prefer the right of the cursor; flip to the left when the right placement would leave the viewport.
    let left = e.clientX + offsetPx;
    if (left + tooltipWidth > window.innerWidth - offsetPx) {
      left = e.clientX - tooltipWidth - offsetPx;
    }
    let top = e.clientY + offsetPx;

    // Hard clamp to the viewport so the tooltip can never be clipped at any edge.
    left = Math.max(offsetPx, Math.min(left, window.innerWidth - tooltipWidth - offsetPx));
    top = Math.max(offsetPx, Math.min(top, window.innerHeight - tooltipHeight - offsetPx));

    tooltipRef.current.style.left = "0px";
    tooltipRef.current.style.top = "0px";
    tooltipRef.current.style.transform = `translate3d(${left}px, ${top}px, 0)`;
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