import { useContext, useRef, useState } from "react";
import { useShallow } from "zustand/shallow";
import EdgesWrapper from './EdgesWrapper';
import { TopologyContext, useTopologyStore } from "./TopologyPart";
import { BaseConfiguration, Count as ConnectionPoints, EdgeMap, resetTreeNodeActiveClass, Section } from "./store/slice/topology";
import { TopologyState } from "./store/store";
import RootSvg from "./svg/RootSvg";
import { Group, NodeSize, NodeType } from "./svg/component/Basic";
import { Position } from "./svg/component/Edge";
import NodeLabel from './svg/component/NodeLabel';
import "./svg/style.less";

export type Base<T> = T & {
  label: string;
  longLabel: string;
  wwn?: string;
  treeNodeLabel?: string; // custom mode tree node label
  url: string;
  id: string;
  hideLabel?: boolean,
  //TODO: better => hideLabel?: boolean | {noSpace: boolen}, then => noSpaceWhenLabelHidden
  noSpaceWhenLabelHidden?: boolean,
  hideBorder?: boolean,
  subsystem?: boolean,
};

export type BaseChild<T> = Base<T> & {
  connectionPoints: ConnectionPoints;
};

export type Child = Base<{ children: Child[] }> | Base<{ groups: GroupChildren[] }> | BaseChild<Object>;
export type GroupChildren = Base<{ children: Child[], type: string }> | Base<{ type: string, groups: GroupChildren[] }>;
export type SizedObjectBase<T> = NodeSize & T & Position & {
  className?: string,
  compType?: NodeType,
  hideLabel?: boolean,
  type?: string;
};

export type SizedObject = SizedObjectBase<Base<{ children: SizedObject[]; }>> | SizedObjectBase<BaseChild<Object>>;
type SizedObjectGroup = SizedObjectBase<Base<{ children: SizedObjectGroup[]; }>>;

export const isPort = (obj: GroupChildren | Child): obj is BaseChild<Object> => (obj as BaseChild<Object>).connectionPoints !== undefined;
export const hasChildren = <T,>(obj: GroupChildren | Child | Base<{ children: T[]; }>): obj is Base<{ children: T[]; }> => (obj as Base<{ children: T[]; }>).children !== undefined;
export const hasGroups = (obj: GroupChildren | Child | Base<{ groups: GroupChildren[]; }>): obj is Base<{ groups: GroupChildren[]; }> => (obj as Base<{ groups: GroupChildren[]; }>).groups !== undefined;

export interface Props extends React.SVGProps<SVGSVGElement> {
  nodes: SizedObject[];
  sections: Section[];
  baseConfiguration: BaseConfiguration;
  size: NodeSize;
}

interface Tooltip {
  position: Position;
  label: string;
  url: string;
}

const SvgTopology = ({ nodes, sections, size, baseConfiguration: { onEdgeClick, ...baseConfiguration }, ...svgProps }: Props) => {
  const store = useContext(TopologyContext);
  const {
    isSomethingSelected
  } = useTopologyStore(useShallow(state => ({
    isSomethingSelected: state.isSomethingSelected
  })));
  const stateSnapShotApply = useRef<() => void>();
  const [tooltip, setTooltip] = useState<Tooltip>();
  const [onTooltip, setOnTooltip] = useState(false);

  const handleDragEdgeLabelStart = (source: EdgeMap['source'], target: EdgeMap['target'], activeSectionIndex: number) => {
    const sectionsTmp = structuredClone(sections);
    const isSomethingSelectedTmp = isSomethingSelected;
    const nodesTmp = structuredClone(nodes);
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
  };

  const handleDragEdgeLabelEnd = () => {
    stateSnapShotApply.current();
    stateSnapShotApply.current = undefined;
  };

  const handleClickIntoSpace = () => {
    if (!isSomethingSelected)
      return;

    store.setState(state => {
      const { nodes } = state.snapshot.layoutData;
      const newSections = sections.map(section => {
        const changeDisableToFalse = (row: EdgeMap): EdgeMap => {
          if (!row)
            return;

          return { ...row, disabled: false };
        };

        return {
          ...section,
          target: {
            ...section.target,
            edges: section.target.edges.map(changeDisableToFalse)
          },
          source: {
            ...section.source,
            edges: section.source.edges.map(changeDisableToFalse)
          }
        };
      });

      function loopNodesTree(nodes: SizedObject[], childCallback: (node: SizedObject) => void, parentCallback: (node: SizedObject) => void): SizedObject[] {
        const tmp = [...nodes];
        function isNodeActive(node: SizedObject) {
          if (!('children' in node)) {
            childCallback(node);
            return;
          }

          parentCallback(node);
          for (const child of node.children)
            isNodeActive(child);
        }

        for (const node of tmp) {
          node.className = undefined;
          isNodeActive(node);
        }

        return tmp;
      }

      const callback = (node: SizedObject) => { node.className = undefined; };

      const treeData = state.treeProps.treeData.map(resetTreeNodeActiveClass);
      const commonPart: Partial<TopologyState> = {
        isSomethingSelected: false,
        lastSelectElement: undefined,
        activeNodes: [],
        treeProps: {
          ...state.treeProps,
          treeData,
          expandedKeys: treeData.map(node => node.key)
        }
      };

      return {
        ...commonPart,
        snapshot: {
          ...state.snapshot,
          layoutData: {
            ...state.snapshot.layoutData,
            sections: newSections,
            nodes: loopNodesTree(nodes, callback, callback),
          }
        }
      };
    });
  };

  const toggleOnTooltip = () => setOnTooltip(prev => !prev);
  const handleLeaveTooltip = () => {
    setTooltip(undefined);
    toggleOnTooltip();
  };

  const handleNodeTextEnter = (x: number, y: number, text: string, url: string) => { // is debounced
    setTooltip({
      position: { x, y },
      url,
      label: text,
    });
  };

  const handleNodeTextLeave = () => { // is debounced
    setTooltip(undefined);
    setOnTooltip(false); // safety set
  };

  return (<>
    <RootSvg {...svgProps}
      onPanStart={handleNodeTextLeave}
      onClickIntoSpace={handleClickIntoSpace}
      baseConfiguration={baseConfiguration}
      fontSize={`${baseConfiguration.fontSize}px`}
      size={size}
      childrenRender={rootSVGRef => <>
        {nodes.map(({ id, compType: _, ...rest }: SizedObjectGroup) =>
          <Group key={id}
            disableSelect
            id={id}
            {...rest}
            onTooltip={onTooltip}
            onShowTooltip={handleNodeTextEnter}
            onHideTooltip={handleNodeTextLeave}
            rootSVGRef={rootSVGRef}
          />
        )}
        <EdgesWrapper
          sections={sections}
          dimensions={baseConfiguration}
          onClickEdge={onEdgeClick}
          onDragStart={handleDragEdgeLabelStart}
          onDragEnd={handleDragEdgeLabelEnd}
          rootSVGRef={rootSVGRef}
        />
      </>}
    />
    {tooltip && <NodeLabel
      {...tooltip}
      baseHeight={baseConfiguration.height}
      baseWidth={baseConfiguration.width}
      onMouseEnter={toggleOnTooltip}
      onMouseLeave={handleLeaveTooltip}
    />}
  </>
  );
}

export default SvgTopology;