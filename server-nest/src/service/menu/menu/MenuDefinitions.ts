import { NotFoundException } from '@nestjs/common';
import { MenuItem, Newable } from '@dto/menuResponse.dto';
import { Page, Tab, StartEnd } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ServerGroupItems } from '@entity/serverGroupItems.entity';
import { Request } from 'express';
import { Not } from 'typeorm';
import { User } from "../../users/User";
import { groupedItemId } from "./AbstractMenu";
import { ConfigurationTable } from "./ConfigurationTable";
import { Table } from "./Table";

export interface PageDefinition {
    itemId: string;
    request?: Request;
    rootFolder?: Newable<DefaultFolder>;
    withItemId?: boolean;
    group_id?: string;

    getPath(): MenuItem[] | Promise<MenuItem[]>;
    getPage(): Page | Promise<Page>;
    getTab?(tab: string): Tab | Promise<Tab>;
    setDateRange?(start: number, end: number, timezone?: string): void;
}

export interface FolderDefinition {
    itemId: string;
    request?: Request;

    getChildren(request?: Request): MenuItem[] | Promise<MenuItem[]>;
    getChildrenAcl?(): MenuItem[] | Promise<MenuItem[]>;
    getPath?(pparentIds: string[], group_id?: string, subsystem?: string): MenuItem[] | Promise<MenuItem[]>;
}

export abstract class DefaultFolder implements FolderDefinition {

    constructor(public itemId: string, public request: Request, public group_id?: string, public discardGroupFolders: boolean = false) { }

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);
    itemPropertiesRepository = getDataSource().getRepository(ItemProperty);

    async getChildren(): Promise<MenuItem[]> {
        return [];
    }

    async getChildrenAcl(): Promise<MenuItem[]> {
        return this.getChildren();
    }

    async getPath(parentIds: string[], group_id?: string, subsystem?: string): Promise<Array<MenuItem>> {
        if (group_id) {
            this.group_id = group_id;
        }
        const children = await this.getChildren();
        //console.log(this.subRootFolders);
        for (const child of children) {
            if (child._new) {
                let itId = new URL('https://do.not.care' + child.url).searchParams.get("ids");
                itId = itId ? itId : child.itemId;
                const child_id = parentIds.find((v) => v === itId);
                if (child_id) {
                    let subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem;
                    child.children = new child._new(child_id, this.request, group_id)["getPath"](parentIds, group_id);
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
                    child.children = await new child._new(child_id, this.request, group_id)["getPath"](parentIds, group_id);
                }
            } else if (child.isGroupFolder && child.children) {
                child.children = await this.getPathGroupFolderStor(child.children, parentIds, group_id, subsystem);
            }
            return child;
        }));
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
}


export abstract class DefaultPage implements PageDefinition {

    withItemId: boolean = false;
    rootFolder: Newable<DefaultFolder>;
    hwType: string;
    public customStartEnd?: StartEnd;

    constructor(public itemId: string, public request: Request, public group_id?: string) { }

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    itemRelationsRepository = getDataSource().getRepository(ItemRelation);
    itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
    groupItemsRepository = getDataSource().getRepository(ServerGroupItems);

    setDateRange(start: number, end: number, timezone?: string): void {
        this.customStartEnd = { start, end, timezone };
    }

    async getPage(): Promise<Page> {
        return new Page("Undefined page", []);
    }

    configTable(itemIds: string[], properties?: string[], parentSubsystems?: string[]): ConfigurationTable {
        return new ConfigurationTable(itemIds, properties, parentSubsystems).setGroup(this.group_id);
    }

    table(): Table {
        return new Table().setGroup(this.group_id);
    }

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

        if (!this.group_id) {
            const user = this.request ? await User.getUserByRequest(this.request) : null;
            const firstGroup = (await this.groupItemsRepository.findOneBy({
                item_id: this.itemId,
                _server_group: user ? { user_id: user.user_id } : undefined
            }));
            if (firstGroup) {
                this.group_id = firstGroup.server_group_id;
            }
        }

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
        const path = await folder.getPath(parentIds, this.group_id);

        return path;
    }

    async getTab(tab: string): Promise<Tab> {
        throw new NotFoundException;
    }
}

export const createLazyContentCMDBURL = (tab: string, className?: string, hw_type?: string): string => {
    return `/api/menu/v1/cmdb/tab/${tab}?class=${className ? className : ''}${hw_type ? "&hw_type=" + hw_type : ''}`;
}

export const createLazyContentURL = (hwType: string, pageType: string, tab: string, itemId?: string): string => {
    return `/api/menu/v1/page/${hwType}/${pageType}/${tab}${itemId ? "?item_id=" + itemId : ""}`;
}