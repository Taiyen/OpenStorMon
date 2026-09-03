import { CHART_TYPE, TABLE_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { ItemProperty } from "@xormon/entity/itemProperty.entity";
import { ItemRelation } from "@xormon/entity/itemRelation.entity";
import { Color } from '@const/color.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { Page, Tab, Box, TextBox, MenuFormPageItem, HsTableBox } from '@xormon/common/pageResponse.dto';
import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { Heatmap } from './Heatmap';
import { HealthStatus } from './HealthStatus';
import { Table } from './Table';
import { URL } from './URL';
import { DefaultFolder, DefaultPage } from './MenuDefinitions';
import { GraphBuilder } from './GraphBuilder';
import { ConfigurationTable } from './ConfigurationTable';
import { Any, FindOptionsWhere, In, IsNull, Not } from 'typeorm';
import { StatusType } from '@xormon/entity/healthStatus.entity';
import { BOX_TYPE, TEXT_STYLE_CLASS } from "@xormon/common/constants/pageResponse.constants";
import { getDataSource } from "@xormon/config/dataSource";
import { HealthStatus as HealthStatusEntity } from '@xormon/entity/healthStatus.entity';
import { STATUS } from "@const/healthStatus.constants";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";
import { ServerGroup } from '@xormon/entity/serverGroup.entity';
import { User } from '@xormon/service/users/User';
import { Request } from 'express';
import { ServerGroupItems } from '@xormon/entity/serverGroupItems.entity';
import { Summary } from '@xormon/service/menu/menu/Summary';
import { getGroupFoldersMenu } from "./AbstractMenu";
import { HealthStatusTimelineBoxFactory } from "./HealthStatusTimelineBuilder";

function formatDate(val) {
  if ((val === undefined) || (val === null)) {
    return null;
  }
  if (val instanceof Date) {
    return val.getTime() / 1000;
  };
  if (String(val).match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\\.\d{3})?(Z.*)?/) === null) {
    return null;
  }
  const date = new Date(val);
  try {
    date.toISOString();
  } catch (err) {
    if (err instanceof RangeError) {
      return null;
    }
    throw err;
  }
  return date.getTime() / 1000;
}

function union<T>(a: Set<T>, b: Set<T>) {
  const ret: Set<T> = new Set<T>(a);
  for (const element of b) {
    ret.add(element);
  }
  return ret;
}

export async function makeHWInventory(itemId, hwType, tabKey = "Name", total = false, group = false, group_id = null, request = null) {
  const objectItemsRepository = getDataSource().getRepository(ObjectItem);
  const itemRelationsRepository = getDataSource().getRepository(ItemRelation);
  const itemPropertiesRepository = getDataSource().getRepository(ItemProperty);
  const itemIdsSource: any[] = (total || group)
    ? (await objectItemsRepository.find({
      where: {
        hw_type: hwType,
        subsystem: "device",
        parents: {
          parent: itemId ? itemId : undefined,
        },
      },
      relations: {
        parents: true,
      },
    }))
    : [{ item_id: itemId }];

  const children = (await itemRelationsRepository.find({
    where: { parent: In(itemIdsSource.map((x) => x.item_id)) },
  }));

  const itemIdsCombined = [...itemIdsSource, ...children.map(x => ({ item_id: x.child }))];

  const items: any[] = (total || group)
    ? await ACLCheck.filterObjectItemsWithRequest(request, itemIdsCombined)
    : itemIdsCombined;

  const data = await itemPropertiesRepository.find({
    where: {
      item_id: In(items.map((x) => x.item_id)),
      property_name: "hwinv",
    },
  });

  if ((data ?? []).length === 0) {
    return null;
  }

  const itemsWithParents = await objectItemsRepository.find({
    relations: {
      parents: { _parent: true },
    },
    where: {
      item_id: In(items.map((x) => x.item_id)),
    }
  });
  const parents: Record<string, string> = {};
  for (const item of itemsWithParents) {
    const { item_id } = item;
    const parent = item.parents.find((ir) => ir._parent.subsystem === "device")?._parent;
    parents[item_id] = parent?.item_id ?? item_id;
  }

  const hwinv: Record<string, any> = {};
  for (const row of data) {
    const device_id = parents[row.item_id];
    if (hwinv[device_id] === undefined) {
      hwinv[device_id] = {};
    }
    const deviceTabs = hwinv[device_id];
    const tabs = JSON.parse(row.property_value);
    for (const tabKey in tabs) {
      const tab = tabs[tabKey];
      if (deviceTabs[tabKey] === undefined) {
        deviceTabs[tabKey] = {
          data: [],
          columns: [],
        };
      }
      const deviceTab = deviceTabs[tabKey];
      deviceTab.data.push(...tab.data);
      deviceTab.columns = [...union(new Set(tab.columns), new Set(deviceTab.columns))];
    }
  }

  const columns: Record<string, any> = {};
  for (const device_id in hwinv) {
    for (const tabLabel in hwinv[device_id]) {
      const cols = hwinv[device_id][tabLabel].columns;
      if (columns[tabLabel] === undefined) {
        columns[tabLabel] = new Set<string>();
      }
      cols.forEach((col) => columns[tabLabel].add(col));
    }
  }
  for (const tabLabel in columns) {
    columns[tabLabel] = [...columns[tabLabel]].sort();
    columns[tabLabel].splice(columns[tabLabel].indexOf(tabKey), 1);
    columns[tabLabel].splice(0, 0, tabKey);

    if (total || group) {
      columns[tabLabel].splice(1, 0, "OpenStorMon Device");
    }
  }

  const subTabs = [];
  const tabLabels = Object.keys(columns).sort((a, b) => {
    const al = a.toLowerCase();
    const bl = b.toLowerCase();
    return (al < bl) ? -1 : ((al > bl) ? 1 : 0);
  });
  for (const tabLabel of tabLabels) {
    const cols = columns[tabLabel].map(col => ({ value: col }));
    const rows = [];
    const table = new Table().setGroup(group_id);

    for (const device_id in hwinv) {
      const hwdata = hwinv[device_id][tabLabel]?.data ?? [];
      for (const row of hwdata) {
        const r = [];
        for (const i in cols) {
          const isDevice = ((total || group) && (Number(i) === 1));
          const cell: any = {
            order: i,
            value: isDevice
              ? items.find((x) => (x.item_id === device_id)).label
              : row[cols[i].value],
            url: isDevice && URL.generate(
              hwType,
              "configuration",
              device_id,
              undefined,
              "HWInventory",
              group_id,
              tabLabel
            ),
          };
          const asDate = formatDate(cell.value);
          if (asDate !== null) {
            cols[i].number = true;
            cols[i].unit = UNIT.timestamp;
            cell.value = asDate;
          }
          r.push(cell);
        }
        rows.push(r);
      }
    }

    const shortenColumns = (columns) => {
      const replacements = {
        FirmwareVersion: "Firmware",
        Version: "Ver",
        Maximum: "Max",
        Minimum: "Min",
        Number: "",
        NumberOf: "",
        Count: "",
      };
      const values = new Set<String>();
      for (const column of columns) {
        if (column.value.length <= 12) {
          continue;
        }
        for (const toReplace of Object.keys(replacements).sort((a, b) => {
          if (a.length < b.length) {
            return 1;
          }
          if (a.length > b.length) {
            return -1;
          }
          return (a < b) ? -1 : ((a > b) ? 1 : 0);
        })) {
          const newValue = column.value.replace(toReplace, replacements[toReplace]);
          if ((newValue.length < 1) || values.has(newValue)) {
            continue;
          }
          column.value = newValue;
        }
      }
      return columns;
    };

    for (const col of shortenColumns(cols)) {
      table.addHeader(col);
    }

    for (const row of rows) {
      table.addRow(row);
    }

    table.sortByIndex(0, false, true);

    subTabs.push({
      title: tabLabel,
      tabId: tabLabel,
      content: [await table.generateBox()],
    });
  }

  return (subTabs.length > 0)
    ? {
      title: "HW Inventory",
      tabId: "hwInv",
      content: [],
      subTabs,
    }
    : null;
}

