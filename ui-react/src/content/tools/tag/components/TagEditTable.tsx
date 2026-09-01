import { DeleteOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Item } from '@dto/architecture.dto';
import { Popconfirm } from 'antd';
import { FC, useContext, useMemo, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { GLOB } from 'src/util/Glob';
import { TagContext } from '../context/tagContext';
import { truncateForConfirm } from '../helpers/functions';
import { getTagItemColumns, NormalizedItem, normalizeItems } from '../helpers/tagItemColumns';

const TagEditTable: FC = () => {
  const {
    itemsData, setItemsData, setWasEditTag, subsystems,
    selectedItemKeys, setSelectedItemKeys, isUserAdminGroup,
  } = useContext(TagContext);
  const { hwTypes } = GLOB.menuService;

  const hasSelection = selectedItemKeys.length > 0;

  const normalizedData = useMemo(
    () => normalizeItems(itemsData, hwTypes, subsystems),
    [itemsData, hwTypes, subsystems],
  );

  const deleteItem = (record: Item) => {
    setWasEditTag(true);
    const newData = itemsData.filter((obj) => obj.item_id !== record.item_id);
    setItemsData(newData);
  };

  const columns: ColProps<IGridEntry & NormalizedItem>[] = [
    ...getTagItemColumns(),
    {
      title: 'Delete',
      dataIndex: 'delete',
      maxWidth: 50,
      align: 'center',
      render: (_, record) =>
        itemsData.length >= 1 ? (
          hasSelection ? (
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
    getCheckboxProps: () => ({
      disabled: !isUserAdminGroup,
    }),
  };

  const [gs] = useState(() => new GridScope<NormalizedItem>());

  return (
    <gs.Grid
      size='small'
      columns={columns}
      dataSource={normalizedData}
      rowKey='item_id'
      rowSelection={rowSelection}
      pagination={false}
    />
  );
};

export default TagEditTable;
