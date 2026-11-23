import { SearchOutlined } from '@ant-design/icons';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Group } from '@dto/groupsResponse.dto';
import { Input } from 'antd';
import { AxiosError } from 'axios';
import { ChangeEvent, FC, useDeferredValue, useEffect, useRef, useState } from 'react';
import { XmTableScope } from "src/component/table/XmTable";
import { XmModal } from "src/component/modal/XmModal";
import { Log } from 'src/service/log.service';
import { useShallow } from 'zustand/shallow';
import { useGroupsAclStore, useGroupsStore, useUsersGroupsStore } from '../../../store/storeUserManagement';
import { getServersByIdMultiple } from '../../api/GroupsAPI';
import applyAclTreeActions from '../../helpers/applyAclTreeActions';

const GroupImportRules: FC = () => {
  const [tscope] = useState(() => new XmTableScope<Group>());
  const { groupData } = useUsersGroupsStore(useShallow((state) => ({
    groupData: state.groupData,
  })));
  const { selectedDataGroup } = useGroupsStore(useShallow((state) => ({
    selectedDataGroup: state.selectedDataGroup,
  })));
  const {
    checkedACL,
    checkedKeys,
    copyRowKeys,
    isCopyModalOpen,
    managed,
    nodeTitles,
    parentMapping,
    setAclState,
    setCopyRowKeys,
    setIsCopyModalOpen,
    startingACL,
    treeDataACL,
  } = useGroupsAclStore(useShallow((state) => ({
    checkedACL: state.checkedACL,
    checkedKeys: state.checkedKeys,
    copyRowKeys: state.copyRowKeys,
    isCopyModalOpen: state.isCopyModalOpen,
    managed: state.managed,
    nodeTitles: state.nodeTitles,
    parentMapping: state.parentMapping,
    setAclState: state.setAclState,
    setCopyRowKeys: state.setCopyRowKeys,
    setIsCopyModalOpen: state.setIsCopyModalOpen,
    startingACL: state.startingACL,
    treeDataACL: state.treeDataACL,
  })));

  const [dataSource, setDataSource] = useState(groupData);
  const [inputSearch, setInputSearch] = useState('');
  const deferredSearch = useDeferredValue(inputSearch);
  const onSearch = (e: ChangeEvent<HTMLInputElement>) => {
    const { value } = e.target;
    setInputSearch(value);
  };

  const copyRowKeysRef = useRef(copyRowKeys);
  copyRowKeysRef.current = copyRowKeys;

  useEffect(() => {
    const groups = groupData.filter((group) => (!([1, Number.parseInt(selectedDataGroup?.key.toString())].includes(group.group_id))))
      .map((group) => ({
        ...group,
        key: group.group_id,
      }))
      .filter((obj) => obj?.name.toLowerCase().includes(deferredSearch.toLowerCase()));
    const group_ids = groups.map((group) => group.group_id);
    const currentKeys = copyRowKeysRef.current;
    const keys = currentKeys.filter((id) => group_ids.includes(id));
    if (keys.length !== currentKeys.length || keys.some((key, index) => key !== currentKeys[index])) {
      setCopyRowKeys(keys);
    }
    setDataSource(groups);
  }, [groupData, deferredSearch, selectedDataGroup?.key, setCopyRowKeys]);

  const copyRules = async () => {
    const { statuses: { granted } } = await getServersByIdMultiple(copyRowKeys);
    try {
      const result = applyAclTreeActions({
        actions: granted.map((key: string) => ({ node: key, status: 'import' })),
        checkedACL,
        checkedKeys,
        managed,
        nodeMap: useGroupsAclStore.getState().nodeMap,
        nodeTitles,
        parentMapping,
        startingACL: startingACL ?? [],
        treeDataACL,
      });
      setAclState({
        checkedACL: result.checkedACL,
        checkedKeys: result.checkedKeys,
        isEditedTree: result.isEditedTree,
        treeDataACL: result.treeDataACL,
      });
      Log.success('Rules copied to ACL tree');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      Log.error(axiosError.response?.data?.message || 'Error importing rules', axiosError);
    }
  };
  const copyClose = () => {
    setIsCopyModalOpen(false);
    setInputSearch("");
  };

  return (
    <XmModal
      open={isCopyModalOpen}
      onOk={async () => {
        await copyRules();
        copyClose();
      }}
      onCancel={copyClose}
      okButtonProps={{ disabled: (copyRowKeys.length === 0) }}
      aria-labelledby="modal-modal-title"
      aria-describedby="modal-modal-description"
      centered
      style={{ height: 500 }}
    >
      <p>Select group(s) from which to import rules:</p>
      <Input
        onChange={onSearch}
        value={inputSearch}
        prefix={<SearchOutlined />}
        placeholder='Input search text'
        style={{ width: '100%' }}
        allowClear
        maxLength={70}
      />
      <tscope.XmTable
        dataSource={dataSource}
        style={{ userSelect: 'none' }}
        columns={[{
          title: 'Group',
          dataIndex: 'name',
          key: 'group_id',
        }]}
        onRow={(record, _rowIndex) => ({
          onClick: (_event) => {
            const { group_id } = record;
            setCopyRowKeys(
              copyRowKeys.includes(group_id)
                ? copyRowKeys.filter((id) => (id !== group_id))
                : [...copyRowKeys, group_id]
            );
          }
        })}
        rowSelection={{
          columnWidth: 10,
          selectedRowKeys: copyRowKeys,
          onChange: (selectedRowKeys, _selectedRows) => {
            setCopyRowKeys(selectedRowKeys as number[]);
          },
        }}
        pagination={false}
        scroll={{
          y: 250
        }}
      />
    </XmModal>
  );
};

export default GroupImportRules;
