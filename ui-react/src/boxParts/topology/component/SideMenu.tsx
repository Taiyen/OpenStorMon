import { Button, Input, Tree } from "antd";
import { SearchProps } from 'antd/es/input/Search';
import { DefaultOptionType } from "antd/es/select";
import { TreeProps } from "antd/es/tree";
import { debounce } from "lodash-es";
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { XmSelect } from "src/component/select/XmSelect";
import { useShallow } from 'zustand/react/shallow';
import Export, { getTopologyHtmlId } from "./Export";
import { TreeDataNode, TreePropsState } from "../store/slice/sideMenu";
import { TopologyContext, useTopologyStore } from "../store/context";

export interface SideMenuProps {
  searchProps?: Partial<Omit<SearchProps, 'onChange'>>;
  treeProps?: Omit<TreeProps<TreeDataNode>, keyof TreePropsState | 'treeData'>;
  treeDataModify?: (treeData: TreeDataNode[]) => TreeDataNode[];
  onApply?: React.MouseEventHandler<HTMLElement>;
  onFilterBySelection?: React.MouseEventHandler<HTMLElement>;
  onLayoutChange?: (layoutLabel: string) => void;
  /** Lets the export dialog be opened from outside the sidebar (topology context menu). */
  exportOpen: boolean;
  onExportOpenChange: (open: boolean) => void;
  inert?: boolean;
  style?: React.CSSProperties;
}

const SideMenu = ({ treeProps, searchProps, onApply, onFilterBySelection, treeDataModify, onLayoutChange, exportOpen, onExportOpenChange, inert, style }: SideMenuProps) => {
  const store = useContext(TopologyContext);
  const treeWrapper = useRef<HTMLDivElement>(null);
  const treePropsState = useTopologyStore(state => state.treeProps);
  const {
    loading,
    topologiesSelectProps,
    layoutSelectProps,
    onSearch,
    isSomethingSelected,
    setLayout,
    isError,
    showLargeTopologyConfirmed,
  } = useTopologyStore(useShallow(state => ({
    loading: state.isLoading,
    topologiesSelectProps: state.topologiesSelectProps,
    layoutSelectProps: state.layoutSelectProps,
    onSearch: state.onSearch,
    isSomethingSelected: state.isSomethingSelected,
    setLayout: state.setLayout,
    isError: state.isError,
    showLargeTopologyConfirmed: state.getLayout()?.showLargeTopologyConfirmed
  })));
  const layout = store.getState().getLayout();
  const size = layout?.size;
  const searchRest = searchProps || {};
  const disabled = loading || isError || !layout?.baseConfiguration;
  const disabledUnconfirmed = disabled || !showLargeTopologyConfirmed;
  const disabledNoData = disabledUnconfirmed || !layout;
  const handleExpand = (expandedKeys: string[]) => store.setState(state => ({ treeProps: { ...state.treeProps, expandedKeys } }));

  const treeData = useMemo(
    () => treeDataModify?.(treePropsState.treeData) || treePropsState.treeData,
    [treeDataModify, treePropsState.treeData]
  );
  const treeHeight = useWrapperHeight(treeWrapper);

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

  return <div inert={inert} style={style} className='xm-controls-sidebar'>
    <div className='setting-actions'>
      <XmSelect<string>
        {...topologiesSelectProps}
        showSearch={false}
        className="xm-topologies-select"
        disabled={topologiesSelectProps.options.length === 1}
        ignoreReadonly
      />
      <div className="xm-custom-actions">
        <XmSelect<string>
          className="xm-view-mode-select"
          onChange={handleLayoutChange}
          {...layoutSelectProps}
          showSearch={false}
          disabled={disabled}
          loading={loading}
          ignoreReadonly
        />
        <Button onClick={onApply} disabled={disabledUnconfirmed}>Apply</Button>
      </div>
    </div>
    <div className='xm-tree-container'>
      <Search key={layoutSelectProps.value} {...searchRest} allowClear onChangeDebounce={onSearch} loading={loading} disabled={disabledNoData} />
      <div className='xm-tree-wrapper' ref={treeWrapper}>
        {!disabledNoData ? treeData.length > 0 ?
          <Tree<TreeDataNode>
            selectable={true}
            {...treeProps}
            {...treePropsState}
            onExpand={handleExpand}
            treeData={treeData}
            checkStrictly
            height={treeHeight}
          /> :
          <span>No results found</span> : <></>
        }
      </div>
      <Button className='xm-btn-filter-by-selection' disabled={disabledUnconfirmed || !isSomethingSelected} onClick={onFilterBySelection}>Filter by selection</Button>
    </div>
    <Export size={size} disabled={disabledNoData || loading} svgId={getTopologyHtmlId(layoutSelectProps.value)} fileName={`${topologyLabel}_${layoutLabel}`}
      open={exportOpen} onOpenChange={onExportOpenChange} />
  </div>;
};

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

const useWrapperHeight = (wrapper: React.RefObject<HTMLElement | null>): number | undefined => {
  const [height, setHeight] = useState<number>();

  useLayoutEffect(() => {
    const element = wrapper.current;
    if (!element)
      return;

    const measure = () => {
      const { paddingTop, paddingBottom } = getComputedStyle(element);
      const next = Math.floor(element.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom));
      setHeight(prev => prev === next ? prev : next);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);

    return () => observer.disconnect();
  }, [wrapper]);

  return height;
};

export default SideMenu;