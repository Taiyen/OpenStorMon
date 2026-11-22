import { Button } from "antd";
import { PropsWithChildren, useEffect, useRef } from "react";
import { useShallow } from "zustand/shallow";
import { useTopologyStore } from "../store/context";

interface Props extends PropsWithChildren {
  onCustom: () => void;
}

const AllowChildModeModal = ({ children, onCustom }: Props) => {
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

  const handleCustomClick = () => {
    onCustom();
    allow();
  };

  return (
    <div className="xm-allow-child-mode-container">
      <div className="xm-warning-container">
        <div className="xm-warning-header">Large topology</div>
        <div>There are too many items in the topology. <br />It can slow down or freeze your browser.</div>
        <div className="xm-warning-actions">
          <Button onClick={handleClick}>Show Full Topology</Button>
          <Button type="primary" onClick={handleCustomClick}>Custom</Button>
        </div>
        <div className="xm-warning-hint"><strong>Custom</strong> is the safer option – pick what to show first.</div>
      </div>
    </div>
  );
};

export default AllowChildModeModal;