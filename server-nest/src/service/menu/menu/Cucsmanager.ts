import { Request } from 'express';
import { Any, FindOptionsWhere, In, IsNull, Not } from 'typeorm';

import { BOX_TYPE, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { ServerGroup } from '@xormon/entity/serverGroup.entity';
import { ServerGroupItems } from '@xormon/entity/serverGroupItems.entity';
import { CHART_TYPE, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { ClassKey } from '@xormon/common/constants/class.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { Page, Tab, Box, TextBox, MenuFormPageItem, HsTableBox } from '@xormon/common/pageResponse.dto';
import { getDataSource } from "@xormon/config/dataSource";
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { Serversp } from "@xormon/service/metrics/class/ServerSP";
import { StatusType } from '@xormon/entity/healthStatus.entity';
import { ItemRelation } from "@xormon/entity/itemRelation.entity";
import { Summary } from '@xormon/service/menu/menu/Summary';

import { getGroupFoldersMenu } from "./AbstractMenu";
import { GraphBuilder } from './GraphBuilder';
import { HealthStatus } from './HealthStatus';
import { DefaultFolder, DefaultPage } from './MenuDefinitions';
import { URL } from './URL';

export namespace Cucsmanager {

  export class CFolder extends DefaultFolder {
    hwType: string = 'cucsmanager';
  }

  export class RootFolder extends CFolder {
    async getChildren(request?: Request) {
      const menuItems = [];

      menuItems.push(new MenuLink("Totals", `${this.hwType}/global-totals`, 'global-totals'));
      menuItems.push(new MenuLink("Health Status", `${this.hwType}/global-health-status`, 'global-health-status'));

      const devices = (await this.objectItemsRepository.findBy({
        hw_type: this.hwType,
        subsystem: 'device',
      })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

      const { groupItems, filterIds } = await getGroupFoldersMenu(this.request, this.hwType + '/group', 'group', GroupFolder, undefined, this.hwType);
      menuItems.push(...groupItems);

      for (const device of devices) {
        const path = this.hwType + '/device?ids=' + device.item_id;
        menuItems.push(new MenuFolder(device.label, path, this.hwType, 'device', device.item_id, DeviceFolder));
      }

      return menuItems;
    }
  }

  export class GroupFolder extends CFolder {
    children?: Array<MenuItem>;
    itemId: string;

    objectItemsRepository = getDataSource().getRepository(ObjectItem);
    serverGroupRepository = getDataSource().getRepository(ServerGroup);
    subsystem: string = "group";

    async getChildren() {
      const menuItems = [];

      const sGroup = await this.serverGroupRepository.findOne({
        where: {
          server_group_id: this.itemId,
          server_group_items: {
            isPrimary: true,
            _item: {
              deletedAt: IsNull()
            }
          }
        },
        relations: {
          server_group_items: {
            _item: true
          }
        }
      });
      if (sGroup) {
        if (sGroup.server_group_items && sGroup.server_group_items.length) {
          menuItems.push(
            new MenuLink(
              'Totals',
              this.hwType + '/group-totals?item_id=' + this.itemId + '&group_id=' + this.itemId,
              'group-totals',
              this.itemId,
              true
            )
          );
          menuItems.push(
            new MenuLink(
              'Health Status',
              this.hwType + '/group-status?item_id=' + this.itemId + '&group_id=' + this.itemId,
              'group-status',
              this.itemId,
              true
            )
          );
        }
        for (const { _item: item } of sGroup.server_group_items) {
          menuItems.push(
            new MenuFolder(
              item.label,
              item.hw_type + "/device?ids=" + item.item_id + "&group_id=" + this.itemId,
              item.hw_type,
              "device",
              item.item_id,
              DeviceFolder
            )
          );
        }
      }

      this.children = menuItems;

      return menuItems;
    }
  }

  export class DeviceFolder extends CFolder{
    async getChildren() {
      const menuItems = [];

      const groupedItemId = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;

      menuItems.push(new MenuLink("Totals", `${this.hwType}/totals?item_id=${groupedItemId}`, 'totals', groupedItemId));
      menuItems.push(new MenuLink("Health Status", `${this.hwType}/health-status?item_id=${groupedItemId}`, 'health-status', groupedItemId));
      menuItems.push(new MenuLink("Configuration", `${this.hwType}/configuration?item_id=${groupedItemId}`, 'configuration', groupedItemId));

      const subsystems = {
        equipmentchassis: {
          _class: EquipmentchassisFolder,
          label: "Chassis",
        },
        networkelement: {
          _class: NetworkelementFolder,
          label: "Switch",
        },
      };

      for (const subsystem in subsystems) {
        const { _class, label } = subsystems[subsystem];
        const path = this.hwType + `/${subsystem}?ids=` + groupedItemId;
        menuItems.push(new MenuFolder(label, path, this.hwType, subsystem, this.itemId, _class));
      }

      return menuItems;
    }

    async getChildrenAcl() {
      return [];
    }
  }

  export class EquipmentchassisFolder extends CFolder {
    subsystem = "equipmentchassis";

    async getChildren() {
      const menuItems = [];

      const items = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: this.subsystem
        },
        order: {
          label: "ASC",
        },
      });

      for (const item of items) {
        const groupedItemItemId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
        const path = this.hwType + `/${this.subsystem}-item?ids=` + groupedItemItemId;
        menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem + "-item", item.item_id, EquipmentchassisitemFolder));
      }

      return menuItems;
    }
  }

  export class FooFolder extends CFolder {

    subsystem: string;
    folderClass: any;

    async getChildren() {
      const menuItems = [];
      const items = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId
          },
          subsystem: this.subsystem
        },
        order: {
          label: "ASC",
        },
      });

      for (const item of items) {
        const groupedItemItemId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
        const path = this.hwType + `/${this.subsystem}-item?ids=` + groupedItemItemId;
        menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem + "-item", item.item_id, this.folderClass));
      }

      return menuItems;
    }
  }

  export class NetworkelementFolder extends FooFolder {
    subsystem = "networkelement";
    folderClass = NetworkelementitemFolder;

    async getChildren() {
      const menuItems = await super.getChildren();

      const groupedItemId: string = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;

      menuItems.unshift(
        new MenuLink(
          "Totals",
          `${this.hwType}/${this.subsystem}-totals?item_id=${groupedItemId}`,
          `${this.subsystem}-totals`,
          this.itemId
        )
      );

      return menuItems;
    }
  }

  export class SubsystemFolder extends CFolder {
    subsystem: string;

    async getChildren() {
      const menuItems = [];

      const items = await this.objectItemsRepository.find({
        relations: {
          parents: true,
        },
        where: {
          parents: {
            parent: this.itemId.toString(),
          },
          subsystem: this.subsystem,
        },
        order: {
          label: "ASC",
        },
      });

      for (const item of items) {
        const groupedItemItemId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
        const path = this.hwType + '/' + this.subsystem + '-item?item_id=' + groupedItemItemId;
        menuItems.push(new MenuLink(item.label, path, `${this.subsystem}-item`, groupedItemItemId));
      }

      return menuItems;
    }
  }

  export class SubsystemItemFolder extends SubsystemFolder {

    async getChildren() {
      const menuItems = [];

      return menuItems;
    }
  }

  export class EquipmentchassisitemFolder extends SubsystemItemFolder {
    subsystem = "equipmentchassis";

    async getChildren() {
      const menuItems = await super.getChildren();

      const groupedItemId: string = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;

      menuItems.unshift(
        new MenuLink(
          "Totals",
          `${this.hwType}/${this.subsystem}-totals?item_id=${groupedItemId}`,
          `${this.subsystem}-totals`,
          this.itemId
        )
      );

      const subsystems = {
        computeblade: {
          _class: ComputebladeFolder,
          label: "Blade",
        },
        equipmentpsu: {
          _class: EquipmentpsuFolder,
          label: "Power Supply",
        },
      };
      for (const subsystem in subsystems) {
        const { _class, label } = subsystems[subsystem];
        const path = this.hwType + `/${subsystem}?ids=` + groupedItemId;
        menuItems.push(new MenuFolder(label, path, this.hwType, subsystem, this.itemId, _class));
      }

      return menuItems;
    }
  }

  export class NetworkelementitemFolder extends SubsystemItemFolder {
    subsystem = "networkelement";

    async getChildren() {
      const menuItems = await super.getChildren();

      const groupedItemId: string = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;
      menuItems.push(new MenuLink("System", `${this.hwType}/${this.subsystem}-system?item_id=${groupedItemId}`, `${this.subsystem}-system`, this.itemId));

      return menuItems;
    }
  }

  export class ComputebladeFolder extends FooFolder {
    subsystem = "computeblade";
    folderClass = ComputebladeitemFolder;

    async getChildren() {
      const menuItems = await super.getChildren();

      const groupedItemId: string = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;
      menuItems.unshift(new MenuLink("Totals", `${this.hwType}/${this.subsystem}-totals?item_id=${groupedItemId}`, `${this.subsystem}-totals`, this.itemId));

      return menuItems;
    }
  }

  export class ComputebladeitemFolder extends SubsystemItemFolder {
    subsystem = "computeblade";

    async getChildren() {
      const menuItems = await super.getChildren();

      const groupedItemId: string = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;
      menuItems.push(new MenuLink("CPU", `${this.hwType}/${this.subsystem}-cpu?item_id=${groupedItemId}`, `${this.subsystem}-cpu`, this.itemId));

      return menuItems;
    }
  }

  export class EquipmentpsuFolder extends FooFolder {
    subsystem = "equipmentpsu";
    folderClass = EquipmentpsuitemFolder;

    async getChildren() {
      const menuItems = await super.getChildren();

      const groupedItemId: string = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;
      menuItems.unshift(new MenuLink("Totals", `${this.hwType}/${this.subsystem}-totals?item_id=${groupedItemId}`, `${this.subsystem}-totals`, this.itemId));

      return menuItems;
    }
  }

  export class EquipmentpsuitemFolder extends SubsystemItemFolder {
    subsystem = "equipmentpsu";

    async getChildren() {
      const menuItems = await super.getChildren();

      const groupedItemId: string = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;
      menuItems.push(new MenuLink("Performance", `${this.hwType}/${this.subsystem}-performance?item_id=${groupedItemId}`, `${this.subsystem}-performance`, this.itemId));

      return menuItems;
    }
  }

  export class CPage extends DefaultPage {
    hwType: string = "cucsmanager";
    withItemId: boolean = true;
    rootFolder: Newable<DefaultFolder> = RootFolder;
  };

  export class ConfigurationPage extends CPage {
    async getPage() {

      const tabs: Tab[] = [];

      const objectItemsRepository = getDataSource().getRepository(ObjectItem);
      const itemRelationsRepository = getDataSource().getRepository(ItemRelation);
      const whereobj = { parent: this.itemId };

      const children = await objectItemsRepository.find({
        where: {
          parents: {
            parent: this.itemId,
          },
        },
        relations: {
          parents: true,
        },
      });

      const ids = [this.itemId, ...children.map(ch => ch.item_id)];

      const itemProperties = await this.itemPropertiesRepository.find({
        where: {
          item_id: Any(ids),
        },
      });

      const propertiesMap: Record<string, any> = {}
      for (const row of itemProperties) {
        if (propertiesMap[row.item_id] === undefined) {
          propertiesMap[row.item_id] = [];
        }
        propertiesMap[row.item_id].push(row);
      }

      const itemMap: Record<string, any> = {};
      for (const child of children) {
        itemMap[child.item_id] = child;
      }

      const chassisChildrenSubsystems = ["equipmentpsu", "computeblade"];
      const chassisChildren = children.filter(ch => chassisChildrenSubsystems.includes(ch.subsystem));
      if (chassisChildren.length > 0) {
        const chassisChildData = await objectItemsRepository.find({
          where: {
            item_id: Any(chassisChildren.map(ch => ch.item_id)),
          },
          relations: {
            parents: true,
          },
        });
        for (const chassisChild of chassisChildData) {
          for (const { parent } of chassisChild.parents) {
            if (itemMap[parent]?.subsystem === "equipmentchassis") {
              itemMap[chassisChild.item_id].chassisId = parent;
              break;
            }
          }
        }
      }

      const confTables = {
        computeblade: {
          itemLabel: "Blade",
          parentSubsystems: [{
            subsystem: "equipmentchassis",
            label: "Chassis",
          }],
        },
        equipmentchassis: {
          itemLabel: "Chassis",
        },
        equipmentpsu: {
          itemLabel: "Power Supply",
          parentSubsystems: [{
            subsystem: "equipmentchassis",
            label: "Chassis",
          }],
        },
        networkelement: {
          itemLabel: "Switch",
        },
      };

      const subsystems = {
        topsystem: "Device",
        equipmentchassis: "Chassis",
        computeblade: "Blade",
        equipmentpsu: "Power Supply",
        networkelement: "Switch",
      }

      for (const subsystem in subsystems) {
        const sName = subsystems[subsystem];
        const isDevice = (subsystem === "topsystem");
        const items = isDevice
            ? [{item_id: this.itemId, label: "Device"}]
            : children.filter(ch => ch.subsystem === subsystem);

        const confTable = confTables[subsystem];
        if (confTable !== undefined) {
          const ct = this.configTable(
            items.filter(i => i.subsystem === subsystem).map(i => i.item_id),
            confTable.columns,
            confTable.parentSubsystems
          );
          if (confTable.parentSubsystems !== undefined) {
            ct.sortByColumn(1, "desc", true);
          }
          ct.setItemLabel(confTable.itemLabel);

          tabs.push({
            title: sName,
            tabId: subsystem,
            content: [await ct.generate()],
          });

          continue;
        }

        const configTable = this.table();
        if (!isDevice) {
          configTable.addHeader({ value: sName });
        }
        const isChassisChild = chassisChildrenSubsystems.includes(subsystem);
        if (isChassisChild) {
          configTable.addHeader({ value: "Chassis" });
        }
        configTable.addHeader({ value: "Key" });
        configTable.addHeader({ value: "Value" });
        for (const item of items) {
          if (isChassisChild) {
            if (itemMap[item.item_id].chassisId === undefined) {
              continue;
            }
          }
          for (const row of propertiesMap[item.item_id]) {
            const targetURLs = {
              computeblade: "cpu",
              equipmentpsu: "performance",
              networkelement: "system",
            };
            const values = [
              {
                value: item.label,
                url: URL.generate(
                  "cucsmanager",
                  `${subsystem}-${targetURLs[subsystem] ?? "totals"}`,
                  item.item_id,
                  undefined,
                  undefined,
                  this.group_id
                ),
              },
              Serversp.technology.cucsmanager.subsystems[subsystem]?.configuration[row.property_name]?.label ?? row.property_name,
              row.property_value
            ];
            if (isDevice) {
              void values.shift();
            } else if (isChassisChild) {
              const url = URL.generate(
                "cucsmanager",
                'equipmentchassis-totals',
                itemMap[item.item_id].chassisId,
                undefined,
                undefined,
                this.group_id
              );
              values.splice(1, 0, {
                url,
                value: itemMap[itemMap[item.item_id].chassisId].label,
              });
            }
            const tableRow = values.map((value, order) => {
              if (typeof value === "string") {
                return { order, value };
              }
              return {
                order,
                ...value,
              };
            });
            configTable.addRow(tableRow);
          }
        }

        tabs.push({
          title: sName,
          tabId: subsystem,
          content: [configTable.generateBox()],
        });
      }

      return new Page("Configuration", tabs);
    }
  }

  export class TotalsPage extends CPage {

    total: boolean = false;

    async getPage() {

      const tabs: Tab[] = [];

      const isGroupTotal = ((this.itemId !== null) && this.total);
      const isGlobalTotal = ((this.itemId === null) && this.total);

      const devices = [];

      if (isGroupTotal) {
        const parents = await this.itemRelationsRepository.find({
          where: {
            parent: this.itemId,
          },
        });
        devices.push(...parents.map(x => x.child));
      } else if (isGlobalTotal) {
        const parents = await this.objectItemsRepository.find({
          where: {
            hw_type: "cucsmanager",
            subsystem: "device",
          },
        });
        devices.push(...parents.map(x => x.item_id));
      } else {
        devices.push(this.itemId);
      }

      const chassis = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: Any(devices),
          },
          hw_type: this.hwType,
          subsystem: "equipmentchassis",
        },
      });

      const chassisChildren = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: Any(chassis.map(ch => ch.item_id)),
          },
          hw_type: this.hwType,
        },
      });

      const switches = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: Any(devices),
          },
          hw_type: this.hwType,
          subsystem: "networkelement",
        },
      });
      const items = [
        ...chassis,
        ...chassisChildren,
        ...switches,
      ];

      const itemsMap: Record<string, ObjectItem[]> = {};
      for (const item of items) {
        if (itemsMap[item.subsystem] === undefined) {
          itemsMap[item.subsystem] = [];
        }
        itemsMap[item.subsystem].push(item);
      }

      const tabDefinitions = [
        {
          title: "CPU Blade",
          tabId: "cpublade",
          graph: new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, "computeblade")
            .addItems(itemsMap.computeblade?.map(i => i.item_id))
            .addMetric('load', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('CPU')
            .setParent({
              label: 'Chassis',
              subsystem: 'equipmentchassis'
            })
        },
        {
          title: "CPU Switch",
          tabId: "cpuswitch",
          graph: new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, "networkelement")
            .addItems(itemsMap.networkelement?.map(i => i.item_id))
            .addMetric('load', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('CPU')
        },
        {
          title: "Power",
          tabId: "power",
          graph: new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, "equipmentchassis")
            .addItems(itemsMap.equipmentchassis?.map(i => i.item_id))
            .addMetric('inputPower', CHART_TYPE.line, false)
            .addMetric('outputPower', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('Power')
        },
        {
          title: "Temperature",
          tabId: "temperature",
          graph: new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, "equipmentpsu")
            .addItems(itemsMap.equipmentpsu?.map(i => i.item_id))
            .addMetric('ambientTemp', CHART_TYPE.line, false)
            .addMetric('psuTemp1', CHART_TYPE.line, false)
            .addMetric('psuTemp2', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('Temperature')
            .setParent({
              label: 'Chassis',
              subsystem: 'equipmentchassis'
            }),
          skipTotal: true,
        }
      ];

      for (const tabDefinition of tabDefinitions) {
        if (this.total && (tabDefinition.skipTotal ?? false)) {
          continue;
        }
        if (this.total) {
          tabDefinition.graph.addProperty(await GraphBuilder.addParentAsProperty("Device", tabDefinition.graph.getItemIds(), "device", isGroupTotal ? this.itemId : undefined));
        }
        tabs.push({
          title: tabDefinition.title,
          tabId: tabDefinition.tabId,
          content: [tabDefinition.graph.generateGraph()],
        });
      }

      return new Page("Totals", tabs);
    }
  }

  export class GlobaltotalsPage extends TotalsPage {
    total = true;
  }

  export class HealthstatusPage extends CPage {
    total: boolean = false;

    async getPage() {

      if (this.total) {
        const tabs: Tab[] = [];

        const ids = [];

        const objectItemsRepository = getDataSource().getRepository(ObjectItem);
        const itemRelationsRepository = getDataSource().getRepository(ItemRelation);
        const whereobj: Record<string, any> = { subsystem: "device", hw_type: "cucsmanager" };

        if (this.itemId) {
          whereobj.parents = { parent: this.itemId };
        }

        const children = await objectItemsRepository.find({
          relations: {
            parents: true,
          },
          where: whereobj,
        });
        for (const child of children) {
          ids.push(child.item_id);
        }

        const hsOverview = await new HealthStatus().getStatusByIds(
          ids,
          'Name',
          [StatusType.HEALTH],
          undefined,
          undefined,
          this.itemId
        );

        tabs.push({
          title: "Health Status",
          tabId: "healthstatus",
          content: [hsOverview],
        });

        return new Page("Health Status", tabs);
      }

      const tabs: Tab[] = [];

      const chassis = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId,
          },
          hw_type: this.hwType,
          subsystem: "equipmentchassis",
        },
      });

      const chassisChildrenSubsystems = ["computeblade", "equipmentpsu"];
      const chassisChildren = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: Any(chassis.map(ch => ch.item_id)),
          },
          hw_type: this.hwType,
          subsystem: Any(chassisChildrenSubsystems),
        },
      });

      const switches = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId,
          },
          hw_type: this.hwType,
          subsystem: "networkelement",
        },
      });
      const items = [
        ...chassis,
        ...chassisChildren,
        ...switches,
      ];

      const itemsMap: Record<string, ObjectItem[]> = {};
      for (const item of items) {
        if (itemsMap[item.subsystem] === undefined) {
          itemsMap[item.subsystem] = [];
        }
        itemsMap[item.subsystem].push(item);
      }

      const labels = {
        equipmentchassis: "Chassis",
        computeblade: "Blade",
        equipmentpsu: "Power Supply",
        networkelement: "Switch",
      };

      const content = [];

      for (const subsys in labels) {
        const label = labels[subsys];
        const items = itemsMap[subsys] ?? [];

        if (items.length === 0) {
          continue;
        }

        const hs = await new HealthStatus().getStatusByIds(
          items.map(item => item.item_id),
          'Name',
          [StatusType.HEALTH],
          undefined,
          chassisChildrenSubsystems.includes(subsys) ? { header: "Chassis", subsystem: "equipmentchassis" } : undefined,
          this.group_id ?? undefined
        );

        if (hs.rows.length === 0) {
          continue;
        }

        content.push({
          type: BOX_TYPE.TextBox,
          text: label,
          styleClass: TEXT_STYLE_CLASS.h3
        } as TextBox);
        content.push(hs);
      }

      tabs.push({
        title: "Health Status",
        tabId: "healthstatus",
        content,
      });

      return new Page("Health Status", tabs);
    }
  }

  export class GlobalhealthstatusPage extends HealthstatusPage {
    total = true;
  }

  export class GroupstatusPage extends HealthstatusPage {
    total = true;
  }

  export class GrouptotalsPage extends TotalsPage {
    total = true;
  }

  export class NetworkelementtotalsPage extends CPage {
    subsystem = "networkelement";

    async getPage() {

      const tabs: Tab[] = [];

      const items = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          hw_type: this.hwType,
          subsystem: this.subsystem,
          parents: {
            parent: this.itemId,
          },
        },
      });

      tabs.push({
        title: "CPU",
        tabId: "cpu",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('load', CHART_TYPE.line, false)
            .setLabel('CPU')
            .setAggregated()
            .generateGraph()
        ]
      });

      tabs.push({
        title: "Memory Available",
        tabId: "memoryavailable",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('memAvailable', CHART_TYPE.line, false)
            .setLabel('Memory')
            .setAggregated()
            .generateGraph()
        ]
      });

      tabs.push({
        title: "Memory Cached",
        tabId: "memorycached",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('memCached', CHART_TYPE.line, false)
            .setLabel('Memory')
            .setAggregated()
            .generateGraph()
        ]
      });

      return new Page("System", tabs);
    }
  }

  export class NetworkelementsystemPage extends CPage {
    subsystem = "networkelement";

    async getPage() {

      const tabs: Tab[] = [];

      const items = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: this.subsystem,
          item_id: this.itemId,
        },
      });

      tabs.push({
        title: "CPU",
        tabId: "cpu",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('load', CHART_TYPE.line, false)
            .setLabel('CPU')
            .generateGraph()
        ]
      });

      tabs.push({
        title: "Memory",
        tabId: "memory",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('memAvailable', CHART_TYPE.line, false)
            .addMetric('memCached', CHART_TYPE.line, false)
            .setLabel('Memory')
            .generateGraph()
        ]
      });

      return new Page("System", tabs);
    }
  }

  export class ComputebladecpuPage extends CPage {
    subsystem = "computeblade";

    async getPage() {

      const tabs: Tab[] = [];

      const items = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: this.subsystem,
          item_id: this.itemId,
        },
      });

      tabs.push({
        title: "CPU",
        tabId: "cpu",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('load', CHART_TYPE.line, false)
            .setLabel('CPU')
            .generateGraph()
        ]
      });

      return new Page("CPU", tabs);
    }
  }

  export class ComputebladetotalsPage extends CPage {
    subsystem = "computeblade";

    async getPage() {

      const tabs: Tab[] = [];

      const items = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId,
          },
          hw_type: this.hwType,
          subsystem: this.subsystem,
        },
      });

      tabs.push({
        title: "CPU",
        tabId: "cpu",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('load', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('CPU')
            .generateGraph()
        ]
      });

      return new Page("Totals", tabs);
    }
  }

  export class EquipmentchassistotalsPage extends CPage {
    subsystem = "equipmentchassis";

    async getPage() {

      const tabs: Tab[] = [];

      const items = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId,
          },
          hw_type: this.hwType,
          subsystem: Any(["equipmentchassis", "equipmentpsu", "computeblade"]),
        },
      });

      tabs.push({
        title: "CPU",
        tabId: "cpu",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, "computeblade")
            .addItems(items.map(i => i.item_id))
            .addMetric('load', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('CPU')
            .generateGraph()
        ]
      });

      tabs.push({
        title: "Power",
        tabId: "power",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('inputPower', CHART_TYPE.line, false)
            .addMetric('outputPower', CHART_TYPE.line, false)
            .setLabel('Power')
            .generateGraph()
        ]
      });

      tabs.push({
        title: "Power Supply",
        tabId: "powersupply",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, "equipmentpsu")
            .addItems(items.map(i => i.item_id))
            .addMetric('inputPower', CHART_TYPE.line, false)
            .addMetric('outputPower', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('Power')
            .generateGraph()
        ]
      });

      tabs.push({
        title: "Temperature",
        tabId: "temperature",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, "equipmentpsu")
            .addItems(items.map(i => i.item_id))
            .addMetric('ambientTemp', CHART_TYPE.line, false)
            .addMetric('psuTemp1', CHART_TYPE.line, false)
            .addMetric('psuTemp2', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('Temperature')
            .generateGraph()
        ]
      });

      return new Page("Totals", tabs);
    }
  }

  export class EquipmentpsutotalsPage extends CPage {
    subsystem = "equipmentpsu";

    async getPage() {

      const tabs: Tab[] = [];

      const items = await this.objectItemsRepository.find({
        relations: {
          parents: true
        },
        where: {
          parents: {
            parent: this.itemId,
          },
          hw_type: this.hwType,
          subsystem: this.subsystem,
        },
      });

      tabs.push({
        title: "Power",
        tabId: "power",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('inputPower', CHART_TYPE.line, false)
            .addMetric('outputPower', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('Power')
            .generateGraph()
        ]
      });

      tabs.push({
        title: "Temperature",
        tabId: "temperature",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('ambientTemp', CHART_TYPE.line, false)
            .addMetric('psuTemp1', CHART_TYPE.line, false)
            .addMetric('psuTemp2', CHART_TYPE.line, false)
            .setAggregated()
            .setLabel('Temperature')
            .generateGraph()
        ]
      });

      return new Page("Totals", tabs);
    }
  }


  export class EquipmentpsuperformancePage extends CPage {
    subsystem = "equipmentpsu";

    async getPage() {

      const tabs: Tab[] = [];

      const items = await this.objectItemsRepository.find({
        where: {
          hw_type: this.hwType,
          subsystem: this.subsystem,
          item_id: this.itemId,
        },
      });

      tabs.push({
        title: "Power",
        tabId: "power",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('inputPower', CHART_TYPE.line, false)
            .addMetric('outputPower', CHART_TYPE.line, false)
            .setLabel('Power')
            .generateGraph()
        ]
      });

      tabs.push({
        title: "Temperature",
        tabId: "temperature",
        content: [
          new GraphBuilder(ClassKey.SERVERSP, HwTypeKey.CUCSMANAGER, this.subsystem)
            .addItems(items.map(i => i.item_id))
            .addMetric('ambientTemp', CHART_TYPE.line, false)
            .addMetric('psuTemp1', CHART_TYPE.line, false)
            .addMetric('psuTemp2', CHART_TYPE.line, false)
            .setLabel('Temperature')
            .generateGraph()
        ]
      });

      return new Page("Performance", tabs);
    }
  }

}