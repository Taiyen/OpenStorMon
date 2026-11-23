import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MenuFolder, MenuItem } from '@dto/menuResponse.dto';
import { HostCfg } from '@entity/hostcfg.entity';
import { HwType } from '@entity/hwType.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { StorageGroup } from '@entity/storageGroup.entity';
import { Subsystem } from '@entity/subsystem.entity';
import { Architecture, IHwType } from '@xormon/service/architecture/Architecture';
import { And, ILike, In, IsNull, Like, Not, Repository } from 'typeorm';

import { Request } from 'express';
import * as Menu from './menu/Menu';
import { LanRootFolder, SanRootFolder } from './menu/Menu';
import { FolderDefinition, PageDefinition } from './menu/MenuDefinitions';
import { AbstractFolder } from './menu/AbstractMenu';
import { Class } from '@entity/class.entity';
import { MenuFavorites } from '@entity/menuFavorites.entity';
import { MenuFavorites as MenuFavoritesDTO } from '@dto/menuFavorites.dto';
@Injectable()
export class MenuService {
  constructor(
    @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>,
    @InjectRepository(HwType) private hwTypesRepository: Repository<HwType>,
    @InjectRepository(HostCfg) private hostCfgRepository: Repository<HostCfg>,
    @InjectRepository(Subsystem) private subsystemsRepository: Repository<Subsystem>,
    @InjectRepository(StorageGroup) private storageGroupsRepository: Repository<StorageGroup>,
    @InjectRepository(Class) private classRepository: Repository<Class>,
    @InjectRepository(MenuFavorites) private menuFavoritesRepository: Repository<MenuFavorites>
  ) { }

  async getRoot(technology_class?: string): Promise<IHwType[]> {
    //return technology_class ? await this.hwTypesRepository.find({ class: technology_class }) : await this.hwTypesRepository.find();
    return technology_class ? await Architecture.getHwTypes(false, technology_class) : await Architecture.getHwTypes();
  }

  async checkHost(hw_type?: string): Promise<boolean> {
    let check = await this.hostCfgRepository.findBy({ hw_type: hw_type });
    if (check.length > 0) {
      return true;
    } else {
      return false;
    }
  }

  async checkItem(hw_type?: string, acl_tree?: boolean): Promise<boolean> {
    const noExcludedLinuxIds = Not(In(await Menu.getLinuxExcludedIds()));
    const linuxCondition = acl_tree
      ? noExcludedLinuxIds
      : And(Not(Like('nohmc_%')), noExcludedLinuxIds);
    let check = hw_type === 'skytap' ? await this.objectItemsRepository.findOneBy([
      { hw_type: "linux", item_id: Like('skytap_%') },
      { hw_type: hw_type }
    ])
      : await this.objectItemsRepository.findOneBy({
        hw_type: hw_type,
        item_id: hw_type === 'linux'
          ? linuxCondition
          : undefined,
        subsystem: hw_type === 'linux' ? 'server' : undefined
      });

    if (hw_type === 'power' && !check) {
      // Agent only Power LPARs
      check = await this.objectItemsRepository.findOneBy([
        { hw_type: "linux", item_id: Like('nohmc_%') },
        { hw_type: hw_type }
      ]);
    }

    if (check) {
      return true;
    } else {
      return false;
    }
  }

