import { getDataSource } from '@xormon/config/dataSource';
import * as Menu from './menu/Menu';
import { HwType } from '@entity/hwType.entity';
import { MenuItem } from '@dto/menuResponse.dto';
import { Request } from 'express';
import { Page, Tab } from '@dto/pageResponse.dto';
import { FolderDefinition, PageDefinition } from './menu/MenuDefinitions';
import { NotFoundException } from "@nestjs/common";
import { GraphTableProperty } from '@dto/pageResponse.dto';
import { GraphBuilder } from './menu/GraphBuilder';
import { Topology } from './menu/Topology';
import { AgentMapping } from '@entity/agentMapping.entity';
import { LinuxServerPage } from './menu/Linux';

type ClassCheckType = 'storage' | 'san' | 'lan';

/**
 * Implemented by page classes that build a PerformanceBox and can expose
 * the ingredients (candidate item ids, properties, filterProperties) used
 * to construct it, without going through the full getPage() rendering.
 */
export interface HasPerformanceIngredients {
    buildBoxIngredients(tab?: string): Promise<{
        itemIds: string[];
        properties: GraphTableProperty[];
        filterProperties: string[];
        builder: GraphBuilder;
    }>;
}

export class MenuHandler {

    private hwTypeHandlerName: string;
    private debugMode: boolean = false;
    private namespace: boolean = false;
    private useFactory: boolean = false;  // ⭐ NOVÝ FLAG - Factory pattern detection

    constructor(
        private hwType: string,
        private request?: Request
    ) {
        this.hwTypeHandlerName = this.formatHwTypeName(hwType);
        if ((<any>Menu)[this.hwTypeHandlerName] !== undefined) {
            this.namespace = true;

            // ⭐ NOVÝ: Check if technology uses Factory pattern (e.g., Commvault, VeeamBR)
            if ((<any>Menu)[this.hwTypeHandlerName]['CommvaultMenuFactory'] ||
                (<any>Menu)[this.hwTypeHandlerName]['VeeamBRMenuFactory'] ||
                (<any>Menu)[this.hwTypeHandlerName]['MenuFactory']) {
                this.useFactory = true;
                if (this.debugMode) {
                    console.log(`[MenuHandler] Technology '${this.hwTypeHandlerName}' uses Factory pattern`);
                }
            }
        }
    }

    public setDebug(): void {
        this.debugMode = true;
    }

