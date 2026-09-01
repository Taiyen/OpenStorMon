import { Link } from "react-router-dom";
import { GLOB } from "src/util/Glob";
import { Position } from "./Edge";

interface Props {
  position: Position;
  label: string;
  baseHeight: number;
  baseWidth: number;
  url?: string;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
}

const NodeLabel = ({
  position: { x, y },
  label,
  url,
  baseHeight,
  baseWidth,
  ...rest
}: Props) => {
  const axiosX = x;
  const axiosY = y - 20 - baseHeight / 2 - 8;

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