export class RedfishMenu {

  hwType: string = null;

  constructor(hwType) {
    this.hwType = hwType;
  }

  getFolder() {
    const hwType = this.hwType;
    return class extends DefaultFolder {
      hwType = hwType;
    };
  }

  getRootFolder() {
    const rfMenu = this;
    return class extends this.getFolder() {
      serverGroupsRepository = getDataSource().getRepository(ServerGroup);
      serverGroupItemsRepository = getDataSource().getRepository(ServerGroupItems);
      async getChildren(request?: Request) {
        const menuItems = [];

        menuItems.push(new MenuLink('Totals', this.hwType + '/totals', 'totals'));
        menuItems.push(new MenuLink("Health Status", `${this.hwType}/global-health-status`, 'global-health-status'));
        menuItems.push(new MenuLink("Configuration", `${this.hwType}/global-configuration`, 'global-configuration'));

        const devices = (await this.objectItemsRepository.findBy({
          hw_type: this.hwType,
          subsystem: 'device',
        })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

        menuItems.push(...await getGroupFoldersMenu(this.request, this.hwType + '/group', 'group', rfMenu.getGroupFolder(), undefined, this.hwType));

        for (const device of devices) {
          const path = this.hwType + '/device?ids=' + device.item_id;
          menuItems.push(new MenuFolder(device.label, path, this.hwType, 'device', device.item_id, rfMenu.getDeviceFolder()));
        }

        return menuItems;
      }
    };
  }

  getDeviceFolder() {
    const rfMenu = this;
    return class extends this.getFolder() {
      async getChildren() {
        let menuItems = [];

        const groupedItemId = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;

        menuItems.push(new MenuLink('Summary', this.hwType + `/summary?item_id=${groupedItemId}`, 'summary', groupedItemId));
        menuItems.push(new MenuLink("Health Status", `${this.hwType}/health-status?item_id=${groupedItemId}`, 'health-status', groupedItemId));
        menuItems.push(new MenuLink("Configuration", `${this.hwType}/configuration?item_id=${groupedItemId}`, 'configuration', groupedItemId));

        const subsystems = {
          chassis: {
            _class: rfMenu.getChassisFolder(),
            label: "Chassis"
          },
        };

        for (const subsystem in subsystems) {
          const { _class, label } = subsystems[subsystem];
          let path = this.hwType + `/${subsystem}?ids=` + groupedItemId;
          menuItems.push(new MenuFolder(label, path, this.hwType, subsystem, this.itemId, _class));
        }

        return menuItems;
      }

      async getChildrenAcl() {
        return [];
      }
    };
  }

  getSubsystemFolder() {
    return class extends this.getFolder() {
      subsystem: string;

      async getChildren() {
        let menuItems = [];

        const items = await this.objectItemsRepository.find({
          relations: {
            parents: true
          }, where: {
            parents: {
              parent: this.itemId.toString() // why still toString
            },
            subsystem: this.subsystem
          }
        });

        for (const item of items) {
          const groupedItemItemId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
          let path = this.hwType + '/' + this.subsystem + '?item_id=' + groupedItemItemId;
          menuItems.push(new MenuLink(item.label, path, this.subsystem, groupedItemItemId));
        }

        return menuItems;
      }
    };
  }

  getChassisFolder() {
    const rfMenu = this;
    return class extends this.getSubsystemFolder() {
      subsystem: string = 'chassis';

      async getChildren() {
        let menuItems = [];
        const items = await this.objectItemsRepository.find({
          relations: {
            parents: true
          }, where: {
            parents: {
              parent: this.itemId
            },
            subsystem: this.subsystem
          }
        });

        for (const item of items) {
          const groupedItemItemId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
          let path = this.hwType + `/${this.subsystem}-item?ids=` + groupedItemItemId;
          menuItems.push(new MenuFolder(item.label, path, this.hwType, this.subsystem + "-item", item.item_id, rfMenu.getChassisitemFolder()));
        }

        return menuItems;
      }
    };
  }


  getChassisitemFolder() {
    return class extends this.getSubsystemFolder() {
      subsystem: string = 'chassis';

      async getChildren() {
        let menuItems = [];

        const showUtilization = (await getDataSource().getRepository(ItemProperty).findOneBy({
          item_id: this.itemId,
          property_name: "_utilization",
          property_value: "true",
        })) !== null;

        const pages = [
          { label: 'Summary', key: 'summary' },
          ...(showUtilization ? [{ label: 'Usage', key: 'utilization' }] : []),
          { label: 'Power Consumption', key: 'power-consumption' },
          { label: 'Power Supply', key: 'power-supply', subsystem: "powersupply" },
          { label: 'Temperature', key: 'temperature', subsystem: "temperature" },
        ];
        const groupedItemId: string = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;
        for (const page of pages) {
          if (page.subsystem !== undefined) {
            const exists = await this.objectItemsRepository.existsBy({
              parents: {
                parent: this.itemId
              },
              subsystem: page.subsystem
            });
            if (!exists) {
              continue;
            }
          }
          menuItems.push(new MenuLink(page.label, `${this.hwType}/${this.subsystem}-${page.key}?item_id=${groupedItemId}`, `${this.subsystem}-${page.key}`, this.itemId));
        }

        return menuItems;
      }
    };
  }

  getGroupsFolder() {
    return class GroupsFolder extends this.getFolder() {
      children?: Array<MenuItem>;

      objectItemsRepository = getDataSource().getRepository(ObjectItem);
      serverGroupRepository = getDataSource().getRepository(ServerGroup);
    };
  }

  getGroupsSubsystemFolder() {
    return class extends this.getGroupsFolder() {
      subsystem: string;
      itemId: string;
    };
  }

  getGroupFolder() {
    const rfMenu = this;
    return class extends this.getGroupsSubsystemFolder() {

      subsystem: string = "group";

      async getChildren() {
        let menuItems = [];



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
                'Configuration',
                this.hwType + '/group-conf?item_id=' + this.itemId + '&group_id=' + this.itemId,
                'group-conf',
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
                rfMenu.getDeviceFolder()
              )
            );
          }
        }

