import { useContext, useRef, useState } from "react";
import { GLOB } from "src/util/Glob";
import "./Topology.less";
import { edgeProps } from './constants';
import { ConnectionPoint, EdgeMap, EdgeLabel as LabelData, Section } from "./store/slice/topology";
import { DefaultProps } from "./svg/RootSvg";
import Edge, { Dimensions, Props as EdgeBasic } from "./svg/component/Edge";
import HoverLabel, { HoverLabelProps } from "./svg/component/EdgeLabel";

export type LabelProps = Pick<HoverLabelProps, "label" | 'onDragStart' | 'onDragEnd' | 'edgeRef' | 'mousePosition' | 'disabled'>;

interface Props {
  sections: Section[],
  dimensions: Dimensions;
  onClickEdge: (source: EdgeMap['source'], target: EdgeMap['target'], sectionIndx: number) => void;
  onDragStart: (source: EdgeMap['source'], target: EdgeMap['target'], sectionIndx: number) => void;
  onDragEnd: (source: EdgeMap['source'], target: EdgeMap['target'], sectionIndx: number) => void;
  rootSVGRef: React.RefObject<SVGSVGElement>;
}

const EdgesWrapper = ({ sections, dimensions, onClickEdge, onDragStart, onDragEnd, rootSVGRef }: Props) => {
  const [sectionPrev, setSectionPrev] = useState<Section[]>();
  const edges = useRef<EdgeData[]>([]);
  const [edgeLabels, setEdgeLabels] = useState<Record<string, LabelProps>>({});
  const [draggedLabelId, setDraggedLabelId] = useState<string>(); // id of the edge label
  const [onLabelId, setOnLabelId] = useState<string>();
  const { spaceDoubleClicked } = useContext(DefaultProps);
  const [spaceDoubleClickedPrev, setSpaceDoubleClickedPrev] = useState(spaceDoubleClicked);

  if (spaceDoubleClicked !== spaceDoubleClickedPrev) {
    setSpaceDoubleClickedPrev(spaceDoubleClicked);
    if (spaceDoubleClickedPrev) {
      setEdgeLabels(prev => {
        const newLabels: typeof prev = {};
        Object.keys(prev).forEach(labelKey => {
          newLabels[labelKey] = {
            ...prev[labelKey],
            mousePosition: undefined
          };
        });

        return newLabels;
      });
    }
  }

  if (sections !== sectionPrev) {
    setSectionPrev(sections);
    const { height, width } = dimensions;
    let xStart = sections[0].source.shiftXByBorderModifier * height;
    const tmpEdges: EdgeData[] = sections.flatMap((section, indx) => {
      xStart += width;
      const handleRedirect = (callBack: (source: ConnectionPoint, target: EdgeMap["target"], sectionIndx: number,) => void) => (source: EdgeMap['source'], target: EdgeMap['target']) => callBack(source, target, indx);
      const handleClick = handleRedirect(onClickEdge);
      const handleDragStart = handleRedirect(onDragStart);
      const handleDragEnd = handleRedirect(onDragEnd);
      const edges = makeEdges(section, dimensions, xStart, handleClick, handleDragStart, handleDragEnd);
      let borderWidthSource = section.source.borderBoxCounter * height;
      let borderWidthTarget = section.target.borderBoxCounter * height;
      const xEnd = xStart + borderWidthSource + section.spaceBetween + borderWidthTarget;
      xStart = xEnd;

      return edges;
    });

    const handleOnDrag = (key: string | undefined, callback: () => void) => () => {
      callback();
      setDraggedLabelId(key);
    };

    const nextEdgeLabels = { ...edgeLabels };
    tmpEdges.filter(edge => edge.id.endsWith('&thick')).forEach(edge => {
      const baseLabel = {
        label: edge.label,
        onDragStart: handleOnDrag(edge.id, edge.onDragStart),
        onDragEnd: handleOnDrag(undefined, edge.onDragEnd),
        disabled: edge.disabled,
      };

      if (!nextEdgeLabels[edge.id]) {
        nextEdgeLabels[edge.id] = {
          ...baseLabel,
          mousePosition: undefined,
          edgeRef: undefined,
        };
      } else {
        nextEdgeLabels[edge.id] = {
          ...nextEdgeLabels[edge.id],
          ...baseLabel,
        };
      }
    });

    setEdgeLabels(nextEdgeLabels);
    edges.current = tmpEdges;// TODO: sort edges by color
  }

  const handleAction = (key: string) => () => setOnLabelId(key);
  const setLabelProps = (key: string) => (callback: (props: LabelProps) => LabelProps) => {
    setEdgeLabels(prev => ({
      ...prev,
      [key]: callback(prev[key])
    }));
  };

  return <>
    {edges.current.map(({ id, ...edge }) =>
      <EdgeWrapper
        key={id}
        edgeData={{ id, ...edge }}
        onMouseEnter={handleAction(id)}
        onMouseLeave={handleAction(undefined)}
        labelSetter={setLabelProps}
        rootSVGRef={rootSVGRef}
        isSomeEdgeLabelDragged={!!draggedLabelId}
      />
    )}
    {Object.keys(edgeLabels).filter(key => !!edgeLabels[key].edgeRef).sort((a, b) => {
      if (a === onLabelId)
        return 1;

      if (b === onLabelId)
        return -1;

      return GLOB.naturalSort(a, b);
    }).map(key =>
      <HoverLabel key={`${key}-label`}
        id={key}
        draggedLabelId={draggedLabelId}
        {...edgeLabels[key]}
        rootSVGRef={rootSVGRef}
        onAction={handleAction(key)}
      />
    )}
  </>;
};

