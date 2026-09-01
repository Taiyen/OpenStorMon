import Sidebar from "@parts/stateTimeline/components/Sidebar";
import type { RowDefinition } from "dnd-timeline";
import { useRow } from "dnd-timeline";
import React, { forwardRef, memo } from "react";

interface RowProps extends RowDefinition {
  children: React.ReactNode;
  style: React.CSSProperties;
  label: string;
  sidebarWidth: number;
  url: string;
}

const Row = forwardRef<HTMLDivElement, RowProps>((props, ref) => {
  const {
    setNodeRef,
    setSidebarRef,
    rowWrapperStyle,
    rowStyle,
    rowSidebarStyle,
  } = useRow({ id: props.id });

  return (
    <div
      ref={ref}
      className="row"
      style={{
        ...rowWrapperStyle,
        ...props.style,
      }}
    >
      <div ref={setSidebarRef} style={rowSidebarStyle}>
        <Sidebar label={props.label} width={props.sidebarWidth} url={props.url} />
      </div>
      <div ref={setNodeRef} style={{
        ...rowStyle,
      }}>
        {props.children}
      </div>
    </div>
  );
});

export default memo(Row, (prev, next) => {
  return prev.id === next.id &&
    prev.label === next.label &&
    prev.url === next.url &&
    prev.sidebarWidth === next.sidebarWidth &&
    prev.style?.transform === next.style?.transform &&
    prev.children === next.children;
});