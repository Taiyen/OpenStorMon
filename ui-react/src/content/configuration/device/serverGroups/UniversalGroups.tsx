import { LeftOutlined } from "@ant-design/icons";
import { Item, ServerGroup } from "@dto/serverGroup.dto";
import { GroupGroupsFolderResponseDTO, GroupsFolderResponseDTO } from "@dto/storageGroups.dto";
import { UniversalGroupHwInfo } from "@dto/universalGroupHwInfo.dto";
import { Spin } from "antd";
import TabPane from "antd/lib/tabs/TabPane";
import axios from "axios";
import { createContext, useEffect, useMemo, useRef, useState } from "react";
import { useAppGlobStore } from "src/appGlobalStore";
import XmTabsSticky from "src/component/stickyTab/XmTabsSticky";
import { ContextState, MenuDataNode } from "src/content/configuration/FolderContextMenuBase";
import { foldersToDataNodes, GroupFolderContextMenu } from "src/content/configuration/sg/GroupFolderContextMenu";
import { API_URL } from "src/data/Api";
import { isClassGroupMode } from "src/data/Class";
import { MenuNode } from "src/model/MenuNode";
import { getServerGroupsApi } from "./ServerGroupAPI";
import { ServerGroupContext } from "./ServerGroupContext";
import ServerGroupEdit from "./ServerGroupEdit";
import "./ServerGroupForm.less";
import ServerGroupTable from "./ServerGroupTable";


interface GroupProps {
    hwTypes: UniversalGroupHwInfo[],
    label: string;
    isTab?: boolean;
}

export const FoldersContext = createContext<{ folders: MenuDataNode[]; }>(undefined);

const UniversalGroups = ({ hwTypes, label, isTab = false }: GroupProps) => {

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [servers, setServers] = useState<Item[]>([]);
    const [serverGroups, setServerGroups] = useState<ServerGroup[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [serverGroupInEdit, setServerGroupInEdit] = useState<ServerGroup>(null);
    const [firstLoad, setFirstLoad] = useState(false);
    const [folders, setFolders] = useState<MenuDataNode[]>();
    const [createdFolderId, setCreatedFolderId] = useState<string>();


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
            undefined,
            {
                class: hwTypes.length > 1 ? hwTypes[0].class : undefined,
                hw_type: hwTypes.length > 1 ? undefined : hwTypes[0].hwType
            }
        )
    );

    useEffect(() => {
        contextMenu.current.getState = () => ({ folders });
    }, [folders]);

    useEffect(() => {
        contextMenu.current.onFolderCreated = (id) => setCreatedFolderId(id);
    }, []);

    const fetchFolders = async () => {
        const params = {
            class: hwTypes.length > 1 ? hwTypes[0].class : undefined,
            hw_type: hwTypes.length > 1 ? undefined : hwTypes[0].hwType
        };
        const { data: { data: folders } } = await axios.get<GroupsFolderResponseDTO>(API_URL.GROUPS_FOLDERS, {
            params
        });
        const { data: { data: groupFolders } } = await axios.get<GroupGroupsFolderResponseDTO>(API_URL.GROUPS_FOLDERS + '/groups', {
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

    const onTabClick = (key: string) => {
        if (key === "1") {
            setIsFormOpen(false);
        }
    };

    const loadItems = async () => {
        setIsLoading(true);
        try {
            const serverGroups = await getServerGroupsApi(hwTypes.map(h => h.hwType).join(","), isClassGroupMode(hwTypes[0].class) ? hwTypes[0].class : undefined);
            setServerGroups(serverGroups);
            await fetchFolders();
        } catch (error) {
            console.error(error);
        }
        setIsLoading(false);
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
                {isTab ?
                    <XmTabsSticky
                        defaultActiveKey='1'
                        onTabClick={onTabClick}
                    >
                        <TabPane
                            tab={
                                isFormOpen
                                    ? <>
                                        <LeftOutlined />
                                        <span>{label} Groups</span>
                                    </>
                                    : label + ' Groups'
                            }
                            key="1"
                        >
                            {isFormOpen ? <ServerGroupEdit /> : <ServerGroupTable />}
                        </TabPane>
                    </XmTabsSticky>
                    : isFormOpen ? <ServerGroupEdit /> : <ServerGroupTable />
                }
            </ServerGroupContext.Provider>
        </Spin>
    );
};

export default UniversalGroups;