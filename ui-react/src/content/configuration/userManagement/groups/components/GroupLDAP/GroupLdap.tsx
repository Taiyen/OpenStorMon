import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Card, Tooltip } from 'antd';
import type { TableRowSelection } from 'antd/es/table/interface';
import { AxiosError } from 'axios';
import { FC, Key, useCallback, useEffect, useMemo, useState } from 'react';
import { XmTableScope } from 'src/component/table/XmTable';
import { ColProps, XmTableEntry } from 'src/component/table/tableTypes';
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

const GroupLdap: FC = () => {
  const getDataUsersGroups = useUsersGroupsStore(s => s.getDataUsersGroups);
  const groupData = useUsersGroupsStore(s => s.groupData);
  const tabKeyGroup = useGroupsStore(s => s.tabKeyGroup);
  const selectedDataGroup = useGroupsStore(s => s.selectedDataGroup);

  const [tscope] = useState(() => new XmTableScope<LdapGroupBase>());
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

  const columns: ColProps<LdapGroupBase & XmTableEntry>[] = useMemo(
    () => [
      {
        title: 'LDAP Group',
        dataIndex: 'ldap_group',
        key: 'ldap_group',
        sorter: (a, b) => a.ldap_group.localeCompare(b.ldap_group),
        filter: { field: ['ldap_group'] },
      },
      {
        title: 'LDAP Label',
        dataIndex: 'ldap_label',
        key: 'ldap_label',
        sorter: (a, b) => (a.ldap_label || '').localeCompare(b.ldap_label || ''),
        filter: { field: ['ldap_label'] },
      },
    ],
    []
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
      <tscope.XmTable
        stretch
        columns={columns}
        dataSource={ldapList}
        rowSelection={rowSelection}
        loading={isLoadingDataGroup}
        rowKey={'id'}
        pagination={false}
        fillHeight
      />
    </Card>
  );
};

export default GroupLdap;
