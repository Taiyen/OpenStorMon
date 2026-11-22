import { memo, useCallback, useContext, useMemo, useRef, useState } from "react";
import EdgesWrapper from './EdgesWrapper';
import { TopologyContext } from "./store/context";
import { Base, EdgeMap, NodeSize, Position, Section, SizedObject, SizedObjectBase } from "./store/types";
import { BaseConfiguration } from "./store/slice/topology";
import TopologyViewport, { Props as ViewportProps } from "./TopologyViewport";
import { BaseProtoType, DefaultProps } from "./svg/context";
import useGetSVGColors, { SVGColors } from "./svg/useCssColors";
import { Group } from "./svg/component/Basic";
import NodeLabel from './component/NodeLabel';
import "./svg/style.less";

type SizedObjectGroup = SizedObjectBase<Base<{ children: SizedObjectGroup[]; }>>;

export interface Props extends Omit<React.SVGProps<SVGSVGElement>, 'onClick'> {
  nodes: SizedObject[];
  sections: Section[];
  baseConfiguration: BaseConfiguration;
  size: NodeSize;
  contextMenu?: ViewportProps['contextMenu'];
}

interface Tooltip {
  position: Position;
  label: string;
  url: string;
}

const TopologyContent = ({ nodes, sections, size, contextMenu, baseConfiguration, ...svgProps }: Props) => {
  const { onEdgeClick } = baseConfiguration;
  // Rebuilt only when the store hands over a new configuration, so the memo above can hold.
  const dimensions = useMemo(() => {
    const { onEdgeClick: _, ...rest } = baseConfiguration;

    return rest;
  }, [baseConfiguration]);
  const store = useContext(TopologyContext);
  const colors = useGetSVGColors();
  const stateSnapShotApply = useRef<() => void>(undefined);
  const [tooltip, setTooltip] = useState<Tooltip>();
  const [onTooltip, setOnTooltip] = useState(false);

  const handleDragEdgeLabelStart = useCallback((source: EdgeMap['source'], target: EdgeMap['target'], activeSectionIndex: number) => {
    const { isSomethingSelected: isSomethingSelectedTmp, snapshot: { layoutData } } = store.getState();
    const sectionsTmp = structuredClone(layoutData.sections);
    const nodesTmp = structuredClone(layoutData.nodes);
    if (!stateSnapShotApply.current) {
      stateSnapShotApply.current = () => {
        const { snapshot } = store.getState();
        store.setState({
          isSomethingSelected: isSomethingSelectedTmp,
          snapshot: {
            ...snapshot,
            layoutData: {
              ...snapshot.layoutData,
              sections: sectionsTmp,
              nodes: nodesTmp,
            }
          }
        });
      };
    }

    onEdgeClick(source, target, activeSectionIndex, true);
  }, [store, onEdgeClick]);

  const handleDragEdgeLabelEnd = useCallback(() => {
    stateSnapShotApply.current();
    stateSnapShotApply.current = undefined;
  }, []);

  const handleClickIntoSpace = () => {
    // Read at call time: the value only matters here, so the component need not re-render for it.
    if (store.getState().isSomethingSelected)
      store.getState().clearSelection();
  };

  const toggleOnTooltip = () => setOnTooltip(prev => !prev);
  const handleLeaveTooltip = () => {
    setTooltip(undefined);
    toggleOnTooltip();
  };

  const handleNodeTextEnter = useCallback((x: number, y: number, text: string, url: string) => { // is debounced
    setTooltip({
      position: { x, y },
      url,
      label: text,
    });
  }, []);

  const handleNodeTextLeave = useCallback(() => { // is debounced
    setTooltip(undefined);
    setOnTooltip(false); // safety set
  }, []);

  return (<>
    <TopologyViewport {...svgProps}
      onPanStart={handleNodeTextLeave}
      onZoom={handleNodeTextLeave}
      onClickIntoSpace={handleClickIntoSpace}
      contextMenu={contextMenu}
      fontSize={`${dimensions.fontSize}px`}
      style={{ fontFamily: colors.svgFont }}
      size={size}
      childrenRender={(rootSVGRef, { isDragging }) =>
        <TopologyBody
          rootSVGRef={rootSVGRef}
          isDragging={isDragging}
          dimensions={dimensions}
          colors={colors}
          nodes={nodes}
          sections={sections}
          onEdgeClick={onEdgeClick}
          onTooltip={onTooltip}
          onShowTooltip={handleNodeTextEnter}
          onHideTooltip={handleNodeTextLeave}
          onDragStart={handleDragEdgeLabelStart}
          onDragEnd={handleDragEdgeLabelEnd}
        />}
    />
    {tooltip && <NodeLabel
      {...tooltip}
      onMouseEnter={toggleOnTooltip}
      onMouseLeave={handleLeaveTooltip}
    />}
  </>
  );
};

interface BodyProps extends Pick<Props, 'nodes' | 'sections'> {
  rootSVGRef: React.RefObject<SVGSVGElement | null>;
  isDragging: React.RefObject<boolean>;
  dimensions: BaseProtoType;
  colors: SVGColors;
  onEdgeClick: BaseConfiguration['onEdgeClick'];
  onTooltip: boolean;
  onShowTooltip: (x: number, y: number, text: string, url: string) => void;
  onHideTooltip: () => void;
  onDragStart: (source: EdgeMap['source'], target: EdgeMap['target'], sectionIndx: number) => void;
  onDragEnd: () => void;
}

/**
 * Memoised as a whole: panning re-renders the viewport
 */
const TopologyBody = memo(({ rootSVGRef, isDragging, dimensions, colors, nodes, sections, onEdgeClick, onTooltip, onShowTooltip, onHideTooltip, onDragStart, onDragEnd }: BodyProps) => {
  const context = useMemo(() => ({ ...dimensions, isDragging, colors }), [dimensions, isDragging, colors]);

  return <DefaultProps.Provider value={context}>
    {nodes.map(({ id, compType: _, ...rest }: SizedObjectGroup) =>
      <Group key={id}
        disableSelect
        id={id}
        {...rest}
        onTooltip={onTooltip}
        onShowTooltip={onShowTooltip}
        onHideTooltip={onHideTooltip}
        rootSVGRef={rootSVGRef}
      />
    )}
    <EdgesWrapper
      sections={sections}
      dimensions={dimensions}
      onClickEdge={onEdgeClick}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      rootSVGRef={rootSVGRef}
    />
  </DefaultProps.Provider>;
});

export default TopologyContent;