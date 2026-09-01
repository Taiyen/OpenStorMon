import { DeleteOutlined, EditOutlined, InfoCircleOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { Item, ItemsResponseDTO } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Tag } from '@dto/tag.dto';
import { Button, Popconfirm, Tooltip } from 'antd';
import axios, { AxiosError } from 'axios';
import { FC, useContext, useEffect, useState } from 'react';
import { GridScope } from 'src/component/grid/Grid';
import { ColProps, IGridEntry } from "src/component/grid/gridTypes";
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { deleteValueTagApi, getDataValuesTagsApi } from '../api/TagsApi';
import { TagContext } from '../context/tagContext';
import { truncateForConfirm } from '../helpers/functions';
import { TagValues } from '../interfaces/interface';
import TagItemsTable from './TagItemsTable/TagItemsTable';
import TagValueModalForm from './TagValueModalForm';

interface ITagDescription {
  dataTag: Tag;
  indent: boolean;
}

const croppingString = (str: string) =>
  str?.length > 55 ? str.substring(0, 25) + ' ... ' + str.substring(str.length - 25) : str;

const TagDescription: FC<ITagDescription> = ({ dataTag, indent }) => {
  const { setIsModalValueOpen, setModalStatus, setLabelTag, setTmpTableDscrpValuesForValidation, setItemsData, isUserAdminGroup } =
    useContext(TagContext);
  const columns: ColProps<TagValues & IGridEntry>[] = [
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
      title: 'Delete',
      width: 50,
      align: 'center',
      render: (_, record) =>
        tableDscrpValues?.length >= 1 ? (
          isUserAdminGroup ? (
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
    }
  ];

  const [tableDscrpValues, setTableDscrpValues] = useState<TagValues[]>([]);
  const [dataItemProperties, setDataItemProperties] = useState<Item[]>([]);
  const [isModalTable, setIsModalTable] = useState(false);
  const [isLoadingItemsData, setIsLoadingItemsData] = useState(true);
  const [isLoadingDescriptionData, setIsLoadingDescriptionData] = useState(false);
  const [valuePropTag, setValuePropTag] = useState('');

  const updateTableDscrpValues = (tags: TagValues[]) => {
    setTableDscrpValues(tags.map(({ tag_id, tag_value_id, value }) => ({ value, tag_value_id, tag_id })));
  };

  const getTagValues = async () => {
    setIsLoadingDescriptionData(true);
    try {
      const response = await getDataValuesTagsApi(dataTag.label);
      const { data } = response.data;
      updateTableDscrpValues(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingDescriptionData(false);
    }
  };

  useEffect(() => {
    if (indent && dataTag?.label) {
      void getTagValues();
    }
  }, [dataTag, indent]);

  const handleEdit = (record: TagValues, dataTag: Tag) => {
    setItemsData([]);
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
    setIsLoadingItemsData(true);
    setValuePropTag(value);
    setIsModalTable(true);

    try {
      const response = await axios.get<ItemsResponseDTO>(`/api/tag/v1/items/tag_value_id?tag_value_id=${tag_value_id}`);
      const { data } = response.data;
      setDataItemProperties(data);
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response.data.message, axiosError);
    } finally {
      setIsLoadingItemsData(false);
    }
  };

  const [gs] = useState(() => new GridScope<TagValues>());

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
      <gs.Grid
        renderProps={{ noClipboard: true }}
        style={{ margin: 0 }}
        columns={columns}
        dataSource={tableDscrpValues}
        loading={isLoadingDescriptionData}
        rowKey={'id'}
        size='small'
        // scroll={{ y: 150 }}
        pagination={false}
      // showHeader={false}
      />
      <TagValueModalForm />
    </div>
  );
};

export default TagDescription;
