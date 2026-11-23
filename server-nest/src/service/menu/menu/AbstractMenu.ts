import { MenuFolder, MenuItem, MenuLink, Newable } from "@dto/menuResponse.dto";
import { Page, Metric, MetricAggregate, ChartType, StartEnd } from "@dto/pageResponse.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { HostCfg } from "@entity/hostcfg.entity";
import { ItemProperty } from "@entity/itemProperty.entity";
import { ItemRelation } from "@entity/itemRelation.entity";
import { ObjectItem } from "@entity/objectItem.entity";
import { ServerGroup } from "@entity/serverGroup.entity";
import { ServerGroupItems } from "@entity/serverGroupItems.entity";
import { User } from "@xormon/service/users/User";
import { Request } from 'express';
import { Any, In, Not } from "typeorm";
import { GroupFolder } from "@entity/groupFolder.entity";
import { Group } from "@entity/group.entity";
import { ConfigurationTable } from "./ConfigurationTable";
import { Table } from "./Table";

export function groupedItemId(itemId: string, group_id?: string): string {
    return group_id ? itemId + '&group_id=' + group_id : itemId;
}

export class AbstractFolder {
    hwType: string;
    children?: Array<MenuItem>;
    subsystem: string;
    itemId: string;
    protected request?: Request;
    subRootFolders: Newable<AbstractFolder>[] = [];
    group_id?: string;
    discardGroupFolders: boolean = false;

    //lets getpath skip same item-id level of folders
    isParentId: boolean = false;

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);
    serverGroupItemsRepository = getDataSource().getRepository(ServerGroupItems);
    serverGroupRepository = getDataSource().getRepository(ServerGroup);

    constructor(itemId?: string, request?: Request, group_id?: string, discardGroupFolders: boolean = false) {
        this.itemId = itemId;
        this.request = request;
        this.group_id = group_id;
        this.discardGroupFolders = discardGroupFolders;
    }

    setItemId(itemId: string) {
        this.itemId = itemId;
    }

    setRequest(request: Request) {
        this.request = request;
    }

    groupedItemId(itemId: string): string {
        return groupedItemId(itemId, this.group_id);
    }

    async fetchItemChildren(subsystem: string) {
        return await this.itemRelationsRepository.find({
            where: {
                parent: this.itemId.toString(),
                _child: {
                    subsystem: subsystem
                }
            },
            relations: {
                _child: true
            }
        });
    }

    async getPath(parentIds: string[], group_id?: string, subsystem?: string): Promise<Array<MenuItem>> {
        const children = await this.getChildren();
        ///console.log(`[AbstractFolder.getPath] subRootFolders: ${this.subRootFolders}`);

        for (const child of children) {

            if (child._new) {
                //console.log(child._new);
                const child_id = parentIds.find((v) => v === child.itemId);
                if (child_id || child.itemId === "true") {
                    if (this.isParentId && !child.subsystem.includes(subsystem)) {
                        continue;
                    }
                    child.children = new child._new(child_id)["getPath"](parentIds, group_id, subsystem);
                } else if (this.subRootFolders.includes(child._new)) {
                    child.children = new child._new(child_id)["getPath"](parentIds, group_id, subsystem);
                }
            }
        }
        for (const child of children) {
            if (child.children) {
                child.children = await child.children;
            }
        }
        return children;
    }
    async getChildren(request?: Request, group_id?: string): Promise<Array<MenuItem>> {
        return null;
    }

    async getRootGroupFolders<T extends AbstractFolder>(subsystem: string, groupFolder: Newable<T>, discardGroupFolders: boolean = false): Promise<{ menuItems: Array<MenuItem>, items: ObjectItem[]; }> {
        const menuItems: Array<MenuItem> = [];
        const user = this.request ? await User.getUserByRequest(this.request) : null;

        if (discardGroupFolders) {
            return {
                menuItems, items: await this.objectItemsRepository.findBy({
                    hw_type: this.hwType,
                    subsystem: subsystem,
                })
            };
        }
        const sgItems = user
            ? (await this.serverGroupItemsRepository.find({
                where: {
                    _server_group: {
                        user_id: user.user_id,
                        hw_type: this.hwType
                    },
                    isPrimary: true
                },
                relations: {
                    _server_group: true
                }
            })).map(sg => sg.item_id)
            : [];
        let items = await this.objectItemsRepository.findBy({
            hw_type: this.hwType,
            subsystem: subsystem,
            item_id: Not(Any(sgItems))
        });

        if (user) {
            let serverGroups = await this.serverGroupRepository.find({
                where: { user_id: user.user_id, hw_type: this.hwType },
                relations: {
                    server_group_items: true
                }
            }
            );
            if (serverGroups.length) {
                for (const group of serverGroups.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))) {
                    if (group && group?.server_group_items.length) {
                        let path = this.hwType + '/group?ids=' + group.server_group_id;
                        menuItems.push(new MenuFolder(group.label, path, this.hwType, 'group', group.server_group_id, groupFolder));
                    }
                }
            }
        }
        return { menuItems, items };
    }
}