  sortMenuItems(items: MenuItem[]): MenuItem[] {
    items.sort((a, b) => !a.isLeaf ? 1 : a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
    items.forEach(item => {
      if (item.children) {
        item.children = this.sortMenuItems(item.children);
      }
    });
    return items;
  }

  // async getTopSubsystem(hw_type: string) {
  //   return await this.subsystemsRepository.findOne({ hw_type: hw_type, subsystem_parent: null });
  // }

  // async getSubsystem(hw_type: string, subsystem?: string, level?: number) {
  //   return level
  //     ? await this.subsystemsRepository.findOne({ hw_type: hw_type, subsystem_order: level })
  //     : await this.subsystemsRepository.findOne({ hw_type: hw_type, subsystem: subsystem });
  // }

  // async getSubsystemChildren(hw_type: string, subsystem: string) {
  //   let sub = await this.subsystemsRepository.findOne({ hw_type: hw_type, subsystem: subsystem });
  //   return await this.subsystemsRepository.find({ hw_type: hw_type, subsystem_parent: sub.subsystem_order });
  // }

  async getObjectItems(hw_type: string, subsystem: string) {
    return await this.objectItemsRepository.findBy({ hw_type: hw_type, subsystem: subsystem });
  }

  async getDevices(_class: string = 'storage') {
    return await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: _class
        }
      }
    });
  }

  async getSanRoot(request: Request) {
    return await (new SanRootFolder('san', "", "", request)).getChildren();
  }

  async getLanRoot(request: Request) {
    return await (new LanRootFolder('lan', "", request)).getChildren();
  }


  generatePagePath(technology: string, type: string): string {
    return './page/' + technology + '/' + type + '.json';
  }

  async getHwTypeItems(hw_type: string, acl: boolean = false, request?: Request) {
    let hwTypeName = hw_type.charAt(0).toUpperCase() + hw_type.slice(1);
    const namespace = !(<any>Menu)[hwTypeName + 'RootFolder'];
    let folder = namespace
      ? new (<any>Menu)[hwTypeName]['RootFolder']()
      : new (<any>Menu)[hwTypeName + 'RootFolder']();
    if (!folder) { // fallback
      folder = new (<any>Menu)['StorRootFolder'](hwTypeName, request);
    }
    let items;
    if (acl && typeof folder.getChildrenAcl === 'function') {
      items = await folder.getChildrenAcl();
    }
    else {
      items = await folder.getChildren();
    }
    return items;
  }

  async getSubsystemItems(hw_type: string, subsystem: string, ids?: string, acl: boolean = false, request?: Request) {
    let hwTypeName = hw_type.charAt(0).toUpperCase() + hw_type.slice(1);
    let subsystemName = subsystem.charAt(0).toUpperCase() + subsystem.slice(1).replace(/-/g, '').replace(/_/g, '');
    let itemId = ids !== null && ids !== undefined ? ids.split(',').slice(-1) : null;

    //console.log(hwTypeName + " " + subsystemName + " " + itemId);

    let folder: FolderDefinition;
    try {
      const namespace = !(<any>Menu)[hwTypeName + subsystemName + 'Folder'];
      const folderClass = namespace
        ? (<any>Menu)[hwTypeName]?.[subsystemName + 'Folder']
        : (<any>Menu)[hwTypeName + subsystemName + 'Folder'];
      if (folderClass) {
        folder = new folderClass(itemId);
      } else {
        // Storage
        const storageHwTypes = await Architecture.getHwTypes(false, 'storage');
        if (storageHwTypes.map(hwType => hwType.hw_type).includes(hw_type)) {
          if (subsystemName === 'Device') {
            folder = new (<any>Menu)['Stor' + subsystemName + 'Folder'](hw_type, subsystemName, itemId, request);
          } else {
            folder = new (<any>Menu)['StorSubsystemItemsFolder'](hw_type, subsystem, itemId);
          }
        }
        // San
        const sanHwTypes = await Architecture.getHwTypes(false, 'san');
        if (sanHwTypes.map(hwType => hwType.hw_type).includes(hw_type)) {
          if (subsystemName === 'Device' || subsystemName === 'Fabric') {
            folder = new (<any>Menu)['San' + subsystemName + 'Folder'](hw_type, subsystemName, itemId);
          } else {
            folder = new (<any>Menu)['SanSubsystemItemsFolder'](hw_type, subsystem, itemId);
          }
        }
      }

      if (!folder) {
        console.error("[Menu] getSubsystemItems error: folder definition not found (" + hwTypeName + " " + subsystemName + " " + itemId + ")");
      }
      //let folder = ((<any>Menu)[hwTypeName + subsystemName + 'Folder']) ? new (<any>Menu)[hwTypeName + subsystemName + 'Folder'](itemId) : new (<any>Menu)['Stor' + subsystemName + 'Folder'](hw_type, subsystemName, itemId);
      //let items = await folder.getChildren();
      let items;
      if (acl && typeof folder.getChildrenAcl === 'function') {
        items = await folder.getChildrenAcl();
      }
      else {
        items = await folder.getChildren();
      }
      return items;
    } catch (e) {
      console.error("[Menu] getSubsystemItems error (" + hwTypeName + " " + subsystemName + " " + itemId + "): " + e);
      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'get items error',
          error: 'get items error',
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  async getPage(hw_type: string, type: string, item_id?: string, request?: Request) {
    let hwTypeName = hw_type.charAt(0).toUpperCase() + hw_type.slice(1);
    let typeName = type.charAt(0).toUpperCase() + type.slice(1).replace(/-/g, '');
    let itemId = item_id !== null ? item_id : null;

    //console.log(hwTypeName + " " + typeName + " " + itemId);

    let page: PageDefinition;
    try {
      // damn 3par
      if (!isNaN(+hwTypeName.charAt(0)) && (<any>Menu)['_' + hwTypeName + typeName + 'Page']) {
        page = new (<any>Menu)['_' + hwTypeName + typeName + 'Page'](itemId, request);
      } else if ((<any>Menu)[hwTypeName + typeName + 'Page']) {
        page = new (<any>Menu)[hwTypeName + typeName + 'Page'](itemId, request);
      } else {
        // Storage
        const storageHwTypes = await Architecture.getHwTypes(false, 'storage');
        if (storageHwTypes.map(hwType => hwType.hw_type).includes(hw_type) || ['sgroup', 'sgroups', 'storages', 'storage'].includes(hw_type)) {
          if ((<any>Menu)['Stor' + typeName + 'Page']) {
            page = new (<any>Menu)['Stor' + typeName + 'Page'](hwTypeName, type, itemId, request);
          } else {
            page = new (<any>Menu)['StorItemPage'](hwTypeName, type, itemId);
          }
        }

        // San
        const sanHwTypes = await Architecture.getHwTypes(false, 'san');
        if (sanHwTypes.map(hwType => hwType.hw_type).includes(hw_type)) {
          if ((<any>Menu)['San' + typeName + 'Page']) {
            page = new (<any>Menu)['San' + typeName + 'Page'](hwTypeName, type, itemId);
          } else {
            //console.log(hwTypeName + " " + typeName + " " + itemId + " " + type);
            page = new (<any>Menu)['SanItemPage'](hwTypeName, type, itemId);
          }
        }

        // Lan
        const lanHwTypes = await Architecture.getHwTypes(false, 'lan');
        if (lanHwTypes.map(hwType => hwType.hw_type).includes(hw_type)) {
          if ((<any>Menu)['Lan' + typeName + 'Page']) {
            page = new (<any>Menu)['Lan' + typeName + 'Page'](itemId, request);
          }
        }
      }

      let outPage = await page.getPage();
      return outPage;

    } catch (e) {
      console.error("[Menu] getPage error (" + hwTypeName + " " + typeName + " " + itemId + "): " + e);
      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'get page error',
          error: 'get page error',
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }

  async getPath(hw_type: string, type: string, item_id?: string) {
    let hwTypeName = hw_type.charAt(0).toUpperCase() + hw_type.slice(1);
    let typeName = type.charAt(0).toUpperCase() + type.slice(1).replace(/-/g, '');
    let itemId = item_id !== null ? item_id : null;

    let page: PageDefinition;
    try {
      if ((<any>Menu)[hwTypeName + typeName + 'Page']) {
        page = new (<any>Menu)[hwTypeName + typeName + 'Page'](itemId);
      } else {
        // Storage
        const storageHwTypes = await Architecture.getHwTypes(false, 'storage');
        if (storageHwTypes.map(hwType => hwType.hw_type).includes(hw_type)) {
          if ((<any>Menu)['Stor' + typeName + 'Page']) {
            page = new (<any>Menu)['Stor' + typeName + 'Page'](hwTypeName, type, itemId);
          } else {
            page = new (<any>Menu)['StorItemPage'](hwTypeName, type, itemId);
          }
        }

        // San
        const sanHwTypes = await Architecture.getHwTypes(false, 'san');
        if (sanHwTypes.map(hwType => hwType.hw_type).includes(hw_type)) {
          if ((<any>Menu)['San' + typeName + 'Page']) {
            page = new (<any>Menu)['San' + typeName + 'Page'](hwTypeName, type, itemId);
          } else {
            page = new (<any>Menu)['SanItemPage'](hwTypeName, type, itemId);
          }
        }

        // Lan
        const lanHwTypes = await Architecture.getHwTypes(false, 'lan');
        if (lanHwTypes.map(hwType => hwType.hw_type).includes(hw_type)) {
          if ((<any>Menu)['Lan' + typeName + 'Page']) {
            page = new (<any>Menu)['Lan' + typeName + 'Page'](itemId);
          }
        }
      }

      //let page = new (<any>Menu)[hwTypeName + typeName + 'Page'](itemId);
      let items = await page.getPath();
      return items;

    } catch (e) {
      console.error("[Menu] getPath error (" + hwTypeName + " " + typeName + " " + itemId + "): " + e);
      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'get path error',
          error: 'get path error',
        },
        HttpStatus.INTERNAL_SERVER_ERROR
      );
    }
  }


  async loadTrees(folder: AbstractFolder, _class?: string) {
    let children = [];
    try {
      children = await folder.getChildren();
    } catch (error) {
      console.error(error);
    }
    for (const child of children) {
      if (child._new) {
        const folder = _class ? new child._new(child.hwType, child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem, child.itemId) : new child._new(child.itemId);
        child.children = await this.loadTrees(folder, _class);
      }
    }
    return children;
  }

  recursiveItemWalk(currentChildren: MenuItem[], item_id: string) {
    for (const child of currentChildren) {
      if (child.itemId === item_id) {
        return child;
      }
      else if (child.children) {
        const result = this.recursiveItemWalk(child.children, item_id);
        if (result) {
          return result;
        }
      }
    }
  }

  recursiveFolderWalk(currentChildren: MenuItem[], item_id: string) {
    for (const child of currentChildren) {
      if (child.itemId === item_id) {
        return child;
      }
      else if (child.children) {
        const result = this.recursiveFolderWalk(child.children, item_id);
        if (result) {
          return result;
        }
      }
    }
    return null;
  }

  /*
       _________.__    .__  __      ___ ___
      /   _____/|  |__ |__|/  |_   /   |   \_____  ______ ______   ____   ____   ______
      \_____  \ |  |  \|  \   __\ /    ~    \__  \ \____ \\____ \_/ __ \ /    \ /  ___/
      /        \|   Y  \  ||  |   \    Y    // __ \|  |_> >  |_> >  ___/|   |  \\___ \
     /_______  /|___|  /__||__|    \___|_  /(____  /   __/|   __/ \___  >___|  /____  >
             \/      \/                  \/      \/|__|   |__|        \/     \/     \/
  */

  /*
  ░▒▓███████▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░▒▓████████▓▒░      ░▒▓█▓▒░░▒▓█▓▒░░▒▓██████▓▒░░▒▓███████▓▒░░▒▓███████▓▒░░▒▓████████▓▒░▒▓███████▓▒░ ░▒▓███████▓▒░
  ░▒▓█▓▒░      ░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░  ░▒▓█▓▒░          ░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░      ░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░
  ░▒▓█▓▒░      ░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░  ░▒▓█▓▒░          ░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░      ░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░
  ░▒▓██████▓▒░░▒▓████████▓▒░▒▓█▓▒░  ░▒▓█▓▒░          ░▒▓████████▓▒░▒▓████████▓▒░▒▓███████▓▒░░▒▓███████▓▒░░▒▓██████▓▒░ ░▒▓█▓▒░░▒▓█▓▒░░▒▓██████▓▒░
         ░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░  ░▒▓█▓▒░          ░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░      ░▒▓█▓▒░      ░▒▓█▓▒░      ░▒▓█▓▒░░▒▓█▓▒░      ░▒▓█▓▒░
         ░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░  ░▒▓█▓▒░          ░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░      ░▒▓█▓▒░      ░▒▓█▓▒░      ░▒▓█▓▒░░▒▓█▓▒░      ░▒▓█▓▒░
  ░▒▓███████▓▒░░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░  ░▒▓█▓▒░          ░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓█▓▒░      ░▒▓█▓▒░      ░▒▓████████▓▒░▒▓█▓▒░░▒▓█▓▒░▒▓███████▓▒░
  */

  async searchItems(request: Request, _class: string, hw_type?: string, search?: string) {

    const start = performance.now();

    /*const folder = await this.getFolder();

    console.log("Time: " + (performance.now() - start));

    return folder;

    await this.loadMenuTrees();
    return [];*/
    //get only the items that we can get through search
    const ilikeExpresion = '%' + (search ? search : "") + '%';
    const searchItems = await this.objectItemsRepository.find({
      where: [{
        label: ILike(ilikeExpresion),
        alias: IsNull(),
        hw_type: hw_type ? hw_type === "power" ? In([hw_type, "linux"]) : hw_type : undefined,
        hw_type_entity: {
          class: _class
        }
      },
      {
        alias: ILike(ilikeExpresion),
        hw_type: hw_type ? hw_type === "power" ? In([hw_type, "linux"]) : hw_type : undefined,
        hw_type_entity: {
          class: _class
        }
      },
      ],
      relations: {
        parents: {
          _parent: true
        }
      },
      select: {
        item_id: true,
        subsystem: true,
        parents: {
          parent: true,
          _parent: {
            subsystem: true
          }
        }
      }
    });

    const itemHasChildren: Record<string, boolean> = {};
    const childrenSubsystems: Record<string, Record<string, boolean>> = {};
    const items: Record<string, boolean> = {};

    for (const searchItem of searchItems) {
      if (!(searchItem.item_id in itemHasChildren)) {
        itemHasChildren[searchItem.item_id] = false;
      }
      items[searchItem.item_id] = true;
      for (const searchItemParent of searchItem.parents) {
        itemHasChildren[searchItemParent.parent] = true;
        if (!childrenSubsystems[searchItemParent.parent]) {
          childrenSubsystems[searchItemParent.parent] = {};
        }
        for (const _parent of searchItem.parents) {
          if (!_parent._parent) {
            continue;
          }
          childrenSubsystems[searchItemParent.parent][_parent._parent.subsystem] = true;
        }
        childrenSubsystems[searchItemParent.parent][searchItem.subsystem] = true;
      }
    }
    if (searchItems.find(item => item.item_id.startsWith("nohmc_"))) {
      itemHasChildren["agentstandalone"] = true;
      childrenSubsystems["agentstandalone"] = {
        "server": true,
        "agentstandalone": true
      };
      items["agentstandalone"] = true;
    }
    let rootFolder = null;
    if (['storage', 'san', 'lan'].includes(_class)) {
      rootFolder = _class === 'storage'
        ? rootFolder = new (<any>Menu)['StorRootFolder'](hw_type, request)
        : _class === 'lan'
          ? rootFolder = new (<any>Menu)['LanRootFolder'](hw_type, null, request, true)
          : rootFolder = new (<any>Menu)['SanRootFolder'](hw_type, request, undefined, undefined, true);

      return this.filterSearchTree((await this.folderWalkTreeClass(rootFolder, itemHasChildren, request, childrenSubsystems, items)), itemHasChildren, childrenSubsystems, items);
    }
    else if (hw_type) {
      const hwTypeName = this.formatHwTypeName(hw_type);
      rootFolder = new (<any>Menu)[hwTypeName + 'RootFolder'](undefined, request, undefined, true);
      return this.filterSearchTree((await this.folderWalkTree(rootFolder, itemHasChildren, request, childrenSubsystems, items)), itemHasChildren, childrenSubsystems, items);
    } else {
      const hwTypes = await Architecture.getHwTypes(false, _class);
      const children = [];
      for (const hwType of hwTypes) {
        const hwTypeName = this.formatHwTypeName(hwType.hw_type);
        rootFolder = (<any>Menu)[hwTypeName] ? new (<any>Menu)[hwTypeName]["RootFolder"](undefined, request, undefined, true) : (<any>Menu)[hwTypeName + 'RootFolder'] ? new (<any>Menu)[hwTypeName + 'RootFolder'](undefined, request, undefined, true) : undefined;
        if (!rootFolder) {
          continue;
        }
        const menuFolder = new MenuFolder(hwType.label, "hw_type/" + hwType.hw_type, hwType.hw_type);
        menuFolder.children = (await this.folderWalkTree(rootFolder, itemHasChildren, request, childrenSubsystems, items));
        children.push(menuFolder);
      }
      return this.filterSearchTree(children, itemHasChildren, childrenSubsystems, items);
    }

  }

  private async folderWalkTreeClass(folder: AbstractFolder, itemHasChildren: Record<string, boolean>, request: Request, subsystems?: Record<string, Record<string, boolean>>, items?: Record<string, boolean>): Promise<MenuItem[]> {
    const children = await folder.getChildren();

    const count = children.reduce((acc, child) => folder.itemId && child.itemId === folder.itemId && child._new ? acc + 1 : acc, 0);
    if (count > 1) {
      for (const child of children) {
        if (child._new && subsystems[folder.itemId]) {
          if (subsystems[folder.itemId][child.subsystem]) {
            if (itemHasChildren[child.itemId]) {
              const subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem;
              const folder = new child._new(child.hwType, subsys, child.itemId, request, child.url.includes("group_id") ? child.url.split("group_id=")[1] : null);
              child.children = this.folderWalkTreeClass(folder, itemHasChildren, request, subsystems, items) as any;
            } else {
              const subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem;
              child.children = new child._new(child.hwType, subsys, child.itemId, request, child.url.includes("group_id") ? child.url.split("group_id=")[1] : null).getChildren();
            }
          } else {
            for (const subsys of Object.keys(subsystems[folder.itemId])) {
              if (child.subsystem.includes(subsys)) {
                if (itemHasChildren[child.itemId]) {
                  const subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem;
                  const folder = new child._new(child.hwType, subsys, child.itemId, request, child.url.includes("group_id") ? child.url.split("group_id=")[1] : null);
                  child.children = this.folderWalkTreeClass(folder, itemHasChildren, request, subsystems, items) as any;
                } else {
                  const subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem;
                  child.children = new child._new(child.hwType, subsys, child.itemId, request, child.url.includes("group_id") ? child.url.split("group_id=")[1] : null).getChildren();
                }
              }
            }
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
    for (const child of children) {
      if (child._new) {
        if (itemHasChildren[child.itemId]) {
          const subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem;
          const folder = new child._new(child.hwType, subsys, child.itemId, request, child.url.includes("group_id") ? child.url.split("group_id=")[1] : null);
          child.children = await this.folderWalkTreeClass(folder, itemHasChildren, request, subsystems, items);
        } else if (child.itemId in itemHasChildren) {
          const subsys = child.url.includes("-items") ? child.subsystem + "-items" : child.subsystem;
          child.children = await new child._new(child.hwType, subsys, child.itemId, request, child.url.includes("group_id") ? child.url.split("group_id=")[1] : null).getChildren();
        }
      }
    }
    return children;
  }

  private async folderWalkTree(folder: AbstractFolder, itemHasChildren: Record<string, boolean>, request: Request, subsystems?: Record<string, Record<string, boolean>>, items?: Record<string, boolean>): Promise<MenuItem[]> {
    const children = await folder.getChildren();

    const count = children.reduce((acc, child) => folder.itemId && child.itemId === folder.itemId && child._new ? acc + 1 : acc, 0);
    if (count > 1) {
      for (const child of children) {
        if (child._new && subsystems[folder.itemId]) {
          if (subsystems[folder.itemId][child.subsystem]) {
            if (itemHasChildren[child.itemId]) {
              const folder = new child._new(child.itemId, request);
              child.children = this.folderWalkTree(folder, itemHasChildren, request, subsystems, items) as any;
            } else {
              child.children = new child._new(child.itemId, request).getChildren();
            }
          } else {
            for (const subsys of Object.keys(subsystems[folder.itemId])) {
              if (child.subsystem.includes(subsys)) {
                if (itemHasChildren[child.itemId]) {
                  const folder = new child._new(child.itemId, request);
                  child.children = this.folderWalkTree(folder, itemHasChildren, request, subsystems, items) as any;
                } else {
                  child.children = new child._new(child.itemId, request).getChildren();
                }
              }
            }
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
    for (const child of children) {
      if (child._new) {
        if (itemHasChildren[child.itemId] || child.title === "CMC") {
          const folderId = child.subsystem === 'agentstandalone' ? (child.url?.match(/ids=([^&]+)/)?.[1] || child.itemId) : child.itemId;
          const folder = new child._new(folderId);
          child.children = await this.folderWalkTree(folder, itemHasChildren, request, subsystems, items);
        } else if (child.itemId in itemHasChildren) {
          child.children = await new child._new(child.itemId).getChildren();
        }
      }
    }
    return children;
  }

  private filterSearchTree(menuNodes: MenuItem | MenuItem[], itemHasChildren: Record<string, boolean>, subsystems?: Record<string, Record<string, boolean>>, items?: Record<string, boolean>) {
    if (Array.isArray(menuNodes)) {
      return menuNodes.filter(node => this.filterSearchTree(node, itemHasChildren, subsystems, items));
    } else {
      if (menuNodes.children) {
        if (items[menuNodes.itemId] && !itemHasChildren[menuNodes.itemId]) {
          return menuNodes;
        } else {
          menuNodes.children = this.filterSearchTree(menuNodes.children, itemHasChildren, subsystems, items);
          return menuNodes.children.length > 0 ? menuNodes : null;
        }
      } else {
        delete menuNodes.children;
        if (items[menuNodes.itemId]) {
          return menuNodes;
        } else {
          return null;
        }
      }
    }
  }

  private formatHwTypeName(hw_type: string): string {
    return hw_type.charAt(0).toUpperCase() + hw_type.slice(1);
  }

  private isNamespace(hw_type: string): boolean {
    return (<any>Menu)[hw_type] !== undefined ? true : false;
  }

  public async getMenuFavorites(user_id: number): Promise<MenuFavorites[]> {
    return (await this.menuFavoritesRepository.find({
      where: {
        user_id: user_id
      },
      relations: {
        _item: true
      }
    })).map(fav => {
      if (fav._item && fav._item.alias) {
        const splitLabel = fav.label.split(" (");
        if (splitLabel.length > 1) {
          fav.label = fav.label.replaceAll(splitLabel[0], fav._item.alias);
        }
      }
      fav._item = undefined;
      return fav;
    });
  }

  public async saveMenuFavorites(favoritesDTO: MenuFavoritesDTO) {
    let item_id = favoritesDTO.url.split("item_id=")[1];
    item_id = item_id ? item_id.split("&")[0] : null;
    const existingFavorite = await this.menuFavoritesRepository.findOne({
      where: {
        user_id: favoritesDTO.user_id,
        label: favoritesDTO.label,
        url: favoritesDTO.url,
        item_id: item_id
      }
    });

    if (existingFavorite) {
      throw new HttpException(
        {
          statusCode: HttpStatus.CONFLICT,
          message: 'Favorite already exists',
          error: 'Favorite already exists',
        },
        HttpStatus.CONFLICT
      );
    } else {

      //fetch item to get alias for label if exists, butt need to do raw query cos subscriber auto replaces label with alias
      const [item] = await this.objectItemsRepository.query(
        'SELECT item_id, label, alias FROM object_items WHERE item_id = $1',
        [item_id]
      );
      console.log("Item for favorite: ", item);
      const originalLabel = favoritesDTO.label;
      if (item && item.alias) {
        favoritesDTO.label = favoritesDTO.label.replaceAll(item.alias, item.label);
      }

      const newFavorite = this.menuFavoritesRepository.create({ ...favoritesDTO, item_id: item_id });
      return { ...await this.menuFavoritesRepository.save(newFavorite), label: originalLabel };
    }
  }

  public async deleteMenuFavorites(favoritesDTO: MenuFavoritesDTO) {
    const existingFavorite = await this.menuFavoritesRepository.findOne({
      where: {
        user_id: favoritesDTO.user_id,
        url: favoritesDTO.url
      }
    });

    if (existingFavorite) {
      await this.menuFavoritesRepository.remove(existingFavorite);
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.NOT_FOUND,
          message: 'Favorite not found, cant be deleted',
          error: 'Favorite not found, cant be deleted',
        },
        HttpStatus.NOT_FOUND
      );
    }
  }

  async getItemById(item_id: string) {
    return this.objectItemsRepository.findOneBy({ item_id: item_id });
  }

  async getTapeRoot(request: Request) {
    const { TapeRootFolder } = require('./menu/Tape');
    return await (new TapeRootFolder('tape', "", "", request)).getChildren();
  }

  async getClassByHwType(hw_type: string): Promise<string> {
    return (await this.hwTypesRepository.findOneBy({ hw_type: hw_type }))?.class;
  }
}
