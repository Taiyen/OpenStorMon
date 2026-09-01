import { Mode } from "@const/topology.constants";
import { Button } from "antd";
import { PropsWithChildren, useEffect, useRef } from "react";
import { useShallow } from "zustand/shallow";
import { useTopologyStore } from "./TopologyPart";

const AllowChildModeModal = ({ children }: PropsWithChildren) => {
  const { allowRender, allow } = useTopologyStore(useShallow(state => ({
    allowRender: state.getLayout().showLargeTopologyConfirmed,
    allow: state.getLayout().showLargeTopology
  })));

  const timer = useRef(0);

  useEffect(() => {
    return () => {
      if (timer.current)
        clearTimeout(timer.current);
    }
  }, []);

  if (allowRender)
    return children;

  const handleClick = () => {
    timer.current = window.setTimeout(() => allow(), 200);
  };

  return (
    <div className="xm-allow-child-mode-container">
      <div className="xm-warning-container">
        <div>There are too many items in the topology. <br />It can slow down or freeze your browser. Consider using Custom view instead.</div>
        <Button style={{ width: '12em' }} onClick={handleClick}>Show Topology</Button>
      </div>
    </div>
  );
};

export default AllowChildModeModal;