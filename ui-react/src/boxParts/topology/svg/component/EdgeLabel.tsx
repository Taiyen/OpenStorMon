import { getEdgeColor } from '@parts/topology/EdgesWrapper';
import { EdgeLabel as LabelData } from '@parts/topology/store/slice/topology';
import { debounce, DebouncedFunc } from 'lodash-es';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { DefaultProps, TOPOLOGY_BACKGROUND_ID } from '../RootSvg';
import { Label, Rect } from './Basic';
import { getPositionOnSVG, Position } from './Edge';
export interface HoverLabelProps {
  id: string;
  label: LabelData;
  disabled: boolean;
  draggedLabelId: string | undefined;
  mousePosition: Position;
  onMouseDown?: React.MouseEventHandler<SVGElement>,
  onMouseUp?: React.MouseEventHandler<SVGElement>,
  edgeRef: React.RefObject<SVGPathElement>;
  rootSVGRef: React.RefObject<SVGSVGElement>;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onAction: () => void;
}

//TODO: connect label on trajectory of visible edge only (now: clickable + visible edge)
const HoverLabel = ({ label, mousePosition, edgeRef, rootSVGRef, onDragStart, onDragEnd, onAction, id, draggedLabelId, disabled }: HoverLabelProps) => {
  const { colors } = useContext(DefaultProps);
  const [position, setPosition] = useState<{ point: Position, side: 'top' | 'right'; }>();
  const [mousePositionPrev, setMousePositionPrev] = useState<typeof mousePosition>();
  const [isDragged, setIsDragged] = useState(false);
  const [isMouseOn, setIsMouseOn] = useState(false);
  const { fontSize } = useContext(DefaultProps);
  const textRefs = useRef(label.isWwn ? [
    React.createRef<SVGTextElement>(), // source text
    React.createRef<SVGTextElement>(), // target text
    React.createRef<SVGTextElement>(), // utilization %
  ] : [
    React.createRef<SVGTextElement>(),// source text
    React.createRef<SVGTextElement>(), // target text
  ]);

  const [rectDOM, setRectDOM] = useState<Record<'height' | 'width', number>>();

  const rootSVG: SVGSVGElement | undefined = rootSVGRef.current || undefined;
  const edge: SVGPathElement | undefined = edgeRef.current || undefined;
  const [keepLabel, setKeepLabel] = useState(false);
  const [labelScaleSize, setLabelScaleSize] = useState(1);
  const debounceDragLabel = useRef<DebouncedFunc<() => void>>();

  const frameReqId = useRef<number>();
  const debounceLeaveEdge = useRef(
    debounce(() => {
      setPosition(undefined);
    }, 200)
  ).current;

  useEffect(() => {
    if (!position)
      return;

    const backgroundRect = document.getElementById(TOPOLOGY_BACKGROUND_ID);
    const hideLabel = ({ target }) => {
      if (target !== backgroundRect)
        return;

      setKeepLabel(false);
      setIsMouseOn(false);
      setPosition(undefined);
      setLabelScaleSize(1);
    };

    rootSVG.addEventListener('dblclick', hideLabel);

    return () => {
      rootSVG.removeEventListener('dblclick', hideLabel);
    };
  }, [position, rootSVG]);

  useEffect(() => {
    if (!onDragEnd)
      return;

    const handleMouseUp = () => {
      debounceDragLabel.current?.cancel();
      if (isDragged) {
        onDragEnd();
        setIsDragged(false);
      }
    };

    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragged, onDragEnd]);

  useEffect(() => {
    if (!isDragged)
      return;

    const handleMove = (e: MouseEvent) => {
      frameReqId.current = requestAnimationFrame(() => {
        const mouse = getPositionOnSVG(rootSVG, e.clientX, e.clientY);
        const [pOne, pTwo] = getTwoClosestPointsOnPath(edge, mouse.x, mouse.y);
        moveLabel(pOne, pTwo);
        setKeepLabel(true); // Keep the label. Otherway, why would anyone try to dragg it.
      });
    };

    window.addEventListener('mousemove', handleMove);

    return () => {
      window.removeEventListener('mousemove', handleMove);
    };
  }, [isDragged, rootSVG]);

  useEffect(() => {
    if (!position)
      return;

    let height = 0, width = 0;
    textRefs.current.forEach(({ current: textElement }, indx) => {
      const measuredBBox = textElement.getBBox();
      height += measuredBBox.height;
      if (indx < 2) { // source and target text
        const edgeIcon = edgeIconWidth(fontSize, fontSize * labelScaleSize);
        const widthTmp = measuredBBox.width + edgeIcon + LABEL_CONTENT_PADDING;
        if (width < widthTmp)
          width = widthTmp;

        return;
      }

      // util text
      if (width < measuredBBox.width)
        width = measuredBBox.width;
    });

    // TODO: HOTFIX: tab change overview -> All and back. Solution is probably in setting right useEffect deps.
    if (height)
      setRectDOM({ height, width });
  }, [label, position, labelScaleSize]);

  // keep label on same axios level
  function moveLabel(pOne: Position, pTwo: Position, mouse?: Position) {
    if (pOne.x == pTwo.x) {
      setPosition({
        point: { x: pOne.x, y: mouse?.y || pOne.y },
        side: 'right',
      });
    } else { // pOne.y == pTwo.y
      setPosition({
        point: { x: mouse?.x || pOne.x, y: pOne.y },
        side: 'top'
      });
    }
  }

  if (mousePosition !== mousePositionPrev) {
    setMousePositionPrev(mousePosition);
    (() => {
      if (!mousePosition && !isMouseOn && !keepLabel) {
        debounceLeaveEdge();
        return;
      }

      if (isMouseOn || !mousePosition)
        return;

      if (mousePosition) {
        const [pOne, pTwo] = getTwoClosestPointsOnPath(edge, mousePosition.x, mousePosition.y);
        moveLabel(pOne, pTwo, mousePosition);

        return;
      }

      if (!keepLabel)
        setPosition(undefined);
    })();
  }

  if (!position)
    return <></>;

  const handleDragStart = () => {
    debounceDragLabel.current = debounce(() => {
      onDragStart?.();
      setIsDragged(true);
    }, 100);

    debounceDragLabel.current();
  };

  const handleMouseLeave: React.MouseEventHandler<SVGElement> = ({ relatedTarget }) => {
    if (isSVGObject(relatedTarget) && classesOfEdgeLabel.some(className => relatedTarget.id == `${className}-${id}`)) {
      // console.log('NO leave', relatedTarget.classList, { target }); // DEBUG
      return;
    }

    setIsMouseOn(false);
    if (isDragged)
      return;

    if (!keepLabel) {
      setPosition(undefined);
      setLabelScaleSize(1);
    }
  };

  const handleMouseEnter: React.MouseEventHandler<SVGElement> = () => {
    if (isMouseOn || draggedLabelId && draggedLabelId !== id)
      return;

    setIsMouseOn(true);
    if (isDragged)
      return;

    setIsMouseOn(true);
    debounceLeaveEdge.cancel();
  };

  const handleMouseDown: React.MouseEventHandler<SVGElement> = () => {
    handleDragStart();
    onAction();
  };

  const handleCheckbox = (chacked: boolean) => setKeepLabel(chacked);
  const handleDoubleClick: React.MouseEventHandler<SVGElement> = () => {
    debounceDragLabel.current.cancel();
    setKeepLabel(prev => !prev);
    onAction();
  };

  const handleZoom = (e: React.WheelEvent<SVGElement>) => {
    const scale = e.deltaY * .002;
    onAction();
    setLabelScaleSize(prev => {
      if (prev - scale < 1)
        return 1;

      return prev - scale;
    });
  };

  //
  // positioning & size of label
  //
  const { point, side } = position;
  let xRect = point.x, yRect = point.y, widthRect = 0, heightRect = 0;
  if (rectDOM) {
    widthRect = rectDOM.width + 2 * LABEL_CONTENT_PADDING;
    heightRect = rectDOM.height + 3 * LABEL_CONTENT_PADDING - (rectDOM.height / textRefs.current.length) * .32; // TODO: why => * .35
    // heightRect = rectDOM.height + 2 * LABEL_CONTENT_PADDING + verticalPadding;
    if (side === 'top') {
      xRect -= widthRect / 2;
      yRect -= SHIFT_LABEL_FROM_CURSOR + heightRect;
    } else { // side == 'right'
      xRect += SHIFT_LABEL_FROM_CURSOR;
      yRect -= heightRect / 4;
    }

  } else { // Render init text away from cursor. Otherwise it trigger LeaveHandler on second render
    xRect = -1000;
  }

  let containerClassName = 'xm-label-container';
  if (draggedLabelId) {
    if (draggedLabelId == id)
      containerClassName += ' dragged';
    else
      containerClassName += ' not-dragged';
  }

  return <g className={containerClassName}>
    {rectDOM && <>
      <rect
        id={`${CONTAINER_AREA_CLASS}-${id}`}
        className={`${CONTAINER_AREA_CLASS}`}
        style={{ fill: 'transparent' }}
        x={xRect}
        y={yRect - CHECKBOX_SIZE - CHECKBOX_PADDING}
        width={widthRect}
        height={heightRect + CHECKBOX_SIZE + CHECKBOX_PADDING}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onDoubleClick={handleDoubleClick}
      />
      {!isDragged && isMouseOn &&
        <Checkbox
          id={id}
          checked={keepLabel}
          x={xRect}
          y={yRect - CHECKBOX_SIZE - CHECKBOX_PADDING}
          onChange={handleCheckbox}
          onMouseLeave={handleMouseLeave}
        />
      }
      <rect className={`${TEXT_CONTAINER_CLASS}`}
        id={`${TEXT_CONTAINER_CLASS}-${id}`}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onMouseDown={handleMouseDown}
        x={xRect}
        y={yRect}
        width={widthRect}
        height={heightRect}
        onDoubleClick={handleDoubleClick}
        onWheel={handleZoom}
        style={{
          fill: colors?.svgFill,
          stroke: colors?.svgNodeBorder
        }}
      />
      <LabelArrow {...position}
        id={id}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
        onWheel={handleZoom}
      />
    </>
    }
    <LabelText id={id}
      label={label}
      refs={textRefs}
      fontSize={fontSize * labelScaleSize}
      x={xRect}
      y={yRect}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onMouseDown={handleMouseDown}
      onDoubleClick={handleDoubleClick}
      onWheel={handleZoom}
      disabled={disabled}
      style={disabled || draggedLabelId && draggedLabelId !== id ? { fill: colors.svgTextDisable } : undefined}
    />
  </g>;
};

