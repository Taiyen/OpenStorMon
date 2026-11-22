import { Item } from '@dto/architecture.dto';
import { Modal } from 'antd';
import { Dispatch, FC, SetStateAction, useContext, useMemo, useState } from 'react';
import { XmTableScope } from 'src/component/table/XmTable';
import { GLOB } from 'src/util/Glob';
import { TagContext } from '../../context/tagContext';
import { hideEmptyColumns } from '../../helpers/functions';
import { getTagItemColumns, NormalizedItem, normalizeItems } from '../../helpers/tagItemColumns';
import TitleCount from '../TitleCount';
import './TagItemsTable.less';

// `contain` keeps a long title from widening the max-content modal, so it ellipsizes
const TITLE_STYLE = { contain: 'inline-size', display: 'flex', whiteSpace: 'nowrap', paddingInlineEnd: 24 } as const;

const LABEL_STYLE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' } as const;

interface Props {
  dataItems: Item[];
  setDataItems: Dispatch<SetStateAction<Item[]>>;
  isLoadingItemsData: boolean;
  isModalTable: boolean;
  setIsModalTable: Dispatch<SetStateAction<boolean>>;
  labelTag: string;
  /** `rule`: items of one rule share its scope, so no Class/HW Type/Subsystem/Source columns */
  variant?: 'tag' | 'rule';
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
    variant = 'tag',
  } = props;
  const isTag = variant === 'tag';

  const normalizedData = useMemo(
    () => normalizeItems(dataItems, hwTypes, subsystems),
    [dataItems, hwTypes, subsystems],
  );

  const columns = hideEmptyColumns(getTagItemColumns({ withScope: isTag, withSource: isTag }), normalizedData);
  const ruleCount = normalizedData.filter((item) => item._sourceLabel === 'Rule').length;
  const countText = isTag ? `${normalizedData.length - ruleCount} static, ${ruleCount} by rules` : `${normalizedData.length} items`;

  const [tscope] = useState(() => new XmTableScope<NormalizedItem>());

  const handleCancel = () => {
    setIsModalTable(false);
    setDataItems([]);
  };

  return (
    <Modal
      open={isModalTable}
      title={
        <div style={TITLE_STYLE}>
          <span style={LABEL_STYLE} title={labelTag}>{labelTag}</span>
          {!isLoadingItemsData && normalizedData.length > 0 && (
            <TitleCount>{countText}</TitleCount>
          )}
        </div>
      }
      className='xm-tag-modal'
      onCancel={handleCancel}
      footer={null}
      centered
    >
      <tscope.XmTable
        dataSource={normalizedData}
        columns={columns}
        rowKey={'item_id'}
        loading={isLoadingItemsData}
        pagination={false}
        scroll={{ y: '70vh' }}
      />
    </Modal>
  );
};

export default TagItemsTable;