interface EdgeWrapperProps extends Pick<EdgeBasic, 'onMouseEnter' | 'onMouseLeave' | 'rootSVGRef'> {
  edgeData: EdgeData;
  labelSetter: (key: string) => (callback: (props: LabelProps) => LabelProps) => void;
  isSomeEdgeLabelDragged: boolean;
}

const EdgeWrapper = ({
  edgeData: { onDragStart, onDragEnd, onClick, ...edge },
  onMouseEnter,
  onMouseLeave,
  labelSetter,
  isSomeEdgeLabelDragged,
  rootSVGRef
}: EdgeWrapperProps) => {
  const { isDragging: isDraggingRootSVG } = useContext(DefaultProps);

  const edgeKey = `${edge.id}`;
  let handlers: Record<string, (...parm: unknown[]) => void> = !isDraggingRootSVG ? {
    onMouseUp: onClick
  } : {};

  if (!edge.hoverAble) {
    return <Edge key={edgeKey}
      {...edge}
      {...handlers}
      hoverAble={false}
      rootSVGRef={rootSVGRef}
    />;
  }

  if (!isDraggingRootSVG) {
    handlers = {
      ...handlers,
      onMouseLeave: onMouseEnter,
      onMouseEnter: onMouseLeave,
    };
  }

  return <Edge key={edgeKey}
    {...edge}
    isEdgeLabelDragged={isSomeEdgeLabelDragged}
    rootSVGRef={rootSVGRef}
    {...handlers}
    setLabelProps={labelSetter(edgeKey)}
  />;
};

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
  const sectionEdges: EdgeData[] = [];
  const thickerEdges: EdgeData[] = [];
  const bents = { left: [], right: [] };

  section.source.edges.forEach((row) => {
    if (!row)
      return;

    const shift = calculateBent(bents, row, dimensions);
    const id = `${row.source.id}-${row.source.handle}-${row.target.id}`;
    const stroke = getEdgeColor(row.label.isWwn, row.label.utilization, row.disabled);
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

    sectionEdges.push(edgeBase);
    thickerEdges.push({
      ...edgeBase,
      id: `${id}&thick`,
      className: 'xm-edge-thick',
      hoverAble: true,
      disabled: edgeProps.disabled.color === stroke,
      style: {
        strokeWidth: '8px',
        stroke: 'transparent'
      }
    });
  });

  for (let i = 0; i < sectionEdges.length; i++) {
    const edgeActive = sectionEdges[i];
    for (let j = i + 1; j < sectionEdges.length; j++) {
      const edgeCompare = sectionEdges[j];
      if (edgeActive.style.stroke !== edgeCompare.style.stroke)
        continue;

      indicateIntersection(edgeActive, edgeCompare);
      indicateIntersection(edgeCompare, edgeActive);
    }
  }

  return [...sectionEdges, ...thickerEdges];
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

export const getEdgeColor = (isWwn: boolean, util: number, isDisabled: boolean) => {
  if (!isWwn && !isDisabled)
    return edgeProps.noWwn.color;

  if (isDisabled)
    return edgeProps.disabled.color;

  return util !== null
    ? util >= 50
      ? util >= 80
        ? edgeProps.error.color
        : edgeProps.warn.color
      : edgeProps.ok.color
    : edgeProps.disabled.color;
};

export default EdgesWrapper;