type LabelTextProps = React.SVGProps<SVGTextElement> & Position & {
  id: string;
  label: LabelData;
  refs: React.MutableRefObject<React.RefObject<SVGTextElement>[]>;
  fontSize: number;
  disabled: boolean;
};

const LabelText = ({ id, label, refs, x, y, fontSize, disabled, ...rest }: LabelTextProps) => {
  const { colors } = useContext(DefaultProps);
  const initScale = useRef(fontSize);
  const [widestElement, setWidestElement] = useState<Record<'height' | 'width', number>>({ height: 0, width: 0 });
  const [sourceRef, targetRef, utilRef] = refs.current;
  const commonProps: React.SVGProps<SVGTextElement> = {
    rx: "1",
    ry: "1",
    dominantBaseline: 'hanging',
    fontSize
  };
  const iconWidth = edgeIconWidth(initScale.current, fontSize);
  const BBox = useRef<Record<'source' | 'target', DOMRect>>({
    source: undefined,
    target: undefined
  });

  useEffect(() => {
    const source = sourceRef.current.getBBox();
    const target = targetRef.current.getBBox();
    BBox.current = { source, target };
    let wider = source.width > target.width ? source : target;
    if (label.isWwn) {
      const util = utilRef.current.getBBox();
      if (wider.width + LABEL_CONTENT_PADDING + iconWidth < util.width) {
        setWidestElement({
          width: util.width,
          height: util.height
        });

        return;
      }
    }

    setWidestElement({
      width: wider.width + LABEL_CONTENT_PADDING + iconWidth,
      height: wider.height
    });
  }, [fontSize]);

  let iconX = x + LABEL_CONTENT_PADDING;
  let labelX = iconX + iconWidth + LABEL_CONTENT_PADDING;
  let utilizationX = iconX;
  if (BBox.current.source) { // when sourceRef, then targetRef also
    const rowSourceWidth = iconWidth + LABEL_CONTENT_PADDING + BBox.current.source.width;
    const rowTargetWidth = iconWidth + LABEL_CONTENT_PADDING + BBox.current.target.width;
    const wider = rowSourceWidth > rowTargetWidth ? rowSourceWidth : rowTargetWidth;

    (() => {
      if (Math.round(wider * 10) / 10 < Math.round(widestElement.width * 10) / 10) { // center source & target rows
        const leftPadding = (widestElement.width - wider) / 2;
        iconX += leftPadding;
        labelX += leftPadding;
        return;
      }

      if (!utilRef)
        return;
      // center util row
      const rowUtilWidth = utilRef.current.getBBox().width;
      const leftPadding = (widestElement.width - rowUtilWidth) / 2;
      utilizationX += leftPadding;
    })();
  }

  const labelSourceY = y + LABEL_CONTENT_PADDING;
  const labelTargetY = labelSourceY + widestElement.height;
  const utilizationY = labelSourceY + 2 * widestElement.height + LABEL_CONTENT_PADDING;
  const devideLineY = utilizationY - widestElement.height / 5;

  return <g>
    <EdgeIcon key={`${TEXT_ICON_CLASS}-${id}`}
      id={`${TEXT_ICON_CLASS}-${id}`}
      isWwn={label.isWwn}
      utilization={label.utilization}
      x={iconX}
      y={labelSourceY}
      sourceTextHeight={widestElement.height}
      fontSize={fontSize}
      disabled={disabled}
    />
    <Label key={`${TEXT_SOURCE_CLASS}-${id}`}
      id={`${TEXT_SOURCE_CLASS}-${id}`}
      ref={sourceRef}
      {...rest}
      {...commonProps}
      className={`${TEXT_SOURCE_CLASS}`}
      x={labelX}
      y={labelSourceY}
      label={label.source}
    />
    <Label key={`${TEXT_TARGET_CLASS}-${id}`}
      id={`${TEXT_TARGET_CLASS}-${id}`}
      ref={targetRef}
      {...commonProps}
      {...rest}
      className={`${TEXT_TARGET_CLASS}`}
      x={labelX}
      y={labelTargetY}
      label={label.target}
    />
    {
      label.isWwn && <>
        <line id={`${TEXT_UTIL_CLASS}-${id}`}
          className='xm-label-util-dividing-line'
          strokeWidth={1.5}
          x1={x + LABEL_CONTENT_PADDING}
          y1={devideLineY}
          x2={x + LABEL_CONTENT_PADDING + widestElement.width}
          y2={devideLineY}
          style={{
            stroke: colors.svgNodeBorder
          }}
        />
        <Label key={`${TEXT_UTIL_CLASS}-${id}`}
          id={`${TEXT_UTIL_CLASS}-${id}`}
          ref={utilRef}
          {...commonProps}
          {...rest}
          className={`${TEXT_UTIL_CLASS}`}
          x={utilizationX}
          y={utilizationY}
          label={label.utilization !== undefined ? `utilization:  ${label.utilization}%` : "utilization: ??"}
        />
      </>
    }
  </g>;
};