    async getContent<ContentType>(pageType: string, itemId: string, tab?: string, group_id?: string, dateRange?: { start?: number; end?: number; timezone?: string }): Promise<ContentType> {
        itemId = itemId && itemId !== '' ? itemId : null;
        let pageTypeFormatted = this.formatTypeName(pageType);

        let page: PageDefinition;
        try {
            if (this.useFactory) {
                page = await this.getPageViaFactory(pageType, itemId, group_id);
            }
            else if (this.isExist('Page', pageTypeFormatted)) {
                if (this.debugMode) {
                    if (this.namespace) {
                        console.log(`Handler: [${this.hwTypeHandlerName}] ${pageTypeFormatted + 'Page'}`);
                    } else {
                        console.log(`Handler: ${this.hwTypeHandlerName + pageTypeFormatted + 'Page'}`);
                    }
                }

                page = this.namespace
                    ? new (<any>Menu)[this.hwTypeHandlerName][pageTypeFormatted + 'Page'](itemId, this.request, group_id)
                    : new (<any>Menu)[this.hwTypeHandlerName + pageTypeFormatted + 'Page'](itemId, this.request, group_id);
            } else {
                if (this.debugMode) {
                    console.log("Default handler not found");
                }

                const classCheck = await this.isStorageOrSan();
                if (classCheck) {
                    if (this.debugMode) {
                        console.log("Class handler found");
                    }

                    page = this.getClassPageHandler(classCheck, pageType, itemId, group_id);
                }
            }

            if (page === undefined) {
                console.error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + pageTypeFormatted + 'Page'}] No handler found`)
                throw new Error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + pageTypeFormatted + 'Page'}] No handler found`);
            } else {
                // Set date range if provided (for StateTimeline date picker refresh)
                if (dateRange) {
                    console.log(`[MenuHandler] dateRange received:`, dateRange);
                    if (typeof page.setDateRange === 'function') {
                        console.log(`[MenuHandler] Calling setDateRange(${dateRange.start}, ${dateRange.end}, ${dateRange.timezone || 'no timezone'})`);
                        page.setDateRange(dateRange.start, dateRange.end, dateRange.timezone);
                        console.log(`[MenuHandler] customStartEnd after setDateRange:`, (page as any).customStartEnd);
                    } else {
                        console.warn(`[MenuHandler] page.setDateRange is not a function`);
                    }
                }

                if (tab) {
                    return Topology.fillTopologyHelp(await page.getTab(tab)) as ContentType;
                } else {
                    return Topology.fillTopologyHelp(await page.getPage()) as ContentType;
                }
            }
        } catch (e) {
            console.error(e);
            console.error(`[MenuHandlerError] [HwTypeHandlerName: ${this.hwTypeHandlerName} PagerType: ${pageTypeFormatted}] error: ${e}`)
            throw new Error(`[MenuHandlerError] [HwTypeHandlerName: ${this.hwTypeHandlerName} PagerType: ${pageTypeFormatted}] error: ${e}`);
        }
    };

    async getPage(pageType: string, itemId: string, group_id?: string, dateRange?: { start?: number; end?: number; timezone?: string }): Promise<Page> {
        return await this.getContent<Page>(pageType, itemId, undefined, group_id, dateRange);
    };

    async getTab(pageType: string, itemId: string, tab: string): Promise<Tab> {
        return await this.getContent<Tab>(pageType, itemId, tab);
    };

    async getPerformanceIngredients(pageType: string, itemId: string, group_id?: string, tab?: string): Promise<{ itemIds: string[]; properties: GraphTableProperty[]; filterProperties: string[] }> {
        itemId = itemId && itemId !== '' ? itemId : null;
        let pageTypeFormatted = this.formatTypeName(pageType);

        let page: PageDefinition;
        try {
            if (this.useFactory) {
                page = await this.getPageViaFactory(pageType, itemId, group_id);
            }
            else if (this.isExist('Page', pageTypeFormatted)) {
                page = this.namespace
                    ? new (<any>Menu)[this.hwTypeHandlerName][pageTypeFormatted + 'Page'](itemId, this.request, group_id)
                    : new (<any>Menu)[this.hwTypeHandlerName + pageTypeFormatted + 'Page'](itemId, this.request, group_id);
            } else {
                const classCheck = await this.isStorageOrSan();
                if (classCheck) {
                    page = this.getClassPageHandler(classCheck, pageType, itemId, group_id);
                }
            }

            if (page === undefined) {
                console.error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + pageTypeFormatted + 'Page'}] No handler found`)
                throw new NotFoundException(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + pageTypeFormatted + 'Page'}] No handler found`);
            }

            let ingredientsPage = page as unknown as HasPerformanceIngredients;
            if (typeof ingredientsPage.buildBoxIngredients !== 'function' && itemId) {
                // tabs of a mapped OS agent (e.g. Job) are merged into the page by AgentMappingInterceptor,
                // so their performance boxes are built by the agent's page, not by the page itself
                const agentMapping = await getDataSource().getRepository(AgentMapping).findOne({ where: { item_id: itemId } });
                if (agentMapping && agentMapping.type !== 'windows' && !agentMapping.agent_id.startsWith('as400_')) {
                    ingredientsPage = new LinuxServerPage(agentMapping.agent_id, this.request);
                }
            }
            if (typeof ingredientsPage.buildBoxIngredients !== 'function') {
                throw new NotFoundException(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + pageTypeFormatted + 'Page'}] does not support performance filtering`);
            }

            const { itemIds, properties, filterProperties } = await ingredientsPage.buildBoxIngredients(tab);
            return { itemIds, properties, filterProperties };
        } catch (e) {
            if (e instanceof NotFoundException) {
                throw e;
            }
            console.error(e);
            console.error(`[MenuHandlerError] [HwTypeHandlerName: ${this.hwTypeHandlerName} PagerType: ${pageTypeFormatted}] error: ${e}`)
            throw new Error(`[MenuHandlerError] [HwTypeHandlerName: ${this.hwTypeHandlerName} PagerType: ${pageTypeFormatted}] error: ${e}`);
        }
    };

    async getFolder(folderType: string, ids: string, acl: boolean = false, group_id?: string): Promise<MenuItem[]> {
        let itemId = ids !== null && ids !== undefined ? ids.split(',')[0] : null; // old .slice(-1)
        let folderTypeFormatted = this.formatTypeName(folderType);

        let items: MenuItem[] = [];
        let folder: FolderDefinition;

        try {

            if (this.useFactory) {
                folder = await this.getFolderViaFactory(folderType, itemId, group_id);
            }
            else if (this.isExist('Folder', folderTypeFormatted)) {
                if (this.debugMode) {
                    if (this.namespace) {
                        console.log(`Handler: [${this.hwTypeHandlerName}] ${folderTypeFormatted + 'Folder'}`);
                    } else {
                        console.log(`Handler: ${this.hwTypeHandlerName + folderTypeFormatted + 'Folder'}`);
                    }
                }

                folder = this.namespace
                    ? new (<any>Menu)[this.hwTypeHandlerName][folderTypeFormatted + 'Folder'](itemId, this.request, group_id)
                    : new (<any>Menu)[this.hwTypeHandlerName + folderTypeFormatted + 'Folder'](itemId, this.request, group_id);
            } else {
                if (this.debugMode) {
                    console.log("Default handler not found");
                }

                const classCheck = await this.isStorageOrSan();
                if (classCheck) {
                    if (this.debugMode) {
                        console.log("Class handler found");
                    }

                    folder = this.getClassFolderHandler(classCheck, folderType, itemId, acl, group_id);
                }
            }


            if (folder === undefined) {
                console.error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + folderTypeFormatted + 'Folder'}] No handler found`)
                throw new Error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + folderTypeFormatted + 'Folder'}] No handler found`);
            } else {
                // handle folder items
                if (acl && typeof folder.getChildrenAcl === 'function') {
                    items = await folder.getChildrenAcl();
                } else {
                    items = await folder.getChildren();
                }

            }
        } catch (e) {
            console.error(e);
            console.error(`[MenuHandlerError] [HwTypeHandlerName: ${this.hwTypeHandlerName} FolderType: ${folderTypeFormatted}] error: ${e}`)
            throw new Error(`[MenuHandlerError] [HwTypeHandlerName: ${this.hwTypeHandlerName} FolderType: ${folderTypeFormatted}] error: ${e}`);
        }

        return items;

    };

    private getClassFolderHandler(_class: ClassCheckType, folderType: string, itemId: string, acl: boolean = false, group_id?: string): FolderDefinition {
        const classHandler = _class === 'san' ? 'San' : _class === 'lan' ? 'Lan' : 'Stor';

        if (folderType === 'device') {
            if (this.debugMode) {
                if (this.namespace) {
                    console.log(`Handler: [${classHandler}] DeviceFolder`);
                } else {
                    console.log(`Handler: ${classHandler}DeviceFolder`);
                }
            }

            return this.namespace
                ? new (<any>Menu)[classHandler]['DeviceFolder'](this.hwType, folderType, itemId, this.request, group_id)
                : new (<any>Menu)[classHandler + 'DeviceFolder'](this.hwType, folderType, itemId, this.request, group_id);

        } else if (classHandler === 'San' && folderType === 'fabric') {
            if (this.debugMode) {
                if (this.namespace) {
                    console.log(`Handler: [San] FabricFolder`);
                } else {
                    console.log(`Handler: SanFabricFolder`);
                }
            }

            return this.namespace
                ? new (<any>Menu)['San']['FabricFolder'](this.hwType, folderType, itemId, this.request, group_id)
                : new (<any>Menu)['SanFabricFolder'](this.hwType, folderType, itemId, this.request, group_id);
        } else if (classHandler === 'San' && folderType === 'group') {
            if (this.debugMode) {
                if (this.namespace) {
                    console.log(`Handler: [San] GroupFolder`);
                } else {
                    console.log(`Handler: SanGroupFolder`);
                }
            }

            return this.namespace
                ? new (<any>Menu)['San']['GroupFolder'](this.hwType, folderType, itemId, this.request, group_id)
                : new (<any>Menu)['SanGroupFolder'](this.hwType, folderType, itemId, this.request, group_id);
        } else if (_class === "lan" && folderType === "group") {
            if (this.debugMode) {
                if (this.namespace) {
                    console.log(`Handler: [Lan] GroupFolder`);
                } else {
                    console.log(`Handler: LanGroupFolder`);
                }
            }

            return this.namespace
                ? new (<any>Menu)['Lan']['GroupFolder'](this.hwType, folderType, itemId, this.request, group_id)
                : new (<any>Menu)['LanGroupFolder'](this.hwType, folderType, itemId, this.request, group_id);
        } else {
            if (this.debugMode) {
                if (this.namespace) {
                    console.log(`Handler: [${classHandler}] SubsystemItemsFolder`);
                } else {
                    console.log(`Handler: ${classHandler}SubsystemItemsFolder`);
                }
            }

            return this.namespace
                ? new (<any>Menu)[classHandler]['SubsystemItemsFolder'](this.hwType, folderType, itemId, this.request, group_id)
                : new (<any>Menu)[classHandler + 'SubsystemItemsFolder'](this.hwType, folderType, itemId, this.request, group_id);
        }
    }

    private getClassPageHandler(_class: ClassCheckType, pageType: string, itemId: string, group_id?: string): PageDefinition {
        const classHandler = _class === 'san' ? 'San' : _class === 'lan' ? 'Lan' : 'Stor';
        const pageTypeName = this.formatTypeName(pageType);

        if ((<any>Menu)[classHandler + '' + pageTypeName + 'Page']) {
            // custom class handler
            if (this.debugMode) {
                console.log(`Handler: ${classHandler}${pageTypeName}Page`);
            }

            return new (<any>Menu)[classHandler + '' + pageTypeName + 'Page'](itemId, this.request, group_id);
        } else if ((<any>Menu)[classHandler] && (<any>Menu)[classHandler][pageTypeName + 'Page']) {
            // custom namespace class handler
            if (this.debugMode) {
                console.log(`Handler: [${classHandler}] ${pageTypeName}Page`);
            }

            return new (<any>Menu)[classHandler][pageTypeName + 'Page'](itemId, this.request, group_id);
        } else {

            if (!(<any>Menu)[classHandler] || !(<any>Menu)[classHandler]['ItemPage']) {
                this.namespace = false;
            }

            // default class handler
            if (this.debugMode) {
                if (this.namespace) {
                    console.log(`Handler: [${classHandler}] ItemPage, pageType: ${pageType}`);
                } else {
                    console.log(`Handler: ${classHandler}ItemPage, pageType: ${pageType}`);
                }

            }

            return this.namespace
                ? new (<any>Menu)[classHandler]['ItemPage'](this.hwType, pageType, itemId, this.request, group_id)
                : new (<any>Menu)[classHandler + 'ItemPage'](this.hwType, pageType, itemId, this.request, group_id);
        }
    }

    async getPath(pageType: string, itemId: string, group_id?: string): Promise<MenuItem[]> {
        itemId = itemId !== '' ? itemId : null;
        let pageTypeFormatted = this.formatTypeName(pageType);

        let page: PageDefinition;
        try {
            // Use Factory if available (e.g., Commvault)
            if (this.useFactory) {
                page = await this.getPageViaFactory(pageType, itemId, group_id);
            }
            // find page handler
            else if (this.isExist('Page', pageTypeFormatted)) {
                if (this.debugMode) {
                    if (this.namespace) {
                        console.log(`Handler: [${this.hwTypeHandlerName}] ${pageTypeFormatted + 'Page'}`);
                    } else {
                        console.log(`Handler: ${this.hwTypeHandlerName + pageTypeFormatted + 'Page'}`);
                    }
                }

                page = this.namespace
                    ? new (<any>Menu)[this.hwTypeHandlerName][pageTypeFormatted + 'Page'](itemId, this.request, group_id)
                    : new (<any>Menu)[this.hwTypeHandlerName + pageTypeFormatted + 'Page'](itemId, this.request, group_id);
            } else {
                if (this.debugMode) {
                    console.log("Default handler not found");
                }

                const classCheck = await this.isStorageOrSan();
                if (classCheck) {
                    if (this.debugMode) {
                        console.log("Class handler found");
                    }

                    page = this.getClassPageHandler(classCheck, pageType, itemId, group_id);
                }
            }

            if (page === undefined) {
                console.error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + pageTypeFormatted + 'Page'}] No handler found`)
                throw new Error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + pageTypeFormatted + 'Page'}] No handler found`);
            } else {
                let path = await page.getPath();

                if (itemId) {
                    if (!this.findItemIdInPath(path, itemId)) {
                        console.error(`[MenuHandlerError] [HwTypeHandlerName: ${this.hwTypeHandlerName} PagerType: ${pageTypeFormatted}] itemId: ${itemId} not found in path`);
                        console.error("[MenuHandlerError] [MenuHandlerError] [MenuHandlerError] [MenuHandlerError]");
                        console.error(JSON.stringify(path, null, 2));
                        console.error("[MenuHandlerError] [MenuHandlerError] [MenuHandlerError] [MenuHandlerError]")
                        throw new NotFoundException(`Item ID ${itemId} not found in path`);
                    }
                }

                return path;
            }
        } catch (e) {
            if (e instanceof NotFoundException) {
                throw e;
            }
            console.error(e);
            console.error(`[MenuHandlerError] [HwTypeHandlerName: ${this.hwTypeHandlerName} PagerType: ${pageTypeFormatted}] error: ${e}`)
            throw new Error(`[MenuHandlerError] [HwTypeHandlerName: ${this.hwTypeHandlerName} PagerType: ${pageTypeFormatted}] error: ${e}`);
        }
    };

    private findItemIdInPath(path: MenuItem[], itemId: string): boolean {
        for (const item of path) {
            if (item.itemId) {
                if (item.itemId?.split("&group_id")[0] === itemId) {
                    return true;
                }
            } else if (item.url?.includes('item_id=')) {
                const id = item.url.split('item_id=')[1].split('&')[0];
                if (id === itemId) {
                    return true;
                }
            }
            if (item.children && item.children.length > 0) {
                const foundInChildren = this.findItemIdInPath(item.children, itemId);
                if (foundInChildren) {
                    return true;
                }
            }
        }
        return false;
    }

    async getRootFolder(acl: boolean = false) {
        let items: MenuItem[] = [];
        let folder: FolderDefinition;

        try {
            if (this.isRootFolderExist()) {
                if (this.debugMode) {
                    if (this.namespace) {
                        console.log(`Handler: [${this.hwTypeHandlerName}] RootFolder}`);
                    } else {
                        console.log(`Handler: ${this.hwTypeHandlerName + 'RootFolder'}`);
                    }
                }
                folder = this.namespace
                    ? new (<any>Menu)[this.hwTypeHandlerName]['RootFolder'](null, this.request)
                    : new (<any>Menu)[this.hwTypeHandlerName + 'RootFolder'](null, this.request);
            } else {
                const _class = await this.isStorageOrSan();
                if (_class) {
                    if (this.debugMode) {
                        console.log(`Handler: ${_class === 'storage' ? 'Stor' : _class === 'lan' ? 'Lan' : 'San' + 'RootFolder'}`);
                    }
                    folder = _class === 'storage'
                        ? folder = new (<any>Menu)['StorRootFolder'](this.hwType, this.request, this.request, this.request)
                        : _class === 'lan'
                            ? folder = new (<any>Menu)['LanRootFolder'](this.hwType, null, this.request)
                            : folder = new (<any>Menu)['SanRootFolder'](this.hwType, this.request, this.request, this.request, this.request)
                } else {
                    console.error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + 'RootFolder'}] No handler found`);
                    throw new Error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + 'RootFolder'}] No handler found`);
                    return [];
                }
            }

            if (folder === undefined) {
                console.error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + 'RootFolder'}] No handler found`);
                return [];
            } else {
                if (acl && typeof folder.getChildrenAcl === 'function') {
                    items = await folder.getChildrenAcl();
                } else {
                    items = await folder.getChildren(this.request);
                }
            }
        } catch (e) {
            console.error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + 'RootFolder'}] error: ${e}`)
            throw new Error(`[MenuHandlerError] [Handler: ${this.hwTypeHandlerName + 'RootFolder'}] error: ${e}`);
        }

        return items;
    };


    private isExist(type: 'Page' | 'Folder', pageOrFolder: string): boolean {
        if ((<any>Menu)[this.hwTypeHandlerName + pageOrFolder + type] !== undefined) {
            this.namespace = false;
        }
        return this.namespace
            ? (<any>Menu)[this.hwTypeHandlerName] !== undefined && (<any>Menu)[this.hwTypeHandlerName][pageOrFolder + type] !== undefined
            : (<any>Menu)[this.hwTypeHandlerName + pageOrFolder + type] !== undefined
    }

    private isRootFolderExist() {
        return this.namespace
            ? (<any>Menu)[this.hwTypeHandlerName] !== undefined && (<any>Menu)[this.hwTypeHandlerName]['RootFolder'] !== undefined
            : (<any>Menu)[this.hwTypeHandlerName + 'RootFolder'] !== undefined;
    }

    private async isStorageOrSan(): Promise<ClassCheckType> {
        if (['sgroup', 'sgroups', 'storages', 'storage'].includes(this.hwType)) {
            return 'storage';
        }
        const checkHwType = await getDataSource().getRepository(HwType).findOneBy({
            hw_type: this.hwType
        });
        return checkHwType && ['class', 'storage', 'san', 'lan'].includes(checkHwType.class) ? checkHwType.class as ClassCheckType : undefined;
    }

    private formatHwTypeName(hwType: string) {
        let hwTypeName = hwType.charAt(0).toUpperCase() + hwType.slice(1);;
        if (!isNaN(+hwTypeName.charAt(0))) {
            hwTypeName = "_" + hwTypeName;
        }
        return hwTypeName;
    }

    private formatTypeName(type: string) {
        return type.charAt(0).toUpperCase() + type.slice(1).replace(/-/g, '').replace(/_/g, '');
    }

    /**
     * Get page via Factory pattern (e.g., Commvault)
     */
    private async getPageViaFactory(pageType: string, itemId: string, group_id?: string): Promise<PageDefinition> {
        try {
            const MenuFactory = (<any>Menu)[this.hwTypeHandlerName]['CommvaultMenuFactory'] ||
                (<any>Menu)[this.hwTypeHandlerName]['VeeamBRMenuFactory'] ||
                (<any>Menu)[this.hwTypeHandlerName]['MenuFactory'];

            if (!MenuFactory) {
                throw new Error(`No MenuFactory found for ${this.hwTypeHandlerName}`);
            }

            // Convert pageType to URL path format (e.g., 'device-summary' -> 'device-summary')
            const urlPath = pageType.replace(/_/g, '-');

            if (this.debugMode) {
                console.log(`[MenuHandler] Using Factory for page: ${urlPath}`);
            }

            return MenuFactory.createPage(urlPath, itemId, this.request, group_id);
        } catch (error) {
            console.error(`[MenuHandler] Factory error for page ${pageType}:`, error);
            throw error;
        }
    }

    /**
     * Get folder via Factory pattern (e.g., Commvault)
     */
    private async getFolderViaFactory(folderType: string, itemId: string, group_id?: string): Promise<FolderDefinition> {
        try {
            const MenuFactory = (<any>Menu)[this.hwTypeHandlerName]['CommvaultMenuFactory'] ||
                (<any>Menu)[this.hwTypeHandlerName]['VeeamBRMenuFactory'] ||
                (<any>Menu)[this.hwTypeHandlerName]['MenuFactory'];

            if (!MenuFactory) {
                throw new Error(`No MenuFactory found for ${this.hwTypeHandlerName}`);
            }

            // Convert folderType to URL path format (e.g., 'storage-mediaagent' -> 'storage-mediaagent')
            const urlPath = folderType.replace(/_/g, '-');

            if (this.debugMode) {
                console.log(`[MenuHandler] Using Factory for folder: ${urlPath}`);
            }

            return MenuFactory.createFolder(urlPath, itemId, this.request, group_id);
        } catch (error) {
            console.error(`[MenuHandler] Factory error for folder ${folderType}:`, error);
            throw error;
        }
    }

    public static addLeaf(menuItems: MenuItem[], itemIds: string[], leaf: MenuItem[], found: number = 0): MenuItem[] {
        for (const menuItem of menuItems) {
            if (itemIds.includes(menuItem.itemId)) {
                if (itemIds.length === (found - 1)) {
                    menuItem.children = leaf;
                    return menuItems;
                } else {
                    found++;
                    menuItem.children = this.addLeaf(menuItem.children, itemIds, leaf, found);
                }
            }
        }
    }
}