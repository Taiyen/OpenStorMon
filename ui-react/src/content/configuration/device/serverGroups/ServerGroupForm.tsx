import { Button, Divider, Form, Input, Space, Spin } from "antd";

import { BasicResponseDTO } from "@dto/basicResponse.dto";
import { Item, ItemsResponseDTO } from "@dto/serverGroup.dto";
import { NamePath } from "antd/es/form/interface";
import { SafeKey } from "antd/es/table/interface";
import { AxiosError, AxiosResponse } from "axios";
import { useContext, useEffect, useMemo, useState } from "react";
import { XmSelect } from "src/component/select/XmSelect";
import { defaultRule } from "src/component/selectItems/XmRule";
import { EnableItemId, RuleGroup } from "src/component/selectItems/XmRuleList";
import { FolderSelect } from "src/content/configuration/cg/Columns";
import { isSameLabel, toFolderKey } from "src/content/configuration/FolderContextMenuBase";
import { getInitialExpandedFolderKeys, GroupFolderContextMenu, MenuDataNode } from "src/content/configuration/sg/GroupFolderContextMenu";
import { isClassGroupMode } from "src/data/Class";
import { useLatestRequest } from "src/hook/useLatestRequest";
import { Log } from "src/service/log.service";
import { GLOB } from "src/util/Glob";
import { postApi } from "src/util/apiCalls";
import { AddServerModal, SGroupItemsFormData } from "./AddServerModal";
import { postServerGroupApi, putServerGroupApi } from "./ServerGroupAPI";
import { ServerGroupContext } from "./ServerGroupContext";
import { ServerGroupFormContext } from "./ServerGroupFormContext";
import ServerPreview from "./comp/ServerPreview";

const formItemLayout = {
  labelCol: { span: 6 },
  wrapperCol: { span: 16 },
};

export interface SgroupFormData extends SGroupItemsFormData {
  label: string;
  description: string;
  servers: Item[];
  group_folder_id: string;
}

export interface ItemNode extends Item {
  previewDeleted: boolean;
  previewNew: boolean;
}

const LOAD_SERVERS_ERROR = "Failed to load servers!";