interface EdgeIconProps extends Position {
  id: string;
  isWwn: boolean;
  utilization: number;
  sourceTextHeight: number;
  fontSize: number;
  disabled: boolean;
}

const EdgeIcon = ({ id, x, y, sourceTextHeight, fontSize, isWwn, utilization, disabled }: EdgeIconProps) => {
  const initScale = useRef(fontSize);
  const color = getEdgeColor(isWwn, utilization, disabled);
  const commonProps = {
    className: TEXT_ICON_CLASS,
    id
  };

  const multiplier = fontSize / initScale.current;
  const r = ICON_CIRCLE_SIZE * multiplier;
  const xAxios = x + r;
  const circleTopCY = y + 1.5 * r;

  const circleBottomCY = y + 2 * sourceTextHeight - 2.5 * r;

  return <g>
    <circle key='circle-top' {...commonProps} cx={xAxios} cy={circleTopCY} fill={color} r={r} />
    <line key='line' {...commonProps} stroke={color} strokeWidth={1 * multiplier} className={`${commonProps.className} line`} x1={xAxios} y1={circleTopCY} x2={xAxios} y2={circleBottomCY} />
    <circle key='circle-bottom' {...commonProps} cx={xAxios} cy={circleBottomCY} fill={color} r={r} />
  </g>;
};

