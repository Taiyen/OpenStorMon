import { Help as HelpDto, TopologyRequestBox } from "@dto/pageResponse.dto";
import { useEffect, useRef, useState } from "react";
import { RoutePath } from "src/data/Routes";
import { GLOB } from "src/util/Glob";
import { useShallow } from "zustand/shallow";
import { getRelationsHelper, RelationHelper } from "./relations";
import { makeTreeDataProcess } from "./store/slice/sideMenu";
import { createTopologyStore, loadTopologyData } from "./store/store";
import { TopologyContext, TopologyStore, useTopologyStore } from "./store/context";
import "./Topology.less";
import TopologyScreen from "./TopologyScreen";
import { rememberTopologyNode } from "./topologyPrefs";
import { useExitFullScreenOnLeave } from "src/hook/useFullScreen";

interface Props {
  box: TopologyRequestBox;
  tabName: string;
}

const TopologyPart = ({ box: { help = { text: "SAN Topology", url: "https://xormon.com/SAN_Topology.php" }, topologies, } }: Props) => {
  const storeRef = useRef<TopologyStore>(undefined);
  if (!storeRef.current)
    storeRef.current = createTopologyStore(topologies);

  useExitFullScreenOnLeave();

  useEffect(() => loadTopologyData(storeRef.current), []);

  useEffect(() => {
    if (GLOB.selectedClass === RoutePath.SETTINGS)
      rememberTopologyNode(GLOB.selectedItem);
  }, []);

  return <div className="xm-topology-container">
    <TopologyContext.Provider value={storeRef.current}>
      <TopologyRoot help={help} />
    </TopologyContext.Provider>
  </div>;
};

/**
 * When topology data set changes: Topology reset runs through the screen's `key` — a full remount — rather than
 * clearing every ref and state by hand, where one forgotten field leaks into the new topology.
 */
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
  const relations = useRef<RelationHelper>(undefined);

  if (!isLoading && topologyType !== prevTopologyType) {
    setPrevTopologyType(topologyType);
    if (!isError) {
      const baseLayout = getLayout('base');
      relations.current = getRelationsHelper(baseLayout, isFabric ? makeTreeDataProcess(baseLayout.nodes).data : undefined);
    }
  }

  return <TopologyScreen key={`${topologyType}-${isLoading}`} help={help} relations={relations.current} />;
};

export default TopologyPart;