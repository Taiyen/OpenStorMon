import { getEdgeStroke } from '@parts/topology/EdgesWrapper';
import { EdgeLabel as LabelData } from '@parts/topology/store/types';
import { debounce, DebouncedFunc } from 'lodash-es';
import React, { memo, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { GLOB } from 'src/util/Glob';
import { TOPOLOGY_BACKGROUND_CLASS } from '../RootSvg';
import { DefaultProps } from '../context';
import { Label, Rect } from './Basic';
import { Position } from '../../store/types';
import { getPositionOnSVG } from './Edge';

export interface HoverLabelProps {
  id: string;
  label: LabelData;
  disabled: boolean;
  draggedLabelId: string | undefined;
  mousePosition: Position;
  onMouseDown?: React.MouseEventHandler<SVGElement>,
  edgeRef: React.RefObject<SVGPathElement | null>;
  rootSVGRef: React.RefObject<SVGSVGElement | null>;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  /** Marks this label as the one the pointer is on, so it sorts on top. */
  onAction: (key: string) => void;
}

//TODO: connect label on trajectory of visible edge only (now: clickable + visible edge)
const HoverLabel = memo(({ label, mousePosition, edgeRef, rootSVGRef, onDragStart, onDragEnd, onAction, id, draggedLabelId, disabled }: HoverLabelProps) => {
  const { colors } = useContext(DefaultProps);
  const [position, setPosition] = useState<{ point: Position, side: 'top' | 'right'; }>();
  const [mousePositionPrev, setMousePositionPrev] = useState<typeof mousePosition>();
  const [isDragged, setIsDragged] = useState(false);
  const [isMouseOn, setIsMouseOn] = useState(false);
  const { fontSize } = useContext(DefaultProps);
  const infoRowCount = getInfoRows(label).length;
  const textRefs = useMemo(() => ({ // source text, target text, info rows
    current: Array.from({ length: 2 + infoRowCount }, () => React.createRef<SVGTextElement>())
  }), [infoRowCount]);

  const [rectDOM, setRectDOM] = useState<Record<'height' | 'width', number>>();

  const rootSVG: SVGSVGElement | undefined = rootSVGRef.current || undefined;
  const edge: SVGPathElement | undefined = edgeRef.current || undefined;
  const [keepLabel, setKeepLabel] = useState(false);
  const containerRef = useRef<SVGGElement>(null);
  const [labelScaleSize, setLabelScaleSize] = useState(1);
  const debounceDragLabel = useRef<DebouncedFunc<() => void>>(undefined);

  const frameReqId = useRef<number>(undefined);
  const debounceLeaveEdge = useRef(
    debounce(() => {
      setPosition(undefined);
    }, 200)
  ).current;

  useEffect(() => {
    if (!position)
      return;

    const backgroundRect = rootSVG.querySelector(`.${TOPOLOGY_BACKGROUND_CLASS}`);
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

      // info text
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
    if (relatedTarget instanceof Node && containerRef.current?.contains(relatedTarget)) { // still on this label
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
    onAction(id);
    if (isDragged)
      return;

    debounceLeaveEdge.cancel();
  };

  const handleMouseDown: React.MouseEventHandler<SVGElement> = () => {
    handleDragStart();
    onAction(id);
  };

  const handleCheckbox = (chacked: boolean) => setKeepLabel(chacked);
  const handleDoubleClick: React.MouseEventHandler<SVGElement> = () => {
    debounceDragLabel.current.cancel();
    setKeepLabel(prev => !prev);
    onAction(id);
  };

  const handleZoom = (e: React.WheelEvent<SVGElement>) => {
    const scale = e.deltaY * .002;
    onAction(id);
    setLabelScaleSize(prev => {
      if (prev - scale < 1)
        return 1;

      return prev - scale;
    });
  };

  /** Every part of the label reacts to the pointer the same way: hover, drag, reset, scale. */
  const pointerHandlers = {
    onMouseEnter: handleMouseEnter,
    onMouseLeave: handleMouseLeave,
    onMouseDown: handleMouseDown,
    onDoubleClick: handleDoubleClick,
    onWheel: handleZoom,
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

  return <g className={containerClassName} ref={containerRef}>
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
        {...pointerHandlers}
        x={xRect}
        y={yRect}
        width={widthRect}
        height={heightRect}
        style={{
          fill: colors?.svgFill,
          stroke: colors?.svgNodeBorder
        }}
      />
      <LabelArrow {...position}
        id={id}
        {...pointerHandlers}
      />
    </>
    }
    <LabelText id={id}
      label={label}
      refs={textRefs}
      fontSize={fontSize * labelScaleSize}
      x={xRect}
      y={yRect}
      {...pointerHandlers}
      disabled={disabled}
      style={disabled || draggedLabelId && draggedLabelId !== id ? { fill: colors.svgTextDisable } : undefined}
    />
  </g>;
});

type LabelTextProps = React.SVGProps<SVGTextElement> & Position & {
  id: string;
  label: LabelData;
  refs: React.RefObject<React.RefObject<SVGTextElement | null>[]>;
  fontSize: number;
  disabled: boolean;
};

const LabelText = ({ id, label, refs, x, y, fontSize, disabled, ...rest }: LabelTextProps) => {
  const { colors } = useContext(DefaultProps);
  const initScale = useRef(fontSize);
  const [widestElement, setWidestElement] = useState<Record<'height' | 'width', number>>({ height: 0, width: 0 });
  const [sourceRef, targetRef, ...infoRefs] = refs.current;
  const infoRows = getInfoRows(label);
  const navigate = useNavigate();
  const pressPoint = useRef<Position>(undefined);

  /** A press that moved is a label drag, not a click */
  const isClick = (e: React.MouseEvent) => {
    const press = pressPoint.current;
    return !!press && Math.hypot(e.clientX - press.x, e.clientY - press.y) <= CLICK_TOLERANCE;
  };

  const openLink = (e: React.MouseEvent, url: string) => {
    if (!isClick(e))
      return;

    const path = GLOB.menuService.getRouteLink(url);
    if (e.ctrlKey || e.metaKey || e.button === 1)
      window.open(path, '_blank');
    else if (e.button === 0)
      navigate(path);
  };

  const sideProps = (className: string, url?: string): Partial<React.SVGProps<SVGTextElement>> => !url || disabled ? { className } : {
    className: `${className} ${TEXT_URL_CLASS}`,
    style: rest.style ?? { fill: undefined },
    onMouseDown: (e) => {
      pressPoint.current = { x: e.clientX, y: e.clientY };
      if (e.button === 1)
        e.preventDefault();

      rest.onMouseDown?.(e);
    },
    onClick: (e) => openLink(e, url),
    onAuxClick: (e) => openLink(e, url),
  };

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
    const wider = source.width > target.width ? source : target;
    const rowsWidth = wider.width + LABEL_CONTENT_PADDING + iconWidth;
    const widestInfo = infoRefs.reduce<DOMRect | undefined>((widest, { current }) => {
      const info = current.getBBox();
      return !widest || info.width > widest.width ? info : widest;
    }, undefined);

    if (widestInfo && rowsWidth < widestInfo.width) {
      setWidestElement({
        width: widestInfo.width,
        height: widestInfo.height
      });

      return;
    }

    setWidestElement({
      width: rowsWidth,
      height: wider.height
    });
  }, [fontSize]);

  let iconX = x + LABEL_CONTENT_PADDING;
  let labelX = iconX + iconWidth + LABEL_CONTENT_PADDING;
  const infoX = infoRows.map(() => iconX);
  if (BBox.current.source) { // when sourceRef, then targetRef also
    const rowSourceWidth = iconWidth + LABEL_CONTENT_PADDING + BBox.current.source.width;
    const rowTargetWidth = iconWidth + LABEL_CONTENT_PADDING + BBox.current.target.width;
    const wider = rowSourceWidth > rowTargetWidth ? rowSourceWidth : rowTargetWidth;

    if (Math.round(wider * 10) / 10 < Math.round(widestElement.width * 10) / 10) { // center source & target rows
      const leftPadding = (widestElement.width - wider) / 2;
      iconX += leftPadding;
      labelX += leftPadding;
    }

    // center info rows
    infoRefs.forEach(({ current }, indx) => {
      if (current)
        infoX[indx] += (widestElement.width - current.getBBox().width) / 2;
    });
  }

  const labelSourceY = y + LABEL_CONTENT_PADDING;
  const labelTargetY = labelSourceY + widestElement.height;
  const infoY = (indx: number) => labelSourceY + (2 + indx) * widestElement.height + LABEL_CONTENT_PADDING;
  const devideLineY = infoY(0) - widestElement.height / 5;

  return <g>
    <EdgeIcon key={`${TEXT_ICON_CLASS}-${id}`}
      id={`${TEXT_ICON_CLASS}-${id}`}
      utilization={label.utilization}
      hs={label.hs}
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
      {...sideProps(TEXT_SOURCE_CLASS, label.urls?.source)}
      x={labelX}
      y={labelSourceY}
      label={label.source}
    />
    <Label key={`${TEXT_TARGET_CLASS}-${id}`}
      id={`${TEXT_TARGET_CLASS}-${id}`}
      ref={targetRef}
      {...commonProps}
      {...rest}
      {...sideProps(TEXT_TARGET_CLASS, label.urls?.target)}
      x={labelX}
      y={labelTargetY}
      label={label.target}
    />
    {
      !!infoRows.length && <>
        <line id={`${TEXT_INFO_CLASS}-line-${id}`}
          className={INFO_DIVIDER_CLASS}
          strokeWidth={1.5}
          x1={x + LABEL_CONTENT_PADDING}
          y1={devideLineY}
          x2={x + LABEL_CONTENT_PADDING + widestElement.width}
          y2={devideLineY}
          style={{
            stroke: colors.svgNodeBorder
          }}
        />
        {infoRows.map((row, indx) => <Label key={`${TEXT_INFO_CLASS}-${indx}-${id}`}
          id={`${TEXT_INFO_CLASS}-${indx}-${id}`}
          ref={infoRefs[indx]}
          {...commonProps}
          {...rest}
          className={`${TEXT_INFO_CLASS}`}
          x={infoX[indx]}
          y={infoY(indx)}
          label={row}
        />)}
      </>
    }
  </g>;
};

interface EdgeIconProps extends Position, Pick<LabelData, 'hs'> {
  id: string;
  utilization: number;
  sourceTextHeight: number;
  fontSize: number;
  disabled: boolean;
}

const EdgeIcon = ({ id, x, y, sourceTextHeight, fontSize, utilization, disabled, hs }: EdgeIconProps) => {
  const { colors } = useContext(DefaultProps);
  const initScale = useRef(fontSize);
  const color = disabled ? colors.svgTextDisable : getEdgeStroke({ utilization, hs }, disabled);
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
  const x = rest.x, y = rest.y - CHECKBOX_PADDING;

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
  const distanceAt = (t: number) => {
    const point = path.getPointAtLength(t);

    return { x: point.x, y: point.y, distance: Math.hypot(point.x - x, point.y - y), t };
  };

  /**
   * How many samples the coarse pass takes before the refinement below narrows in.
   */
  const COARSE_SAMPLES = 96 as const;
  let step = Math.max(precision, pathLength / COARSE_SAMPLES);
  let best = distanceAt(0);
  for (let t = step; t <= pathLength; t += step) {
    const current = distanceAt(t);
    if (current.distance < best.distance)
      best = current;
  }

  // Narrow the window around the best sample until it is as tight as the linear scan would have been.
  while (step > precision) {
    step /= 2;
    for (const t of [best.t - step, best.t + step]) {
      if (t < 0 || t > pathLength)
        continue;

      const current = distanceAt(t);
      if (current.distance < best.distance)
        best = current;
    }
  }

  const neighbour = distanceAt(Math.min(pathLength, Math.max(0, best.t + (best.t + precision <= pathLength ? precision : -precision))));

  return [best, neighbour].sort((a, b) => a.distance - b.distance).map(p => ({ x: p.x, y: p.y }));
}

const getInfoRows = ({ text, utilization }: LabelData): string[] => [
  ...(utilization != null ? [`utilization:  ${utilization}%`] : []),
  ...(text ? [text] : []),
];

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
const CLICK_TOLERANCE = 3 as const; // px the pointer may move between press and release of a link click

//
// Keep one className of each edge label svg object as constant. Array is used to tell whether the pointer is on an edge label
//
const CHECKBOX_CLASS = 'xm-label-checkbox' as const;
const CHECKBOX_TEXT_CLASS = 'xm-label-checkbox-state' as const;
const CONTAINER_AREA_CLASS = 'xm-label-area-container' as const;
export const TEXT_CONTAINER_CLASS = 'xm-label-rect' as const;
export const ARROW_CLASS = 'xm-label-arrow' as const;
const CHECKBOX_LABEL_CLASS = 'xm-label-checkbox-label' as const;
const TEXT_SOURCE_CLASS = 'xm-label-text-source' as const;
const TEXT_TARGET_CLASS = 'xm-label-text-target' as const;
const TEXT_INFO_CLASS = 'xm-label-text-info' as const;
export const TEXT_URL_CLASS = 'xm-label-url' as const;
const INFO_DIVIDER_CLASS = 'xm-label-info-dividing-line' as const;
const TEXT_ICON_CLASS = 'xm-label-text-icon' as const;

/**
 * True when the pointer sits on an edge label. The viewport asks through this so it does not have
 * to know that "edge label" means one of the classes below.
 */
export const isOnEdgeLabel = (target: unknown): boolean =>
  isSVGObject(target) && classesOfEdgeLabel.some(className => target.classList.contains(className));

export const classesOfEdgeLabel = [
  CHECKBOX_CLASS,
  CHECKBOX_TEXT_CLASS,
  CONTAINER_AREA_CLASS,
  TEXT_CONTAINER_CLASS,
  ARROW_CLASS,
  CHECKBOX_LABEL_CLASS,
  TEXT_SOURCE_CLASS,
  TEXT_TARGET_CLASS,
  TEXT_INFO_CLASS,
  INFO_DIVIDER_CLASS,
  TEXT_ICON_CLASS
] as const;

export default HoverLabel;