export class StorAbstractFolder extends AbstractFolder {

    hostCfgRepository = getDataSource().getRepository(HostCfg);

    constructor(hwType: string, subsystem?: string, itemId?: string, request?: Request, group_id?: string, discardGroupFolders: boolean = false) {
        super(itemId, request, group_id, discardGroupFolders);
        this.hwType = hwType;
        this.subsystem = subsystem;
    }

    async getPath(parentIds: string[]): Promise<Array<MenuItem>> {
        if (!this.hwType) {
            const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
            this.hwType = item.hw_type;
        }
        const children = await this.getChildren();
        for (const child of children) {

            if (child._new) {
                const child_id = parentIds.find((v) => v === child.itemId);
                if (child_id || child.itemId === "true") {
                    let subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem
                    child.children = new child._new(this.hwType, subsys, child_id)["getPath"](parentIds);
                }
            }
            for (const child of children) {
                if (child.children) {
                    child.children = await child.children;
                }
            }
        }
        return children;
    }
}

export class AbstractPage {
    hwType: string;
    page: Page;
    withItemId: boolean = false;
    rootFolder: Newable<AbstractFolder>;
    public customStartEnd?: StartEnd;

    constructor(
        public itemId: string,
        public request: Request,
        public group_id?: string
    ) { };

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);
    itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

    setDateRange(start: number, end: number, timezone?: string): void {
        this.customStartEnd = { start, end, timezone };
    }

    async getPath() {
        const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
        const parents = this.itemId ? await this.objectItemsRepository.find({
            relations: {
                children: true
            },
            where: {
                children: {
                    child: this.itemId
                },
                subsystem: Not("group")
            }
        }) : [];

        const parentIds = parents.map(item => item.item_id);
        if (this.group_id) {
            parentIds.push(this.group_id);
        }
        if (this.withItemId) {
            parentIds.push(this.itemId);
        }

        const folder = new this.rootFolder(this.hwType, null, this.itemId);
        folder.setItemId(this.itemId);
        folder.setRequest(this.request);
        const path = await folder.getPath(parentIds, this.group_id, item.subsystem);

        return path;
    }

    configTable(itemIds: string[], properties?: string[], parentSubsystems?: string[]): ConfigurationTable {
        return new ConfigurationTable(itemIds, properties, parentSubsystems).setGroup(this.group_id);
    }

    table(): Table {
        return new Table().setGroup(this.group_id);
    }

    async fetchChildrenBySubsystem(subsystem: string | string[], includeProperties: boolean = false) {
        return await this.objectItemsRepository.find({
            where: {
                subsystem: Array.isArray(subsystem) ? In(subsystem) : subsystem,
                parents: {
                    parent: this.itemId
                }
            },
            relations: includeProperties ? { properties: true } : undefined
        });
    }
}