interface LabelArrowProps extends React.SVGProps<SVGPolygonElement> {
  id: string;
  point: Position;
  side: 'top' | 'right';
}

export const LabelArrow = ({ point, side, id, ...rest }: LabelArrowProps) => {
  const { colors } = useContext(DefaultProps);

  const commonPropsPolygon: React.SVGProps<SVGPolygonElement> = {
    ...rest,
    className: ARROW_CLASS,
    id: `${ARROW_CLASS}-${id}`,
    style: {
      fill: colors.svgFill
    }
  };

  const commonPropsPolyline: React.SVGProps<SVGPolylineElement> = {
    className: 'xm-label-arrow-border',
    style: {
      fill: 'none',
      stroke: colors.svgNodeBorder
    }
  };

  const sideC = Math.sqrt(EQUILATERAL_TRIANGLE_SIDE_SIZE ** 2 + EQUILATERAL_TRIANGLE_SIDE_SIZE ** 2);
  const sideCHalf = sideC / 2;
  const sideBHalf = Math.sqrt(EQUILATERAL_TRIANGLE_SIDE_SIZE ** 2 - sideCHalf ** 2);
  if (side == 'top') {
    const startX = point.x - sideCHalf;
    const startY = point.y - SHIFT_LABEL_FROM_CURSOR - 1;

    const secondPointX = startX + sideCHalf;
    const secondPointY = startY + sideBHalf;

    const lastPointX = secondPointX + sideCHalf;
    const lastPointY = secondPointY - sideBHalf;

    const points = `${startX},${startY} ${secondPointX},${secondPointY} ${lastPointX},${lastPointY}`;

    return <>
      <polygon {...commonPropsPolygon} points={points} />;
      <polyline {...commonPropsPolyline} points={points} />
    </>;
  }

  const y = point.y;  // TODO: why is y so hight? lower it

  const startX = point.x + SHIFT_LABEL_FROM_CURSOR + 1;
  const startY = y;

  const secondPointX = startX - sideBHalf;
  const secondPointY = startY + sideCHalf;

  const lastPointX = secondPointX + sideBHalf;
  const lastPointY = secondPointY + sideCHalf;

  const points = `${startX},${startY} ${secondPointX},${secondPointY} ${lastPointX},${lastPointY}`;

  return <>
    <polygon {...commonPropsPolygon} points={points} />;
    <polyline {...commonPropsPolyline} points={points} />
  </>;
};

