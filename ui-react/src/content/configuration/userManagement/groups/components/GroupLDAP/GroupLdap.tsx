import { SearchOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Button, Card, Input, InputRef, Space, Tooltip } from 'antd';
import type { TableRowSelection } from 'antd/es/table/interface';
import { FilterDropdownProps } from 'antd/es/table/interface';
import { AxiosError } from 'axios';
import { FC, Key, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Highlighter from 'react-highlight-words';
import { GridScope } from 'src/component/grid/Grid';
import XmSaveButton from 'src/component/saveButton/XmSaveButton';
import { Log } from 'src/service/log.service';
import { useGroupsStore, useUsersGroupsStore } from '../../../store/storeUserManagement';
import { getLdapGroupsAPI, putLdapGroupsByIdAPI } from '../../api/GroupsAPI';
import './GroupLdap.less';

interface LdapGroupBase {
  id: string;
  ldap_id: string;
  ldap_group: string;
  ldap_label?: string;
}

interface LdapGroupItem {
  ldap_id: string;
  ldap_group: string;
  ldap_label?: string;
}

interface UpdateLdapGroupDTO {
  ldap_groups: LdapGroupItem[];
}

const useColumnSearch = (dataIndex: keyof LdapGroupBase) => {
  const [searchText, setSearchText] = useState('');
  const [searchedColumn, setSearchedColumn] = useState('');
  const searchInput = useRef<InputRef>(null);

  const handleSearch = useCallback(
    (selectedKeys: React.Key[], confirm: () => void) => {
      confirm();
      setSearchText(selectedKeys[0] as string);
      setSearchedColumn(dataIndex);
    },
    [dataIndex]
  );

  const handleReset = useCallback((clearFilters: (() => void) | undefined) => {
    if (clearFilters) clearFilters();
    setSearchText('');
  }, []);

  const filterDropdown = useCallback(
    ({ setSelectedKeys, selectedKeys, confirm, clearFilters }: FilterDropdownProps) => (
      <div style={{ padding: 8 }}>
        <Input
          ref={searchInput}
          placeholder={`Search ${dataIndex}`}
          value={selectedKeys?.[0]?.toString() ?? ''}
          onChange={(e) => setSelectedKeys?.(e.target.value ? [e.target.value] : [])}
          onPressEnter={() => handleSearch(selectedKeys || [], confirm)}
          style={{ marginBottom: 8, display: 'block' }}
        />
        <Space>
          <Button
            type='primary'
            onClick={() => handleSearch(selectedKeys || [], confirm)}
            icon={<SearchOutlined />}
            size='small'
            style={{ width: 90 }}
          >
            Search
          </Button>
          <Button
            onClick={() => {
              clearFilters?.();
              handleReset(clearFilters);
            }}
            size='small'
            style={{ width: 90 }}
          >
            Reset
          </Button>
        </Space>
      </div>
    ),
    [dataIndex, handleReset, handleSearch]
  );

  const filterIcon = useCallback(
    (filtered: boolean) => <SearchOutlined style={{ color: filtered ? '#1890ff' : undefined }} />,
    []
  );

  const onFilter = useCallback(
    (value: string | number | boolean, record: LdapGroupBase) => {
      const fieldValue = record[dataIndex];
      if (fieldValue === undefined || fieldValue === null) return false;
      return fieldValue.toString().toLowerCase().includes(String(value).toLowerCase());
    },
    [dataIndex]
  );

  const onFilterDropdownOpenChange = useCallback((visible: boolean) => {
    if (visible) {
      setTimeout(() => searchInput.current?.select(), 100);
    }
  }, []);

  const render = useCallback(
    (text: string | number | boolean | null | undefined) => {
      if (searchedColumn !== dataIndex) return text;

      return (
        <Highlighter
          highlightStyle={{ backgroundColor: '#ffc069', padding: 0 }}
          searchWords={[searchText]}
          autoEscape
          textToHighlight={text?.toString() || ''}
        />
      );
    },
    [dataIndex, searchText, searchedColumn]
  );

  return {
    filterDropdown,
    filterIcon,
    onFilter,
    onFilterDropdownOpenChange,
    render,
    sorter: (a: LdapGroupBase, b: LdapGroupBase) => {
      const aValue = a[dataIndex];
      const bValue = b[dataIndex];
      if (aValue === bValue) return 0;
      if (aValue === undefined || aValue === null) return -1;
      if (bValue === undefined || bValue === null) return 1;
      return aValue.toString().localeCompare(bValue.toString());
    },
  };
};

const GroupLdap: FC = () => {
  const getDataUsersGroups = useUsersGroupsStore(s => s.getDataUsersGroups);
  const groupData = useUsersGroupsStore(s => s.groupData);
  const tabKeyGroup = useGroupsStore(s => s.tabKeyGroup);
  const selectedDataGroup = useGroupsStore(s => s.selectedDataGroup);

  const [gs] = useState(() => new GridScope<LdapGroupBase>());
  const [selectedRowKeys, setSelectedRowKeys] = useState<Key[]>([]);
  const [ldapData, setLdapData] = useState<LdapGroupBase[]>([]);
  const [ldapList, setLdapList] = useState<LdapGroupBase[]>([]);
  const [checkedList, setCheckedList] = useState<LdapGroupBase[]>([]);
  const [isLoadingDataGroup, setIsLoadingDataGroup] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [dataFetched, setDataFetched] = useState(false);

  const fetchLdapData = useCallback(async () => {
    setIsLoadingDataGroup(true);
    try {
      const response = await getLdapGroupsAPI();
      const formattedData = response.data.data.map((obj) => ({
        ...obj,
        id: obj.ldap_id + obj.ldap_group,
      }));

      setLdapData(formattedData);
      setLdapList(formattedData);
      setDataFetched(true);

      setCheckedList([]);
      setIsEdit(false);
    } catch (error) {
      Log.error('Error getLdapGroupsAPI:', error as AxiosError<BasicResponseDTO>);
    } finally {
      setIsLoadingDataGroup(false);
    }
  }, []);

  const updateSelectedRows = useCallback(() => {
    if (!selectedDataGroup?.key || !groupData || !dataFetched) return;

    const selectedKeys =
      groupData
        ?.find((obj) => obj?.group_id === +selectedDataGroup?.key)
        ?.ldapGroups?.map((obj) => `${obj?.ldap_id}${obj?.ldap_group}`) || [];

    setSelectedRowKeys(selectedKeys);
  }, [selectedDataGroup?.key, groupData, dataFetched]);

  useEffect(() => {
    if (tabKeyGroup === '4' && !dataFetched) {
      void fetchLdapData();
    }
  }, [tabKeyGroup, fetchLdapData, dataFetched]);

  useEffect(() => {
    updateSelectedRows();
  }, [selectedDataGroup?.key, groupData, updateSelectedRows]);

  const onSelectChange = useCallback(
    (newSelectedRowKeys: React.Key[], selectedRows: LdapGroupBase[]) => {
      setIsEdit(true);
      const newCheckedList: LdapGroupBase[] = selectedRows.map((row) => ({
        id: row.id,
        ldap_id: row.ldap_id,
        ldap_group: row.ldap_group,
        ...(row.ldap_label ? { ldap_label: row.ldap_label } : {}),
      }));
      setCheckedList(newCheckedList);
      setSelectedRowKeys(newSelectedRowKeys);
    },
    []
  );

  const handleShowSelected = useCallback(() => {
    setLdapList(ldapData.filter((obj) => selectedRowKeys.includes(obj.id)));
  }, [ldapData, selectedRowKeys]);

  const handleShowUnselected = useCallback(() => {
    setLdapList(ldapData.filter((obj) => !selectedRowKeys.includes(obj.id)));
  }, [ldapData, selectedRowKeys]);

  const handleResetFilter = useCallback(() => {
    setLdapList(ldapData);
  }, [ldapData]);

  const onSaveLdapGroups = useCallback(async () => {
    setIsLoadingDataGroup(true);
    try {
      const updateData: UpdateLdapGroupDTO = {
        ldap_groups: checkedList.map(({ ldap_id, ldap_group, ldap_label }) => ({
          ldap_id,
          ldap_group,
          ...(ldap_label ? { ldap_label } : {}),
        })),
      };

      const response = await putLdapGroupsByIdAPI(selectedDataGroup?.key.toString(), updateData);
      if (response.status === 200) {
        await getDataUsersGroups();
        setIsEdit(false);
      }
    } catch (error) {
      Log.error('Error onSaveLdapGroups:', error);
    } finally {
      setIsLoadingDataGroup(false);
    }
  }, [selectedDataGroup?.key, checkedList, getDataUsersGroups]);

  const ldapIdSearch = useColumnSearch('ldap_id');
  const ldapGroupSearch = useColumnSearch('ldap_group');
  const ldapLabelSearch = useColumnSearch('ldap_label');

  interface ColumnType<T> {
    title: string;
    dataIndex: keyof T;
    key: string;
    sorter?: (a: T, b: T) => number;
    filterDropdown?: (props: FilterDropdownProps) => React.ReactNode;
    filterIcon?: (filtered: boolean) => React.ReactNode;
    onFilter?: (value: string | number | boolean, record: T) => boolean;
    onFilterDropdownOpenChange?: (visible: boolean) => void;
    render?: (
      text: string | number | boolean | null | undefined,
      record: T,
      index: number
    ) => React.ReactNode;
  }

  const columns: ColumnType<LdapGroupBase>[] = useMemo(
    () => [
      // {
      //   title: 'LDAP ID',
      //   dataIndex: 'ldap_id',
      //   key: 'ldap_id',
      //   sorter: (a, b) => a.ldap_id.localeCompare(b.ldap_id),
      //   ...ldapIdSearch,
      // },
      {
        title: 'LDAP Group',
        dataIndex: 'ldap_group',
        key: 'ldap_group',
        sorter: (a, b) => a.ldap_group.localeCompare(b.ldap_group),
        ...ldapGroupSearch,
      },
      {
        title: 'LDAP Label',
        dataIndex: 'ldap_label',
        key: 'ldap_label',
        sorter: (a, b) => (a.ldap_label || '').localeCompare(b.ldap_label || ''),
        ...ldapLabelSearch,
      },
    ],
    [ldapIdSearch, ldapGroupSearch, ldapLabelSearch]
  );

  const rowSelection: TableRowSelection<LdapGroupBase> = useMemo(
    () => ({
      selectedRowKeys,
      onChange: onSelectChange,
      preserveSelectedRowKeys: true,
      selections: [
        {
          key: 'selected',
          text: 'Show selected',
          onSelect: handleShowSelected,
        },
        {
          key: 'unselected',
          text: 'Show unselected',
          onSelect: handleShowUnselected,
        },
        {
          key: 'all',
          text: 'Show all',
          onSelect: handleResetFilter,
        },
      ],
    }),
    [selectedRowKeys, onSelectChange, handleShowSelected, handleShowUnselected, handleResetFilter]
  );

  return (
    <Card
      className='xm-users-group-manage-acl'
      title='LDAP groups'
      extra={
        <Tooltip title='Save Ldap Groups'>
          <XmSaveButton
            htmlType='submit'
            title='Save LDAP groups'
            className='hover-info'
            isTouched={isEdit}
            disabled={!isEdit}
            onClick={onSaveLdapGroups}
            style={{ fontSize: '16px' }}
            size='large'
            type='link'
          />
        </Tooltip>
      }
    >
      <gs.Grid
        className="xm-table-fill"
        size='small'
        columns={columns}
        dataSource={ldapList}
        rowSelection={rowSelection}
        loading={isLoadingDataGroup}
        rowKey={'id'}
        pagination={false}
        topOffset={350}
      />
    </Card>
  );
};

export default GroupLdap;
