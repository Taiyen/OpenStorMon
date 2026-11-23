import { Collapse, Tag, Tooltip, Typography } from 'antd';
import { CSSProperties, FC, Fragment, useMemo } from 'react';
import { groupedByArea, McpToolLine, toolsCountText } from './aiSettings';

// One grid for all areas, so names and sentences line up across them.
const LINES_STYLE: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'max-content minmax(0, 1fr)',
  alignItems: 'baseline',
  gap: '4px 12px',
};
const NAME_STYLE: CSSProperties = { marginInlineEnd: 0, fontFamily: 'monospace' };
// As tall as a form control, so the header sits on the label's line.
const HEADER_STYLE: CSSProperties = { padding: '4px 12px' };

export const McpToolList: FC<{ tools: McpToolLine[]; open?: boolean }> = ({ tools, open = false }) => {
  const groups = useMemo(() => groupedByArea(tools), [tools]);
  const lines = <div style={LINES_STYLE}>
    {groups.map((group, at) => <Fragment key={group.area || '-'}>
      <Typography.Text strong style={{ gridColumn: '1 / -1', marginTop: at === 0 ? 0 : 8 }}>{group.title}</Typography.Text>
      {group.tools.map((tool) => <Fragment key={tool.name}>
        <Tooltip title={tool.description || undefined}>
          <Tag style={NAME_STYLE}>{tool.name}</Tag>
        </Tooltip>
        <Typography.Text type="secondary">{tool.summary}</Typography.Text>
      </Fragment>)}
    </Fragment>)}
  </div>;
  return <Collapse
    size="small"
    defaultActiveKey={open ? ['tools'] : []}
    styles={{ header: HEADER_STYLE }}
    items={[{ key: 'tools', label: toolsCountText(tools.length), children: lines }]}
  />;
};
