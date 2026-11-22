import type { View, ViewportHandlers } from "./useViewport";

export interface Props extends Omit<React.SVGProps<SVGSVGElement>, 'viewBox'> {
  svgRef: React.RefObject<SVGSVGElement | null>;
  /** The group the view transform is applied to; its bounding box is the drawing in native units. */
  contentRef: React.RefObject<SVGGElement | null>;
  view: View;
  handlers: ViewportHandlers;
  /** Click into empty space */
  onSpaceClick?: React.MouseEventHandler<SVGRectElement>;
}

const RootSvg = ({
  svgRef,
  contentRef,
  view,
  handlers,
  onSpaceClick,
  children,
  style: styleProp,
  ...svgProps
}: Props) => {
  const style: React.CSSProperties = {
    ...styleProp,
    fill: 'none',
    height: '100%',
    width: '100%',
    strokeWidth: '1px',
    dominantBaseline: 'hanging',
  };

  return (
    <svg ref={svgRef}
      className="xm-root-svg"
      {...svgProps}
      style={style}
      xmlns="http://www.w3.org/2000/svg"
      {...handlers}
    >
      <rect className={TOPOLOGY_BACKGROUND_CLASS}
        onMouseUp={onSpaceClick}
        x={0}
        y={0}
        width="100%"
        height="100%"
        style={{ fill: 'transparent' }}
      />
      <g ref={contentRef}
        className={TOPOLOGY_CONTENT_CLASS}
        transform={`translate(${view.tx} ${view.ty}) scale(${view.k})`}
      >
        {children}
      </g>
    </svg>
  );
};

/** The transparent hit target for "click into space", spanning the whole window. */
export const TOPOLOGY_BACKGROUND_CLASS = 'xm-topology-background' as const;

/**
 * The group everything drawn is inside
 */
export const TOPOLOGY_CONTENT_CLASS = 'xm-topology-content' as const;

export default RootSvg;
