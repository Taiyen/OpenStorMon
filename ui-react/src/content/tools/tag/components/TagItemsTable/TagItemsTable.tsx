import { Item } from '@dto/architecture.dto';
import { Modal } from 'antd';
import { Dispatch, FC, SetStateAction, useContext, useMemo, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { GLOB } from 'src/util/Glob';
import { TagContext } from '../../context/tagContext';
import { NormalizedItem, normalizeItems, getTagItemColumns } from '../../helpers/tagItemColumns';
import './TagItemsTable.less';

interface Props {
  dataItems: Item[];
  setDataItems: Dispatch<SetStateAction<Item[]>>;
  isLoadingItemsData: boolean;
  isModalTable: boolean;
  setIsModalTable: Dispatch<SetStateAction<boolean>>;
  labelTag: string;
}

const TagItemsTable: FC<Props> = (props) => {
  const { hwTypes } = GLOB.menuService;
  const { subsystems } = useContext(TagContext);
  const {
    dataItems,
    setDataItems,
    isLoadingItemsData,
    isModalTable,
    setIsModalTable,
    labelTag,
  } = props;

  const normalizedData = useMemo(
    () => normalizeItems(dataItems, hwTypes, subsystems),
    [dataItems, hwTypes, subsystems],
  );

  const columns = getTagItemColumns();

  const [gs] = useState(() => new GridScope<NormalizedItem>());

  const handleCancel = () => {
    setIsModalTable(false);
    setDataItems([]);
  };

  return (
    <Modal
      open={isModalTable}
      title={labelTag}
      className='xm-tag-modal'
      onCancel={handleCancel}
      footer={null}
    >
      <gs.Grid
        dataSource={normalizedData}
        columns={columns}
        rowKey={'item_id'}
        loading={isLoadingItemsData}
        pagination={false}
      />
    </Modal>
  );
};

export default TagItemsTable;
