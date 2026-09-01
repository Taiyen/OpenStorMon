import { Mode, TMode } from "@const/topology.constants";
import { Button, Input, Tree } from "antd";
import { SearchProps } from 'antd/es/input/Search';
import { DefaultOptionType } from "antd/es/select";
import { TreeProps } from "antd/es/tree";
import { debounce } from "lodash-es";
import { MouseEvent, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { XmSelect } from "src/component/select/XmSelect";
import { ThemeUtil } from "src/util/ThemeUtil";
import { useShallow } from 'zustand/react/shallow';
import Export from "./Export";
import { TreeDataNode, TreePropsState } from "./store/slice/sideMenu";
import { TopologyContext, useTopologyStore } from "./TopologyPart";

export interface SideMenuProps {
  searchProps?: Partial<Omit<SearchProps, 'onChange'>>;
  treeProps?: Omit<TreeProps<TreeDataNode>, keyof TreePropsState | 'treeData'>;
  treeDataModify?: (treeData: TreeDataNode[]) => TreeDataNode[];
  onApply?: React.MouseEventHandler<HTMLElement>;
  onLayoutChange?: (layoutLabel: string) => void;
}

const SideMenu = ({ treeProps, searchProps, onApply, treeDataModify, onLayoutChange }: SideMenuProps) => {
  const store = useContext(TopologyContext);
  const treePropsState = useTopologyStore(state => state.treeProps);
  const {
    loading,
    topologiesSelectProps,
    layoutSelectProps,
    // apiData,
    onSearch,
    // isFabric,
    // getLayout,
    // setCheckedKeys,
    // setSnapshot,
    // isSomethingSelected,
    // lastSelectElement.
    setLayout,
    isError,
  } = useTopologyStore(useShallow(state => ({
    loading: state.isLoading,
    topologiesSelectProps: state.topologiesSelectProps,
    layoutSelectProps: state.layoutSelectProps,
    apiData: state.apiData,
    onSearch: state.onSearch,
    isFabric: state.isFabric,
    getLayout: state.getLayout,
    setCheckedKeys: state.setCheckedKeys,
    setSnapshot: state.setSnapshot,
    isSomethingSelected: state.isSomethingSelected,
    lastSelectElement: state.lastSelectElement,
    setLayout: state.setLayout,
    isError: state.isError
  })));
  const layout = store.getState().getLayout();
  const size = layout?.size;
  const searchRest = searchProps || {};
  const disabled = loading || isError || !layout.baseConfiguration;
  const disabledNoData = disabled || !layout;
  const handleExpand = (expandedKeys: string[]) => store.setState(state => ({ treeProps: { ...state.treeProps, expandedKeys } }));
  const treeData = treeDataModify?.(treePropsState.treeData) || treePropsState.treeData;

  const handleLayoutChange = (layoutLabel: string) => {
    setLayout(layoutLabel);
    onLayoutChange?.(layoutLabel);
  };

  const getSelectLabel = (props: { options?: DefaultOptionType[]; value?: string; }) => {
    const label = props.options?.find(o => o.value === props.value)?.label;
    return typeof label === "string" ? label : props.value;
  };
  const topologyLabel = getSelectLabel(topologiesSelectProps);
  const layoutLabel = getSelectLabel(layoutSelectProps);

  // const handleSelect2Custom = () => {
  //   let activeNodes: ReturnType<typeof findRelatedNodes> = [];
  //   const childSchemas = getLayout();
  //   const selectedRelations: Relation[][] = childSchemas.sectionOrigin.map(() => []);
  //   const fabricData = isFabric ? makeTreeDataProcess(childSchemas.nodes).data : undefined;
  //   const relations = getRelationsHelper(childSchemas, fabricData);

  //   if ('key' in lastSelectElement) {
  //     const { key, type } = lastSelectElement;
  //     let tmpType = type;
  //     if (isFabric) {
  //       [, tmpType] = getFabricTypeOfDevice(key, {
  //         ...childSchemas.nodes[0],
  //         type: undefined,
  //         children: childSchemas.nodes
  //       }, []);
  //     }

  //     activeNodes = findRelatedNodes(key, tmpType, childSchemas.nodes, childSchemas.sectionOrigin);
  //   } else {
  //     const leafsSource = getLeafNodes(childSchemas.nodes, lastSelectElement.source.id, [...lastSelectElement.source.type]);
  //     const targetSource = getLeafNodes(childSchemas.nodes, lastSelectElement.target.id, [...lastSelectElement.target.type]);
  //     const edges: [source: EdgeMap['source'], target: EdgeMap['target'], activeSectionIndex: number][] = [];
  //     for (let i = 0; i < childSchemas.sectionOrigin.length; i++) {
  //       const section = childSchemas.sectionOrigin[i];
  //       let fount = false;
  //       section.source.edges.filter(e => e).forEach(edge => {
  //         const {handle: _S, ...restSource} = edge.source;
  //         const {handle: _T, ...restTarget} = edge.target;
  //         if (leafsSource.some(l => isEqual(l, restSource)) &&targetSource.some(l => isEqual(l, restTarget)) ) {
  //           fount = true;
  //           edges.push([edge.source, edge.target,i]);
  //         }
  //       });

  //       if (fount)
  //         break;
  //     }

  //     edges.forEach(edge => {
  //       activeNodes.push(...getActiveNodesFormEdge(store.getState(),...edge));
  //     });
  //   }

  //   relations.itemsBySection.forEach((section, indx) => {
  //     const matchingRelations: Relation[] = [];
  //     section.forEach(relation => {
  //       const { source: { handle: h, ...source }, target: { handle: t, ...target } } = relation;
  //       if (activeNodes.some(node => isEqual(node, source)) && activeNodes.some(node => isEqual(node, target)))
  //         matchingRelations.push(relation);
  //     });

  //     selectedRelations[indx].push(...matchingRelations);
  //   });

  //   const countTmp: Relation[] = [];
  //   selectedRelations.forEach(section => { countTmp.push(...section) });
  //   const activeCount = relations.count.func(countRelations(countTmp));
  //   if (isFabric)
  //     setCheckedKeys(() => checkTreeRedirect(fabricData, relations, fabricData)(activeCount, isFabric))
  //   else
  //     setCheckedKeys(() => checkTreeRedirect(childSchemas.treeData.data, relations, undefined)(activeCount, isFabric))

  //   setSnapshot(makeSnapshotData(apiData, selectedRelations));
  // };

  return <ExpandAbleWrapper>
    <div className='setting-actions'>
      <XmSelect<string>
        {...topologiesSelectProps}
        className="xm-topologies-select"
        disabled={loading || topologiesSelectProps.options.length === 1}
        ignoreReadonly
      />
      <div className="xm-custom-actions">
        <XmSelect<string>
          className="xm-view-mode-select"
          onChange={handleLayoutChange}
          {...layoutSelectProps}
          disabled={disabled}
          loading={loading}
          ignoreReadonly
        />
        <Button onClick={onApply} disabled={disabled}>Apply</Button>
      </div>
    </div>
    <div className='xm-tree-container'>
      <Search key={layoutSelectProps.value} {...searchRest} allowClear onChangeDebounce={onSearch} loading={loading} disabled={disabledNoData} />
      <div className='xm-tree-wrapper'>
        {!disabledNoData ? treeData.length > 0 ?
          <Tree<TreeDataNode>
            selectable={true}
            {...treeProps}
            {...treePropsState}
            onExpand={handleExpand}
            treeData={treeDataModify?.(treePropsState.treeData) || treePropsState.treeData}
            checkStrictly
          /> :
          <span>No results found</span> : <></>
        }
      </div>
      {/* <Button className='xm-btn-select-to-custom' disabled={!isSomethingSelected} onClick={handleSelect2Custom}>Select to Custom</Button> */}
    </div>
    <Export size={size} disabled={disabledNoData || loading} reference={layoutSelectProps.value} fileName={`${topologyLabel}_${layoutLabel}`} />
  </ExpandAbleWrapper>;
};

const ExpandAbleWrapper = ({ children }: PropsWithChildren) => {
  const sideBar = useRef<HTMLDivElement>();
  const [sideBarWidth, setSideBarWidth] = useState<number>();

  const handleMouseDown = useCallback(({ clientX: initXPosition }: MouseEvent<HTMLDivElement>) => {
    const initSideBarWidth = parseInt(window.getComputedStyle(sideBar.current).width);

    function handleMouseMove({ clientX }: globalThis.MouseEvent) {
      const newXPosition = clientX - initXPosition;
      const newSideBarWidth = initSideBarWidth + newXPosition;
      setSideBarWidth(newSideBarWidth);
    }

    function handleMouseUp() {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    }

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  }, [sideBar]);

  return (
    <div className='xm-controls-sidebar-container' ref={sideBar}>
      <div className={ThemeUtil.isDarkMode() ? 'xm-controls-sidebar dark-mode' : 'xm-controls-sidebar'} style={{ width: sideBar ? `${sideBarWidth}px` : 'auto' }}>
        {children}
      </div>
      <div className='xm-resizer' onMouseDown={handleMouseDown} />
    </div>
  );
};

const options: (DefaultOptionType & { value: TMode; })[] = [
  { label: "All connections", value: Mode.CHILD, },
  { label: "Custom", value: Mode.CUSTOM },
  { label: "Overview", value: Mode.PARENT },
];

interface SearchPropsExtended extends SearchProps {
  onChangeDebounce: (value: string) => void;
}

const Search = ({ onChangeDebounce, ...rest }: SearchPropsExtended) => {
  const debounceSearch = useMemo(() => debounce((value: string) => {
    onChangeDebounce(value);
  }, 700), [onChangeDebounce]);

  useEffect(() => {
    return () => {
      debounceSearch.cancel();
    };
  }, [debounceSearch]);

  const handleSearch = () => debounceSearch.flush();
  const handleSearchChange: React.ChangeEventHandler<HTMLInputElement> = ({ target: { value } }) => {
    if (!value.length) { // reset btn
      onChangeDebounce('');
      return;
    }

    if (value.length > 2)
      debounceSearch(value);
  };

  return <Input.Search
    {...rest}
    className='xm-topology-search'
    placeholder='Search'
    onChange={handleSearchChange}
    onPressEnter={handleSearch}
    onSearch={handleSearch}
  />;
};

export default SideMenu;