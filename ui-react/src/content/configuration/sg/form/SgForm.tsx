import React, { useContext, useEffect, useRef, useState } from "react";

/// 3rd party components (ant.design)
import { Button, Card, Col, Empty, Form, FormItemProps, Input, Row, Space } from "antd";

/// components
import ExpandPreview from '../ExpandPreview';
import SearchExpandTree from './SearchExpandTree';

/// glob functions & variables
import { act, ContextSG } from "../StorageGroups";

/// interfaces
import { Device, StorageGroup } from '@dto/storageGroups.dto';
import { SafeKey } from "antd/es/table/interface";
import { XmModal } from "src/component/modal/XmModal";
import { GLOB } from "src/util/Glob";
import { FolderSelect } from "../../cg/Columns";
import { MenuDataNode } from "../../cg/CustomFolderContextMenu";
import { getInitialExpandedFolderKeys, GroupFolderContextMenu } from "../GroupFolderContextMenu";
import { DataNode, FormData } from "../interface";

interface Props {
  storageGroup?: StorageGroup;
  formType: "NEW" | "EDIT";
  finish: (formData: FormData, sgId?: string) => void;
  folders: MenuDataNode[];
}

const SgForm = ({ storageGroup, formType, finish }: Props) => {
  const { storageGroups, devices, dispatch, folders, setStorageGroups, createdFolderId, setCreatedFolderId } = useContext(ContextSG);
  const [show, setShow] = useState(true);
  const [inputError, setInputError] = useState<{ value: string, msg?: string; }>({ value: storageGroup ? storageGroup.label : "" });
  const [selectedDevices, setSelectedDevices] = useState<Device[]>(storageGroup ? [...storageGroup.devices] : []);
  const [sgForm] = Form.useForm<FormData>();
  const [folderExpandedKeys, setFolderExpandedKeys] = useState<SafeKey[]>(
    () => getInitialExpandedFolderKeys(folders, storageGroup)[0]
  );
  if (storageGroup) {
    storageGroup.group_folder_id = storageGroup?.group_folder_id ? storageGroup?.group_folder_id + '' : storageGroup?.group?.group_id ? storageGroup?.group?.group_id?.toString() : "root";
  }
  /// Last deleted Node from selectedDevices Prewie. Dont need to cause re-rended. It`s changed at the same time as state selectedDevices
  const deletedNode = useRef<DataNode>();

  // Check if the currently selected folder still exists when folders change
  useEffect(() => {
    const currentFolderId = sgForm.getFieldValue('group_folder_id');
    if (currentFolderId && folders) {
      // Recursively check if the folder still exists in the tree
      const folderExists = (nodes: MenuDataNode[], targetId: string): boolean => {
        for (const node of nodes) {
          if (node.itemId === targetId || node.value === targetId) {
            return true;
          }
          if (node.children && folderExists(node.children, targetId)) {
            return true;
          }
        }
        return false;
      };

      if (!folderExists(folders, currentFolderId)) {
        // Reset to default folder if current selection doesn't exist
        const defaultFolder = storageGroup?.group?.group_id ? "/" + storageGroup.group.name : GroupFolderContextMenu.ROOT;
        const sgs = storageGroups.map(sg => {
          if (sg.group_folder_id === currentFolderId) {
            sg.group_folder_id = null;
            sg.path = defaultFolder;
          }
          return sg;
        });
        setStorageGroups([...sgs]);
        sgForm.setFieldValue('group_folder_id', defaultFolder);
      }
    }
  }, [folders, sgForm]);

  useEffect(() => {
    if (createdFolderId) {
      sgForm.setFieldValue('group_folder_id', createdFolderId);
      setFolderExpandedKeys(getInitialExpandedFolderKeys(folders, { group_folder_id: createdFolderId })[0]);
    }
  }, [createdFolderId]);

  // when change is made, update select value in returned object after submit
  useEffect(() => {
    sgForm.setFieldsValue({ ...storageGroup, selected: selectedDevices });
  }, [storageGroup]);

  useEffect(() => {
    sgForm.setFieldsValue({ selected: selectedDevices });
  }, [selectedDevices]);


  useEffect(() => {
    // duration of the cloasing animation is .5s, after that run component Unmount
    show === false && setTimeout(() => dispatch({ type: act.formClose }), 500);
  }, [show]);

  const removeDeviceFromPrewie = (device: DataNode) => {
    setSelectedDevices(prev => { prev.splice(prev.map(d => d.label).indexOf(device.key), 1); return [...prev]; });
    deletedNode.current = device;
  };

  const handleEditPrewie = (node: DataNode, checked: boolean) => {
    if (!checked) {
      removeDeviceFromPrewie(node);
      return;
    }

    const indexOfDevice = devices.map(dev => dev.item_id).indexOf(node.itemId);
    if (indexOfDevice !== -1)
      setSelectedDevices(prev => [...prev, { ...devices[indexOfDevice] }]);
  };

  const handleSelectAll = () => setSelectedDevices([...devices]);
  const handleClear = () => setSelectedDevices([]);
  const handleFinish = (formData: FormData) => {
    const name = inputError.value?.trim();
    if (!name) { /// empty Name input
      setInputError(prev => ({ ...prev, msg: "* The Name field is required!" }));
      return;
    }

    const isDuplicate = storageGroups.some(sg =>
      sg.storage_group_id !== storageGroup?.storage_group_id &&
      sg.label?.trim().toLowerCase() === name.toLowerCase()
    );
    if (isDuplicate) {
      setInputError(prev => ({ ...prev, msg: "* Storage group with this name already exists!" }));
      return;
    }

    setShow(false);
    setCreatedFolderId(null);
    finish(formData, storageGroup?.storage_group_id);
  };

  const handleChangeName = ({ target: { value } }: React.ChangeEvent<HTMLInputElement>) => setInputError({ value: value });
  const formItems: FormItemProps[] = [
    {
      // key: "name",
      name: "name",
      initialValue: storageGroup ? storageGroup.label : "",
      rules: [
        GLOB.TitleCharactersValidatorRule,
      ],
      children: <Input
        placeholder="Name"
        className={inputError.msg ? "input-name input-error" : "input-name"}
        onChange={handleChangeName}
      />,
    },
    {
      // key: "desc",
      name: "desc",
      initialValue: storageGroup ? storageGroup.description : "",
      children: <Input placeholder="Description" className="input-desc" />,
    },
  ];

  return (
    <XmModal
      title={
        <div className="modal-header">
          <div>{formType == "NEW" ? "Create new storage group" : "Storage group " + storageGroup.label}</div>
        </div>
      }
      okText="Create"
      onOk={() => { sgForm.submit(); setCreatedFolderId(null); }}
      closable={false}
      open={show}
      onCancel={() => { setShow(false); setCreatedFolderId(null); }}
      footer={
        <div className="form-footer">
          <div className="error-msg">{inputError.msg}</div>
          <Space>
            <Button className="sg-btn" key="cancel-create-user" onClick={() => setShow(false)}>Cancel</Button>
            <Button disabled={!selectedDevices?.length} type="primary" className="sg-btn" form="sg-form" key="create-sg" htmlType="submit">Save</Button>
          </Space>
        </div>
      }
    >
      <Form
        autoComplete="off"
        onFinish={handleFinish}
        id="sg-form"
        className="storage-group-form"
        form={sgForm}
      >
        <div
        // className="form-input"
        >
          {formItems.map(item => (
            <Form.Item
              key={item.name as string}
              // noStyle={true}
              {...item}
            />
          ))}
        </div>
        <Row>
          <Col span={24}>
            <Form.Item labelCol={{ span: 7 }} wrapperCol={{ span: 16, offset: 1 }} label="Group Folder">
              <Form.Item>
                <FolderSelect isGroup initialValue={folders[1]} treeSelectProps={{ treeExpandedKeys: folderExpandedKeys, onTreeExpand: keys => setFolderExpandedKeys(keys), treeNodeLabelProp: 'fullPath' }} folders={folders} name='group_folder_id' rules={[{ required: true, message: 'Please select a storage folder' }]} />
              </Form.Item>
            </Form.Item>
          </Col>
        </Row>
        <SearchExpandTree selectedDevices={selectedDevices} handleEditPrewie={handleEditPrewie} deletedNode={deletedNode.current} />
        <Form.Item className="xm-preview-form-item" key="selected" name="selected">
          <Card
            className="xm-preview-form"
            title={
              <div className="prewie-header">
                <div className="prewie-header-title">Selection Preview</div>
                <div className="prewie-header-btns">
                  <Button className="sg-btn prewie-header-btn" onClick={handleSelectAll} >Select All</Button>
                  <Button className="sg-btn prewie-header-btn" onClick={handleClear} >Clear All</Button>
                </div>
              </div>
            }
          >
            {selectedDevices.length ?
              <ExpandPreview
                devices={selectedDevices}
                selectAble={false}
                showIcon={true}
                removeDeviceFromPrewie={removeDeviceFromPrewie}
              /> :
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} className="xm-preview-empty" />
            }
          </Card>
        </Form.Item>
      </Form>
    </XmModal>
  );
};

export default SgForm;
