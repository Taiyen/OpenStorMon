import { Link } from "react-router";
import { GLOB } from "src/util/Glob";
import { Position } from "../store/types";

interface Props {
  position: Position;
  label: string;
  url?: string;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

const NodeLabel = ({
  position: { x, y },
  label,
  url,
  ...rest
}: Props) => {
  const axiosX = x;
  const axiosY = y - 8;
  return <div className="xm-node-label-container"
    style={{
      left: `${axiosX}px`,
      top: `${axiosY}px`,
    }}
  >
    <div className="xm-background" {...rest}>
      {url ? <Link to={GLOB.menuService.getRouteLink(url)}>{label}</Link> : <div>{label}</div>}
      <div className="xm-arrow"></div>
    </div>
  </div>;
};

export default NodeLabel;