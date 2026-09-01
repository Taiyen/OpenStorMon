import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { calculateDeviceSize, calculateNodeSize } from ".//Helper";
import { NodeSize, Rect } from "./component/Basic";
import { Dimensions } from "./component/Edge";
import { classesOfEdgeLabel, isSVGObject } from "./component/EdgeLabel";
import useGetSVGColors, { SVGColors } from "./useCssColors";
type ProtoType = Dimensions & {
  calculateNodeSize: ReturnType<typeof calculateNodeSize>,
  calculateDeviceSize: ReturnType<typeof calculateDeviceSize>,
  onNodeClick: (e: React.MouseEvent<SVGTextElement | SVGSVGElement, MouseEvent>, type: string, id: string) => void;
  isDragging: boolean;
  colors: SVGColors;
  spaceDoubleClicked: boolean;
};

export type BaseProtoType = Omit<ProtoType, 'isDragging' | 'colors' | 'spaceDoubleClicked'>;

export const DefaultProps = createContext<ProtoType>(undefined);
export interface Props extends React.SVGProps<SVGSVGElement> {
  size: NodeSize;
  baseConfiguration: BaseProtoType;
  onClickIntoSpace: () => void;
  childrenRender: (rootSVG: React.RefObject<SVGSVGElement>) => React.ReactNode;
  onPanStart: () => void;
  onPanEnd?: () => void;
};

type ViewBoxProps = 'x' | 'y' | 'width' | 'height';
type ViewBox = Record<ViewBoxProps, number>;
interface Panning {
  originViewBox: Pick<ViewBox, 'x' | 'y'>;
  originPosition: { x: number; y: number; };
  ratio: number;
}

const DEF_VIEW_BOX_Y = -30 as const;