        this.children = menuItems;

        return menuItems;
      }
    };
  }
}

export class RedfishPage {
  hwType: string = null;
  hwTypeKey: HwTypeKey = null;
  title: string = null;
  helpUrl: string = "https://xormon.com/Server-service-procesor-monitoring.php";
  hwinvKey: string = null;

  constructor(hwType, hwTypeKey, title, hwinvKey?, helpUrl?) {
    this.hwType = hwType;
    this.hwTypeKey = hwTypeKey;
    this.title = title;
    this.hwinvKey = hwinvKey ?? null;
    this.helpUrl = helpUrl ?? "https://xormon.com/Server-service-procesor-monitoring.php";
  }

  getRedfishPage() {
    const rfPage = this;
    return class extends DefaultPage {
      hwType: string = rfPage.hwType;
      withItemId: boolean = true;
      rootFolder: Newable<DefaultFolder> = new RedfishMenu(this.hwType).getRootFolder();
      hwinvKey: string = rfPage.hwinvKey;
    };
  }

  getHealthstatusPage() {
    return class extends this.getRedfishPage() {

      total: boolean = false;

      getTabConf(): Record<string, any> {
        return {
          sp: {
            subsystem: "manager",
            tab: "SP",
            tables: [],
            logs: true,
          },
          chassis: {
            subsystem: "chassis",
            tab: "Chassis",
            tables: [{
              title: "Power Supplies",
              headers: [{
                value: "Status",
                dataFn: (d) => d.Status.Health,
              }, {
                value: "Power Supply",
                dataFn: (d) => d.SerialNumber,
              }],
              dataFn: (d) => d.powersupplies,
            }],
          },
          system: {
            subsystem: "system",
            tab: "System",
            tables: [{
              title: "Batteries",
              headers: [{
                value: "Status",
                dataFn: (d) => d.Condition,
              }, {
                value: "Battery",
                dataFn: (d) => d.BatteryName,
              }],
              dataFn: (d) => d.Battery,
            }, {
              title: "Processors",
              headers: [{
                value: "Status",
                dataFn: (d) => d.Status.HealthRollUp ?? d.Status.HealthRollup ?? d.Status.Health,
              }, {
                value: "Processors",
                dataFn: (d) => d.Model,
              }],
              dataFn: (d) => d.ProcessorSummary,
            }, {
              title: "Memory",
              headers: [{
                value: "Status",
                dataFn: (d) => d.Status.HealthRollUp ?? d.Status.HealthRollup ?? d.Status.Health,
              }, {
                value: "Memory GB",
                dataFn: (d) => d.TotalSystemMemoryGiB,
              }],
              dataFn: (d) => d.MemorySummary,
            }],
            logs: true,
          },
        };
      }

      async getPage() {

        let tabs: Tab[] = [];

        const tabConf: any = this.getTabConf();
        const tabContent: Record<string, Box[]> = {};

        for (const tabKey in tabConf) {
          const { subsystem, tables, tab } = tabConf[tabKey];

          const whereobj: FindOptionsWhere<ObjectItem> = {
            hw_type: this.hwType,
            subsystem: subsystem,
          };
          if (!this.total) {
            const children = (await this.itemRelationsRepository.find({
              where: { parent: this.itemId },
            })).map(d => d.child);
            whereobj.item_id = In(children);
          }
          const items = await this.objectItemsRepository.find({
            relations: {
              parents: { _parent: true },
            },
            where: whereobj,
          });

          tabConf[tabKey].items = items;
          const contents = [];
          for (const { headers, dataFn, title } of tables) {
            if (this.total) {
              headers.splice(1, 0, { value: "SP", dataFn: (d) => d.parent.label });
            }
            const hsTable = this.table();
            for (const header of headers) {
              if (header.value === "Status") {
                header.styleClass = TABLE_STYLE_CLASS.healthStatus;
              }
              hsTable.addHeader(header);
            }
            for (const item of items) {
              const itemProperties = await this.itemPropertiesRepository.find({
                where: {
                  item_id: item.item_id,
                  property_name: 'health_status_data',
                },
              });
              for (const items of itemProperties) {
                const data = (JSON.parse(items.property_value));
                let extracted = dataFn(data);
                if (extracted === undefined) {
                  continue;
                }
                if (!Array.isArray(extracted)) {
                  extracted = [extracted];
                }
                for (const row of extracted) {
                  const r = [];
                  if (this.total) {
                    row.parent = item.parents.find((ir) => ir._parent.subsystem === "device")._parent;
                  }
                  for (const i in headers) {
                    const cell: any = {
                      order: i,
                      value: headers[i].dataFn(row)
                    };
                    if (headers[i].value === "Status") {
                      cell.bgStatus = HealthStatus.transformEntityStatus(row.nghs);
                    }
                    if (this.total && (headers[i].value === "SP")) {
                      cell.url = URL.generate(this.hwType, 'health-status', row.parent.item_id, undefined, tab, this.group_id);
                    }
                    r.push(cell);
                  }
                  hsTable.addRow(r);
                }
              }
            }
            if (!hsTable.isEmpty()) {
              contents.push({
                type: BOX_TYPE.TextBox,
                text: title,
                styleClass: TEXT_STYLE_CLASS.h3
              } as TextBox);
              contents.push(hsTable.generateBox());
            }
          }
          tabContent[tabKey] = contents;
        }

        if (!this.total) {
          const logHeaders = [
            { value: "Created", number: true, unit: UNIT.timestamp },
            { value: "Severity" },
            { value: "Service" },
            { value: "Message" },
          ];
          const logTransform = {
            [UNIT.timestamp]: formatDate,
          };
          const logConfs = Object.entries(tabConf).filter(([tab, conf]) => (conf as any).logs ?? false).map(([tab, conf]) => ({
            ids: tabConf[tab].items.map(i => i.item_id),
            content: tabContent[tab],
          }));
          for (const { ids, content } of logConfs) {
            const logsTable = this.table();
            for (const header of logHeaders) {
              logsTable.addHeader(header);
            }
            const itemProperties = await this.itemPropertiesRepository.find({
              where: {
                item_id: In(ids),
                property_name: 'logs',
              },
            });
            for (const ip of itemProperties) {
              const data = (JSON.parse(ip.property_value));
              for (const logType in data.logs ?? {}) {
                for (const log of data.logs[logType].Members ?? []) {
                  log.Service = data.logs[logType].info.Name ?? "";
                  const lsIndex = log.Service.lastIndexOf("Log Service");
                  if (lsIndex !== -1) {
                    log.Service = log.Service.substring(0, lsIndex);
                  }
                  const r = [];
                  for (const i in logHeaders) {
                    const value = (logTransform[logHeaders[i].unit] ?? ((x) => x))(log[logHeaders[i].value]);
                    const cell: any = {
                      order: i,
                      value,
                    };
                    r.push(cell);
                  }
                  logsTable.addRow(r);
                }
              }
            }
            content.push(
              {
                type: BOX_TYPE.TextBox,
                text: "Logs",
                styleClass: TEXT_STYLE_CLASS.h3
              } as TextBox,
              await logsTable.generateBox()
            );
          }
        }

        const getHsOverview = async (ids) => await new HealthStatus().getStatusByIds(
          ids,
          'Name',
          [StatusType.HEALTH],
          {
            header: "System",
            cell: (subsystem) => (subsystem === "manager") ? "Service Processor" : `${subsystem[0].toUpperCase()}${subsystem.slice(1).toLowerCase()}`,
          }
        );

        const getByPath = (obj, path) => {
          let o = obj;
          if (!Array.isArray(path)) {
            path = [path];
          }
          for (const p of path) {
            o = o[p];
          }
          return o;
        };

        let overviewContent = [];
        if (this.total) {
          const treeData: Record<string, any> = Object.keys(tabConf).reduce(
            (acc, cur) => ({
              ...acc,
              [cur]: tabConf[cur].items.map(i => {
                const device = i.parents.find(p => (p._parent.subsystem === "device"))._parent;
                return {
                  name: device.label,
                  parent: device.item_id,
                  item_id: i.item_id,
                };
              }),
            }),
            {}
          );

          const rows = [];
          const ids = [];
          for (const sp of treeData.sp ?? []) {
            const obj: any = {
              ...sp
            };
            obj.chassis = (treeData.chassis ?? []).filter(
              x => ([obj.item_id, obj.parent].includes(x.parent))
            );
            obj.system = (treeData.system ?? []).filter(x => ([
              obj.item_id, obj.parent, ...(obj.chassis ?? []).map(ch => ch.item_id)
            ].includes(x.parent)));
            rows.push(obj);
            ids.push(obj.item_id, ...obj.chassis.map(x => x.item_id), ...obj.system.map(x => x.item_id));
          }
          const hsRepo = getDataSource().getRepository(HealthStatusEntity);
          const hs = await hsRepo.find({
            where: {
              item_id: In(ids),
              type: StatusType.HEALTH,
            },
          });
          const makeIndex = (arr, key) => {
            const idx = {};
            for (const o of arr) {
              idx[o[key]] = o;
            }
            return idx;
          };
          const extractProp = (row, property) => {
            return [row, ...row.chassis, ...row.system].map(r => getByPath(r, property));
          };
          const getHighestSeverity = (items) => {
            let calculatedStatus: any = STATUS.OK;
            const statusSeverity: any[] = [
              STATUS.OK,
              STATUS.WARNING,
              STATUS.CRITICAL,
            ];
            for (const item of items) {
              const status = item.hs.status;
              if (status !== calculatedStatus) {
                const index = statusSeverity.indexOf(status);
                if ((index !== -1)
                  && (statusSeverity.indexOf(calculatedStatus) < index)) {
                  calculatedStatus = status;
                }
              }
            }
            return calculatedStatus;
          };
          const hsIdx = makeIndex(hs, "item_id");
          for (const row of rows) {
            row.hs = hsIdx[row.item_id] ?? {};
            for (const o of [...row.chassis, ...row.system]) {
              o.hs = hsIdx[o.item_id] ?? {};
            }
          }
          const columns: Record<string, any>[] = [
            {
              header: {
                value: "Name",
              },
              dataFn: (d) => d.name,
              urlFn: (d) => URL.generate(this.hwType, 'health-status', d.parent, undefined, "Overview", this.group_id),
              aclFn: (d) => d.item_id,
            },
            {
              header: {
                value: "Last update",
                number: true,
                unit: UNIT.timestamp,
              },
              dataFn: (d) => extractProp(d, ["hs", "updatedAt"]).map(formatDate).reduce((max, c) => c > max ? c : max),
            },
            {
              header: {
                value: "Status reason",
              },
              dataFn: (d) => extractProp(d, ["hs", "data"]).filter(x => (x ?? "").trim()).join("; "),
            },
          ];
          if (tabConf.system) {
            columns.unshift({
              header: {
                value: "System",
                styleClass: TABLE_STYLE_CLASS.healthStatus,
              },
              dataFn: (d) => getHighestSeverity(d.system),
            });
          }
          if (tabConf.chassis) {
            columns.unshift({
              header: {
                value: "Chassis",
                styleClass: TABLE_STYLE_CLASS.healthStatus,
              },
              dataFn: (d) => getHighestSeverity(d.chassis),
            });
          }
          if (tabConf.sp) {
            columns.unshift({
              header: {
                value: "Service Processor",
                styleClass: TABLE_STYLE_CLASS.healthStatus,
              },
              dataFn: (d) => d.hs.status,
            });
          }
          const table = this.table();
          for (const column of columns) {
            table.addHeader(column.header);
          }
          for (const row of rows) {
            const r = [];
            for (const i in columns) {
              const cell: any = {
                order: i,
                value: columns[i].dataFn(row),
              };
              if (columns[i].urlFn) {
                cell.url = columns[i].urlFn(row);
              }
              if (columns[i].header.styleClass === TABLE_STYLE_CLASS.healthStatus) {
                cell.bgStatus = HealthStatus.transformEntityStatus(cell.value ?? STATUS.UNKNOWN);
              }
              if (columns[i].aclFn) {
                const id = columns[i].aclFn(row);
                if ((await ACLCheck.filterItemsWithRequest(this.request, [id])).length === 0) { // TODO prettier ACL handling
                  continue;
                }
              }
              r.push(cell);
            }
            table.addRow(r);
          }
          const timelineHsBox: HsTableBox = {
            ...table.generateBox(),
            type: BOX_TYPE.HsTableBox,
            stateTimelineBox: await HealthStatusTimelineBoxFactory.createForSingleType([
              ...(tabConf?.system?.items ?? []).map(i => i.item_id),
              ...(tabConf?.chassis?.items ?? []).map(i => i.item_id),
              ...(tabConf?.sp?.items ?? []).map(i => i.item_id),
            ], StatusType.HEALTH, undefined, undefined, undefined, "device", true, true, this.request?.headers?.['x-timezone'] as string)
          };
          overviewContent.push(timelineHsBox);

        } else {
          overviewContent.push(
            await getHsOverview([
              ...(tabConf?.system?.items ?? []).map(i => i.item_id),
              ...(tabConf?.chassis?.items ?? []).map(i => i.item_id),
              ...(tabConf?.sp?.items ?? []).map(i => i.item_id),
            ])
          );
        }

        if ((Object.keys(tabConf).length > 1) || this.total) {
          tabs.push({
            title: 'Overview',
            tabId: "overview",
            content: overviewContent,
          });
        }

        if (!this.total) {
          const tabsToPush = [
            {
              title: "System",
              tabId: "system",
              key: "system",
            },
            {
              title: "Chassis",
              tabId: "chassis",
              key: "chassis",
            },
            {
              title: "SP",
              tabId: "sp",
              key: "sp",
            },
          ];
          for (const { title, tabId, key } of tabsToPush) {
            if (tabConf[key] === undefined) {
              continue;
            }
            tabs.push({
              title,
              tabId,
              content: [
                await getHsOverview([
                  ...tabConf[key].items.map(i => i.item_id),
                ]),
                ...tabContent[key],
              ],
            });
          }
        }

        return new Page("Health Status", tabs);
      }
    };
  }

