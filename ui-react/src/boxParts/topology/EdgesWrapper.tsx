import { Status } from "@dto/healthStatus.dto";
import { hsl } from "culori";
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ColorUtil } from "src/util/ColorUtil";
import { GLOB } from "src/util/Glob";
import "./Topology.less";
import { edgeProps } from './constants';
import { ConnectionPoint, EdgeMap, EdgeLabel as LabelData, Section } from "./store/types";
import { TOPOLOGY_BACKGROUND_CLASS } from "./svg/RootSvg";
import { DefaultProps } from "./svg/context";
import { ignoreSecondaryButton, ignoreWhileDragging } from "./svg/component/Basic";
import Edge, { Dimensions, Props as EdgeBasic } from "./svg/component/Edge";
import HoverLabel, { HoverLabelProps } from "./svg/component/EdgeLabel";

export type LabelProps = Pick<HoverLabelProps, "label" | 'onDragStart' | 'onDragEnd' | 'edgeRef' | 'mousePosition' | 'disabled'>;

interface Props {
  sections: Section[],
  dimensions: Dimensions;
  onClickEdge: (source: EdgeMap['source'], target: EdgeMap['target'], sectionIndx: number) => void;
  onDragStart: (source: EdgeMap['source'], target: EdgeMap['target'], sectionIndx: number) => void;
  onDragEnd: (source: EdgeMap['source'], target: EdgeMap['target'], sectionIndx: number) => void;
  rootSVGRef: React.RefObject<SVGSVGElement | null>;
}