export class StorAbstractPage extends AbstractPage {
    type: string;
    withItemId: boolean = true;
    rootFolder: Newable<StorAbstractFolder>;

    constructor(
        hwType: string,
        type?: string,
        itemId?: string,
        request?: Request,
        group_id?: string
    ) {
        super(itemId, request, group_id);
        this.hwType = hwType ? hwType.toLowerCase() : undefined;
        this.type = type;
        this.itemId = itemId;
        this.request = request;
    };

    hostCfgRepository = getDataSource().getRepository(HostCfg);

    async getPath() {
        const parents = this.itemId ? await this.objectItemsRepository.find({
            relations: {
                children: true
            },
            where: {
                children: {
                    child: this.itemId
                }
            }
        }) : [];

        const parentIds = parents.map(item => item.item_id);
        if (this.withItemId && this.itemId) {
            parentIds.push(this.itemId);
        }
        const folder = new this.rootFolder(this.hwType, null, this.itemId);
        folder.setItemId(this.itemId);
        folder.setRequest(this.request);
        const path = await folder.getPath(parentIds);
        return path;
    }
}


export class UniversalGroupAbstractPage extends AbstractPage {
    rootFolder: Newable<StorUniversalGroupAbstractFolder> | Newable<UniversalGroupAbstractFolder>;
    groupItemsRepository = getDataSource().getRepository(ServerGroupItems);

    async getPath() {

        const parents = this.itemId ? await this.objectItemsRepository.find({
            relations: {
                children: true
            },
            where: {
                children: {
                    child: this.itemId
                },
                subsystem: Not("group")
            }
        }) : [];

        const user = !this.group_id && this.request ? await User.getUserByRequest(this.request, true) : null;
        const hideGroupedItems = user?.configuration?.hideGroupedItems ?? true;
        if (!this.group_id && hideGroupedItems) {
            const userGroupIds = user?.groups?.map(g => g.group_id) ?? [];
            const firstGroup = (await this.groupItemsRepository.findOneBy(user ? [
                { item_id: this.itemId, _server_group: { user_id: user.user_id } },
                ...(userGroupIds.length ? [{ item_id: this.itemId, _server_group: { group_id: In(userGroupIds) } }] : []),
            ] : { item_id: this.itemId }));
            if (firstGroup) {
                this.group_id = firstGroup.server_group_id;
            }
        }

        let parentIds = parents.map(item => item.item_id);

        if (this.group_id) {
            parentIds.push(this.group_id);
        }

        if (this.withItemId && this.itemId) {
            parentIds.push(this.itemId);
        }

        if (this.itemId?.startsWith("nohmc_")) {
            const lparServerMiddlePart = this.itemId.split("_");
            if (lparServerMiddlePart.length >= 2) {
                parentIds.push(lparServerMiddlePart[1]);
            }
        }

        const folder = new this.rootFolder(this.hwType, null, this.itemId);
        folder.setItemId(this.itemId);
        folder.setRequest(this.request);
        const path = await folder.getPath(parentIds, this.group_id);

        return path;
    }
}

export class UniversalGroupStorAbstractPage extends StorAbstractPage {

    groupItemsRepository = getDataSource().getRepository(ServerGroupItems);
    rootFolder: Newable<StorUniversalGroupAbstractFolder>;

    async getPath() {


        const parents = await this.objectItemsRepository.find({
            relations: {
                children: true
            },
            where: {
                children: {
                    child: this.itemId
                }
            }
        })

        if (!this.group_id) {
            const firstGroup = (await this.groupItemsRepository.findOneBy({
                item_id: this.itemId
            }));
            if (firstGroup) {
                this.group_id = firstGroup.server_group_id;
            }
        }

        let parentIds = parents.map(item => item.item_id);

        if (this.group_id) {
            parentIds.push(this.group_id);
        }

        if (this.withItemId) {
            parentIds.push(this.itemId);
        }
        const folder = new this.rootFolder(this.hwType, null, this.itemId, this.request);
        folder.setItemId(this.itemId);
        folder.setRequest(this.request);
        const path = await folder.getPath(parentIds, this.group_id);

        return path;
    }
}

