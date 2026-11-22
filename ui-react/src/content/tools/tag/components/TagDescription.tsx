import { DeleteOutlined, EditOutlined, InfoCircleOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Item, ItemsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Tag } from '@dto/tag.dto';
import { Button, Popconfirm, Tooltip } from 'antd';
import { AxiosError, AxiosResponse } from 'axios';
import { FC, useContext, useEffect, useState } from 'react';
import { SCOPE_LOCK_TAG_TEXT, XmScopeLock } from 'src/component/scopeLock/XmScopeLock';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from "src/component/table/tableTypes";
import { useLatestGet, useLatestRequest } from 'src/hook/useLatestRequest';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { deleteValueTagApi, getDataValuesTagsApi } from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import { truncateForConfirm } from '../helpers/functions';
import { TagValues, TagValuesDTO } from '../interfaces/interface';
import TagItemsTable from './TagItemsTable/TagItemsTable';
import TagValueModalForm from './TagValueModalForm';

interface ITagDescription {
  dataTag: Tag;
  indent: boolean;
}

const croppingString = (str: string) =>
  str?.length > 55 ? str.substring(0, 25) + ' ... ' + str.substring(str.length - 25) : str;

const TagDescription: FC<ITagDescription> = ({ dataTag, indent }) => {
  const { setIsModalValueOpen, setModalStatus, setLabelTag, setTmpTableDscrpValuesForValidation, resetTagDetail, isUserAdminGroup } =
    useContext(TagContext);
  const columns: ColProps<TagValues & XmTableEntry>[] = [
    {
      title: 'Tag',
      dataIndex: 'value',
      sorter: (a, b) => GLOB.naturalSort(a.value, b.value),
      defaultSortOrder: 'ascend',
      render: (text: string) => <Tooltip title={text}>{croppingString(text)}</Tooltip>,
    },
    {
      title: 'Edit',
      align: 'center',
      width: 50,
      render: (_, record) => (
        <Button
          type='link'
          icon={<EditOutlined style={{ fontSize: '15px' }} />}
          onClick={() => {
            handleEdit(record, dataTag);
          }}
          disabled={!isUserAdminGroup}
        />
      ),
    },
    {
      title: 'View',
      align: 'center',
      width: 50,
      render: (_, record) => {
        return <Button
          icon={<InfoCircleOutlined />}
          type='link'
          onClick={() => handleInfo(record)}
        />;
      },
    },
    {
      title: 'Delete',
      width: 50,
      align: 'center',
      render: (_, record) =>
        tableDscrpValues?.length >= 1 ? (
          record.nodelete ? (
            <XmScopeLock tooltip={SCOPE_LOCK_TAG_TEXT} style={{ fontSize: '14px' }} />
          ) : isUserAdminGroup ? (
            <Popconfirm
              title={
                <>
                  Delete
                  <span style={{ fontWeight: 'bold' }}>
                    {truncateForConfirm(record?.value)}
                  </span>
                  ?
                </>
              }
              icon={<QuestionCircleOutlined style={{ color: '#c00' }} />}
              onConfirm={() => handleDeleteValue(record)}
            >
              <Button type="link" icon={<DeleteOutlined style={{ fontSize: '14px' }} />} />
            </Popconfirm>
          ) : (
            <Button type="link" icon={<DeleteOutlined style={{ fontSize: '14px' }} />} disabled />
          )
        ) : null,
    },
  ];

  const [tableDscrpValues, setTableDscrpValues] = useState<TagValues[]>([]);
  const [dataItemProperties, setDataItemProperties] = useState<Item[]>([]);
  const [isModalTable, setIsModalTable] = useState(false);
  const [valuePropTag, setValuePropTag] = useState('');
  const [requestTagValues, isLoadingDescriptionData] = useLatestRequest<AxiosResponse<TagValuesDTO>>();
  const [requestItems, isLoadingItemsData] = useLatestGet<ItemsResponseDTO>();

  const updateTableDscrpValues = (tags: TagValues[]) => {
    setTableDscrpValues(tags.map(({ tag_id, tag_value_id, value, nodelete }) => ({ value, tag_value_id, tag_id, nodelete })));
  };

  const getTagValues = async () => {
    const response = await requestTagValues(signal => getDataValuesTagsApi(dataTag.label, { signal }));
    if (response) updateTableDscrpValues(response.data.data);
  };

  useEffect(() => {
    if (indent && dataTag?.label) {
      void getTagValues();
    }
  }, [dataTag, indent]);

  const handleEdit = (record: TagValues, dataTag: Tag) => {
    resetTagDetail();
    setLabelTag(dataTag.label);
    setModalStatus(state => ({
      ...state,
      name: 'Property',
      isEdit: true,
      value: record.value,
      tagId: record.tag_id,
      tagValId: record.tag_value_id,
      includeSelf: true
    }));
    setTmpTableDscrpValuesForValidation(tableDscrpValues);
  };

  const handleDeleteValue = async (values: TagValues) => {
    const { value, tag_id } = values;
    try {
      await deleteValueTagApi(value, tag_id);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      await getTagValues();
    }
  };

  const handleNewValue = () => {
    setIsModalValueOpen(true);
    setModalStatus(state => ({
      ...state,
      name: 'Property',
      isEdit: false,
      value: null,
    }));
    setLabelTag(dataTag.label);
    setTmpTableDscrpValuesForValidation(tableDscrpValues);
  };

  const handleInfo = async (record: TagValues) => {
    const { value, tag_value_id } = record;
    setValuePropTag(value);
    setIsModalTable(true);

    const items = await requestItems(`/api/tag/v1/items/tag_value_id?tag_value_id=${tag_value_id}`);
    if (items) setDataItemProperties(items);
  };

  const [tscope] = useState(() => new XmTableScope<TagValues>());

  return (
    <div style={{ margin: '4px 0 4px 0' }}>
      <Button
        disabled={!isUserAdminGroup}
        style={{ marginBottom: '0.5em', marginLeft: '2.25em' }}
        onClick={handleNewValue}
      >
        New Tag
      </Button>
      <TagItemsTable
        dataItems={dataItemProperties}
        setDataItems={setDataItemProperties}
        isLoadingItemsData={isLoadingItemsData}
        isModalTable={isModalTable}
        setIsModalTable={setIsModalTable}
        labelTag={valuePropTag}
      />
      <tscope.XmTable
        renderProps={{ noClipboard: true }}
        style={{ margin: 0 }}
        columns={columns}
        dataSource={tableDscrpValues}
        loading={isLoadingDescriptionData}
        rowKey={'id'}
        rowClassName={(record: TagValues) => (record.nodelete ? 'xm-scope-locked-row' : '')}
        // scroll={{ y: 150 }}
        pagination={false}
      // showHeader={false}
      />
      <TagValueModalForm />
    </div>
  );
};

export default TagDescription;