const RootSvg = ({
  children,
  baseConfiguration,
  className,
  size,
  onClickIntoSpace,
  onClick: _, // use onClickIntoSpace
  childrenRender,
  onPanStart,
  onPanEnd,
  ...svgProps
}: Props) => {
  const wrapper = useRef<HTMLDivElement>();
  const [viewBox, setViewBox] = useState<ViewBox>();
  const rootSvg = useRef<SVGSVGElement>();
  const initZoom = useRef<NodeSize>();
  const [isPanning, setIsPanning] = useState(false);
  const frameReqId = useRef<number>();
  const panning = useRef<Panning>({
    ratio: 1,
    originViewBox: { x: 0, y: DEF_VIEW_BOX_Y },
    originPosition: undefined
  });

  const colors = useGetSVGColors();
  const [spaceDoubleClicked, setSpaceDoubleClicked] = useState(false);

  useEffect(() => {
    // determinate if topology fit into space
    const scaleWidth = wrapper.current.offsetWidth / size.width;
    const scaleHeight = wrapper.current.offsetHeight / size.height;
    let initHeight = wrapper.current.offsetHeight, initWidth: number = wrapper.current.offsetWidth;
    if (scaleWidth < 1 || scaleHeight < 1) {
      let multiplier = 1;
      if (scaleWidth < 1 && scaleHeight < 1)
        multiplier = scaleWidth < scaleHeight ? scaleWidth : scaleHeight;
      else if (scaleWidth < 1)
        multiplier = scaleWidth;
      else
        multiplier = scaleHeight;

      if (multiplier < 1) {
        initHeight *= 2.03 - multiplier; // .03 -> space around
        initWidth *= 2.03 - multiplier;
      }
    }

    initZoom.current = {
      height: initHeight,
      width: initWidth,
    };

    setViewBox({
      x: 0,
      y: DEF_VIEW_BOX_Y,
      height: initHeight,
      width: initWidth,
    });

    return () => {
      if (frameReqId.current)
        cancelAnimationFrame(frameReqId.current);
    };
  }, []);

  const handleZoom = useCallback((e: React.WheelEvent<SVGSVGElement>) => {
    const { target } = e;
    if (isSVGObject(target) && classesOfEdgeLabel.some(className => target.classList.contains(className))) {
      // If the mouse is on an edge label, drag label not the entire topology.
      return;
    }


    if (frameReqId.current)
      cancelAnimationFrame(frameReqId.current);

    frameReqId.current = requestAnimationFrame(() => {
      const scale = e.deltaY * .002;
      let point = getPointFromEvent(e);
      point = point.matrixTransform(rootSvg.current.getScreenCTM().inverse());
      const [x, y, width, height] = rootSvg.current.getAttribute('viewBox').split(' ').map(Number);
      const [xPropW, yPropH] = [(point.x - x) / width, (point.y - y) / height];
      let [newWidth, newHeight] = [Math.round(width + width * scale), Math.round(height + height * scale)];
      if (newWidth < wrapper.current.offsetWidth || newHeight < wrapper.current.offsetHeight) {
        newWidth = wrapper.current.offsetWidth;
        newHeight = wrapper.current.offsetHeight;
      }

      if (newWidth > size.width * 10 || newHeight > size.width * 10) // * 10 => safety lever
        return;

      const newX = point.x - xPropW * newWidth;
      const newY = point.y - yPropH * newHeight;

      setViewBox({
        x: Math.round(newX),
        y: Math.round(newY),
        height: newHeight,
        width: newWidth,
      });
    });

  }, [rootSvg]);

  const handleMouseDown = useCallback((e: React.MouseEvent<SVGSVGElement, MouseEvent>) => {
    e.preventDefault();
    const { target } = e;
    if (isSVGObject(target) && classesOfEdgeLabel.some(className => target.classList.contains(className))) {
      // If the mouse is on an edge label, drag label not the entire topology.
      return;
    }

    const point = getPointFromEvent(e);
    panning.current = {
      ...panning.current,
      originPosition: {
        x: point.x,
        y: point.y
      }
    };

  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent<SVGSVGElement, MouseEvent>) => {
    e.preventDefault();
    if (!panning.current.originPosition)
      return;

    const point = getPointFromEvent(e);

    const dx = point.x - panning.current.originPosition.x;
    const dy = point.y - panning.current.originPosition.y;

    const dist = Math.sqrt(dx * dx + dy * dy);
    const dragThreshold = 3;

    if (!isPanning && dist < dragThreshold)
      return;

    if (frameReqId.current)
      cancelAnimationFrame(frameReqId.current);

    const svg = e.currentTarget;
    frameReqId.current = requestAnimationFrame(() => {
      panning.current = {
        ...panning.current,
        originPosition: {
          x: point.x,
          y: point.y
        }
      };

      setIsPanning(true);
      onPanStart();
      setViewBox(prev => {
        const scaleX = prev.width / svg.clientWidth;
        const scaleY = prev.height / svg.clientHeight;

        return {
          ...prev,
          x: prev.x - dx * scaleX,
          y: prev.y - dy * scaleY,
        };
      });
    });
  }, []);

  const handleMouseUp = useCallback(() => {
    if (viewBox) {
      if (frameReqId.current) {
        cancelAnimationFrame(frameReqId.current);
        frameReqId.current = undefined;
      }

      panning.current = {
        ...panning.current,
        originViewBox: { x: viewBox.x, y: viewBox.y },
        originPosition: undefined
      };
    }

    onPanEnd?.();
    setIsPanning(false);
  }, [viewBox]);

  const onClickRootSVG: React.MouseEventHandler<SVGRectElement> = (e) => {
    if (!isPanning)
      onClickIntoSpace();
  };

  const handleSpaceDoubleClick = () => {
    setSpaceDoubleClicked(true);
    // Reset state back to false. Child comp should only react on the true change.
    setTimeout(() => setSpaceDoubleClicked(false), 500);
  };

  let style: React.CSSProperties = {
    fill: 'none',
    height: '100%',
    width: '100%',
    strokeWidth: '1px',
    dominantBaseline: 'hanging',
    fontFamily: colors.svgFont
  };

  if (svgProps.style)
    style = { ...svgProps.style, ...style };

  return (
    <DefaultProps.Provider value={{ ...baseConfiguration, isDragging: isPanning, colors, spaceDoubleClicked }}>
      <div className={`xm-root-svg-container ${className}`} ref={wrapper}>
        <svg ref={rootSvg}
          className="xm-root-svg"
          {...svgProps}
          style={style}
          viewBox={viewBox ? `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}` : undefined}
          xmlns="http://www.w3.org/2000/svg"
          onWheel={handleZoom}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onMouseMove={handleMouseMove}
        >
          {viewBox && <Rect className="xm-export-to-png-background"
            id={TOPOLOGY_BACKGROUND_ID}
            onMouseUp={onClickRootSVG}
            onDoubleClick={handleSpaceDoubleClick}
            x={viewBox.x}
            y={viewBox.y}
            width={viewBox.width}
            height={viewBox.height}
            style={{ fill: 'transparent' }}
          />}
          {childrenRender(rootSvg)}
        </svg>
      </div>
    </DefaultProps.Provider>
  );
};

export const TOPOLOGY_BACKGROUND_ID = 'xm-topology-background' as const;

function getPointFromEvent(e: React.MouseEvent<SVGSVGElement | SVGRectElement, MouseEvent>): DOMPoint {
  return new DOMPoint(e.clientX, e.clientY);
}

export default RootSvg;