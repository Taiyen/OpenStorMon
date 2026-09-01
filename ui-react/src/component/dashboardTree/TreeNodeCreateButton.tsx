import { Dropdown, MenuProps } from 'antd';
import { ReactNode } from 'react';
import { AiOutlinePlusCircle } from 'react-icons/ai';
import { buildCreateItems, createDialogFor, TreeMenuConfig } from './TreeContextMenu';
import { CreatableType } from './hierarchyTypes';

// Hover `+` button to create folder/dashboard/group for a node (Management UX).
export function TreeNodeCreateButton<T extends object>(props: { node: T; cfg: TreeMenuConfig<T>; }): ReactNode {
  const { node, cfg } = props;
  const menu: MenuProps = {
    items: buildCreateItems(node, cfg),
    onClick: info => {
      info.domEvent.preventDefault();
      info.domEvent.stopPropagation();
      createDialogFor(node, info.key as CreatableType, cfg);
    },
  };

  return (
    <Dropdown menu={menu} trigger={['click']}>
      <span className="xm-tree-create-btn" data-testid="dashboard-tree-create-btn" onClick={e => e.stopPropagation()}><AiOutlinePlusCircle /></span>
    </Dropdown>
  );
}