interface CheckBoxProps extends Position {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  onMouseLeave: React.MouseEventHandler<SVGElement>;
}

const Checkbox = ({ id, checked, onChange, onMouseLeave, ...rest }: CheckBoxProps) => {
  const { colors } = useContext(DefaultProps);
  const handleClick = () => onChange(!checked);
  let x = rest.x, y = rest.y - CHECKBOX_PADDING;

  let checkedPath = '';
  if (checked) { // Empirically calculated, something simpler whould be better.
    const startX = x + CHECKBOX_SIZE * (1 / 6);
    const startY = y + CHECKBOX_SIZE * (1 / 2);

    const line1X = x + CHECKBOX_SIZE * (3 / 6);
    const line1Y = y + CHECKBOX_SIZE - CHECKBOX_SIZE * (3 / 12);

    const line2X = x + CHECKBOX_SIZE * (4.5 / 6);
    const line2Y = y + CHECKBOX_SIZE * (1.5 / 6);
    checkedPath = `M${startX},${startY} L ${line1X},${line1Y} L${line2X},${line2Y}`;
  }

  return <>
    <rect className={`${CHECKBOX_CLASS}`}
      id={`${CHECKBOX_CLASS}-${id}`}
      x={x}
      y={y}
      width={CHECKBOX_SIZE}
      height={CHECKBOX_SIZE}
      rx="1"
      ry="1"
      onClick={handleClick}
      onMouseLeave={onMouseLeave}
    />
    {checked &&
      <path className={`${CHECKBOX_TEXT_CLASS}`}
        id={`${CHECKBOX_TEXT_CLASS}-${id}`}
        d={checkedPath}
        onClick={handleClick}
      />
    }
    <Rect
      width={55 + 2 * TEXT_LEFT_PADDING}
      height={CHECKBOX_SIZE}
      x={x + CHECKBOX_SIZE + TEXT_LEFT_PADDING}
      y={y}
      style={{
        fill: colors?.svgFill,
        stroke: colors?.svgNodeBorder
      }}
    />
    <Label className={`${CHECKBOX_LABEL_CLASS}`}
      id={`${CHECKBOX_LABEL_CLASS}-${id}`}
      x={x + CHECKBOX_SIZE + 2 * TEXT_LEFT_PADDING}
      y={y + CHECKBOX_SIZE * .8}
      onClick={handleClick}
      onMouseLeave={onMouseLeave}
      label='Keep label'
      dominantBaseline='auto'
    />
  </>;
};

