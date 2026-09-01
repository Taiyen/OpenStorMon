import { FC } from 'react';

/** Last chars that stay visible when the name is cut. */
const TAIL_LENGTH = 10;

const MiddleEllipsisLabel: FC<{ label: string; title?: string; }> = ({ label, title }) => (
  <span title={title} style={{ display: 'flex', whiteSpace: 'nowrap', minWidth: 0, maxWidth: '100%' }}>
    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{label.slice(0, -TAIL_LENGTH)}</span>
    <span style={{ flex: '0 0 auto' }}>{label.slice(-TAIL_LENGTH)}</span>
  </span>
);

export default MiddleEllipsisLabel;
