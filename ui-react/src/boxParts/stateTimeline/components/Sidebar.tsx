import { Tooltip } from "antd";
import { memo, useMemo } from "react";
import { Link } from "react-router-dom";
import { TextUtil } from "src/util/TextUtil";

interface SidebarProps {
  label: string;
  width: number;
  url?: string; // Optional URL for clickable row labels
}

function parseLabel(str: string) {
  const [name, rest] = str.split(" (");
  const unit = rest?.slice(0, -1);

  return [name, unit];
}

const Sidebar = memo(function Sidebar({ label, width, url }: SidebarProps) {
  const showTooltip = useMemo(
    () => width < TextUtil.measureText(label),
    [label, width]
  );

  const [parsedLabel, parsedUnit] = parseLabel(label);

  const labelForRender = (
    <>
      <span className="label">{parsedLabel}</span>
      {parsedUnit ? <span className="unit">{parsedUnit}</span> : <></>}
    </>
  );

  const content = (
    <div
      className="state-timeline-sidebar"
      style={{
        width: `${width}px`
      }}
    >{labelForRender}</div>
  );

  if (url) {
    return (
      <Tooltip title={showTooltip ? label : null}>
        <Link to={url} style={{ textDecoration: 'none', color: 'inherit' }}>
          {content}
        </Link>
      </Tooltip>
    );
  }

  return (
    <Tooltip title={label}>
      {content}
    </Tooltip>
  );
});

export default Sidebar;