  getGlobalhealthstatusPage() {
    return class extends this.getHealthstatusPage() {
      total: boolean = true;
    };
  }

  getConfigurationPage() {
    return class extends this.getRedfishPage() {

      total: boolean = false;
      group: boolean = false;

      getTabs() {
        return [
          {
            label: "System",
            id: "system",
            configurationTable: {
              subsystem: "system",
              columns: ['model', 'processorfamily', 'processorcount', 'biosversion', 'sku', 'totalsystemmemory'],
              itemLabel: "System",
            },
          },
          {
            label: "Chassis",
            id: "chassis",
            configurationTable: {
              subsystem: "chassis",
              columns: ['model', 'chassistype', 'manufacturer', 'sku', 'powercapacitywatts'],
              itemLabel: "Chassis",
            },
          },
          {
            label: "SP",
            id: "sp",
            configurationTable: {
              subsystem: "manager",
              columns: ['firmware'],
              itemLabel: "SP",
            },
          },
          {
            label: "Fibre Channel",
            id: "fibrechannel",
            configurationTable: {
              subsystem: "fibrechannel",
              columns: ['wwn'],
              itemLabel: "Fibre Channel",
            },
          },
        ];
      }

      getWareTables() {
        const makeWareTable = (id, title) => ({
          id: id,
          title: title,
          itemProperty: id,
          columns: [
            {
              value: "Id",
              dataFn: (d) => d.Id,
            }, {
              value: "Name",
              dataFn: (d) => d.Name,
            }, {
              value: "Version",
              dataFn: (d) => d.Version,
            },
          ],
          dataFn: (d) => d.Members,
        });

        return [
          makeWareTable("firmwareinventory", "Firmware Inventory"),
          makeWareTable("softwareinventory", "Software Inventory"),
        ];
      }

      async getHWInventory(tabKey) {
        try {
          return await makeHWInventory(this.itemId, this.hwType, tabKey, this.total, this.group, this.group_id, this.request);
        } catch (e) {
          console.error(e);
          return null;
        }
      }

      async getPage() {

        let _tabs: Tab[] = [];

        const whereobj: FindOptionsWhere<ObjectItem> = {
          hw_type: this.hwType,
          subsystem: In(['system', 'manager', 'chassis', 'fibrechannel']),
        };
        if (!this.total) {
          const children = (await this.itemRelationsRepository.find({
            where: { parent: this.itemId },
          })).map(d => d.child);
          whereobj.item_id = In(children);
        }

        const relationsQuery: Record<string, any> = {
          hostcfg_relations: {
            _hostcfg: true,
          },
        };
        if (this.total) {
          relationsQuery.parents = true;
        }

        const items = await this.objectItemsRepository.find({
          relations: relationsQuery,
          where: whereobj,
        });

        const hostnames = {};
        for (const item of items) {
          const data = item.hostcfg_relations[0]._hostcfg.data;
          const value = `${data.proto}://${data.apiHost}`;
          const url = data.managementUrl;
          hostnames[item.item_id] = { value, url };
        }

        const tabs: any = this.getTabs();
        const manager = tabs.find((t) => t.id === "sp").configurationTable;
        manager.generatedColumns = {
          hostname: {
            fn: (objectItem) => hostnames[objectItem.item_id],
            label: `${manager.itemLabel} URL`,
          },
        };

        const generateTable = async (definition, total?) => {
          if (total === undefined) {
            total = false;
          }
          const { columns, dataFn, itemProperty } = definition;
          const itemToDevice: Record<string, ObjectItem> = {};
          if (total) {
            columns.splice(1, 0, {
              value: "Device",
              dataFn: (d) => itemToDevice[d.item_id].label,
              urlFn: (d) => URL.generate(
                this.hwType,
                'configuration', // TODO group-conf ?
                itemToDevice[d.item_id].item_id,
                undefined,
                definition.id,
                this.group_id // TODO necessary?
              ),
            });
          }

          const usedColumns = new Set<string>();
          const rows = [];
          for (const item of items) {
            const itemProperties = await this.itemPropertiesRepository.find({
              where: {
                item_id: item.item_id,
                property_name: itemProperty,
              },
            });
            if (total) {
              const parentIds = item.parents.map((ir) => ir.parent);
              const device = (await this.objectItemsRepository.find({
                where: {
                  subsystem: 'device',
                  item_id: Any(parentIds),
                }
              }))[0] ?? null;
              itemToDevice[item.item_id] = device;
            }
            for (const items of itemProperties) {
              const data = (JSON.parse(items.property_value));
              let extracted = dataFn(data);
              if (extracted === undefined) {
                continue;
              }
              if (!Array.isArray(extracted)) {
                extracted = [extracted];
              }
              for (const row of extracted) {
                const r: Record<string, any> = {};
                row.item_id = item.item_id;
                for (const i in columns) {
                  const value = columns[i].dataFn(row);
                  if ((value === undefined) || (value === "")) {
                    continue;
                  }
                  usedColumns.add(columns[i].value);
                  const cell: any = {
                    value,
                    url: columns[i].urlFn ? columns[i].urlFn(row) : undefined,
                  };
                  r[columns[i].value] = cell;
                }
                rows.push(r);
              }
            }
          }
          const newColumns = (usedColumns.size > 0)
            ? columns.filter((column) => usedColumns.has(column.value))
            : columns;
          const hsTable = this.table();
          for (const header of newColumns) {
            hsTable.addHeader(header);
          }
          for (const row of rows) {
            const r = [];
            for (const i in newColumns) {
              const cell: any = {
                ...row[newColumns[i].value],
                order: i,
              };
              r.push(cell);
            }
            hsTable.addRow(r);
          }
          return hsTable;
        };

        for (const tab of tabs) {
          const ct = this.configTable(
            items.filter(i => i.subsystem === tab.configurationTable.subsystem).map(i => i.item_id),
            tab.configurationTable.columns,
            this.total ? ['device'] : undefined
          );
          ct.setItemLabel(tab.configurationTable.itemLabel);
          ct.setAcl(this.request);
          if (tab.configurationTable.generatedColumns) {
            ct.setGeneratedColumns(tab.configurationTable.generatedColumns);
          }
          const content = [];
          content.push(await ct.generate());


          if (!this.total) {
            for (const table of tab.tables ?? []) {
              content.push({
                type: BOX_TYPE.TextBox,
                text: table.title,
                styleClass: TEXT_STYLE_CLASS.h3
              } as TextBox);
              const hsTable = await generateTable(table);
              content.push(hsTable.generateBox());
            }
          }

          _tabs.push({
            title: tab.label,
            tabId: tab.label,
            content,
          });
        }

        const wares = this.getWareTables();
        for (const ware of wares) {
          const wareTable = await generateTable(ware, this.total);
          _tabs.push({
            title: ware.title,
            tabId: ware.id,
            content: [(wareTable).generateBox()],
          });
        }

        if (this.hwinvKey !== null) {
          const hwinv = await this.getHWInventory(this.hwinvKey);
          if (hwinv !== null) {
            _tabs.push(hwinv);
          }
        }

        return new Page("Configuration", _tabs);
      }
    };
  }