export class StorUniversalGroupAbstractFolder extends StorAbstractFolder {
    async getPath(parentIds: string[], group_id?: string, subsystem?: string): Promise<Array<MenuItem>> {
        if (!this.hwType) {
            const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
            this.hwType = item.hw_type;
        }
        const children = await this.getChildren(this.request);
        for (const child of children) {
            if (child._new) {
                let itId = new URL('https://do.not.care' + child.url).searchParams.get("ids");
                itId = itId ? itId : child.itemId
                const child_id = parentIds.find((v) => v === itId);
                if (child_id) {
                    let subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem
                    child.children = new child._new(this.hwType, subsys, child_id, this.request, group_id)["getPath"](parentIds, group_id);
                } else if (this.subRootFolders.includes(child._new)) {
                    child.children = new child._new(child_id)["getPath"](parentIds, group_id, subsystem);
                }
            } else if (child.isGroupFolder && child.children) {
                child.children = this.getPathGroupFolderStor(child.children, parentIds, group_id, subsystem) as any;
            }
        }
        for (const child of children) {
            if (child.children) {
                child.children = await child.children;
            }
        }
        return children;
    }

    async getPathGroupFolderStor(children: MenuItem[], parentIds: string[], group_id: string, subsystem?: string): Promise<Array<MenuItem>> {
        return Promise.all(children.map(async (child) => {
            if (child._new) {
                let itId = new URL('https://do.not.care' + child.url).searchParams.get("ids");
                itId = itId ? itId : child.itemId;
                const child_id = parentIds.find((v) => v === itId);
                if (child_id) {
                    let subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem;
                    child.children = await new child._new(this.hwType, subsys, child_id, this.request, group_id)["getPath"](parentIds, group_id);
                } else if (this.subRootFolders.includes(child._new)) {
                    child.children = await new child._new(child_id)["getPath"](parentIds, group_id, subsystem);
                }
            } else if (child.isGroupFolder && child.children) {
                child.children = await this.getPathGroupFolderStor(child.children, parentIds, group_id, subsystem);
            }
            return child;
        }));
    }
}

export class UniversalGroupAbstractFolder extends AbstractFolder {
    async getPath(parentIds: string[], group_id: string, subsystem?: string): Promise<Array<MenuItem>> {
        if (!this.hwType) {
            const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
            this.hwType = item.hw_type;
        }
        const children = await this.getChildren(this.request, group_id);
        for (const child of children) {
            if (child._new) {
                let itId = new URL('https://do.not.care' + child.url).searchParams.get("ids");
                itId = itId ? itId : child.itemId
                const child_id = parentIds.find((v) => v === itId);
                if (child_id) {
                    child.children = new child._new(child_id, this.request, group_id)["getPath"](parentIds, group_id);
                } else if (this.subRootFolders.includes(child._new)) {
                    child.children = new child._new(child_id)["getPath"](parentIds, group_id, subsystem);
                }
            } else if (child.isGroupFolder && child.children) {
                child.children = this.getPathGroupFolder(child.children, parentIds, group_id, subsystem) as any;
            }
        }
        for (const child of children) {
            if (child.children) {
                child.children = await child.children;
            }
        }
        return children;
    }
    async getPathGroupFolder(menuItems: MenuItem[], parentIds: string[], group_id: string, subsystem?: string): Promise<Array<MenuItem>> {
        return Promise.all(menuItems.map(async (child) => {
            if (child._new) {
                let itId = new URL('https://do.not.care' + child.url).searchParams.get("ids");
                itId = itId ? itId : child.itemId;
                const child_id = parentIds.find((v) => v === itId);
                if (child_id) {
                    child.children = await new child._new(child_id, this.request, group_id)["getPath"](parentIds, group_id, subsystem);
                }
            } else if (child.isGroupFolder && child.children) {
                child.children = await this.getPathGroupFolder(child.children, parentIds, group_id, subsystem);
            }
            return child;
        }));
    }
}

