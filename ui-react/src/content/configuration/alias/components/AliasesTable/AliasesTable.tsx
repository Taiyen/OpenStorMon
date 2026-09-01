import { DeleteOutlined, QuestionCircleOutlined } from '@ant-design/icons';
import { AliasesResponseDTO } from '@dto/alias.dto';
import { Item } from '@dto/architecture.dto';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import type { InputRef } from 'antd';
import { Form, Input, Popconfirm, Table } from 'antd';
import type { FormInstance } from 'antd/es/form';
import axios, { AxiosError } from 'axios';
import {
  Dispatch,
  FC,
  Key,
  ReactNode,
  SetStateAction,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { useAppGlobStore } from "src/appGlobalStore";
import { getMenuFavorites } from "src/component/breadcrumb/menuFavoritesService";
import { GridScope } from 'src/component/grid/Grid';
import { ColProps } from "src/component/grid/gridTypes";
import { usePrompt } from 'src/hook/usePrompt';
import { Log } from 'src/service/log.service';
import { GLOB } from 'src/util/Glob';
import { ThemeUtil } from "src/util/ThemeUtil";
import { postApi } from 'src/util/apiCalls';
import { API_ALIAS, AliasesContext, Iitem } from '../../Aliases';
import './AliasesTable.less';

const NEW_ITEM_STYLE = { fontStyle: 'italic', fontWeight: 'bolder', ...(ThemeUtil.isDarkMode() && { color: 'chocolate' }) } as const;

interface FormValue {
  alias: string;
}

const EditableContext = createContext<FormInstance<FormValue> | null>(null);

interface EditableRowProps {
  index: number;
}

const EditableRow: FC<EditableRowProps> = ({ index: _index, ...props }) => {
  const [form] = Form.useForm<{ alias: string; }>();

  return (
    <Form form={form} component={false} validateTrigger={['onChange']}>
      <EditableContext.Provider value={form}>
        <tr {...props} />
      </EditableContext.Provider>
    </Form>
  );
};

interface EditableCellProps {
  title: string;
  editable: boolean;
  children: ReactNode;
  dataIndex: keyof Iitem;
  record: Iitem;
  handleSave: (record: Iitem) => void;
  handleCheck: (record: Iitem) => boolean;
  aliasesData: Iitem[];
  setAliasesData: Dispatch<SetStateAction<Iitem[]>>;
  setIsLoadingData: Dispatch<SetStateAction<boolean>>;
}

const isValidateAlias = (value: string, state: Iitem[]): boolean =>
  state.some((element) => element.alias === value);

const EditableCell: FC<EditableCellProps> = ({
  title,
  editable,
  children,
  dataIndex,
  record,
  handleSave,
  handleCheck,
  setAliasesData,
  aliasesData,

  setIsLoadingData,
  ...restProps
}) => {
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<InputRef>(null);
  const form = useContext(EditableContext);

  useEffect(() => {
    if (editing) {
      inputRef.current.focus();
    }
  }, [editing]);

  const toggleEdit = useCallback(() => {
    const aliasValue = record.alias.trim();
    setEditing((prev) => !prev);
    form.setFieldsValue({ alias: aliasValue });
  }, [record, form]);

  const handleOnSave = useCallback(async () => {
    try {
      setIsLoadingData(true);
      const values = await form.validateFields();
      const isChangedValue = handleCheck({ ...record, ...values });

      if (!isChangedValue) {
        toggleEdit();
        handleSave({ ...record });
        return;
      }

      toggleEdit();
      handleSave({ ...record, ...values });
      const newObj = [{ item_id: record.item_id, alias: values.alias }];
      await postApi<AliasesResponseDTO>(API_ALIAS.URL, newObj);
      void getMenuFavorites().then(response => {
        useAppGlobStore.setState({ menuFavorites: response.data });
      });

      const recordItemId = record.item_id;
      const recordIsNew = record?.isNew;
      const newAlias = values.alias;

      setAliasesData((prevData) =>
        prevData.map((obj) => {
          if (obj.item_id !== recordItemId) return obj;

          if (recordIsNew) {
            const { isNew: _isNew, ...rest } = obj;
            return { ...rest, alias: newAlias };
          }

          return { ...obj, alias: newAlias };
        })
      );

      Log.success(`${newAlias} saved successfully`);
    } catch (error) {
      // Validation error — revert to previous value and exit edit mode
      if ((error as { errorFields?: unknown[]; })?.errorFields) {
        form.setFieldsValue({ [dataIndex]: record.alias });
        toggleEdit();
        return;
      }

      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setIsLoadingData(false);
    }
  }, [form, handleCheck, record, handleSave, setIsLoadingData, setAliasesData, toggleEdit, dataIndex]);

  let childNode = children;

  if (editable) {
    childNode = editing ? (
      <Form.Item
        className='xm-aliases-edit-form-item'
        name={dataIndex}
        rules={[
          {
            validator: (_, value: string) => {
              if (value?.trim() === '') {
                return Promise.reject(new Error('Alias cannot be empty or just spaces'));
              }

              const trimmedValue = value.trim();

              if (record.alias !== trimmedValue && isValidateAlias(trimmedValue, aliasesData)) {
                return Promise.reject(new Error('Please provide a unique name for Alias'));
              }

              return Promise.resolve();
            },
          },
          GLOB.TitleCharactersValidatorRule,
          {
            required: true,
            message: `${title} is required.`,
          },
        ]}
      >
        <Input ref={inputRef} onPressEnter={handleOnSave} onBlur={handleOnSave} allowClear className='xm-aliases-edit-input' />
      </Form.Item>
    ) : (
      <div
        className='editable-cell-value-wrap'
        onClick={toggleEdit}
      >
        {children}
      </div>
    );
  }

  return <td {...restProps}>{childNode}</td>;
};

type EditableTableProps = Parameters<typeof Table>[0];

type ColumnTypes = Exclude<EditableTableProps['columns'], Iitem>;

const AliasesTable: FC = () => {
  const [gs] = useState(() => new GridScope<Iitem>('plain'));
  const {
    aliasesData,
    setAliasesData,
    isLoadingData,
    setIsLoadingData,
    originalAliasesData,
    setOriginalAliasesData,
    setUseReset,
    tableKey,
    filteredData,
    setFilteredData,
    selectedRowKeys,
    setSelectedRowKeys,
  } = useContext(AliasesContext);

  const [isUnSavedAliases, setIsUnSavedAliases] = useState(false);
  const [pageSize, setPageSize] = useState(200);
  // Shift+Click anchor, by item_id.
  const anchorKeyRef = useRef<string | null>(null);

  const { readonly } = GLOB.userInfo;

  const aliasesDataLength = aliasesData.length;
  const originalAliasesDataLength = originalAliasesData.length;

  useEffect(() => {
    if (aliasesDataLength > 0 && originalAliasesDataLength === 0) {
      setOriginalAliasesData([...aliasesData]);
    }
  }, [aliasesDataLength, originalAliasesDataLength, aliasesData, setOriginalAliasesData]);

  useEffect(() => {
    const hasUnsavedAliases = aliasesData.some((obj) => obj?.isNew === true);
    setIsUnSavedAliases(hasUnsavedAliases);
  }, [aliasesData]);

  usePrompt({ message: 'You have unsaved Aliases!' }, isUnSavedAliases);

  useEffect(() => {
    setSelectedRowKeys([]);
    anchorKeyRef.current = null;
  }, [tableKey, setSelectedRowKeys]);

  // O(1) lookup set for alias validation (js-set-map-lookups)
  const aliasSet = useMemo(() => new Set(aliasesData.map(item => item.alias)), [aliasesData]);

  // Display order for Shift ranges — mirror the table's alias sort (new rows are appended unsorted).
  const visibleData = useMemo(
    () => (filteredData.length > 0 ? filteredData : [...aliasesData].sort((a, b) => a.alias.localeCompare(b.alias))),
    [filteredData, aliasesData]
  );
  const indexByKey = useMemo(() => {
    const map = new Map<string, number>();
    visibleData.forEach((item, index) => map.set(item.item_id, index));
    return map;
  }, [visibleData]);

  // Shift+Click range toggle by the clicked row's state (AntD native deselect is all-or-nothing).
  const applyShiftRange = useCallback((record: Iitem) => {
    const targetIndex = indexByKey.get(record.item_id) ?? -1;
    if (targetIndex === -1) return;

    const anchorIndex = anchorKeyRef.current !== null ? (indexByKey.get(anchorKeyRef.current) ?? -1) : -1;

    // No anchor yet → single toggle and set the anchor.
    if (anchorIndex === -1) {
      anchorKeyRef.current = record.item_id;
      setSelectedRowKeys((prev) =>
        prev.some((key) => String(key) === record.item_id)
          ? prev.filter((key) => String(key) !== record.item_id)
          : [...prev, record.item_id]
      );
      return;
    }

    const start = Math.min(anchorIndex, targetIndex);
    const end = Math.max(anchorIndex, targetIndex);
    const rangeKeys = visibleData.slice(start, end + 1).map((item) => item.item_id);

    setSelectedRowKeys((prev) => {
      // Clicked row unselected → select the range; selected → deselect the range.
      if (!prev.some((key) => String(key) === record.item_id)) {
        return [...new Set([...prev, ...rangeKeys])];
      }
      const rangeSet = new Set(rangeKeys);
      return prev.filter((key) => !rangeSet.has(String(key)));
    });
  }, [indexByKey, visibleData, setSelectedRowKeys]);

  const rowSelection = useMemo(() => ({
    selectedRowKeys,
    // Shift handled in onRow; ignore AntD's native range result.
    onChange: (newSelectedRowKeys: Key[], _rows: Iitem[], info: { type: string }) => {
      if (info?.type === 'multiple') return;
      setSelectedRowKeys(newSelectedRowKeys);
    },
    getCheckboxProps: (record: Iitem) => ({
      disabled: readonly,
      name: record.item_id,
    }),
  }), [selectedRowKeys, setSelectedRowKeys, readonly]);

  const onRow = useCallback((record: Iitem) => ({
    onClickCapture: (event: React.MouseEvent) => {
      if (event.shiftKey) {
        // Capture-phase: stopPropagation + the onChange type==='multiple' guard neutralize AntD's native shift.
        event.preventDefault();
        event.stopPropagation();
        applyShiftRange(record);
      } else {
        anchorKeyRef.current = record.item_id;
      }
    },
  }), [applyShiftRange]);

  const refreshMenuFavorites = async () => {
    const response = await getMenuFavorites();
    useAppGlobStore.setState({ menuFavorites: response.data });
  };

  const handleDelete = useCallback(async (objData: Iitem) => {
    try {
      setIsLoadingData(true);

      const objDataItemId = objData.item_id;
      const objDataIsNew = objData.isNew;

      if (!objDataIsNew) {
        await axios.delete(`/api/architecture/v1/alias/${objDataItemId}`);
      }

      setAliasesData((prevData) => prevData.filter((obj) => obj.item_id !== objDataItemId));

      Log.info(`${objData.alias} deleted successfully`);
      await refreshMenuFavorites();
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setIsLoadingData(false);
    }
  }, [setIsLoadingData, setAliasesData]);

  const defaultColumns = useMemo(() => [
    {
      title: 'Alias',
      dataIndex: 'alias',
      editable: true,
      width: 230,
      ellipsis: true,
      render: (text: string, record: Iitem) => (
        <div style={record?.isNew ? NEW_ITEM_STYLE : undefined}>
          {text.length > 24
            ? `${text.slice(0, 12)}...${text.slice(text.length - 12, text.length)}`
            : text}
        </div>
      ),
      defaultSortOrder: 'ascend' as const,
      sorter: (
        a: Item & {
          alias: string;
        },
        b: Item & {
          alias: string;
        }
      ) => a.alias.localeCompare(b.alias),
      filter: {
        field: ['alias'],
      },
      filterSearch: true,
    },
    {
      title: 'Item',
      dataIndex: 'label',
      width: 200,
      ellipsis: true,
      render: (text: string, record: Iitem) => (
        <div style={record?.isNew ? NEW_ITEM_STYLE : undefined}>{text}</div>
      ),
      sorter: (a: Item, b: Item) => a.label.localeCompare(b.label),
      filter: {
        field: ['label'],
      },
      filterSearch: true,
    },
    {
      title: 'Subsystem',
      dataIndex: 'subsystem',
      width: 150,
      ellipsis: true,
      render: (text: string, record: Iitem) => (
        <div style={record?.isNew ? NEW_ITEM_STYLE : undefined}>{text}</div>
      ),
      sorter: (a: Item, b: Item) => a.subsystem.localeCompare(b.subsystem),
      filter: {
        field: ['subsystem'],
      },
      filterSearch: true,
    },
    {
      title: 'Parent Device',
      dataIndex: 'root_parent',
      width: 150,
      ellipsis: true,
      render: (_: string, record: Iitem) => (
        <div style={record?.isNew ? NEW_ITEM_STYLE : undefined}>
          {record?.root_parent?.label}
        </div>
      ),
      sorter: (a: Item, b: Item) => a?.label?.localeCompare(b?.label),
      filter: {
        field: ['root_parent', 'label'],
      },
      filterSearch: true,
    },
    {
      title: 'Delete',
      align: 'center',
      dataIndex: 'delete',
      width: 60,
      render: (_: unknown, record: Iitem) =>
        aliasesDataLength >= 1 ? (
          readonly || selectedRowKeys.length > 0 ? (
            <DeleteOutlined className='xm-aliases-delete-icon xm-aliases-delete-icon-disabled' />
          ) : (
            <Popconfirm
              title={<span>Delete <strong>{record.alias}</strong>?</span>}
              icon={<QuestionCircleOutlined className='xm-aliases-delete-confirm-icon' />}
              onConfirm={() => handleDelete(record)}
            >
              <a>
                <DeleteOutlined className='hover-danger xm-aliases-delete-icon' />
              </a>
            </Popconfirm>
          )
        ) : null,
    },
  ], [aliasesDataLength, readonly, handleDelete, selectedRowKeys]);

  const handleCheck = useCallback((row: Iitem) => {
    const trimmedAlias = row.alias.trim();
    return !aliasSet.has(trimmedAlias);
  }, [aliasSet]);

  const handleSave = useCallback((row: Iitem) => {
    setAliasesData((prevData) => {
      const index = prevData.findIndex((obj) => row.item_id === obj.item_id);
      if (index === -1) return prevData;

      const newData = [...prevData];
      const item = newData[index];
      newData.splice(index, 1, {
        ...item,
        ...row,
        alias: row.alias.trim(),
      });
      return newData;
    });
  }, [setAliasesData]);

  const components = useMemo(() => ({
    body: {
      row: EditableRow,
      cell: EditableCell,
    },
  }), []);

  const columns = useMemo(() => defaultColumns.map((col) => {
    if (!col.editable) {
      return col;
    }
    return {
      ...col,
      onCell: (record: Iitem) => ({
        record,
        editable: col.editable,
        dataIndex: col.dataIndex,
        title: col.title,
        handleSave,
        handleCheck,
        aliasesData,
        setAliasesData,
        setIsLoadingData,
      }),
    };
  }) as ColProps<Iitem>[], [defaultColumns, handleSave, handleCheck, aliasesData, setAliasesData, setIsLoadingData]);

  const handleTableChange = useCallback((_, f, __, extra) => {
    if (f) {
      for (const key in f) {
        if (f[key]?.length !== null) {
          setUseReset(true);
          break;
        }
      }
    }
    if (extra?.currentDataSource) {
      setFilteredData(extra.currentDataSource as Iitem[]);
    } else {
      setFilteredData([]);
    }
  }, [setUseReset, setFilteredData]);

  const pagination = useMemo(() =>
    aliasesDataLength > 200 ? {
      showSizeChanger: true,
      showTotal: (total: number) => `Total ${total} items`,
      position: ['bottomCenter'] as ['bottomCenter'],
      pageSize,
      defaultPageSize: 200,
      pageSizeOptions: [200, 500, 1000],
      onShowSizeChange: (_current: number, size: number) => setPageSize(size),
    } : false
    , [aliasesDataLength, pageSize]);

  return (
    <gs.Grid
      tableLayout="fixed"
      key={tableKey}
      components={components}
      dataSource={aliasesData}
      columns={columns}
      loading={isLoadingData}
      rowKey={(record: Iitem) => record.item_id}
      onChange={handleTableChange}
      pagination={pagination}
      topOffset={170}
      rowSelection={rowSelection}
      onRow={onRow}
    />
  );
};

export default AliasesTable;