  getGlobalconfigurationPage() {
    return class extends this.getConfigurationPage() {
      total: boolean = true;
    };
  }

  getManagerPage() {
    return class extends this.getRedfishPage() {

      async getPage() {

        const item = await this.objectItemsRepository.findOneBy({
          item_id: this.itemId,
        });

        let tabs: Tab[] = [];

        const table = this.configTable([this.itemId]);
        table.setItemLabel("Manager");
        table.setAcl(this.request);

        tabs.push({
          title: "Configuration",
          tabId: "configuration",
          content: [
            await table.generate()
          ]
        });

        return new Page(item.label, tabs);
      }
    };
  }

  getChassisPage() {
    const rfPage = this;
    return class extends this.getRedfishPage() {

      async getPage() {

        const item = await this.objectItemsRepository.findOneBy({
          item_id: this.itemId,
        });

        let tabs: Tab[] = [];

        const table = this.configTable([this.itemId]);
        table.setItemLabel("Chassis");
        table.setAcl(this.request);

        tabs.push({
          title: "Configuration",
          tabId: "configuration",
          content: [
            await table.generate()
          ]
        });

        const temperatues = await this.objectItemsRepository.find({
          relations: {
            parents: true
          }, where: {
            parents: {
              parent: this.itemId.toString() // why still toString
            },
            subsystem: 'temperature'
          }
        });

        tabs.push({
          title: "Temperatures",
          tabId: "temperatures",
          content: [
            new GraphBuilder(ClassKey.SERVERSP, rfPage.hwTypeKey, 'temperature')
              .addItems(temperatues.map(i => i.item_id))
              .addMetric('reading_celsius', CHART_TYPE.line, false)
              .setAggregated()
              .setParent({
                label: 'Chassis',
                subsystem: 'chassis'
              })
              .setLabel('Temperature')
              .generateGraph()
          ]
        });

        return new Page(item.label, tabs);
      }
    };
  }