const ServerGroupForm = () => {

  const {
    setIsFormOpen,
    serverGroupInEdit,
    setServerGroupInEdit,
    serverGroups,
    setServerGroups,
    hwTypes,
    label: groupLabel,
    folders,
    setCreatedFolderId,
    createdFolderId
  } = useContext(ServerGroupContext);

  const [checkableServers, setCheckableServers] = useState<ItemNode[]>([]);
  const [requestItems, isLoadingItems] = useLatestRequest<AxiosResponse<ItemsResponseDTO>>();
  const [requestPreview, isLoadingPreview] = useLatestRequest<void>();
  const [form] = Form.useForm<SgroupFormData>();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [ruleGroup, setRuleGroup] = useState<RuleGroup>(defaultRule);
  const [selectedServers, setSelectedServers] = useState<ItemNode[]>([]);
  const [folderExpandedKeys, setFolderExpandedKeys] = useState<SafeKey[]>(
    () => getInitialExpandedFolderKeys(folders, serverGroupInEdit || {})[0]
  );

  const useClass = isClassGroupMode(hwTypes[0].class);

  const label = Form.useWatch("label", form);
  const description = Form.useWatch("description", form);
  const hwType = Form.useWatch("hw_type", form);

  const context = useMemo(() => ({
    isModalOpen,
    setIsModalOpen,
    checkableServers,
    setCheckableServers,
    setRuleGroup,
    selectedServers,
    setSelectedServers
  }), [isModalOpen, setIsModalOpen, checkableServers, setCheckableServers, setRuleGroup, selectedServers, setSelectedServers]);


  function addServers(): void {
    void form.validateFields();
    if (useClass || hwTypes.length === 1 || hwType) {
      setIsModalOpen(true);
    }
  }

  const isDuplicateLabel = (name: string, folderId: string) => {
    const folderKey = toFolderKey(folderId);
    const groupHwType = useClass || hwTypes.length === 1 ? hwTypes[0].hwType : form.getFieldValue("hw_type");
    return serverGroups.some(sg =>
      sg.server_group_id !== serverGroupInEdit?.server_group_id &&
      (useClass ? sg.class === hwTypes[0].class : sg.hw_type === groupHwType) &&
      toFolderKey(sg.group_folder_id) === folderKey &&
      isSameLabel(sg.label, name)
    );
  };

  const clean = () => {
    setServerGroupInEdit(null);
    setIsFormOpen(false);
    setCreatedFolderId(null);
    setIsLoading(false);
  };

  const onFinish = async () => {
    setIsLoading(true);
    const filteredServers = selectedServers.filter(s => !s.previewDeleted);
    void form.validateFields();

    if (!label?.length) {
      setIsLoading(false);
      return;
    }
    else if (!filteredServers.length) {
      form.setFields([{ name: "items" as NamePath, errors: ["Please select at least one item!"] }]);
      setIsLoading(false);
      return;
    }

    const group_folder_id = form.getFieldValue("group_folder_id");
    const group = group_folder_id && GLOB.userInfo.groups?.find(g => g.group_id === Number(group_folder_id));

    const serverGroup = {
      label: label,
      description: description,
      items: filteredServers.map(s => s.item_id),
      hw_type: useClass || hwTypes.length === 1 ? hwTypes[0].hwType : hwType,
      class: useClass ? hwTypes[0].class : undefined,
      group_folder_id: group_folder_id ? group_folder_id : null,
      group_id: group ? group.group_id : null
    };

    if (isDuplicateLabel(label, group_folder_id)) {
      setIsLoading(false);
      return;
    }

    try {
      const response = serverGroupInEdit
        ? await putServerGroupApi(serverGroup, serverGroupInEdit.server_group_id)
        : await postServerGroupApi(serverGroup);

      if (serverGroupInEdit) {
        setServerGroups((prev) => prev.map(sg => sg.server_group_id === response.server_group_id ? response : sg).sort((a, b) => a.label.localeCompare(b.label)));
      } else {
        setServerGroups((prev) => [...prev, response].sort((a, b) => a.label.localeCompare(b.label)));
      }

      Log.info(`${groupLabel} group ${label} saved.`);
      clean();
    } catch (error) {
      const axiosError = error as AxiosError<BasicResponseDTO>;
      console.error(axiosError);
      Log.error(`Problem occured while saving ${groupLabel} group.`, axiosError);
      setIsLoading(false);
    }
  };

  const getItem = () => {
    return hwTypes.length === 1 ? hwTypes[0] : useClass ? hwTypes[0] : hwTypes.find(t => t.hwType === hwType);
  };

  const getExcludeItems = async () => {
    const idMap: Record<string, boolean> = {};
    if (ruleGroup.exclude) {
      if (ruleGroup.exclude.regex) {
        const tmpHwType = getItem();
        const tmpFilterObject = {
          class: tmpHwType.class,
          hw_type: useClass ? undefined : tmpHwType.hwType,
          regex: ruleGroup.exclude.regex,
          subsystem: tmpHwType.subsystem,
          linuxExclude: true
        };
        const responseItems = await postApi<ItemsResponseDTO>(
          "/api/architecture/v1/preview",
          tmpFilterObject
        );
        for (const item of responseItems.data.data) {
          idMap[item.item_id] = true;
        }
      } else if (ruleGroup.exclude.items) {
        for (const item of ruleGroup.exclude.items) {
          idMap[item.item_id] = true;
        }
      }
    }
    return idMap;
  };

  const loadItems = async () => {
    const tmpHwType = getItem();
    const tmpFilterObject = {
      class: tmpHwType.class,
      hw_type: useClass ? undefined : tmpHwType.hwType,
      regex: [".*"],
      subsystem: tmpHwType.subsystem,
      linuxExclude: hwTypes[0].hwType === "linux" ? true : undefined
    };
    const responseItems = await requestItems(signal => postApi(
      "/api/architecture/v1/preview",
      tmpFilterObject,
      { signal }
    ), { errorMessage: LOAD_SERVERS_ERROR });
    if (!responseItems) return;

    setCheckableServers(responseItems.data.data.map(s => { return { ...s, previewDeleted: false, previewNew: false }; }));
  };

  const updateServersRegex = async () => {
    const tmpHwType = getItem();
    const tmpFilterObject = {
      class: tmpHwType.class,
      regex: ruleGroup.regex,
      hw_type: useClass ? undefined : tmpHwType.hwType,
      subsystem: tmpHwType.subsystem,
    };
    // the exclude preview inside updateServers is part of the same load, so its failure toasts the same way
    await requestPreview(async signal => {
      const responseItems = await postApi<ItemsResponseDTO>(
        "/api/architecture/v1/preview",
        tmpFilterObject,
        { signal }
      );
      await updateServers(responseItems.data.data);
    }, { errorMessage: LOAD_SERVERS_ERROR });
  };

  const updateServers = async (items: Item[] | EnableItemId[]) => {
    const excludeMap = await getExcludeItems();
    const addIdsMap: Record<string, "new" | "old"> = {};
    items.filter(item => !excludeMap[item.item_id]).forEach((it: Item | EnableItemId) => addIdsMap[it.item_id] = "new");
    selectedServers.forEach(it => {
      it.previewNew ? addIdsMap[it.item_id] = "new" : addIdsMap[it.item_id] = "old";
    });

    const inItemSelect: Record<string, boolean> = {};
    for (const item of items) {
      inItemSelect[item.item_id] = true;
    }

    setSelectedServers(checkableServers.filter(it => addIdsMap[it.item_id]).map((it): ItemNode => {
      return inItemSelect[it.item_id] ? (
        addIdsMap[it.item_id] === "new"
          ? {
            ...it,
            previewDeleted: false,
            previewNew: true,
          }
          : {
            ...it,
            previewDeleted: false,
            previewNew: false
          }
      ) : {
        ...it,
        previewDeleted: true,
        previewNew: false
      };
    }
    ).sort((a, b) => a.label.localeCompare(b.label)));
  };

  useEffect(() => {

    if (ruleGroup?.items?.length) {
      void updateServers(ruleGroup.items);

    } else if (ruleGroup?.regex) {
      void updateServersRegex();
    }

  }, [ruleGroup]);

  useEffect(() => {
    void loadItems();
  }, [hwType]);


  useEffect(() => {
    if (serverGroupInEdit?.items) {
      if (serverGroupInEdit) {
        setSelectedServers(serverGroupInEdit.items.map(s => { return { ...s, previewDeleted: false, previewNew: false }; }));
      }
    }
  }, []);

  useEffect(() => {
    if (createdFolderId) {
      form.setFieldValue('group_folder_id', createdFolderId);
      setFolderExpandedKeys(getInitialExpandedFolderKeys(folders, { group_folder_id: createdFolderId })[0]);
    }
  }, [createdFolderId]);

  // Check if the currently selected folder still exists when folders change
  useEffect(() => {
    const currentFolderId = form.getFieldValue('group_folder_id');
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
        const defaultFolder = serverGroupInEdit?.group_id ? "/" + folders.find(folder => folder.group_id === serverGroupInEdit.group_id)?.label : GroupFolderContextMenu.ROOT;
        form.setFieldValue('group_folder_id', defaultFolder);
      }
    }
  }, [folders, form]);

  return (
    <Spin spinning={isLoading}>
      <Divider className='xm-server-group-form-divider' titlePlacement='left' plain>
        {groupLabel} Group
      </Divider>
      <ServerGroupFormContext.Provider value={context}>
        <Form
          initialValues={serverGroupInEdit || null}
          {...formItemLayout}
          className='xm-server-group-form'
          form={form}
        >
          <Form.Item
            key={"label"}
            name={"label"}
            label="Group Name"
            dependencies={["group_folder_id", "hw_type"]}
            rules={[
              { required: true, message: `Please enter ${groupLabel} group name!` },
              {
                validator: (_, value: string) => value && isDuplicateLabel(value, form.getFieldValue("group_folder_id"))
                  ? Promise.reject(new Error("Group with this name already exists in this folder!"))
                  : Promise.resolve()
              }
            ]}
          >
            <Input allowClear maxLength={70} />
          </Form.Item>
          <Form.Item label="Menu Folder">
            <FolderSelect isGroup initialValue={folders[0]} treeSelectProps={{ treeNodeLabelProp: 'fullPath', treeExpandedKeys: folderExpandedKeys, onTreeExpand: keys => setFolderExpandedKeys(keys) }} folders={folders} name='group_folder_id' rules={[{ required: true, message: 'Please select folder' }]} />
          </Form.Item>
          <Form.Item
            name={"description"}
            key={"description"}
            label="Description"
          >
            <Input allowClear maxLength={255} />
          </Form.Item>
          {hwTypes.length > 1 && !hwTypes[0].class &&

            <Form.Item
              className='xm-exporter-form-item'
              label='HW type'
              name='hw_type'
              rules={[{ required: true, message: "Please select HW type!" }]}
            >
              <XmSelect
                placeholder='Select HW type'
                allowClear
                showSearch
                options={hwTypes.map((obj) => ({ label: obj.hwType, value: obj.hwType }))}
                ignoreReadonly
              />
            </Form.Item>
          }
          <Form.Item
            name={"items"}
            key={"items"}
            wrapperCol={{ offset: 6 }}
          >
            <Button onClick={addServers} loading={isLoadingItems}>Add Items</Button>
          </Form.Item>
          <Divider className='xm-server-group-form-divider' titlePlacement='left' plain />
          <Spin spinning={isLoadingPreview}>
            <ServerPreview />
          </Spin>
          <Form.Item wrapperCol={{ span: 24 }} style={{ marginBottom: 0 }}>
            <Space size={10} style={{ float: 'right' }}>
              <Button onClick={clean} htmlType='button'>
                Cancel
              </Button>
              <Button type='primary' onClick={onFinish} >
                Save
              </Button>
            </Space>
          </Form.Item>
        </Form>
        {isModalOpen &&
          <AddServerModal hwType={getItem()} items={selectedServers} />
        }
      </ServerGroupFormContext.Provider>
    </Spin>
  );
};

export default ServerGroupForm;