export async function getMenuGroups(className: string, hw_type: string, user_id: number, group_ids: number[], path: string, pageType: string, _new: Newable<any>, hideGroupedItems: boolean): Promise<{ groupFolderMap: Record<string, MenuFolder[]>, filterIds: Set<string>; }> {
    const serverGroupRepository = getDataSource().getRepository(ServerGroup);
    const groups = await serverGroupRepository.find({
        where: [{
            user_id: user_id,
            hw_type: hw_type,
            class: !hw_type ? className : undefined,
        }, {
            hw_type: hw_type,
            class: !hw_type ? className : undefined,
            group_id: Any(group_ids)
            }],
        relations: hideGroupedItems ? { server_group_items: true } : undefined
    });
    const filterIds = hideGroupedItems ? new Set(groups.map(g => g.server_group_items ? g.server_group_items.map(item => item.item_id) : []).flat()) : new Set<string>();
    const groupFolderMap: Record<string, MenuFolder[]> = {};
    for (const group of groups) {
        const menuFolder = new MenuFolder(group.label, `${path}?ids=${group.server_group_id}`, hw_type, pageType, group.server_group_id, _new);
        if (group.group_folder_id) {
            if (!(group.group_folder_id in groupFolderMap)) {
                groupFolderMap[group.group_folder_id] = [];
            }
            groupFolderMap[group.group_folder_id].push(menuFolder);
        } else if (group.group_id) {
            groupFolderMap[group.group_id] = groupFolderMap[group.group_id] || [];
            groupFolderMap[group.group_id].push(menuFolder);
        } else {
            groupFolderMap['root'] = groupFolderMap['root'] || [];
            groupFolderMap['root'].push(menuFolder);
        }
    }
    return { groupFolderMap, filterIds };
}

export const byTitle = (a: MenuItem, b: MenuItem) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });

export function folderGroupToMenuFolder(groupFolder: GroupFolder, groupFolderMap: Record<string, MenuFolder[]>, className?: string, isGroupedGroupFolder: boolean = false): MenuFolder {
    const path = `${groupFolder.hw_type ? groupFolder.hw_type : className}/group?ids=${groupFolder.group_folder_id}`;

    const folder = new MenuFolder(groupFolder.label, path, groupFolder.hw_type, 'group', groupFolder.group_folder_id, null, true, isGroupedGroupFolder);
    if (groupFolder.children && groupFolder.children.length > 0) {
        folder.children = groupFolder.children.map(child => folderGroupToMenuFolder(child, groupFolderMap, className, false));
    }
    if (groupFolder.group_folder_id in groupFolderMap) {
        folder.children = [...(groupFolderMap[groupFolder.group_folder_id] || []), ...(folder.children || [])];
    }
    folder.children?.sort(byTitle);
    return folder;

}

export function filterGroupFoldersTree(groupFolders: GroupFolder[], groupFolderMap: Record<string, MenuFolder[]>, user_id: number, group_ids: number[], className?: string, hw_type?: string) {
    if (className) {
        groupFolders = groupFolders.filter(folder => folder.class === className);
    }
    if (hw_type) {
        groupFolders = groupFolders.filter(folder => folder.hw_type === hw_type);
    }
    groupFolders = groupFolders.filter(folder => folder.user_id === user_id || group_ids.includes(folder.group_id));
    for (const folder of groupFolders) {
        if (folder.children && folder.children.length > 0) {
            // Don't re-apply hw_type/class for children — they inherit from their parent
            folder.children = filterGroupFoldersTree(folder.children, groupFolderMap, user_id, group_ids);
        }
    }
    return groupFolders;
}

