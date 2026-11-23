import { SIDEBAR_BORDER_RIGHT_WIDTH, SIDEBAR_PADDING } from "@parts/stateTimeline/components/utils";
import { Tooltip } from "antd";
import { memo, useMemo } from "react";
import { FaChartLine } from "react-icons/fa6";
import { Link } from "react-router";
import { XmButton } from "src/component/button/XmButton";
import { TextUtil } from "src/util/TextUtil";

interface SidebarProps {
  label: string;
  width: number;
  url?: string; // Optional URL for clickable row labels
  onAction?: () => void; // Optional row action (e.g. open a graph modal), shown as an icon
  actionTitle?: string;
  primary?: boolean; // Visually emphasize this row (bold label + divider), e.g. a group row above per-metric rows
}

function parseLabel(str: string) {
  const [name, rest] = str.split(" (");
  const unit = rest?.slice(0, -1);

  return [name, unit];
}

const Sidebar = memo(function Sidebar({ label, width, url, onAction, actionTitle, primary }: SidebarProps) {
  const showTooltip = useMemo(() => {
    const antApp = document.querySelector<HTMLElement>(".ant-app") ?? undefined;
    const textWidth = TextUtil.measureText(label, undefined, antApp) ?? 0;
    return (width - SIDEBAR_PADDING - SIDEBAR_BORDER_RIGHT_WIDTH) < textWidth;
  }, [label, width]);

  const [parsedLabel, parsedUnit] = parseLabel(label);

  const labelForRender = (
    <>
      <span className="label">{parsedLabel}</span>
      {parsedUnit ? <span className="unit">{parsedUnit}</span> : <></>}
    </>
  );

  const actionButton = onAction && (
    <XmButton
      type="text"
      size="small"
      style={{ marginLeft: 'auto', flexShrink: 0 }}
      icon={<FaChartLine />}
      title={actionTitle ?? 'View graph'}
      onClick={e => {
        e.preventDefault();
        e.stopPropagation();
        onAction();
      }}
    />
  );

  const content = (
    <div
      className={`state-timeline-sidebar${primary ? ' primary' : ''}`}
      style={{
        width: `${width}px`
      }}
    >{labelForRender}{actionButton}</div>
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