function getTwoClosestPointsOnPath(
  path: SVGPathElement,
  x: number,
  y: number,
  precision = 2
): Position[] {
  const pathLength = path.getTotalLength();
  const closest: { x: number; y: number; distance: number; t: number; }[] = [];

  for (let t = 0; t <= pathLength; t += precision) {
    const point = path.getPointAtLength(t);
    const dx = point.x - x;
    const dy = point.y - y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const current = { x: point.x, y: point.y, distance, t };

    if (closest.length < 2) {
      closest.push(current);
      closest.sort((a, b) => a.distance - b.distance);
    } else if (distance < closest[1].distance) {
      if (distance < closest[0].distance) {
        closest[1] = closest[0];
        closest[0] = current;
      } else {
        closest[1] = current;
      }
    }
  }

  return closest.map(p => ({ x: p.x, y: p.y }));
}

export const isSVGObject = (obj: unknown): obj is SVGElement => (obj as SVGElement)?.classList !== undefined;

function edgeIconWidth(initFontSize: number, fontSize: number): number {
  const multiplier = fontSize / initFontSize;
  const circleR = ICON_CIRCLE_SIZE * multiplier;
  return 2 * circleR;
}

//
// Calc consts for spacing in label
//
export const LABEL_CONTENT_PADDING = 5 as const;
export const SHIFT_LABEL_FROM_CURSOR = 15 as const;
const EQUILATERAL_TRIANGLE_SIDE_SIZE = 10 as const;

//
// Checkbox
//
const CHECKBOX_SIZE = 15 as const;
const CHECKBOX_PADDING = 3 as const; // bottom
const TEXT_LEFT_PADDING = 3 as const;

//
// Colored edge svg icon
//
const ICON_CIRCLE_SIZE = 3 as const;

//
// Keep one className of each edge label svg object as constant. Array is used to determinate onMouseEnter & onMouseLeave functionality
//
const CHECKBOX_CLASS = 'xm-label-checkbox' as const;
const CHECKBOX_TEXT_CLASS = 'xm-label-checkbox-state' as const;
const CONTAINER_AREA_CLASS = 'xm-label-area-container' as const;
export const TEXT_CONTAINER_CLASS = 'xm-label-rect' as const;
export const ARROW_CLASS = 'xm-label-arrow' as const;
const CHECKBOX_LABEL_CLASS = 'xm-label-checkbox-label' as const;
const TEXT_SOURCE_CLASS = 'xm-label-text-source' as const;
const TEXT_TARGET_CLASS = 'xm-label-text-target' as const;
const TEXT_UTIL_CLASS = 'xm-label-text-util' as const;
const TEXT_ICON_CLASS = 'xm-label-text-icon' as const;

export const classesOfEdgeLabel = [
  CHECKBOX_CLASS,
  CHECKBOX_TEXT_CLASS,
  CONTAINER_AREA_CLASS,
  TEXT_CONTAINER_CLASS,
  ARROW_CLASS,
  CHECKBOX_LABEL_CLASS,
  TEXT_SOURCE_CLASS,
  TEXT_TARGET_CLASS,
  TEXT_UTIL_CLASS,
  TEXT_ICON_CLASS
] as const;


export default HoverLabel;