export function pruneEmptyGroupFolders(item: MenuItem): boolean {
    if (!item.isGroupFolder) {
        return true;
    }
    if (item.children?.length) {
        item.children = item.children.filter(pruneEmptyGroupFolders);
    }
    return !!item.children?.length;
}

export async function getGroupFoldersMenu(request: Request, groupPath: string, groupPageType: string, _new: Newable<any>, className?: string, hwType?: string): Promise<{ groupItems: MenuItem[], filterIds: Set<string>; }> {
    if (!request) {
        return { groupItems: [], filterIds: new Set() };
    }
    const groupTreeRepository = getDataSource().getTreeRepository(GroupFolder);
    const user = await User.getUserByRequest(request, true);
    const hideGroupedItems = user.configuration?.hideGroupedItems || user.configuration?.hideGroupedItems === undefined;
    const groupIds = user.groups.map(g => g.group_id);
    const { groupFolderMap, filterIds } = await getMenuGroups(className, hwType, user.user_id, groupIds, groupPath, groupPageType, _new, hideGroupedItems);
    const groupFolders = await groupTreeRepository.findTrees();
    const filteredGroupFolders = filterGroupFoldersTree(groupFolders, groupFolderMap, user.user_id, groupIds, className, hwType);
    const userGroupFolders = filteredGroupFolders.filter(folder => !folder.group_id);
    const otherGroupFolders: MenuItem[] = [];
    const groupFolderGroupMap: Record<number, GroupFolder[]> = {};
    for (const folder of filteredGroupFolders.filter(folder => folder.group_id)) {
        if (folder.group_id) {
            groupFolderGroupMap[folder.group_id] = groupFolderGroupMap[folder.group_id] || [];
            groupFolderGroupMap[folder.group_id].push(folder);
        }
    }
    for (const group of await getDataSource().getRepository(Group).findBy({ group_id: Any(groupIds) })) {
        const groupFolder = new MenuFolder(group.name, groupPath + `?user_group_id=${group.group_id}`, hwType, 'group', group.group_id + "", null, true);
        groupFolder.group_id = group.group_id;
        if (group.group_id in groupFolderGroupMap) {
            groupFolder.children = groupFolderGroupMap[group.group_id].map(folder => folderGroupToMenuFolder(folder, groupFolderMap, className));
        }
        otherGroupFolders.push(groupFolder);
        if (group.group_id in groupFolderMap) {
            groupFolder.children = [...(groupFolder.children?.map(folder => ({ ...folder })) || []), ...(groupFolderMap[group.group_id] || [])];
        } else {
            groupFolder.children = groupFolder.children?.map(folder => ({ ...folder })) || [];
        }
        groupFolder.children?.sort(byTitle);
    }
    const groupItems: MenuItem[] = [];

    if (userGroupFolders.length || groupFolderMap?.root?.length) {
        groupItems.push(...[
            ...(groupFolderMap['root']?.map(f => ({ ...f, isPersonalGroupOrFolder: true })) || []),
            ...userGroupFolders
                ?.map(folder => ({ ...folderGroupToMenuFolder(folder, groupFolderMap, className), isPersonalGroupOrFolder: true }))
                .filter(pruneEmptyGroupFolders),
        ].sort(byTitle));
    }
    if (otherGroupFolders.length) {
        groupItems.push(...otherGroupFolders
            ?.map(folder => ({ ...folder, isGroupedGroupFolder: true }))
            .filter(pruneEmptyGroupFolders)
            .sort(byTitle));
    }
    if (groupItems.length) {
        groupItems.unshift(new MenuLink('divider', 'divider-' + (hwType ? hwType + "-groups" : className + "-groups"), "divider", 'divider-' + (hwType ? hwType + "-groups" : className + "-groups")));
        groupItems.push(new MenuLink('divider', 'divider-' + (hwType ? hwType + "-grouped-groups" : className + "-grouped-groups"), "divider", 'divider-' + (hwType ? hwType + "-grouped-groups" : className + "-grouped-groups")));
    }
    return { groupItems, filterIds };

}