  getSummaryPage() {
    const rfPage = this;
    return class extends this.getRedfishPage() {

      async getPage() {
        const tabs = [];
        const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).gen(); // TODO get manager ID for hpeoneview
        if (summary) {
          tabs.push(summary);
        }
        return new Page("Summary", tabs);
      }
    };
  }

  getChassissummaryPage() {
    const rfPage = this;
    return class extends this.getRedfishPage() {

      async getPage() {
        const tabs = [];
        const summary = await (new Summary(this.itemId, this.request, undefined, this.group_id)).gen();
        if (summary) {
          tabs.push(summary);
        }
        return new Page("Summary", tabs);
      }
    };
  }

  getTotalsPage() {
    const rfPage = this;
    return class extends this.getRedfishPage() {
      withItemId: boolean = true;

      getUtilizationMetrics(): Record<string, string> {
        return {
          "cpu": "CPU Physical",
          "io": "IO Bus",
          "mem": "Memory Bus",
        };
      }

      async getPage() {

        const items = await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'chassis',
            parents: {
              parent: this.itemId ? this.itemId : undefined
            }
          }, relations: {
            parents: true
          }
        });

        const tabs: Tab[] = [];

        tabs.push({
          title: "Power",
          tabId: "powerconsumption",
          content: [
            new GraphBuilder(ClassKey.SERVERSP, rfPage.hwTypeKey, 'chassis')
              .addItems(items.map(i => i.item_id))
              .addMetric('average_consumed_watts', CHART_TYPE.area, true)
              .setAggregated()
              .setLabel('Power Consumption')
              .setParent({
                label: 'Device',
                subsystem: 'device'
              })
              .generateGraph()
          ]
        });

        const itemsWithUtilization = await getDataSource().getRepository(ItemProperty).findBy({
          item_id: In(items.map(i => i.item_id)),
          property_name: "_utilization",
          property_value: "true",
        });

        if (itemsWithUtilization.length > 0) {
          const metrics = this.getUtilizationMetrics();
          for (const metric in metrics) {
            tabs.push({
              title: metrics[metric],
              tabId: metrics[metric],
              content: [
                new GraphBuilder(ClassKey.SERVERSP, rfPage.hwTypeKey, 'chassis')
                  .addItems(itemsWithUtilization.map(i => i.item_id))
                  .addMetric(metric, CHART_TYPE.line, false)
                  .setAggregated()
                  .setParent({
                    label: 'Device',
                    subsystem: 'device'
                  })
                  .generateGraph()
              ],
              help: {
                text: "How it works?",
                url: "https://xormon.com/server-service-processor-utilization-metrics.php",
              },
            });
          }
        }

        return new Page("Totals", tabs);
      }
    };
  }

  getGrouptotalsPage() {
    return class extends this.getTotalsPage() { };
  }

  getChassisutilizationPage() {
    const rfPage = this;
    return class extends this.getRedfishPage() {

      getUtilizationMetrics(): string[] {
        return ["cpu", "io", "mem"];
      }

      async getPage() {

        const items = await this.objectItemsRepository.find({
          where: {
            hw_type: this.hwType,
            subsystem: 'chassis',
            item_id: this.itemId,
            // parents: {
            //   parent: this.itemId,
            // }
          }, relations: {
            parents: true
          }
        });

        let tabs: Tab[] = [];

        let usageGraph = new GraphBuilder(
          ClassKey.SERVERSP, rfPage.hwTypeKey, 'chassis'
        ).addItems(items.map(i => i.item_id));
        for (const metric of this.getUtilizationMetrics()) {
          usageGraph = usageGraph.addMetric(metric, CHART_TYPE.line, false);
        }
        tabs.push({
          title: "Usage",
          tabId: "utilization",
          content: [
            usageGraph.generateGraph(),
          ],
          help: {
            text: "How it works?",
            url: "https://xormon.com/server-service-processor-utilization-metrics.php",
          },
        });

        return new Page("Usage", tabs);
      }
    };
  }

  getChassispowersupplyPage() {
    const rfPage = this;
    return class extends this.getRedfishPage() {

      async getPage() {

        const items = await this.objectItemsRepository.find({
          where: {
            parents: {
              parent: this.itemId
            },
            subsystem: 'powersupply'
          }, relations: {
            parents: true
          }
        });

        let tabs: Tab[] = [];

        tabs.push({
          title: "Power Supply",
          tabId: "powersupply",
          content: [
            new GraphBuilder(ClassKey.SERVERSP, rfPage.hwTypeKey, 'powersupply')
              .addItems(items.map(i => i.item_id))
              .addMetric('average_power_output_watts', CHART_TYPE.area, true)
              .setAggregated()
              .setLabel('Power Supply')
              .generateGraph()
          ]
        });

        return new Page("Power Supply", tabs);
      }
    };
  }

  getChassispowerconsumptionPage() {
    const rfPage = this;
    return class extends this.getRedfishPage() {

      async getPage() {

        const items = await this.objectItemsRepository.find({
          where: {
            item_id: this.itemId,
            subsystem: 'chassis'
          }
        });

        let tabs: Tab[] = [];

        tabs.push({
          title: "Power Consumption",
          tabId: "powerconsumption",
          content: [
            new GraphBuilder(ClassKey.SERVERSP, rfPage.hwTypeKey, 'chassis')
              .addItems(items.map(i => i.item_id))
              .addMetric('average_consumed_watts', CHART_TYPE.line, false, 0, Color.metric.primary)
              .setLabel('Power Consumption')
              .generateGraph()
          ]
        });

        return new Page("Power Consumption", tabs);
      }
    };
  }

  getChassistemperaturePage() {
    const rfPage = this;
    return class extends this.getRedfishPage() {

      async getPage() {

        const items = await this.objectItemsRepository.find({
          where: {
            parents: {
              parent: this.itemId
            },
            subsystem: 'temperature'
          }, relations: {
            parents: true
          }
        });

        let tabs: Tab[] = [];

        tabs.push({
          title: "Temperature",
          tabId: "temperature",
          content: [
            new GraphBuilder(ClassKey.SERVERSP, rfPage.hwTypeKey, 'temperature')
              .addItems(items.map(i => i.item_id))
              .addMetric('reading_celsius', CHART_TYPE.line, false)
              .setAggregated()
              .setLabel('Temperature')
              .generateGraph()
          ],
          help: {
            text: "How it works?",
            url: rfPage.helpUrl,
          }
        });

        return new Page("Temperature", tabs);
      }
    };
  }

  getGroupconfigurationPage() {
    const rfPage = this;
    return class extends this.getRedfishPage() {
      withItemId: boolean = true;
      async getPage() {
        const menuFormPageItem: MenuFormPageItem = {
          hwType: this.hwType,
          subsystem: "device",
          class: ClassKey.SERVERSP
        };

        return new Page("Groups Configuration", [], { title: rfPage.title, hwTypes: [menuFormPageItem] });
      }
    };
  }

  getGroupconfPage() {
    return class extends this.getConfigurationPage() {
      group: boolean = true;
    };
  }
}