const EdgesWrapper = ({ sections, dimensions, onClickEdge, onDragStart, onDragEnd, rootSVGRef }: Props) => {
  const [edgeLabels, setEdgeLabels] = useState<Record<string, LabelProps>>({});
  const [draggedLabelId, setDraggedLabelId] = useState<string>(); // id of the edge label
  const [onLabelId, setOnLabelId] = useState<string>();
  const [edgeLabelResetToken, setEdgeLabelResetToken] = useState(0); // resets keys of labels internal position/keepLabel => hides them
  const appliedEdgeClick = useRef(onClickEdge);
  /** `list` holds the edges built `from` — rewritten by the render that first sees new sections. */
  const edges = useRef<{ list: EdgeData[], from: Section[], labelKeys: string[]; }>({ list: [], from: undefined, labelKeys: [] });
  const someLabelDragged = useRef(false);

  useEffect(() => {
    const root = rootSVGRef.current;
    if (!root)
      return;

    const reset = ({ target }: Event) => {
      if (!(target as Element)?.classList?.contains(TOPOLOGY_BACKGROUND_CLASS))
        return;

      setEdgeLabels(prev => {
        const newLabels: typeof prev = {};
        Object.keys(prev).forEach(labelKey => {
          newLabels[labelKey] = { ...prev[labelKey], mousePosition: undefined };
        });

        return newLabels;
      });
    };

    root.addEventListener('dblclick', reset);

    return () => root.removeEventListener('dblclick', reset);
  }, [rootSVGRef]);

  if (sections !== edges.current.from) {
    const { height, width } = dimensions;
    let xStart = sections[0].source.shiftXByBorderModifier * height;
    const tmpEdges: EdgeData[] = sections.flatMap((section, indx) => {
      xStart += width;
      const handleRedirect = (callBack: (source: ConnectionPoint, target: EdgeMap["target"], sectionIndx: number,) => void) => (source: EdgeMap['source'], target: EdgeMap['target']) => callBack(source, target, indx);
      const handleClick = handleRedirect(onClickEdge);
      const handleDragStart = handleRedirect(onDragStart);
      const handleDragEnd = handleRedirect(onDragEnd);
      const edges = makeEdges(section, dimensions, xStart, handleClick, handleDragStart, handleDragEnd);
      const borderWidthSource = section.source.borderBoxCounter * height;
      const borderWidthTarget = section.target.borderBoxCounter * height;
      const xEnd = xStart + borderWidthSource + section.spaceBetween + borderWidthTarget;
      xStart = xEnd;

      return edges;
    });

    const handleOnDrag = (key: string | undefined, callback: () => void) => () => {
      callback();
      someLabelDragged.current = !!key;
      setDraggedLabelId(key);
    };

    const previousEdges = edges.current.list;
    const previousById = new Map(previousEdges.map(edge => [edge.id, edge]));
    const list = reuseUnchanged(previousById, tmpEdges);

    // Built from the current edges only: carrying the previous record over would keep the labels of
    // edges a narrowed selection no longer draws, and they still cost an element and a mount.
    const nextEdgeLabels: Record<string, LabelProps> = {};
    list.filter(edge => edge.id.endsWith('&thick')).forEach(edge => {
      if (edgeLabels[edge.id] && previousById.get(edge.id) === edge) {
        nextEdgeLabels[edge.id] = edgeLabels[edge.id];
        return;
      }

      const baseLabel = {
        label: edge.label,
        onDragStart: handleOnDrag(edge.id, edge.onDragStart),
        onDragEnd: handleOnDrag(undefined, edge.onDragEnd),
        disabled: edge.disabled,
      };

      nextEdgeLabels[edge.id] = edgeLabels[edge.id]
        ? { ...edgeLabels[edge.id], ...baseLabel }
        : { ...baseLabel, mousePosition: undefined, edgeRef: undefined };
    });

    setEdgeLabels(nextEdgeLabels);
    edges.current = {
      list,
      from: sections,
      labelKeys: sortedKeys(edges.current.labelKeys, nextEdgeLabels)
    };
  }

  // A new snapshot was applied (Apply / layout change) => The changed key remounts the labels, pinned labels disappear.
  if (onClickEdge !== appliedEdgeClick.current) {
    appliedEdgeClick.current = onClickEdge;
    setEdgeLabelResetToken(token => token + 1);
  }

  const handleAction = useCallback((key?: string) => setOnLabelId(key), []);
  const setLabelProps = useCallback((key: string) => (callback: (props: LabelProps) => LabelProps) => {
    setEdgeLabels(prev => ({
      ...prev,
      [key]: callback(prev[key])
    }));
  }, []);

  const { list: edgeList, labelKeys } = edges.current;
  const edgeElements = useMemo(() => edgeList.map(edge =>
    <EdgeWrapper
      key={edge.id}
      edgeData={edge}
      onHover={handleAction}
      labelSetter={setLabelProps}
      rootSVGRef={rootSVGRef}
      isSomeEdgeLabelDragged={someLabelDragged}
    />
  ), [edgeList, handleAction, setLabelProps, rootSVGRef]);

  const labelsByKey = useMemo(() => new Map(
    labelKeys.filter(key => !!edgeLabels[key]?.edgeRef).map(key => [
      key,
      <HoverLabel key={`${key}-label-${edgeLabelResetToken}`}
        id={key}
        draggedLabelId={draggedLabelId}
        {...edgeLabels[key]}
        rootSVGRef={rootSVGRef}
        onAction={handleAction}
      />
    ] as const)
  ), [labelKeys, edgeLabels, draggedLabelId, edgeLabelResetToken, rootSVGRef, handleAction]);

  const labelElements = useMemo(() => {
    const keys = [...labelsByKey.keys()];

    return (onLabelId && labelsByKey.has(onLabelId)
      ? [...keys.filter(key => key !== onLabelId), onLabelId]
      : keys).map(key => labelsByKey.get(key));
  }, [labelsByKey, onLabelId]);

  return <>{edgeElements}{labelElements}</>;
};

interface EdgeWrapperProps extends Pick<EdgeBasic, 'rootSVGRef'> {
  edgeData: EdgeData;
  onHover: (key?: string) => void;
  labelSetter: (key: string) => (callback: (props: LabelProps) => LabelProps) => void;
  isSomeEdgeLabelDragged: React.RefObject<boolean>;
}

const EdgeWrapper = memo(({
  edgeData: { onDragStart: _onDragStart, onDragEnd: _onDragEnd, onClick, ...edge },
  onHover,
  labelSetter,
  isSomeEdgeLabelDragged,
  rootSVGRef
}: EdgeWrapperProps) => {
  const { isDragging: isDraggingRootSVG } = useContext(DefaultProps);

  const edgeKey = `${edge.id}`;
  let handlers: Record<string, (e?: unknown) => void> = {
    onMouseUp: ignoreWhileDragging(isDraggingRootSVG, ignoreSecondaryButton(onClick))
  };

  if (!edge.hoverAble) {
    return <Edge key={edgeKey}
      {...edge}
      {...handlers}
      hoverAble={false}
      rootSVGRef={rootSVGRef}
    />;
  }

  const raise = ignoreWhileDragging(isDraggingRootSVG, () => onHover(edgeKey));
  handlers = {
    ...handlers,
    onMouseEnter: raise,
    onMouseLeave: raise,
  };

  return <Edge key={edgeKey}
    {...edge}
    isEdgeLabelDragged={isSomeEdgeLabelDragged}
    rootSVGRef={rootSVGRef}
    {...handlers}
    setLabelProps={labelSetter(edgeKey)}
  />;
});

