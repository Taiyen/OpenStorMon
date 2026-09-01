import {
  DeleteOutlined,
  EditOutlined,
  InfoCircleOutlined,
  QuestionCircleOutlined,
} from '@ant-design/icons';
import { Item } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Tag, TagWithValueIndicator } from '@dto/tag.dto';
import { Button, Popconfirm } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { useSearchStore } from 'src/content/search/store/useSearchStore';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { deleteTagApi, getDataItemsByIdTagsApi } from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import { truncateForConfirm } from '../helpers/functions';
import TagDescription from './TagDescription';
import TagItemsTable from './TagItemsTable/TagItemsTable';
import './TagTable.less';

interface Props {
  dataTags: TagWithValueIndicator[];
  isLoadingData: boolean;
}

const TagTable: FC<Props> = ({ dataTags, isLoadingData }) => {
  const {
    getDataTags,
    labelTag,
    modalStatus,
    setModalStatus,
    expandRowKeys,
    setExpandRowKeys,
    setItemsData,
    isUserAdminGroup,
  } = useContext(TagContext);

  const refreshTagsData = useSearchStore(s => s.refreshTagsData);

  const { includeSelf, name } = modalStatus;

  const restColumns: ColProps<TagWithValueIndicator & IGridEntry>[] = [
    {
      title: name === 'Tag' ? 'Tag' : 'Category',
      dataIndex: 'label',
      className: 'xm-col',
      filter: { field: ['label'] },
      sorter: (a, b) => GLOB.naturalSort(a.label, b.label),
      defaultSortOrder: 'ascend',
    },
    {
      title: 'Edit',
      dataIndex: 'edit',
      align: 'center',
      className: 'xm-col',
      width: 50,
      render: (_, record) => (
        <Button
          icon={<EditOutlined style={{ fontSize: '15px' }} />}
          type='link'
          onClick={() => {
            handleEdit(record);
          }}
          disabled={!isUserAdminGroup}
        />
      ),
    },
    {
      title: 'Delete',
      className: 'xm-col',
      dataIndex: 'delete',
      width: 50,
      align: 'center',
      render: (_, record) =>
        dataTags.length >= 1 ? (
          isUserAdminGroup ? (
            <Popconfirm
              title={
                <>
                  Delete
                  <span style={{ fontWeight: 'bold' }}>
                    {truncateForConfirm(record.label)}{' '}
                  </span>
                  ?
                </>
              }
              icon={<QuestionCircleOutlined style={{ color: '#c00' }} />}
              onConfirm={() => handleDeleteTag(record)}
            >
              <a>
                <DeleteOutlined style={{ fontSize: '14px' }} className='hover-danger' />
              </a>
            </Popconfirm>
          ) : (
            <Button type='link' icon={<DeleteOutlined style={{ fontSize: '14px' }} />} disabled />
          )
        ) : null,
    },
  ];

  const viewColumn: ColProps<TagWithValueIndicator & IGridEntry> = {
    title: 'View',
    dataIndex: 'items',
    className: 'xm-col',
    width: 50,
    align: 'center',
    render: (_, record) => (
      <Button
        icon={<InfoCircleOutlined />}
        type='link'
        disabled={!record.include_self}
        onClick={() => handleInfo(record)}
      />
    ),
  };

  const columns = name === 'Tag' ? [...restColumns, viewColumn] : restColumns;

  const { setLabelTag, setIsModalOpen } = useContext(TagContext);

  const [gs] = useState(() => new GridScope<TagWithValueIndicator>());

  const [isModalTable, setIsModalTable] = useState(false);
  const [dataItems, setDataItems] = useState<Item[]>([]);
  const [isLoadingItemsData, setIsLoadingItemsData] = useState(false);

  const handleEdit = (record: TagWithValueIndicator) => {
    const { label, has_values, tag_id, include_self } = record;
    setItemsData([]);
    setLabelTag(label);
    setModalStatus({
      name: include_self ? 'Tag' : 'Category',
      isEdit: true,
      value: label,
      hasValues: has_values,
      includeSelf: include_self,
      tagId: tag_id,
    });
    if (name === 'Category') {
      setIsModalOpen(true);
    }
  };

  const handleDeleteTag = async (record: Tag) => {
    const { label, tag_id } = record;
    try {
      const response = await deleteTagApi(label);
      Log.success(response.data.message);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setExpandRowKeys((prevState) => prevState.filter((string) => string !== tag_id));
      await getDataTags();
      await refreshTagsData();
    }
  };

  const handleInfo = async (dataTag: Tag) => {
    const { tag_id, label } = dataTag;
    setLabelTag(label);
    setIsLoadingItemsData(true);
    setIsModalTable(true);
    try {
      const response = await getDataItemsByIdTagsApi(tag_id);
      const { data } = response.data;
      setDataItems(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingItemsData(false);
    }
  };

  const expandedRowRender = (record: TagWithValueIndicator, _: number, indent) => (
    <TagDescription dataTag={record} indent={indent} />
  );

  const onExpand = (expanded: boolean, record: Tag) => {
    const keys = expanded
      ? [...expandRowKeys, record.tag_id]
      : expandRowKeys.filter((key) => key !== record.tag_id);
    setExpandRowKeys(keys);
  };

  return (
    <div className="tag-table">
      <TagItemsTable
        dataItems={dataItems}
        setDataItems={setDataItems}
        isLoadingItemsData={isLoadingItemsData}
        isModalTable={isModalTable}
        setIsModalTable={setIsModalTable}
        labelTag={labelTag}
      />
      <gs.Grid
        // className={name === 'Tag' ? 'hide-expand-icon-cell' : ''}
        renderProps={{ noClipboard: true }}
        size='small'
        dataSource={dataTags}
        columns={columns}
        rowKey={'tag_id'}
        loading={isLoadingData}
        style={{ minWidth: 300 }}
        pagination={false}
        expandable={
          !includeSelf
            ? {
              expandedRowRender: expandedRowRender,
              expandedRowKeys: expandRowKeys,
              rowExpandable: ({ include_self }) => !include_self,
            }
            : null
        }
        onExpand={onExpand}
        topOffset={140}
      />
    </div>
  );
};

export default TagTable;
