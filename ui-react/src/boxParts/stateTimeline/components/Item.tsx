
import { SpanState } from "@parts/stateTimeline/components/stateConfig";
import { useStateTimelineContext } from "@parts/stateTimeline/components/StateTimelineProvider";
import { useItem } from "dnd-timeline";
import type React from "react";
import { memo } from "react";

interface ItemProps {
  id: string;
  span: SpanState<number | string>;
  rowId: string;
  children?: React.ReactNode;
  onHover?: (e: React.MouseEvent<HTMLDivElement>, text: string, state: SpanState<number | string>) => void;
  onLeave?: () => void;
}

function Item(props: ItemProps) {
  const { getStateColor } = useStateTimelineContext();
  const { listeners, itemStyle, itemContentStyle } =
    useItem({
      id: props.id,
      span: props.span,
      data: {
        rowId: props.rowId,
      },
      disabled: true
    });

  return (
    <div style={itemStyle} {...listeners} onMouseMove={(e) => props.onHover(e, props.id, props.span)} onMouseLeave={props.onLeave}>
      <div style={itemContentStyle}>
        <div
          className={`item ${props.span.mergedCount ? "merged" : ""}`}
          style={{
            backgroundColor: getStateColor(props.span.state)
          }}
        >
          {props.children}
        </div>
      </div>
    </div>
  );
}

export default memo(Item, (prev, next) => {
  return prev.id === next.id &&
    prev.rowId === next.rowId &&
    prev.span.start === next.span.start &&
    prev.span.end === next.span.end &&
    prev.span.state === next.span.state &&
    prev.span.tooltipValue === next.span.tooltipValue &&
    prev.span.mergedCount === next.span.mergedCount;
});