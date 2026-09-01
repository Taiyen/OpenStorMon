import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { Device, DevicesResponseDTO, GroupGroupsFolderResponseDTO, GroupsFolderResponseDTO, StorageGroup, StorageGroupDTO, StorageGroupResponseDTO, StorageGroupsResponseDTO } from "@dto/storageGroups.dto";
import axios, { AxiosError } from 'axios';
import { createContext, Dispatch, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { API_URL } from "src/data/Api";
import { MenuNode } from 'src/model/MenuNode';
import { GLOB } from 'src/util/Glob';
import { postApi, putApi } from 'src/util/apiCalls';
import { Log } from "../../../service/log.service";
import { MenuDataNode } from '../cg/CustomFolderContextMenu';
import { ContextState, foldersToDataNodes, GroupFolderContextMenu } from './GroupFolderContextMenu';
import SgTable from './SgTable';
import SgForm from './form/SgForm';
import { FormData } from "./interface";

export const enum act {
  fetchSG = "fetch-storage-groups",
  fetchDevice = "fetch-devices",
  reload = "relode-data",
  loaded = "stop-loading",
  formOpen = "open-form",
  formClose = "close-form",
  deleteOpen = "open-delete",
  deleteClose = "close-delete"
}

interface ContextSGProp {
  storageGroups: StorageGroup[],
  devices: Device[],
  loading: boolean,
  folders: MenuDataNode[],
  setStorageGroups: Dispatch<React.SetStateAction<StorageGroup[]>>;
  dispatch: (action: { type: act, payload?: { sg?: StorageGroup, formType?: Parameters<typeof SgForm>['0']['formType']; }; }) => void;
  setCreatedFolderId: Dispatch<React.SetStateAction<string>>;
  createdFolderId?: string;
}

export const ContextSG = createContext<ContextSGProp>(null);

interface FormParms {
  show: boolean;
  sg?: StorageGroup;
  formType?: Parameters<typeof SgForm>['0']['formType'];
}

interface InitState {
  loading: boolean;
  reload: boolean;
  fetchSG: boolean;
  fetchDevice: boolean;
  sgForm: FormParms;
  remove: StorageGroup;
}

const initialState: InitState = {
  loading: true,
  reload: false,
  fetchSG: false,
  fetchDevice: false,
  sgForm: { show: false },
  remove: null
};

interface DispatchParms {
  type: act;
  payload?: { sg: StorageGroup, formType?: "NEW" | "EDIT"; };
}

const reducer = (state: InitState, action: DispatchParms) => {
  switch (action.type) {
    case act.reload: // fetch data and refresh comp
      return {
        ...state,
        reload: !state.reload,
        loading: true,
      };
    case act.loaded: // stop spinnig animation
      return {
        ...state,
        loading: false
      };
    case act.formOpen:
      return {
        ...state,
        sgForm: { show: true, sg: action.payload.sg, formType: action.payload.formType }
      };
    case act.formClose:
      return {
        ...state,
        sgForm: { show: false }
      };
    case act.deleteOpen:
      return {
        ...state,
        remove: action.payload.sg
      };
    case act.deleteClose:
      return {
        ...state,
        remove: null
      };
    default:
      return state;
  }
};

interface Data<P> extends BasicResponseDTO {
  data: P[];
}

export const FoldersContext = createContext<{ folders: MenuDataNode[]; }>(undefined);

const getData = async function <P, T extends Data<P>>(set: React.Dispatch<React.SetStateAction<P[]>>, url: string, error: string) {
  await axios.get<T>(url).then(
    ({ data: { data } }) => set(data),
    (reason: AxiosError) => Log.error(error, reason)
  );
};

const StorageGroups = () => {
  const [storageGroups, setStorageGroups] = useState<StorageGroup[]>([]);
  const sortedStorageGroups = useMemo(
    () => [...storageGroups].sort((a, b) => a.label.localeCompare(b.label)),
    [storageGroups]
  );
  const [devices, setDevices] = useState<Device[]>([]);
  const [folders, setFolders] = useState<MenuDataNode[]>();
  const [createdFolderId, setCreatedFolderId] = useState<string>();
  const [{ reload, loading, fetchSG, fetchDevice, sgForm, remove }, dispatch] = useReducer(reducer, initialState);
  const isMounted = useRef(false); /// prevents runnning useEffects when component did mount

  const contextMenu = useRef<GroupFolderContextMenu>(
    new GroupFolderContextMenu(
      () => ({ folders }),
      ({ folders }: ContextState) => setFolders(folders),
      undefined,
      { class: 'storage' }
    )
  );

  useEffect(() => {
    contextMenu.current.getState = () => ({ folders });
  }, [folders]);

  useEffect(() => {
    contextMenu.current.onFolderCreated = (id) => setCreatedFolderId(id);
  }, []);

  const getSGs = () => getData<StorageGroup, StorageGroupsResponseDTO>(setStorageGroups, '/api/storage_group/v1', "Get storage group failed");
  const getDevices = () => getData<Device, DevicesResponseDTO>(setDevices, '/api/architecture/v1/items?subsystem=device&class=storage', "Get devices failed");

  const fetchFolders = async () => {
    const params = { class: 'storage' };
    const { data: { data: folders } } = await axios.get<GroupsFolderResponseDTO>(API_URL.GROUPS_FOLDERS, { params });
    const { data: { data: groupFolders } } = await axios.get<GroupGroupsFolderResponseDTO>(API_URL.GROUPS_FOLDERS + '/groups', { params });

    const personalFolderMenu = foldersToDataNodes([{ group_folder_id: GroupFolderContextMenu.ROOT, label: '/', children: folders }], '', contextMenu);
    const groupFolderMenu: MenuDataNode[] = groupFolders.map(gcgf => {
      const mdn: MenuDataNode = {
        ...gcgf, key: gcgf.group_id + '', value: gcgf.group_id + '', titleText: gcgf.label, fullPath: gcgf.label,
        children: foldersToDataNodes(gcgf.children, gcgf.label, contextMenu)
      };
      mdn.title = contextMenu.current.createLabel(mdn);
      return mdn;
    });
    setFolders([
      {
        key: MenuNode.GROUPS_DIVIDER_KEY + "-personal", value: MenuNode.GROUPS_DIVIDER_KEY + "-personal", itemId: MenuNode.GROUPS_DIVIDER_KEY + "-personal", disabled: true,
        title: <div>------------- Personal Storage Groups ------------</div>
      },
      ...personalFolderMenu,
      {
        key: MenuNode.GROUPS_DIVIDER_KEY, value: MenuNode.GROUPS_DIVIDER_KEY, itemId: MenuNode.GROUPS_DIVIDER_KEY, disabled: true,
        title: <div>-------------- Shared Storage Groups -------------</div>
      },
      ...groupFolderMenu
    ]);

  };
  const fetchData = async (get: () => Promise<void>) => {
    if (isMounted.current)
      await get();

    dispatch({ type: act.loaded });
  };

  // fetch all data when component mount
  useEffect(() => {
    void Promise.all([getSGs(), getDevices(), fetchFolders()]).finally(() => {
      dispatch({ type: act.loaded });
      if (!isMounted.current)
        isMounted.current = true;
    });
  }, [reload]);

  // fetch storage groups
  useEffect(() => {
    void fetchData(getSGs);
  }, [fetchSG]);

  // fetch devices
  useEffect(() => {
    void fetchData(getDevices);
  }, [fetchDevice]);

  const addNewSG = (formData: FormData) => {
    const deviceIds = formData.selected.map(({ item_id }) => item_id);
    const group = formData.group_folder_id && GLOB.userInfo.groups?.find(g => g.group_id === Number(formData.group_folder_id));
    postApi<StorageGroupResponseDTO, StorageGroupDTO>("/api/storage_group/v1", {
      label: formData.name,
      description: formData.desc,
      devices: deviceIds,
      group_id: group?.group_id,
      group_folder_id: formData.group_folder_id || null,
    }).then(
      () => {
        void GLOB.menuService.reloadStorageGroups();
        dispatch({ type: act.reload });
      },
      (reason: AxiosError) => Log.error("Failed to create storage group", reason)
    );
  };

  const editSG = (formData: FormData, sgId: string) => {
    const deviceIds = formData.selected.map(({ item_id }) => item_id);
    const group = formData.group_folder_id && GLOB.userInfo.groups?.find(g => g.group_id === Number(formData.group_folder_id));
    const onResolved = () => {
      const menu = GLOB.menuService.storagesBy.group.children;
      const found = menu.find(mn => mn.itemId === sgId);
      if (found)
        found.title = found.titleText = formData.name;
      void GLOB.menuService.reloadStorageGroups();
      dispatch({ type: act.reload });
    };

    putApi<StorageGroupResponseDTO, StorageGroupDTO>(`/api/storage_group/v1/${sgId}`, {
      label: formData.name,
      description: formData.desc,
      devices: deviceIds,
      group_id: group?.group_id || null,
      group_folder_id: formData.group_folder_id || null,
    }).then(
      onResolved,
      (reason: AxiosError) => Log.error(`Failed to edit storage group with id ${sgId}`, reason)
    );
  };

  const removeSG = (storage_group_id: string) => {
    function onResolve() {
      const menu = GLOB.menuService.storagesBy.group.children;
      menu.splice(menu.findIndex(mn => mn.itemId === storage_group_id), 1);
      dispatch({ type: act.reload });
    }

    axios.delete(`/api/storage_group/v1/${storage_group_id}`).then(
      onResolve,
      (reason: AxiosError) => Log.error(`Failed to delete storage group with id ${storage_group_id}`, reason)
    );
  };

  const contextValue = useMemo<ContextSGProp>(
    () => ({ storageGroups: sortedStorageGroups, devices, loading, dispatch, folders, setStorageGroups, setCreatedFolderId, createdFolderId }),
    [sortedStorageGroups, devices, loading, folders, createdFolderId]
  );

  return (
    <ContextSG.Provider value={contextValue}>
      <SgTable remove={removeSG} />
      {sgForm.show && <SgForm folders={folders} storageGroup={sgForm.sg ? sgForm.sg : null} formType={sgForm.formType} finish={sgForm.formType === "NEW" ? addNewSG : editSG} />}
    </ContextSG.Provider>
  );
};

export default StorageGroups;