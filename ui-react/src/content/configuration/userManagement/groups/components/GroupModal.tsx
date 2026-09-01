import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { GroupDTO } from '@dto/groupsResponse.dto';
import { Button, Checkbox, Form, Input, Space } from 'antd';
import { AxiosError } from 'axios';
import { FC, useEffect, useState } from 'react';
import { XmModal } from "src/component/modal/XmModal";
import { Log } from 'src/service/log.service';
import { putApi } from 'src/util/apiCalls';
import { GLOB } from 'src/util/Glob';
import { useGroupsAclStore, useGroupsStore, useUsersGroupsStore } from '../../store/storeUserManagement';
import { postGroupsAPI } from '../api/GroupsAPI';
import { filterHwTypeNodes, isValidateWhiteSpace } from '../helpers/functions';
import { GROUPS_API_URL } from '../interfaces/constants';
import { CheckedNodesPosition, GroupObj } from '../interfaces/types';
import GroupManagesTreeForm from './GroupManagesTreeForm';

const GroupModal: FC = () => {
  const getDataUsersGroups = useUsersGroupsStore(s => s.getDataUsersGroups);
  const getDataACLTree = useGroupsAclStore(s => s.getDataACLTree);
  const dataGroups = useGroupsStore(s => s.dataGroups);
  const isEditingModeGroup = useGroupsStore(s => s.isEditingModeGroup);
  const isModalOpenGroup = useGroupsStore(s => s.isModalOpenGroup);
  const setIsModalOpenGroup = useGroupsStore(s => s.setIsModalOpenGroup);
  const isLoadingSubmitGroup = useGroupsStore(s => s.isLoadingSubmitGroup);
  const setIsLoadingSubmitGroup = useGroupsStore(s => s.setIsLoadingSubmitGroup);
  const selectedDataGroup = useGroupsStore(s => s.selectedDataGroup);
  const setSelectedDataGroup = useGroupsStore(s => s.setSelectedDataGroup);
  const isEditNewGroup = useGroupsStore(s => s.isEditNewGroup);
  const setIsEditNewGroup = useGroupsStore(s => s.setIsEditNewGroup);
  const setCheckedKeysGroupDeviceManager = useGroupsStore(s => s.setCheckedKeysGroupDeviceManager);

  const [form] = Form.useForm<GroupDTO>();
  const [hwTypeNodesGroupNew, setHwTypeNodesGroupNew] = useState<CheckedNodesPosition[]>();
  const [classNodesGroupNew, setClassNodesGroupNew] = useState<CheckedNodesPosition[]>();

  useEffect(() => {
    if (!isModalOpenGroup) return;
    if (!isEditingModeGroup) {
      form.resetFields();
      setClassNodesGroupNew([]);
      setHwTypeNodesGroupNew([]);
    } else {
      form.setFieldsValue({
        name: selectedDataGroup?.label,
        description: selectedDataGroup?.description,
      });
    }
    setCheckedKeysGroupDeviceManager([]);
  }, [selectedDataGroup, form, isModalOpenGroup, isEditingModeGroup]);

  const onFinish = async (values: GroupDTO) => {
    setIsLoadingSubmitGroup(true);

    const tmpValues = {
      ...values,
      manages: {
        class: classNodesGroupNew?.map((obj) => obj.node.key) || [],
        hwType: filterHwTypeNodes(hwTypeNodesGroupNew, classNodesGroupNew) || [],
      }
    };

    try {
      const { manages, ...rest } = tmpValues;
      const response = await (isEditingModeGroup
        ? putApi(GROUPS_API_URL.ALL + selectedDataGroup?.key.toString(), {
          name: rest?.name,
          description: rest?.description,
        })
        : postGroupsAPI(tmpValues));
      const { group_id, name, description } = response.data.data;
      setSelectedDataGroup({
        label: name,
        description,
        key: group_id,
      });
      Log.success(isEditingModeGroup ? 'Group updated successfully!' : 'Group created successfully!');
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
    } finally {
      setIsLoadingSubmitGroup(false);
      await getDataUsersGroups();
      void getDataACLTree();
    }

    handleOk();
  };

  const handleOk = () => {
    setIsModalOpenGroup(false);
    setIsEditNewGroup(false);
    form.resetFields();
  };

  const handleCancel = () => {
    setIsModalOpenGroup(false);
    setIsEditNewGroup(false);
    form.resetFields();
  };

  const isValidateName = (
    value: string,
    state: GroupObj[],
    isGroupEditing: boolean,
    editValue: string
  ): boolean => {
    if (!value.trim()) {
      return true;
    }
    if (!isGroupEditing) {
      return state.some((element) => element.label === value);
    }
    if (isGroupEditing && editValue !== value) {
      return state.some((element) => element.label === value);
    }
  };
  const layout = isEditingModeGroup
    ? {
      labelCol: { span: 6 },
      wrapperCol: { span: 18 },
    }
    : {
      labelCol: { span: 10 },
      wrapperCol: { span: 14 },
    };

  return (
    <XmModal
      title={isEditingModeGroup ? `Edit ${selectedDataGroup?.label}` : 'Create new group'}
      open={isModalOpenGroup}
      onOk={() => form.submit()}
      onCancel={handleCancel}
      footer={null}
      width={400}
      mask={XmModal.MASK_NOT_CLOSABLE}
    >
      <Form
        form={form}
        {...layout}
        onFinish={onFinish}
        autoComplete='off'
        disabled={isLoadingSubmitGroup}
      >
        <Form.Item
          label='Name'
          name='name'
          rules={[
            {
              validator: (_, value) => {
                if (isValidateWhiteSpace(value)) {
                  return Promise.reject(new Error('Please, no white spaces'));
                }
                if (isValidateName(value, dataGroups, isEditingModeGroup, selectedDataGroup?.label)) {
                  return Promise.reject(new Error('Please provide a unique name for your Group'));
                }
                return Promise.resolve();
              },
            },
            { required: true, message: 'Please input Name of Group!' },
            GLOB.TitleCharactersValidatorRule,
          ]}
        >
          <Input
            placeholder='Please input Name of Group'
            allowClear
            maxLength={70}
          />
        </Form.Item>
        <Form.Item label='Description' name='description'>
          <Input
            placeholder='Please input Description'
            allowClear
            maxLength={150}
          />
        </Form.Item>
        {!isEditingModeGroup && (
          <>
            <Form.Item label='Device manager group' wrapperCol={{ span: 1 }}>
              <Checkbox
                checked={isEditNewGroup}
                onChange={(e) => setIsEditNewGroup(e.target.checked)}
                data-testid='group-form-device-manager-checkbox'
              />
            </Form.Item>

            {isEditNewGroup && (
              <Form.Item label='Manages' data-testid='group-form-manages-section'>
                <GroupManagesTreeForm setHwTypeNodesGroupNew={setHwTypeNodesGroupNew} setClassNodesGroupNew={setClassNodesGroupNew} />
              </Form.Item>
            )}
          </>
        )}
        <Form.Item wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
          <Space size={10} style={{ float: 'right' }}>
            <Button onClick={handleCancel} htmlType='button'>
              Cancel
            </Button>
            <Button type='primary' htmlType='submit' loading={isLoadingSubmitGroup}>
              {isEditingModeGroup ? 'Save' : 'Create Group'}
            </Button>
          </Space>
        </Form.Item>
      </Form>
    </XmModal>
  );
};

export default GroupModal;
