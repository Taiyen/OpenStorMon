import { DeleteOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Item } from '@dto/architecture.dto';
import { Popconfirm } from 'antd';
import { FC, ReactNode, useContext, useMemo, useState } from 'react';
import { XmScopeLock, XmScopeLockTooltip } from 'src/component/scopeLock/XmScopeLock';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { GLOB } from 'src/util/Glob';
import { TagContext } from '../context/tagContext';
import { hideEmptyColumns, isStaticItem, newItemStyle, truncateForConfirm } from '../helpers/functions';
import { getTagItemColumns, NormalizedItem, normalizeItems } from '../helpers/tagItemColumns';

interface Props {
  savedItemIds: ReadonlySet<string>;
  loading: boolean;
}

const TagEditTable: FC<Props> = ({ savedItemIds, loading }) => {
  const {
    itemsData, setItemsData, setWasEditTag, subsystems,
    selectedItemKeys, setSelectedItemKeys, isUserAdminGroup,
  } = useContext(TagContext);
  const { hwTypes } = GLOB.menuService;

  const hasSelection = selectedItemKeys.length > 0;

  const normalizedData = useMemo(
    () => normalizeItems(itemsData.filter(isStaticItem), hwTypes, subsystems),
    [itemsData, hwTypes, subsystems],
  );

  const deleteItem = (record: Item) => {
    setWasEditTag(true);
    const newData = itemsData.filter((obj) => obj.item_id !== record.item_id);
    setItemsData(newData);
  };

  const columns: ColProps<XmTableEntry & NormalizedItem>[] = [
    ...hideEmptyColumns(getTagItemColumns({ fillWidth: true }), normalizedData),
    {
      title: 'Delete',
      dataIndex: 'delete',
      maxWidth: 50,
      align: 'center',
      render: (_, record) =>
        itemsData.length >= 1 ? (
          record.readonly ? (
            <XmScopeLock className='xm-exporter-table-icon' />
          ) : hasSelection ? (
            <DeleteOutlined className='xm-exporter-table-icon' style={{ color: '#d9d9d9', cursor: 'not-allowed' }} />
          ) : (
            <Popconfirm
              title={
                <>
                  Delete
                  <span style={{ fontWeight: 'bold' }}>
                    {truncateForConfirm(record.label)}
                  </span>
                  ?
                </>
              }
              icon={<QuestionCircleOutlined style={{ color: '#c00' }} />}
              onConfirm={() => deleteItem(record)}
            >
              <a>
                <DeleteOutlined className='hover-danger xm-exporter-table-icon' />
              </a>
            </Popconfirm>
          )
        ) : null,
    },
  ];

  const rowSelection = {
    selectedRowKeys: selectedItemKeys,
    onChange: (newSelectedRowKeys: React.Key[]) => {
      setSelectedItemKeys(newSelectedRowKeys as string[]);
    },
    getCheckboxProps: (record: NormalizedItem) => ({
      disabled: !isUserAdminGroup || record.readonly === true,
    }),
    renderCell: (_value: boolean, record: NormalizedItem, _index: number, originNode: ReactNode) =>
      record.readonly ? <XmScopeLockTooltip>{originNode}</XmScopeLockTooltip> : originNode,
  };

  const [tscope] = useState(() => new XmTableScope<NormalizedItem>());

  return (
    <tscope.XmTable
      columns={columns}
      dataSource={normalizedData}
      rowKey='item_id'
      rowClassName={(record: NormalizedItem) => (record.readonly ? 'xm-scope-locked-row' : '')}
      rowSelection={rowSelection}
      pagination={false}
      style={{ minWidth: '100%' }}
      onRow={(row) => ({ style: savedItemIds.has(row.item_id) ? undefined : newItemStyle() })}
      loading={loading}
      fillHeight
    />
  );
};

export default TagEditTable;