function reuseUnchanged(previousById: Map<string, EdgeData>, next: EdgeData[]): EdgeData[] {
  if (!previousById.size)
    return next;

  return next.map(edge => {
    const old = previousById.get(edge.id);

    return old && sameEdge(old, edge) ? old : edge;
  });
}

function sortedKeys(previous: string[], labels: Record<string, LabelProps>): string[] {
  const keys = Object.keys(labels);

  return keys.length === previous.length && previous.every(key => key in labels)
    ? previous
    : keys.sort(GLOB.naturalSort);
}

function sameEdge(a: EdgeData, b: EdgeData): boolean {
  return a.disabled === b.disabled
    && a.className === b.className
    && a.hoverAble === b.hoverAble
    && a.label === b.label
    && a.dimensions === b.dimensions
    && a.style?.stroke === b.style?.stroke
    && a.style?.strokeWidth === b.style?.strokeWidth
    && a.startPosition.x === b.startPosition.x
    && a.startPosition.y === b.startPosition.y
    && samePath(a.pathProps, b.pathProps);
}

function samePath(a: EdgeData['pathProps'], b: EdgeData['pathProps']): boolean {
  return a.mapSize === b.mapSize
    && a.center === b.center
    && a.shiftX === b.shiftX
    && a.overlap === b.overlap
    && a.edgePath.sourceRow === b.edgePath.sourceRow
    && a.edgePath.targetRow === b.edgePath.targetRow
    && a.cross.length === b.cross.length
    && a.cross.every((value, indx) => value === b.cross[indx]);
}

type EdgeData = Omit<EdgeBasic, 'rootSVGRef'> & { label: LabelData; } & {
  onDragStart: () => void,
  onDragEnd: () => void,
  disabled?: boolean,
};

type EdgeHandler = (source: EdgeMap['source'], target: EdgeMap['target']) => void;

function makeEdges(
  section: Section,
  dimensions: Dimensions,
  xStart: number,
  onClick: EdgeHandler,
  onDragStart: EdgeHandler,
  onDragEnd: EdgeHandler,
): EdgeData[] {
  const { height } = dimensions;
  const disabledEdges: EdgeData[] = [];
  const enabledEdges: EdgeData[] = [];
  const thickerEdges: EdgeData[] = [];
  const bents = { left: [], right: [] };

  section.source.edges.forEach((row) => {
    if (!row)
      return;

    const shift = calculateBent(bents, row, dimensions);
    const id = `${row.source.id}-${row.source.handle}-${row.target.id}`;
    const stroke = getEdgeStroke(row.label, row.disabled);
    const { target, source } = row.position;

    const edgeBase: EdgeData = {
      id,
      dimensions,
      hoverAble: false,
      label: row.label,
      style: { stroke },
      startPosition: {
        x: xStart,
        y: height * row.position.source + height / 2
      },
      pathProps: {
        mapSize: section.spaceBetween + (section.source.borderBoxCounter + section.target.borderBoxCounter) * height,
        center: section.center + section.source.borderBoxCounter * height,
        shiftX: shift,
        cross: [],
        edgePath: {
          sourceRow: source,
          targetRow: target
        }
      },
      onClick: () => onClick(row.source, row.target),
      onDragStart: () => onDragStart(row.source, row.target),
      onDragEnd: () => onDragEnd(row.source, row.target),
    };

    const targetEdge = section.source.edges[target];
    if (source < target && targetEdge && targetEdge.position.source > targetEdge.position.target)
      edgeBase.pathProps.overlap = 'left';

    (row.disabled ? disabledEdges : enabledEdges).push(edgeBase);
    thickerEdges.push({
      ...edgeBase,
      id: `${id}&thick`,
      className: 'xm-edge-thick',
      hoverAble: true,
      disabled: row.disabled,
      style: {
        strokeWidth: '8px',
        stroke: 'transparent'
      }
    });
  });

  const sectionEdges = [...disabledEdges, ...enabledEdges];
  const colors = sectionEdges.map(edge => baseColor(edge.style.stroke));
  for (let i = 0; i < sectionEdges.length; i++) {
    const edgeActive = sectionEdges[i];
    for (let j = i + 1; j < sectionEdges.length; j++) {
      if (colors[i] !== colors[j])
        continue;

      const edgeCompare = sectionEdges[j];
      indicateIntersection(edgeActive, edgeCompare);
      indicateIntersection(edgeCompare, edgeActive);
    }
  }

  return [...sectionEdges, ...thickerEdges];
}

