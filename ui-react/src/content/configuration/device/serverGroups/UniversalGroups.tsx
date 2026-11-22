import { Item, ServerGroup } from "@dto/serverGroup.dto";
import { GroupGroupsFolderResponseDTO, GroupsFolderResponseDTO } from "@dto/storageGroups.dto";
import { UniversalGroupHwInfo } from "@dto/universalGroupHwInfo.dto";
import { Spin } from "antd";
import { createContext, useEffect, useMemo, useRef, useState } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import { collectFolderIds, ContextState, findFolder, MenuDataNode } from "src/content/configuration/FolderContextMenuBase";
import { foldersToDataNodes, GroupFolderContextMenu } from "src/content/configuration/sg/GroupFolderContextMenu";
import { API_URL } from "src/data/Api";
import { isClassGroupMode } from "src/data/Class";
import { useLatestRequest } from "src/hook/useLatestRequest";
import { MenuNode } from "src/model/MenuNode";
import { getApi } from "src/util/apiCalls";
import { getServerGroupsApi } from "./ServerGroupAPI";
import { ServerGroupContext } from "./ServerGroupContext";
import ServerGroupEdit from "./ServerGroupEdit";
import "./ServerGroupForm.less";
import ServerGroupTable from "./ServerGroupTable";


interface GroupProps {
    hwTypes: UniversalGroupHwInfo[],
    label: string;
}

export const FoldersContext = createContext<{ folders: MenuDataNode[]; }>(undefined);

const UniversalGroups = ({ hwTypes, label }: GroupProps) => {
    // Class-mode groups (LAN, tape) are listed, saved and foldered by class, not by the first hw type.
    const [{ class: cls, hwType }] = hwTypes;
    const scope = isClassGroupMode(cls) ? { class: cls, hw_type: undefined } : { class: undefined, hw_type: hwType };

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [servers, setServers] = useState<Item[]>([]);
    const [serverGroups, setServerGroups] = useState<ServerGroup[]>([]);
    const [serverGroupInEdit, setServerGroupInEdit] = useState<ServerGroup>(null);
    const [firstLoad, setFirstLoad] = useState(false);
    const [folders, setFolders] = useState<MenuDataNode[]>();
    const [createdFolderId, setCreatedFolderId] = useState<string>();
    const [deletedFolderIds, setDeletedFolderIds] = useState<string[]>([]);
    const [requestLoad, isLoading] = useLatestRequest<void>();


    const context = useMemo(() => (
        {
            isFormOpen,
            setIsFormOpen,
            servers,
            setServers,
            serverGroups,
            setServerGroups,
            serverGroupInEdit,
            setServerGroupInEdit,
            hwTypes,
            label,
            folders,
            setCreatedFolderId,
            createdFolderId
        }
    ), [isFormOpen, setIsFormOpen, servers, setServers, serverGroups, setServerGroups, serverGroupInEdit, setServerGroupInEdit, hwTypes, label, folders, createdFolderId]);

    const contextMenu = useRef<GroupFolderContextMenu>(
        new GroupFolderContextMenu(
            () => ({ folders }),
            ({ folders }: ContextState) => setFolders(folders),
            item => {
                const fresh = findFolder(contextMenu.current.getState().folders, item.key) ?? item;
                const ids = collectFolderIds(fresh);
                setDeletedFolderIds(prev => [...prev, ...ids]);
                setServerGroups(prev => prev.filter(sg => !ids.includes(sg.group_folder_id)));
            },
            scope
        )
    );

    useEffect(() => {
        contextMenu.current.getState = () => ({ folders });
    }, [folders]);

    useEffect(() => {
        if (serverGroupInEdit && deletedFolderIds.includes(serverGroupInEdit.group_folder_id))
            setIsFormOpen(false);
    }, [deletedFolderIds, serverGroupInEdit]);

    useEffect(() => {
        contextMenu.current.onFolderCreated = (id) => setCreatedFolderId(id);
    }, []);

    const fetchFolders = async (signal: AbortSignal) => {
        const params = scope;
        const { data: { data: folders } } = await getApi<GroupsFolderResponseDTO>(API_URL.GROUPS_FOLDERS, signal, {
            params
        });
        const { data: { data: groupFolders } } = await getApi<GroupGroupsFolderResponseDTO>(API_URL.GROUPS_FOLDERS + '/groups', signal, {
            params
        });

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
                title: <div>------------------ Personal Groups -----------------</div>
            },
            ...personalFolderMenu,
            {
                key: MenuNode.GROUPS_DIVIDER_KEY, value: MenuNode.GROUPS_DIVIDER_KEY, itemId: MenuNode.GROUPS_DIVIDER_KEY, disabled: true,
                title: <div>------------------- Shared Groups ------------------</div>
            },
            ...groupFolderMenu
        ]);

    };

    const loadItems = async () => {
        await requestLoad(async signal => {
            const serverGroups = await getServerGroupsApi(hwTypes.map(h => h.hwType).join(","), scope.class, { signal });
            setServerGroups(serverGroups);
            await fetchFolders(signal);
        });
    };

    useEffect(() => {
        if (firstLoad && !isFormOpen) {
            void loadItems();
            const lm = useAppGlobStore.getState().leftMenu;
            if (lm?.url) useAppGlobStore.setState({ leftMenu: { ...lm, children: null } });
        }
        if (!isFormOpen) {
            setServerGroupInEdit(null);
        }
    }, [isFormOpen]);

    useEffect(() => {
        void loadItems();
        setFirstLoad(true);
    }, []);

    return (
        <Spin spinning={isLoading}>
            <ServerGroupContext.Provider
                value={context}
            >
                {isFormOpen ? <ServerGroupEdit /> : <ServerGroupTable />}
            </ServerGroupContext.Provider>
        </Spin>
    );
};

export default UniversalGroups;