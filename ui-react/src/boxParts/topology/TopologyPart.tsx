import { Help as HelpDto, TopologyRequestBox } from "@dto/pageResponse.dto";
import { Empty } from "antd";
import { createContext, PropsWithChildren, useContext, useRef, useState } from "react";
import { XmBreadcrumb } from "src/component/breadcrumb/XmBreadcrumb";
import { XmHelp } from "src/component/help/XmHelp";
import { XmSpinner } from "src/component/spinner/XmSpinner";
import { useStore } from "zustand";
import { useShallow } from "zustand/shallow";
import CustomMode, { getRelationsHelper, RelationHelper } from "./Custom";
import { createTopologyStore, TopologyStatePublic } from "./store/store";
import "./Topology.less";
import { makeTreeDataProcess } from "./store/slice/sideMenu";

export type TopologyStore = ReturnType<typeof createTopologyStore>;
export const TopologyContext = createContext<TopologyStore>(undefined);

interface Props {
  box: TopologyRequestBox;
  tabName: string;
}

const TopologyPart = ({ box: { help = { text: "SAN Topology", url: "https://xormon.com/SAN_Topology.php" }, topologies, } }: Props) => {
  const storeRef = useRef<TopologyStore>();
  if (!storeRef.current)
    storeRef.current = createTopologyStore(topologies);

  return <div className="xm-topology-container">
    <TopologyContext.Provider value={storeRef.current}>
      <TopologyRoot help={help} />
    </TopologyContext.Provider>
  </div>;
};

export const useTopologyStore = <T,>(selector: (state: TopologyStatePublic) => T): T => {
  const store = useContext(TopologyContext);

  if (!store)
    throw new Error('Missing TopologyStore.Provider in the tree');

  return useStore(store, selector);
};

const TopologyRoot = ({ help }: { help: HelpDto; }) => {
  const {
    isLoading,
    topologyType,
    getLayout,
    isFabric,
    isError
  } = useTopologyStore(useShallow(state => ({
    isLoading: state.isLoading,
    topologyType: state.topologiesSelectProps.value,
    getLayout: state.getLayout,
    isFabric: state.isFabric,
    isError: state.isError
  })));
  const [prevTopologyType, setPrevTopologyType] = useState<string>();
  const relations = useRef<RelationHelper>();

  if (!isLoading && topologyType !== prevTopologyType) {
    setPrevTopologyType(topologyType);
    if (!isError) {
      const baseLayout = getLayout('base');
      relations.current = getRelationsHelper(baseLayout, isFabric ? makeTreeDataProcess(baseLayout.nodes).data : undefined);
    }
  }

  const initDataLoad = useRef(false);
  if (!initDataLoad.current && isLoading) {
    initDataLoad.current = true;
    return <XmSpinner />;
  }

  return <CustomMode key={`${topologyType}-${isLoading}`} help={help} relations={relations.current} />;
};

interface MainWrapperProps {
  help: HelpDto;
}

export const MainWrapper = ({ children, help }: PropsWithChildren<MainWrapperProps>) => {
  const { isError, getLayout, nodesNumber, isLoading, apiData } = useTopologyStore(useShallow(state => ({
    apiData: state.apiData,
    getLayout: state.getLayout,
    isError: state.isError,
    nodesNumber: state.snapshot.layoutData.nodes.length,
    isLoading: state.isLoading
  })));

  let msg = undefined;
  if (isError) {
    if (!apiData.groups.length || !apiData.connections.length)
      msg = "No data";
    else
      msg = "Something went wrong!";
  }

  return <div className='xm-topology-main'>
    <Header help={help} />
    {isLoading ? <XmSpinner /> :
      getLayout() ?
        nodesNumber ? children :
          <></> : <Empty description={msg} image={Empty.PRESENTED_IMAGE_SIMPLE} />
    }
  </div>;
};

export const Header = ({ help }: { help: HelpDto; }) => <>
  <XmBreadcrumb key='xmBC' />
  <XmHelp href={help.url} title={help.text} className="xm-help" style={{ position: 'absolute', right: 0, top: 0 }} />
</>;

export default TopologyPart;