/** Hues of the base edge colors */
const BASE_HUES = { red: 0, orange: 39, green: 120 };
/** Farthest hue still taken for a shade of a base color */
const BASE_HUE_TOLERANCE = 45;

/**
 * Converts shaded utilization color into base color for indication edge intersections.
 */
function baseColor(stroke: string): string {
  const hue = hsl(stroke)?.h;
  if (hue === undefined)
    return stroke;

  let nearest = stroke;
  let nearestDistance = BASE_HUE_TOLERANCE;
  Object.entries(BASE_HUES).forEach(([name, baseHue]) => {
    const diff = Math.abs(hue - baseHue);
    const distance = Math.min(diff, 360 - diff);
    if (distance <= nearestDistance) {
      nearest = name;
      nearestDistance = distance;
    }
  });

  return nearest;
}

const indicateIntersection = (edgeActive: EdgeData, edgeCompare: EdgeData) => {
  const { edgePath: { sourceRow: activeSource, targetRow: activeTarget }, shiftX: activeShift } = edgeActive.pathProps;
  const { edgePath: { sourceRow: compareSource, targetRow: compareTarget }, shiftX: compareShift } = edgeCompare.pathProps;

  if (!(
    activeSource < compareSource && activeTarget > compareTarget && activeTarget < compareSource ||
    activeSource > compareSource && activeTarget < compareTarget && activeSource <= compareTarget ||
    activeSource < compareSource && activeShift > compareShift && compareShift > 0 && activeTarget < compareTarget && activeTarget >= compareSource ||
    activeSource < compareSource && activeShift < compareShift && compareShift < 0 && activeTarget < compareTarget && activeSource >= compareTarget ||
    activeSource > compareSource && activeShift < compareShift && compareShift > 0 && activeTarget > compareTarget && activeSource <= compareTarget ||
    activeSource > compareSource && activeShift > compareShift && activeShift < 0 && activeTarget > compareTarget && activeTarget <= compareSource
  ))
    return;

  edgeActive.pathProps.cross.push(compareShift);
};

export type BentsHistory = Record<'left' | 'right', { order: number, bentNum: number; }[]>;
export function calculateBent(
  bentsHistory: BentsHistory,
  sourceOrder: EdgeMap | undefined,
  defaultDimensions: Dimensions,
) {
  if (!sourceOrder)
    return;

  const { target: order, source: index } = sourceOrder.position;
  const isLeft = index < order;
  const side = isLeft ? bentsHistory.left : bentsHistory.right;
  const condition = isLeft ? index : order;

  let maxBentAtCondition = -1;
  const slotsStatus: number[] = [];

  for (const { bentNum, order } of side) {
    if (slotsStatus[bentNum] === undefined || order > slotsStatus[bentNum])
      slotsStatus[bentNum] = order;
    if (order === condition && bentNum > maxBentAtCondition)
      maxBentAtCondition = bentNum;
  }

  let bentNum = 0;
  while (true) {
    const isBlockedByOrder = slotsStatus[bentNum] !== undefined && slotsStatus[bentNum] >= condition;
    const isBlockedByBentAtOrder = maxBentAtCondition >= bentNum;

    if (!isBlockedByOrder && !isBlockedByBentAtOrder)
      break;

    bentNum++;
  }

  side.push({ order: isLeft ? order : index, bentNum });
  const multiplier = isLeft ? 1 : -1;

  return (defaultDimensions.edgeGap * bentNum + defaultDimensions.gapBetweenSides) * multiplier;
}

export const getEdgeColor = (hs?: Status) => edgeProps[hs ?? 'default'].color;

export const getUtilColor = (util: number) => ColorUtil.colorArray2rgba(ColorUtil.scaleColor(util));

export const getEdgeStroke = ({ utilization, hs }: Pick<LabelData, 'utilization' | 'hs'>, isDisabled: boolean) => {
  if (isDisabled)
    return edgeProps.disabled.color;

  return utilization != null ? getUtilColor(utilization) : getEdgeColor(hs);
};

export default EdgesWrapper;