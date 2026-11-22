import {
  DeleteOutlined,
  EditOutlined,
  InfoCircleOutlined,
  QuestionCircleOutlined,
} from '@ant-design/icons';
import { Item } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Tag } from '@dto/tag.dto';
import { Button, Popconfirm } from 'antd';
import { AxiosError } from 'axios';
import { FC, useContext, useState } from 'react';
import { SCOPE_LOCK_TAG_TEXT, XmScopeLock } from 'src/component/scopeLock/XmScopeLock';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { useSearchStore } from 'src/content/search/store/useSearchStore';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { deleteTagApi, getDataItemsByIdTagsApi } from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import { truncateForConfirm } from '../helpers/functions';
import { TagRow } from '../interfaces/interface';
import TagDescription from './TagDescription';
import TagItemsTable from './TagItemsTable/TagItemsTable';
import './TagTable.less';

interface Props {
  dataTags: TagRow[];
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
    resetTagDetail,
    isUserAdminGroup,
  } = useContext(TagContext);

  const refreshTagsData = useSearchStore(s => s.refreshTagsData);

  const { includeSelf, name } = modalStatus;

  const restColumns: ColProps<TagRow & XmTableEntry>[] = [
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
          record.nodelete ? (
            <XmScopeLock tooltip={SCOPE_LOCK_TAG_TEXT} style={{ fontSize: '14px' }} />
          ) : isUserAdminGroup ? (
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

  const viewColumn: ColProps<TagRow & XmTableEntry> = {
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

  const columns = name === 'Tag' ? [...restColumns.slice(0, -1), viewColumn, ...restColumns.slice(-1)] : restColumns;

  const { setLabelTag, setIsModalOpen } = useContext(TagContext);

  const [tscope] = useState(() => new XmTableScope<TagRow>());

  const [isModalTable, setIsModalTable] = useState(false);
  const [dataItems, setDataItems] = useState<Item[]>([]);
  const [isLoadingItemsData, setIsLoadingItemsData] = useState(false);

  const handleEdit = (record: TagRow) => {
    const { label, has_values, tag_id, include_self } = record;
    resetTagDetail();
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

  const expandedRowRender = (record: TagRow, _: number, indent) => (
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
      <tscope.XmTable
        // className={name === 'Tag' ? 'hide-expand-icon-cell' : ''}
        renderProps={{ noClipboard: true }}
        dataSource={dataTags}
        columns={columns}
        rowKey={'tag_id'}
        rowClassName={(record: TagRow) => (record.nodelete ? 'xm-scope-locked-row' : '')}
        loading={isLoadingData}
        style={{ minWidth: 300 }}
        pagination={false}
        expandable={
          !includeSelf
            ? {
              expandedRowRender: expandedRowRender,
              expandedRowKeys: expandRowKeys,
              rowExpandable: ({ include_self }) => !include_self,
              onExpand,
            }
            : null
        }
        fillHeight
      />
    </div>
  );
};

export default TagTable;
