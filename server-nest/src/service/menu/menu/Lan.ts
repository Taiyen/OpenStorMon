import { BOX_TYPE, CHART_TYPE, TEXT_STYLE_CLASS } from '@const/pageResponse.constants';
import { UNIT } from '@const/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@dto/menuResponse.dto';
import { Box, ChartType, FourGraphBox, GraphBaseParent, GraphTableProperty, GraphTablePropertyItem, HeatmapBox, Help, MenuFormPageItem, Metric, Page, PortHealthStatusBox, PortHealthStatusHwType, PortHealthStatusLegend, PortHealthStatusPort, Tab, TableBox, TableGroupBox, TablePivotBox, TextBox, TopologyRequestBox, TopologyRequestItem } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { Lan } from '@xormon/service/metrics/Classes';
import type { IFullMetric } from '@xormon/service/metrics/Classes';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { ClassKey } from '@const/class.constants'; import { FindManyOptions, In } from 'typeorm';
//import { HeatmapSan } from './Heatmap';
import { Request } from 'express';
import { GraphBuilder } from './GraphBuilder';
import type { HasPerformanceIngredients } from '../MenuHandler';
import { HealthStatus } from './HealthStatus';
import { ConfigurationTable, ConfigurationTableWrapper, ParentColumnSpec } from './ConfigurationTable';
import { getGroupFoldersMenu, StorUniversalGroupAbstractFolder, UniversalGroupAbstractPage, UniversalGroupStorAbstractPage } from './AbstractMenu';
import { MPDefault, TabFactory } from './TabFactory';
import { URL } from './URL';
import { Table } from './Table';
import { ServerGroup } from '@entity/serverGroup.entity';
import { ServerGroupItems } from '@entity/serverGroupItems.entity';
import { User } from '@xormon/service/users/User';
import { HeatmapLan } from './Heatmap';
import { NotFoundException } from '@nestjs/common';
import { Summary } from './Summary';
import { MetricsWrapper } from '@xormon/service/metrics/MetricsWrapper';
import { License } from '@xormon/config/License';
import { Topology } from './Topology';
import { ItemSingleProperty, ItemPropertiesWrapper } from '@xormon/service/configuration/ItemPropertiesWrapper';
import { CustomTop } from "./CustomTop";
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { isFortigateGraphTrafficPort } from './fortigate/FortigateSummarySupport';

/** True for ephemeral SSL VPN session rows under vpntunnel (hidden from VPN Tunnel menu). */
function isFortigateSslVpnItem(item: ObjectItem): boolean {
  if (item.item_id.includes('_vpntunnel_ssl_')) return true;
  return item.properties?.some(p => p.property_name === 'type' && p.property_value === 'ssl') ?? false;
}

const hasNetflowData = async (): Promise<boolean> => {
  const exporter = await getDataSource().getRepository(ObjectItem).findOne({
    where: { hw_type: HwTypeKey.NETFLOW, subsystem: 'totals' },
    select: { item_id: true },
  });
  return exporter !== null;
};

export const lanGlobalPages = async (): Promise<MenuItem[]> => {
  let menuItems: MenuItem[] = [];

  menuItems.push(new MenuLink('Totals', 'lan/totals', 'totals', undefined, true));
  menuItems.push(new MenuLink('Interconnect', 'lan/interconnect', 'interconnect'));
  menuItems.push(new MenuLink('Health Status', 'lan/health-status', 'healthstatus'));
  menuItems.push(new MenuLink('Heatmap', 'lan/heatmap', 'heatmap'));
  menuItems.push(new MenuLink('Configuration', 'lan/configuration', 'configuration'));
  menuItems.push(new MenuLink('Topology', 'lan/topology', 'topology'));
  menuItems.push(new MenuLink('TOP', 'lan/top', 'top'));
  // Fleet-wide NetFlow traffic reports — a summary across all exporters, not
  // tied to a single device, so it lives here rather than per-device.
  if (await hasNetflowData()) {
    menuItems.push(new MenuLink('NetFlow', 'lan/netflow', 'netflow'));
  }
  menuItems.push(new MenuLink('Performance View', 'lan/global-performance', 'global-performance'));

  return menuItems;
};

export class LanFolder extends StorUniversalGroupAbstractFolder {
  serverGroupsRepository = getDataSource().getRepository(ServerGroup);
  serverGroupItemsRepository = getDataSource().getRepository(ServerGroupItems);
}

export class LanSubsystemFolder extends LanFolder {
  subsystem: string;
  itemId: string;
  itemIds: string[];

  constructor(hwType: string, subsystem?: string, itemId?: string[] | string) {
    super(hwType, subsystem, "");
    if (itemId !== null) {
      if (Array.isArray(itemId)) {
        if (itemId.length === 1) {
          this.itemId = itemId[0];
        } else {
          this.itemIds = itemId;
        }
      } else {
        this.itemId = itemId;
      }
    }
    if (subsystem !== null) {
      this.subsystem = subsystem.toString();
    }
  }
}

export class LanRootFolder extends LanFolder {
  /** Lists devices of every LAN hw type instead of only `hwType`. */
  private allHwTypes = false;

  constructor(hw_type: string, sus?: string, request?: Request, discardGroupFolders: boolean = false) {
    super(hw_type, "", null, request, undefined, discardGroupFolders);
    this.request = request;
  }

  /** The UI merges a path into one class-wide LAN tree, so it has to span all LAN hw types. */
  async getPath(parentIds: string[], group_id?: string, subsystem?: string): Promise<MenuItem[]> {
    this.allHwTypes = true;
    return super.getPath(parentIds, group_id, subsystem);
  }

  async getChildren() {
    let menuItems: MenuItem[] = [];

    const scopedHwType = !this.allHwTypes && this.hwType && this.hwType !== 'lan' ? this.hwType : undefined;

    let devices = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true,
        parents: {
          _parent: true
        }
      },
      where: {
        subsystem: 'device',
        hw_type: scopedHwType,
        // FortiSwitches are surfaced as top-level LAN devices (flat in the
        // root menu) alongside the FortiGates that discover them — per user
        // request. No fleet folder wrapping; they participate in the same
        // for-loop that emits MenuFolder entries for every device below.
        hw_type_entity: {
          class: 'lan'
        },
      }
    });

    devices.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    if (devices.length > 0) {
      menuItems = await lanGlobalPages();

      // (Top-level FortiSwitch fleet folder removed by user request — switches
      // appear as flat top-level entries in the device for-loop below.)
    }

    if (devices.length > 0) {
      const { groupItems, filterIds } = await getGroupFoldersMenu(this.request, 'hw_type/lancisco/group', 'group', LanGroupFolder, "lan", undefined);
      menuItems.push(...groupItems);
      devices = devices.filter(d => !filterIds.has(d.item_id));
    }

    for (const device of devices) {
      let path = device.hw_type.toLowerCase() + '/device?ids=' + device.item_id;
      menuItems.push(new MenuFolder(device.label, path, device.hw_type.toLowerCase(), 'device', device.item_id, LanDeviceFolder));
    }

    return menuItems;
  }
}

export class LanDeviceFolder extends LanSubsystemFolder {
  subsystem: string = 'device';
  group_id: string;

  constructor(hwType: string, subsystem: string, itemId: string, request?: Request, group_id?: string) {
    super(hwType, subsystem, itemId);
    this.group_id = group_id;
    this.hwType = hwType;
  }

  async getChildren() {
    if (!Lan.technology[this.hwType]) {
      return [];
    }

    const groupedItemId = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;

    // FortiSwitch is a top-level LAN device that does NOT participate in the
    // generic LanDevice menu flow (different metric IDs, different port
    // subsystem, no CPU/memory). Build the per-switch tabs explicitly from
    // Lan.technology.fortiswitch.subsystems and return early.
    if (this.hwType === HwTypeKey.FORTISWITCH) {
      return this.buildFortiswitchDeviceMenu(groupedItemId);
    }

    // List of subsystems whose presence drives conditional folder rendering.
    // Built from base shared subsystems plus all subsystems declared in
    // Lan.technology[hwType].subsystems (excluding ones already hard-coded).
    const baseSubsys = ["vlan", "memory", "portchannel"];
    const techSubsys = Object.keys(Lan.technology[this.hwType]?.subsystems ?? {})
      .filter(s => !["device", "physical", ...baseSubsys].includes(s));
    const countableNames = [...baseSubsys, ...techSubsys];

    const countableSubsys = await this.objectItemsRepository.find({
      relations: {
        parents: true
      },
      where: {
        parents: {
          parent: this.itemId
        },
        subsystem: In(countableNames)
      }
    })

    const subsysCount: { [key: string]: number; } = {};
    for (const name of countableNames) {
      subsysCount[name] = 0;
    }

    for (const item of countableSubsys) {
      subsysCount[item.subsystem]++;
    }

    let menuItems: MenuItem[] = [];
    // lancisco / lanothers / firewallcisco / fortigate → single Total page with tabs,
    // Summary is its first tab (same as Storage)
    menuItems.push(new MenuLink('Totals', this.hwType + '/device-totals?item_id=' + groupedItemId, 'totals', groupedItemId, true));

    menuItems.push(new MenuLink(
      'Health Status',
      this.hwType + '/health-status?item_id=' + groupedItemId,
      'healthstatus',
      this.itemId
    ));
    menuItems.push(new MenuLink(
      'Configuration',
      this.hwType + '/configuration?item_id=' + groupedItemId,
      'configuration',
      this.itemId
    ));

    // Per-device Topology. FortiGate resolves to FortigateTopologyPage
    // (FortiLink/AP/HA/VPN star graph); other LAN hw types resolve via the
    // class handler to LanTopologyPage, which narrows the LLDP/CDP topology
    // to this switch and its neighbors.
    menuItems.push(new MenuLink(
      'Topology',
      this.hwType + '/topology?item_id=' + groupedItemId,
      'topology',
      this.itemId
    ));

    const partialPath = (subsystem) => this.hwType + '/' + subsystem + '-items' + (groupedItemId !== null ? '?ids=' + groupedItemId : '');

    // Render extra per-device folders for any technology subsystem that has
    // child items under this device (count-based capability gating).
    const pushExtraFolders = (folders: { subsystem: string; label: string; }[]) => {
      for (const fld of folders) {
        const count = subsysCount[fld.subsystem];
        if (!count) continue;
        // Single-VDOM / single-VSYS boxes expose nothing beyond the device; hide the subtree.
        if ((fld.subsystem === 'vdom' || fld.subsystem === 'vsys') && count <= 1) continue;
        menuItems.push(new MenuFolder(fld.label, partialPath(fld.subsystem), this.hwType, fld.subsystem, this.itemId, LanSubsystemItemsFolder));
      }
    };

    // F5 BIG-IP: load balancing objects first, in traffic-flow order (as in the BIG-IP GUI,
    // Local Traffic before Network).
    pushExtraFolders([
      { subsystem: 'virtualserver', label: 'Virtual Server' },
      { subsystem: 'pool', label: 'Pool' },
      { subsystem: 'poolmember', label: 'Pool Member' },
      { subsystem: 'node', label: 'Node' },
    ]);

    menuItems.push(new MenuFolder('Port', partialPath("physical"), this.hwType, "physical", this.itemId, LanSubsystemItemsFolder));

    if (subsysCount.portchannel) {
      menuItems.push(new MenuFolder('Port Channel', partialPath("portchannel"), this.hwType, "portchannel", this.itemId, LanSubsystemItemsFolder));
    }
    if (subsysCount.vlan) {
      menuItems.push(new MenuFolder('VLAN', partialPath("vlan"), this.hwType, "vlan", this.itemId, LanSubsystemItemsFolder));
    }

    // Note: a per-FortiGate "Managed Switches" subfolder was intentionally
    // removed. FortiSwitches are now top-level LAN devices surfaced under
    // the dedicated "FortiSwitch" fleet folder at the LAN root (each switch
    // labelled with its parent FortiGate hostname for disambiguation).
    // Keeping a duplicate per-FortiGate listing would be redundant.

    pushExtraFolders([
      { subsystem: 'vdom', label: 'VDOM' },
      { subsystem: 'vsys', label: 'VSYS' },
      // FortiGate Tunnel Interface (ssl.root / tunnel_* / to-* from interface/select)
      // hidden for now — use VPN Tunnel (vpntunnel) for IPsec throughput instead.
      // Palo Alto tunnel.X interfaces carry the IPsec traffic, so they stay.
      ...(this.hwType === HwTypeKey.PALOALTO ? [
        { subsystem: 'tunnel', label: 'Tunnel Interface' },
        { subsystem: 'routingpeer', label: 'Routing Peer' },
        { subsystem: 'natpool', label: 'NAT Pool' },
      ] : []),
    ]);
    pushExtraFolders([
      { subsystem: 'vpntunnel', label: 'VPN Tunnel' },
      { subsystem: 'gpgateway', label: 'GlobalProtect' },
      { subsystem: 'sdwanmember', label: 'SD-WAN' },
      { subsystem: 'linkmonitor', label: 'Link' },
      { subsystem: 'hamember', label: 'HA' },
      { subsystem: 'managedap', label: 'FortiAP' },
      { subsystem: 'cpucore', label: 'CPU' },
      { subsystem: 'dataplane', label: 'Data Plane' },
      { subsystem: 'sensor', label: 'Sensors' },
    ]);
    pushExtraFolders([
      { subsystem: 'ha', label: 'HA' },
      { subsystem: 'ha_port', label: 'HA Interface' },
      { subsystem: 'nat', label: 'NAT' },
      { subsystem: 'inspection', label: 'Security Inspection' },
      { subsystem: 'bgp', label: 'BGP' },
      { subsystem: 'qos', label: 'QoS' },
    ]);
    this.children = menuItems;
    return menuItems;
  }

  /**
   * Per-fortiswitch menu — emits Summary / Totals / Health Status /
   * Configuration / Topology + a Port subfolder. Data/Packet/PoE/System are
   * consolidated into FortiswitchDevicetotalsPage (subtab groups), wired to
   * curated slices of `Lan.technology.fortiswitch.subsystems.device.single`.
   * System exposes CPU / Memory / Temperature from managed-switch/health.
   * VLAN is omitted: there are no per-VLAN traffic counters for managed
   * switches.
   */
  private async buildFortiswitchDeviceMenu(groupedItemId: string): Promise<MenuItem[]> {
    const partialPath = (subsystem: string) =>
      this.hwType + '/' + subsystem + '-items' + '?ids=' + groupedItemId;

    const items: MenuItem[] = [];

    // Summary / Data / Packet / PoE / System are consolidated into one Total page
    // (FortiswitchDevicetotalsPage), which gates the PoE and System subtab
    // groups itself (poe_capable / has_switch_health).
    items.push(new MenuLink(
      'Totals',
      `${this.hwType}/device-totals?item_id=${groupedItemId}`,
      'totals',
      groupedItemId,
      true,
    ));

    items.push(new MenuLink(
      'Health Status',
      `${this.hwType}/health-status?item_id=${groupedItemId}`,
      'healthstatus',
      this.itemId,
    ));

    items.push(new MenuLink(
      'Configuration',
      `${this.hwType}/configuration?item_id=${groupedItemId}`,
      'configuration',
      this.itemId,
    ));

    // Topology — handled by FortigateTopologyBuilder.buildForDevice which is
    // extended in Task 13 to accept a fortiswitch item_id (parent FortiGate
    // resolved via ItemRelation, then graph filtered to this single switch).
    items.push(new MenuLink(
      'Topology',
      `${this.hwType}/topology?item_id=${groupedItemId}`,
      'topology',
      this.itemId,
    ));

    // Port folder — fortiswitch physical ports (same subsystem as lancisco/fortigate).
    items.push(new MenuFolder(
      'Port',
      partialPath('physical'),
      this.hwType,
      'physical',
      this.itemId,
      LanSubsystemItemsFolder,
    ));

    this.children = items;
    return items;
  }
}



export class LanSubsystemItemsFolder extends LanSubsystemFolder {
  group_id: string;
  constructor(hwType: string, subsystem?: string, itemId?: string, request?: Request, group_id?: string) {
    super(hwType, subsystem, itemId);
    this.group_id = group_id;
    this.subsystem = subsystem.toString();
  }

  // pages: items
  async getChildren() {
    const subsysNorm = this.subsystem.replace(/-items$/, '');
    const hw = this.hwType === 'lan' ? HwTypeKey.FORTIGATE : this.hwType;

    // Virtual menu folder types (not in Lan.technology subsystems).
    if (subsysNorm === 'fortiswitch-all') {
      return new LanAllManagedSwitchFolder(hw, undefined, this.itemId, this.request).getChildren();
    }
    if (subsysNorm === 'managedswitch-tree') {
      return new LanFortigateManagedSwitchesFolder(
        hw,
        undefined,
        this.itemId,
        this.request,
        this.group_id,
      ).getChildren();
    }
    if (subsysNorm === 'managedswitch-port') {
      return new LanManagedSwitchPortsFolder(
        hw,
        undefined,
        this.itemId,
        this.request,
        this.group_id,
      ).getChildren();
    }

    let menuItems = [];
    const groupedItemId = this.group_id ? this.itemId + "&group_id=" + this.group_id : this.itemId;

    if (
      Lan.technology[this.hwType]['subsystems'][this.subsystem] ||
      Lan.technology[this.hwType]['subsystems'][this.subsystem.replace('-items', '').replace('items', '')]
    ) {
      if (this.subsystem.includes('items')) {
        const subsys = this.subsystem.replace('-items', '').replace('items', '');
        // Subsystem folders that start with a "Totals" link (all items in one graph).
        const totalsSubsystems: Partial<Record<string, string[]>> = {
          [HwTypeKey.LANCISCO]: ['portchannel', 'vlan'],
          [HwTypeKey.LANOTHERS]: ['portchannel', 'vlan'],
          [HwTypeKey.FIREWALLCISCO]: ['portchannel', 'vlan'],
          [HwTypeKey.JUNIPER]: ['physical', 'portchannel', 'vlan'],
          [HwTypeKey.FORTIGATE]: [
            'portchannel',
            'vlan',
            'vdom',
            'cpucore',
            'vpntunnel',
            'sdwanmember',
            'linkmonitor',
            'hamember',
            'managedap',
          ],
          [HwTypeKey.PALOALTO]: [
            'physical',
            'portchannel',
            'vlan',
            'tunnel',
            'vsys',
            'vpntunnel',
            'gpgateway',
            'hamember',
            'routingpeer',
            'natpool',
            'dataplane',
          ],
          [HwTypeKey.F5LOADBALANCER]: [
            'node',
            'pool',
            'poolmember',
            'cpucore',
            'virtualserver',
            'vlan',
            'portchannel',
            'physical',
          ],
        };
        const shouldShowTotals = totalsSubsystems[this.hwType]?.includes(subsys) ?? false;
        const totalsDef = Lan.technology[this.hwType]?.['subsystems']?.[subsys]?.['totals'];
        const totalsPageType = totalsDef
          ? (Object.prototype.hasOwnProperty.call(totalsDef, 'total') ? 'total' : Object.keys(totalsDef)[0])
          : undefined;

        // Sensor grouping: emit category subfolders instead of a flat item list
        if (subsys === 'sensor') {
          const parentChildren = await this.itemRelationsRepository.find({
            relations: { _child: { properties: true } },
            where: {
              parent: this.itemId.toString(),
              _child: { hw_type: this.hwType, subsystem: 'sensor' }
            }
          });

          const SENSOR_CATEGORIES: { key: string; label: string; }[] = [
            { key: 'temperature', label: 'Temperature' },
            { key: 'fan', label: 'Fan' },
            { key: 'voltage', label: 'Voltage' },
          ];
          // Map power sensors into the voltage category
          const SENSOR_TYPE_ALIAS: Record<string, string> = { power: 'voltage' };

          const grouped: Record<string, number> = {};
          for (const child of parentChildren) {
            const typeProp = child._child.properties?.find(p => p.property_name === 'sensor_type');
            const raw = (typeProp?.property_value || 'unknown').toLowerCase();
            const sensorType = SENSOR_TYPE_ALIAS[raw] || raw;
            grouped[sensorType] = (grouped[sensorType] || 0) + 1;
          }

          for (const cat of SENSOR_CATEGORIES) {
            if (grouped[cat.key]) {
              const catPath = this.hwType + '/sensor-' + cat.key + '-items?ids=' + groupedItemId;
              menuItems.push(new MenuFolder(cat.label, catPath, this.hwType, 'sensor-' + cat.key, this.itemId, LanSubsystemItemsFolder));
            }
          }
          // Catch any sensor types not in the predefined list
          for (const [type, count] of Object.entries(grouped)) {
            if (count > 0 && !SENSOR_CATEGORIES.some(c => c.key === type)) {
              const label = type.charAt(0).toUpperCase() + type.slice(1);
              const catPath = this.hwType + '/sensor-' + type + '-items?ids=' + groupedItemId;
              menuItems.push(new MenuFolder(label, catPath, this.hwType, 'sensor-' + type, this.itemId, LanSubsystemItemsFolder));
            }
          }
          this.children = menuItems;
          return menuItems;
        }

        if (shouldShowTotals && totalsPageType) {
          const totalsPath = this.hwType + '/' + subsys + '-' + totalsPageType + '?item_id=' + groupedItemId;
          menuItems.push(new MenuLink('Totals', totalsPath, subsys + '-totals', this.itemId));
        }

        let parentChildren = await this.itemRelationsRepository.find({
          relations: {
            _child: {
              properties: true
            }
          },
          where: {
            parent: this.itemId.toString(),
            _child: {
              hw_type: this.hwType,
              subsystem: subsys
            }
          }
        });

        let items: ObjectItem[] = [];
        let unusedItems: ObjectItem[] = [];
        for (const child of parentChildren) {
          if (
            this.hwType === HwTypeKey.FORTIGATE &&
            subsys === 'physical' &&
            !isFortigateGraphTrafficPort(child._child)
          ) {
            continue;
          } else if (subsys === 'physical' && child._child.properties.find(property => property.property_name === 'working_state' && property.property_value === 'unused')) {
            unusedItems.push(child._child);
          } else if (subsys === 'vpntunnel' && isFortigateSslVpnItem(child._child)) {
            continue;
          } else {
            items.push(child._child);
          }
        }

        items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

        for (let item of items) {
          let groupedId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
          let path = this.hwType.toLowerCase() + '/' + subsys + '?item_id=' + groupedId;
          menuItems.push(new MenuLink(item.label, path, subsys, item.item_id));
        }

        if (unusedItems.length >= 1) {
          let path = this.hwType.toLowerCase() + '/unused-ports?ids=' + groupedItemId;
          menuItems.push(new MenuFolder('Unused', path, this.hwType.toLowerCase(), 'unused-ports', this.itemId, LanSubsystemItemsFolder));
        }
        this.children = menuItems;
      }
    }
    // Sensor category folder: sensor-TYPE-items with items filtered by sensor_type
    else if (/^sensor-(\w+)-items$/.test(this.subsystem) && Lan.technology[this.hwType]?.['subsystems']?.['sensor']) {
      const sensorType = this.subsystem.match(/^sensor-(\w+)-items$/)[1];
      const totalsPath = this.hwType + '/sensor-' + sensorType + '?item_id=' + groupedItemId;
      menuItems.push(new MenuLink('Totals', totalsPath, 'sensor-totals', this.itemId));

      // Voltage category includes both 'voltage' and 'power' sensor types
      const SENSOR_TYPE_REVERSE: Record<string, string[]> = { voltage: ['voltage', 'power'] };
      const typeValues = SENSOR_TYPE_REVERSE[sensorType] || [sensorType];

      const parentChildren = await this.itemRelationsRepository.find({
        relations: { _child: { properties: true } },
        where: {
          parent: this.itemId.toString(),
          _child: {
            hw_type: this.hwType,
            subsystem: 'sensor',
            properties: {
              property_name: 'sensor_type',
              property_value: In(typeValues)
            }
          }
        }
      });

      const items = parentChildren.map(c => c._child);
      items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
      for (const item of items) {
        const groupedId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
        const path = this.hwType.toLowerCase() + '/sensor?item_id=' + groupedId;
        menuItems.push(new MenuLink(item.label, path, 'sensor', item.item_id));
      }
    }
    else if (this.subsystem === 'unused-ports') {
      let parentChildren = await this.itemRelationsRepository.find({
        relations: {
          _child: {
            properties: true
          }
        },
        where: {
          parent: this.itemId.toString(),
          _child: {
            hw_type: this.hwType,
            subsystem: 'physical',
            properties: {
              property_name: 'working_state',
              property_value: 'unused'
            }
          }
        }
      });
      let items: ObjectItem[] = [];
      for (const child of parentChildren) {
        if (
          this.hwType === HwTypeKey.FORTIGATE &&
          !isFortigateGraphTrafficPort(child._child)
        ) {
          continue;
        }
        items.push(child._child);
      }

      items.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

      for (let item of items) {
        let groupedId = this.group_id ? item.item_id + "&group_id=" + this.group_id : item.item_id;
        let path = this.hwType.toLowerCase() + '/physical?item_id=' + groupedId;
        menuItems.push(new MenuLink(item.label, path, 'physical', item.item_id));
      }
    }

    return menuItems;
  }
}

export class LanSimplePage extends UniversalGroupAbstractPage {
  withItemId: boolean = true;
  rootFolder: Newable<StorUniversalGroupAbstractFolder> = LanRootFolder;
}

export class LanPage extends UniversalGroupStorAbstractPage {
  withItemId: boolean = true;
  rootFolder: Newable<StorUniversalGroupAbstractFolder> = LanRootFolder;
}

export class LanAbstractSingleItemPage extends UniversalGroupStorAbstractPage {
  withItemId: boolean = true;
  rootFolder: Newable<StorUniversalGroupAbstractFolder> = LanRootFolder;
}

export abstract class LanSingleItemPage extends LanAbstractSingleItemPage {
  subsystem: string;
  parentSubsystem: string = 'device';
  withItemId: boolean = true;
}

export class LanItemPage extends LanSingleItemPage {
  pageType: string;
  withItemId: boolean = true;

  constructor(hwType: string, pageType: string, itemId: string, request: Request, group_id?: string) {
    super(hwType, pageType, itemId, request);
    this.pageType = pageType;
    this.group_id = group_id;
  }

  async getPage() {

    this.subsystem = this.pageType.split('-')[0];
    this.pageType = this.pageType.split('-')[1];

    // Unknown page type (e.g. an old bookmark to a page removed by the menu
    // consolidation: data / packet / system / device-summary …)
    const subsysDef = Lan.technology[this.hwType]?.['subsystems']?.[this.subsystem];
    if (this.pageType ? !subsysDef?.['totals']?.[this.pageType] : !subsysDef) {
      return this.getFallbackPage();
    }

    let lanItems = [];
    let tabs: Tab[] = [];
    let title: string;

    if (this.pageType) {
      // totals
      let items: ObjectItem[];

      // For sensor totals, filter items by sensor_type property matching the page category.
      // "sensor-total" is a dedicated aggregate page that uses all sensor items.
      if (this.subsystem === 'sensor') {
        if (this.pageType === 'total') {
          const parentChildren = await this.itemRelationsRepository.find({
            relations: { _child: true },
            where: {
              parent: this.itemId.toString(),
              _child: {
                hw_type: this.hwType,
                subsystem: 'sensor',
              }
            }
          });
          items = parentChildren.map(r => r._child);
        } else {
          const SENSOR_TYPE_REVERSE: Record<string, string[]> = { voltage: ['voltage', 'power'] };
          const typeValues = SENSOR_TYPE_REVERSE[this.pageType] || [this.pageType];
          const parentChildren = await this.itemRelationsRepository.find({
            relations: { _child: { properties: true } },
            where: {
              parent: this.itemId.toString(),
              _child: {
                hw_type: this.hwType,
                subsystem: 'sensor',
                properties: {
                  property_name: 'sensor_type',
                  property_value: In(typeValues)
                }
              }
            }
          });
          items = parentChildren.map(r => r._child);
        }
      } else {
        const allItems = await this.objectItemsRepository.findBy({
          hw_type: this.hwType,
          subsystem: this.subsystem,
        });
        const parentChildren = await this.itemRelationsRepository.find({ where: { parent: this.itemId.toString() } });
        const childrenIds = parentChildren.map((relation) => relation.child);
        items = allItems.filter(item => childrenIds.includes(item.item_id));
        if (this.subsystem === 'vpntunnel') {
          // SSL VPN user sessions are intentionally excluded from aggregate VPN views.
          items = items.filter(item => !isFortigateSslVpnItem(item));
        }
      }

      for (const item of items) {
        lanItems.push(item.item_id);
      }

      const subsysLabel = Lan.technology[this.hwType]?.['subsystems']?.[this.subsystem]?.['label'];
      title = subsysLabel ? `${subsysLabel} totals` : `${this.subsystem} totals`;

      // F5 nodes can belong to several pools at once (same IP, different
      // pool/port), so this is shown as a plain comma-separated list rather
      // than a single clickable link - see F5 Node/PoolMember doc comments.
      let poolsByNode: Map<string, Set<string>> | undefined;
      if (this.hwType === HwTypeKey.F5LOADBALANCER && this.subsystem === 'node') {
        const { F5TopologyBuilder } = await import('./topology/builders/F5TopologyBuilder');
        const rows = await F5TopologyBuilder.buildConnectionRowsForDevice(this.itemId);
        poolsByNode = new Map<string, Set<string>>();
        for (const r of rows) {
          if (!r.nodeItemId || !r.poolLabel) continue;
          if (!poolsByNode.has(r.nodeItemId)) poolsByNode.set(r.nodeItemId, new Set());
          poolsByNode.get(r.nodeItemId).add(r.poolLabel);
        }
      }

      // GraphPlotUtil keys graph-table rows by plain node uuid only while a
      // box has <= MAX_GROUP_METRICS(2) metrics; past that it keys rows by
      // `uuid + metric` (one row per node per metric, e.g. the 3-metric
      // Connections tab) - populate both key shapes so the Pool column
      // matches regardless of which tab/metric-count it's attached to.
      const buildNodePoolProperty = (metrics: IFullMetric[]): GraphTableProperty | undefined => {
        if (!poolsByNode?.size) return undefined;
        const values: Record<string, GraphTablePropertyItem> = {};
        for (const nodeId of lanItems) {
          const pools = poolsByNode.get(nodeId);
          const item: GraphTablePropertyItem = { value: pools ? [...pools].join(', ') : '' };
          values[nodeId] = item;
          for (const m of metrics) {
            if (m.metric) values[nodeId + m.metric] = item;
          }
        }
        return { label: 'Pool', values };
      };

      // FortiGate CPU "Totals" gets two views of the same cpu_usage series:
      //   - "CPU %"   device-wide usage (one aggregated line)
      //   - "CPU all" per-core usage (one line per core)
      if (this.hwType === HwTypeKey.FORTIGATE && this.subsystem === 'cpucore' && this.pageType === 'profile') {
        const usageMetrics = Lan.technology[HwTypeKey.FORTIGATE]?.['subsystems']?.['cpucore']?.['totals']?.['profile']?.['tabs']?.usage?.metrics;
        if (usageMetrics) {
          const cpucoreFactory = new TabFactory(ClassKey.LAN, this.hwType as HwTypeKey, this.subsystem, [this.itemId]);
          tabs.push(cpucoreFactory.createTab('CPU %', usageMetrics, { setAggregated: true, tabId: 'lan-cpucore-usage' }));
          if (lanItems.length) {
            cpucoreFactory.setItems(lanItems);
            // aggregated:true so the legend/table splits per core (one row per
            // core) instead of collapsing all cores into a single "CPU Usage"
            // row. The line metric still renders one line per core.
            tabs.push(cpucoreFactory.createTab('CPU all', usageMetrics, { setAggregated: true, tabId: 'lan-cpucore-all' }));
          }
        }
        this.page = new Page(title, tabs);
        return this.page;
      }

      const totalsFactory = new TabFactory(ClassKey.LAN, this.hwType as HwTypeKey, this.subsystem, lanItems);
      for (const tabIndex in Lan.technology[this.hwType]['subsystems'][this.subsystem]['totals'][
        this.pageType
      ]['tabs']) {
        if (this.hwType === HwTypeKey.FORTIGATE && tabIndex === 'discards') {
          continue;
        }
        const tab =
          Lan.technology[this.hwType]['subsystems'][this.subsystem]['totals'][this.pageType]['tabs'][
          tabIndex
          ];
        const graphBox = (metrics: IFullMetric[]): FourGraphBox => {
          const poolProperty = buildNodePoolProperty(metrics);
          return totalsFactory.buildBox(metrics, BOX_TYPE.FourGraphBox, undefined, { setAggregated: true, ...(poolProperty ? { properties: [poolProperty] } : {}) });
        };
        if (
          ['sdwanmember', 'linkmonitor'].includes(this.subsystem) &&
          tabIndex === 'sla' &&
          Array.isArray(tab.metrics)
        ) {
          const latencyMetric = tab.metrics.find(m => m.metric?.includes('latency'));
          const jitterMetric = tab.metrics.find(m => m.metric?.includes('jitter'));
          const packetLossMetric = tab.metrics.find(m => m.metric?.includes('packet_loss'));
          const slaSubTabs: { label: string; metrics: IFullMetric[]; }[] = [];
          if (latencyMetric) slaSubTabs.push({ label: 'Latency', metrics: [latencyMetric] });
          if (jitterMetric) slaSubTabs.push({ label: 'Jitter', metrics: [jitterMetric] });
          if (packetLossMetric) slaSubTabs.push({ label: 'Packet Loss', metrics: [packetLossMetric] });
          if (slaSubTabs.length) {
            tabs.push({
              title: tab.label,
              tabId: `lan-${tabIndex}`,
              content: [],
              subTabs: slaSubTabs.map(st => ({
                title: st.label,
                tabId: st.label,
                content: [graphBox(st.metrics)],
              })),
            });
            continue;
          }
        }
        if (tab.subTabs?.length) {
          tabs.push({
            title: tab.label,
            tabId: `lan-${tabIndex}`,
            content: [],
            subTabs: tab.subTabs.map(st => ({
              title: st.label,
              tabId: st.tabId ?? st.label,
              content: [graphBox(st.metrics)],
            })),
          });
          continue;
        }
        tabs.push({
          title: tab.label,
          tabId: `lan-${tabIndex}`,
          content: [graphBox(tab.metrics)],
        });
      }
    } else {
      // single
      let item = await this.objectItemsRepository.findOneBy({
        item_id: this.itemId,
      });
      lanItems.push(item.item_id);

      if (Lan.technology[this.hwType]['subsystems'][this.subsystem]['single']) {
        title = item.label;
        // For sensors, only show the tab matching the sensor's type + alarm
        const SENSOR_TYPE_TAB_MAP: Record<string, string> = {
          temperature: 'temperature',
          fan: 'fan',
          voltage: 'voltage',
          power: 'voltage',
        };
        let sensorTypeFilter: string | null = null;
        if (this.subsystem === 'sensor') {
          const props = await this.objectItemsRepository.findOne({
            where: { item_id: this.itemId },
            relations: { properties: true },
          });
          const typeProp = props?.properties?.find(p => p.property_name === 'sensor_type');
          if (typeProp?.property_value) {
            sensorTypeFilter = SENSOR_TYPE_TAB_MAP[typeProp.property_value.toLowerCase()] || null;
          }
        }

        const singleFactory = new TabFactory(ClassKey.LAN, this.hwType as HwTypeKey, this.subsystem, lanItems);
        for (const tabIndex in Lan.technology[this.hwType]['subsystems'][this.subsystem]['single']) {
          // Skip tabs irrelevant to this sensor's type
          if (sensorTypeFilter && tabIndex !== sensorTypeFilter) {
            continue;
          }
          const tab = Lan.technology[this.hwType]['subsystems'][this.subsystem]['single'][tabIndex];
          if (!tab) {
            console.error("Cannot find tab definition for " + tabIndex);
            continue;
          }
          const graphBox = (metrics: IFullMetric[]): FourGraphBox =>
            singleFactory.buildBox(metrics, BOX_TYPE.FourGraphBox, undefined, { setAggregated: false });
          if (tab.subTabs?.length) {
            tabs.push({
              title: tab.label ? tab.label : 'unlabeled',
              tabId: `lan-${tabIndex}`,
              content: [],
              subTabs: tab.subTabs.map(st => ({
                title: st.label,
                tabId: st.tabId ?? st.label,
                content: [graphBox(st.metrics)],
              })),
            });
            continue;
          }
          tabs.push({
            title: tab.label ? tab.label : 'unlabeled',
            tabId: `lan-${tabIndex}`,
            content: [graphBox(tab.metrics)],
          });
        }

        if (Topology.hasTopology(ClassKey.LAN, this.hwType, this.subsystem)) {
          tabs.push(
            await Topology.getTopologyRequestTab(item.hw_type, item.subsystem, item.item_id)
          );
        }
      }
    }

    this.page = new Page(title, tabs);
    return this.page;
  }

  /**
   * Device → its Total page (tabs and subtabs, Summary first), anything else → empty page.
   * Total pages are imported lazily: they import from this module (circular dependency).
   */
  private async getFallbackPage(): Promise<Page> {
    const item = this.itemId ? await this.objectItemsRepository.findOneBy({ item_id: this.itemId }) : null;
    if (item?.subsystem !== 'device') {
      this.page = new Page('', []);
      return this.page;
    }

    let totalsPage: { getPage(): Promise<Page> };
    if (item.hw_type === HwTypeKey.FORTIGATE) {
      const { FortigateDevicetotalsPage } = await import('./fortigate/FortigateDevicetotalsPage');
      totalsPage = new FortigateDevicetotalsPage(this.itemId, this.request, this.group_id);
    } else if (item.hw_type === HwTypeKey.FIREWALLCISCO) {
      const { FirewallciscoDevicetotalsPage } = await import('./firewallcisco/FirewallciscoDevicetotalsPage');
      totalsPage = new FirewallciscoDevicetotalsPage(this.itemId, this.request, this.group_id);
    } else if (item.hw_type === HwTypeKey.F5LOADBALANCER) {
      const { F5loadbalancerDevicetotalsPage } = await import('./f5loadbalancer/F5loadbalancerDevicetotalsPage');
      totalsPage = new F5loadbalancerDevicetotalsPage(this.itemId, this.request, this.group_id);
    } else if (item.hw_type === HwTypeKey.FORTISWITCH) {
      totalsPage = new FortiswitchDevicetotalsPage(this.itemId, this.request, this.group_id);
    } else {
      totalsPage = new LanDevicetotalsPage(this.itemId, this.request, this.group_id);
    }
    this.page = await totalsPage.getPage();
    return this.page;
  }
}

/**
 * Per-device System page for FortiGate: renders CPU / Memory / Sessions / SSL VPN
 * tabs from Lan.technology[hwType].subsystems.device.single definition.
 */
export class LanSystemPage extends LanSingleItemPage {
  subsystem = 'device';
  withItemId: boolean = true;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(null, null, itemId, request);
    this.group_id = group_id;
  }

  async getPage() {
    const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
    if (!item) throw new Error(`LanSystemPage: item ${this.itemId} not found`);
    this.hwType = item.hw_type;

    const singleDef = Lan.technology[this.hwType]?.['subsystems']?.['device']?.['single'];
    if (!singleDef) {
      this.page = new Page('System', []);
      return this.page;
    }

    // Every device System tab (incl. "CPU %") plots the device-level series.
    // The device's cpu_usage already carries the overall CPU across all cores,
    // so "CPU %" renders a single line instead of one line per core entity.
    const tabs: Tab[] = [];
    const systemFactory = new TabFactory(ClassKey.LAN, this.hwType as HwTypeKey, 'device', [this.itemId]);

    for (const tabKey in singleDef) {
      const tab = singleDef[tabKey];
      if (tab.subTabs?.length) {
        tabs.push({
          title: tab.label || tabKey,
          tabId: `lan-system-${tabKey}`,
          content: [],
          subTabs: tab.subTabs.map(st => ({
            title: st.label,
            tabId: st.tabId ?? `lan-system-${tabKey}-${st.label}`,
            content: [
              systemFactory.buildBox(st.metrics, BOX_TYPE.FourGraphBox, undefined, { setAggregated: false }),
            ],
          })),
        });
        continue;
      }
      tabs.push({
        title: tab.label || tabKey,
        tabId: `lan-system-${tabKey}`,
        content: [
          systemFactory.buildBox(tab.metrics, BOX_TYPE.FourGraphBox, undefined, { setAggregated: false }),
        ],
      });
    }

    this.page = new Page('System', tabs);
    return this.page;
  }
}

/** Parses a property value ('true'/'1' case-insensitive) as boolean-truthy. */
function isTruthyProp(v: unknown): boolean {
  const s = String(v ?? '').toLowerCase();
  return s === 'true' || s === '1';
}

/** Child physical port item_ids for a FortiSwitch device. */
async function resolveFortiswitchPhysicalIds(switchItemId: string): Promise<string[]> {
  const childRels = await getDataSource().getRepository(ItemRelation).find({
    relations: { _child: true },
    where: {
      parent: switchItemId,
      _child: { hw_type: HwTypeKey.FORTISWITCH, subsystem: 'physical' },
    },
  });
  return childRels.map(r => r._child?.item_id).filter((id): id is string => Boolean(id));
}

/** Fleet / group System page: lancisco (cpu/memory subsystems) + fortigate+f5loadbalancer combined into one device box (they share the same cpu_usage/memory_used_percent metric definitions). */
export async function buildLanCpuMemoryTabs(
  repo: ReturnType<ReturnType<typeof getDataSource>['getRepository']>,
  opts?: { parentDeviceId?: string; parentDeviceIds?: string[] },
): Promise<Tab[]> {
  const parentFilter = opts?.parentDeviceId
    ? { parent: opts.parentDeviceId }
    : opts?.parentDeviceIds?.length
      ? { parent: In(opts.parentDeviceIds) }
      : undefined;

  const lanciscoCpu = await repo.find({
    where: {
      subsystem: 'cpu',
      hw_type: 'lancisco',
      ...(parentFilter ? { parents: parentFilter } : {}),
    },
  });

  const lanciscoMemory = await repo.find({
    where: {
      subsystem: 'memory',
      hw_type: 'lancisco',
      ...(parentFilter ? { parents: parentFilter } : {}),
    },
  });

  let fortigateIds: string[] = [];
  let paloaltoIds: string[] = [];
  if (opts?.parentDeviceId) {
    const item = await repo.findOneBy({ item_id: opts.parentDeviceId });
    if (item?.hw_type === HwTypeKey.FORTIGATE) fortigateIds = [item.item_id];
    if (item?.hw_type === HwTypeKey.PALOALTO) paloaltoIds = [item.item_id];
  } else if (opts?.parentDeviceIds?.length) {
    const fgDevices = await repo.find({
      where: {
        subsystem: 'device',
        hw_type: HwTypeKey.FORTIGATE,
        item_id: In(opts.parentDeviceIds),
      },
    });
    fortigateIds = fgDevices.map(d => d.item_id);
    const paloaltoDevices = await repo.find({
      where: {
        subsystem: 'device',
        hw_type: HwTypeKey.PALOALTO,
        item_id: In(opts.parentDeviceIds),
      },
    });
    paloaltoIds = paloaltoDevices.map(d => d.item_id);
  } else {
    const fgDevices = await repo.find({
      where: { subsystem: 'device', hw_type: HwTypeKey.FORTIGATE },
    });
    fortigateIds = fgDevices.map(d => d.item_id);
    const paloaltoDevices = await repo.find({
      where: { subsystem: 'device', hw_type: HwTypeKey.PALOALTO },
    });
    paloaltoIds = paloaltoDevices.map(d => d.item_id);
  }

  let juniperIds: string[] = [];
  if (opts?.parentDeviceId) {
    const item = await repo.findOneBy({ item_id: opts.parentDeviceId, hw_type: HwTypeKey.JUNIPER, subsystem: 'device' });
    if (item) juniperIds = [item.item_id];
  } else if (opts?.parentDeviceIds?.length) {
    const juniperDevices = await repo.find({
      where: {
        subsystem: 'device',
        hw_type: HwTypeKey.JUNIPER,
        item_id: In(opts.parentDeviceIds),
      },
    });
    juniperIds = juniperDevices.map(d => d.item_id);
  } else {
    const juniperDevices = await repo.find({
      where: { subsystem: 'device', hw_type: HwTypeKey.JUNIPER },
    });
    juniperIds = juniperDevices.map(d => d.item_id);
  }

  let f5Ids: string[] = [];
  if (opts?.parentDeviceId) {
    const item = await repo.findOneBy({ item_id: opts.parentDeviceId, hw_type: HwTypeKey.F5LOADBALANCER, subsystem: 'device' });
    if (item) f5Ids = [item.item_id];
  } else if (opts?.parentDeviceIds?.length) {
    const f5Devices = await repo.find({
      where: {
        subsystem: 'device',
        hw_type: HwTypeKey.F5LOADBALANCER,
        item_id: In(opts.parentDeviceIds),
      },
    });
    f5Ids = f5Devices.map(d => d.item_id);
  } else {
    const f5Devices = await repo.find({
      where: { subsystem: 'device', hw_type: HwTypeKey.F5LOADBALANCER },
    });
    f5Ids = f5Devices.map(d => d.item_id);
  }

  // FortiGate and F5 share the exact same cpu_usage/memory_used_percent
  // metric definitions (same object in class/Lan.ts), so they're combined
  // into a single box/table here rather than getting one box each.
  const fortigateAndF5Ids = [...fortigateIds, ...f5Ids];

  const switchParent: GraphBaseParent = { label: 'Switch', subsystem: 'device' };
  const tabs: Tab[] = [];

  const cpuContent: FourGraphBox[] = [];
  if (lanciscoCpu.length) {
    const factory = new TabFactory(
      ClassKey.LAN,
      HwTypeKey.LANCISCO,
      'cpu',
      lanciscoCpu.map(d => d.item_id),
    );
    cpuContent.push(
      factory.createTab(
        'CPU',
        { metric: 'cpu_system', default: MPDefault.LINE },
        { parent: switchParent, setAggregated: true, tabId: 'lan-cpu-lancisco' },
      ).content[0] as FourGraphBox,
    );
  }
  if (fortigateAndF5Ids.length) {
    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.FORTIGATE, 'device', fortigateAndF5Ids);
    cpuContent.push(
      factory.createTab(
        'CPU',
        { metric: 'cpu_usage', default: MPDefault.LINE },
        { setAggregated: true, tabId: 'lan-cpu-fortigate' },
      ).content[0] as FourGraphBox,
    );
  }
  if (paloaltoIds.length) {
    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.PALOALTO, 'device', paloaltoIds);
    cpuContent.push(
      factory.createTab(
        'CPU',
        [
          { metric: 'dataplane_cpu_usage', default: MPDefault.LINE, order: 0 },
          { metric: 'management_cpu_usage', default: MPDefault.LINE, order: 1 },
        ],
        { setAggregated: true, tabId: 'lan-cpu-paloalto' },
      ).content[0] as FourGraphBox,
    );
  }
  if (juniperIds.length) {
    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.JUNIPER, 'device', juniperIds);
    cpuContent.push(
      factory.createTab(
        'CPU',
        { metric: 'cpu_usage', default: MPDefault.LINE },
        { setAggregated: true, tabId: 'lan-cpu-juniper' },
      ).content[0] as FourGraphBox,
    );
  }
  if (cpuContent.length) {
    tabs.push({ title: 'CPU', tabId: 'lan-cpu-system', content: cpuContent });
  }

  const memoryContent: FourGraphBox[] = [];
  if (lanciscoMemory.length) {
    const factory = new TabFactory(
      ClassKey.LAN,
      HwTypeKey.LANCISCO,
      'memory',
      lanciscoMemory.map(d => d.item_id),
    );
    memoryContent.push(
      factory.createTab(
        'Memory',
        { metric: 'memory_used_percent', default: MPDefault.LINE },
        { parent: switchParent, setAggregated: true, tabId: 'lan-memory-lancisco' },
      ).content[0] as FourGraphBox,
    );
  }
  if (fortigateAndF5Ids.length) {
    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.FORTIGATE, 'device', fortigateAndF5Ids);
    memoryContent.push(
      factory.createTab(
        'Memory',
        { metric: 'memory_used_percent', default: MPDefault.LINE },
        { setAggregated: true, tabId: 'lan-memory-fortigate' },
      ).content[0] as FourGraphBox,
    );
  }
  if (paloaltoIds.length) {
    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.PALOALTO, 'device', paloaltoIds);
    memoryContent.push(
      factory.createTab(
        'Memory',
        { metric: 'memory_used_percent', default: MPDefault.LINE },
        { setAggregated: true, tabId: 'lan-memory-paloalto' },
      ).content[0] as FourGraphBox,
    );
  }
  if (juniperIds.length) {
    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.JUNIPER, 'device', juniperIds);
    memoryContent.push(
      factory.createTab(
        'Memory',
        { metric: 'memory_used_percent', default: MPDefault.LINE },
        { setAggregated: true, tabId: 'lan-memory-juniper' },
      ).content[0] as FourGraphBox,
    );
  }
  if (memoryContent.length) {
    tabs.push({ title: 'Memory', tabId: 'lan-memory-used-percent', content: memoryContent });
  }

  return tabs;
}

/**
 * Adds the VLAN subtab group (routed/unrouted variants when the property is
 * present, plus a combined block) to `factory` for the given device. No-op
 * when the device has no VLAN children. Shared by LanDevicetotalsPage and
 * per-hwType device-totals pages (e.g. Firewallcisco) that reuse the same
 * VLAN subsystem shape.
 */
export async function addLanVlanSubtabs(
  factory: TabFactory,
  repo: ReturnType<ReturnType<typeof getDataSource>['getRepository']>,
  deviceId: string,
): Promise<void> {
  const vlanItems = await repo.find({
    relations: { properties: true },
    where: { subsystem: 'vlan', parents: { parent: deviceId } },
  });
  if (vlanItems.length === 0) return;

  const allVlanIds = vlanItems.map(i => i.item_id);
  const routed = vlanItems.filter(d => d.properties?.find(p => p.property_value === 'routed')).map(i => i.item_id);
  const unrouted = vlanItems.filter(d => d.properties?.find(p => p.property_value === 'unrouted')).map(i => i.item_id);
  const showRoutedUnrouted = vlanItems.some(d =>
    d.properties?.some(p => p.property_value === 'routed' || p.property_value === 'unrouted'),
  );

  factory.setSubsystem('vlan');

  if (showRoutedUnrouted) {
    factory.setItems(routed);
    factory.addSubtab('VLAN', 'lan-vlan-routed-in-bits', 'Routed In [b]', { metric: 'bits_data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('VLAN', 'lan-vlan-routed-out-bits', 'Routed Out [b]', { metric: 'bits_data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('VLAN', 'lan-vlan-routed-in-bytes', 'Routed In [B]', { metric: 'data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('VLAN', 'lan-vlan-routed-out-bytes', 'Routed Out [B]', { metric: 'data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.setItems(unrouted);
    factory.addSubtab('VLAN', 'lan-vlan-unrouted-in-bits', 'Unrouted In [b]', { metric: 'bits_data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('VLAN', 'lan-vlan-unrouted-out-bits', 'Unrouted Out [b]', { metric: 'bits_data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('VLAN', 'lan-vlan-unrouted-in-bytes', 'Unrouted In [B]', { metric: 'data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('VLAN', 'lan-vlan-unrouted-out-bytes', 'Unrouted Out [B]', { metric: 'data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  }

  factory.setItems(allVlanIds);
  factory.addSubtab('VLAN', 'lan-vlan-in-bits', 'In [b]', { metric: 'bits_data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-out-bits', 'Out [b]', { metric: 'bits_data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-in-bytes', 'In [B]', { metric: 'data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-out-bytes', 'Out [B]', { metric: 'data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-in-util', 'In [%]', { metric: 'utilization_in', default: MPDefault.LINE }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-out-util', 'Out [%]', { metric: 'utilization_out', default: MPDefault.LINE }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-unicast-pkts-in', 'Packets In', { metric: 'unicast_pkts_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-unicast-pkts-out', 'Packets Out', { metric: 'unicast_pkts_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-error-in', 'Errors In', { metric: 'error_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-error-out', 'Errors Out', { metric: 'error_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-discards-in', 'Discards In', { metric: 'discards_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('VLAN', 'lan-vlan-discards-out', 'Discards Out', { metric: 'discards_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
}

/**
 * Adds the Port Channel subtab group to `factory` for the given device.
 * No-op when the device has no Port Channel children. Shared by
 * LanDevicetotalsPage and per-hwType device-totals pages (e.g. Firewallcisco).
 */
export async function addLanPortchannelSubtabs(
  factory: TabFactory,
  repo: ReturnType<ReturnType<typeof getDataSource>['getRepository']>,
  deviceId: string,
): Promise<void> {
  const pcItems = await repo.find({
    where: { subsystem: 'portchannel', parents: { parent: deviceId } },
  });
  if (pcItems.length === 0) return;

  factory.setItems(pcItems.map(i => i.item_id));
  factory.setSubsystem('portchannel');
  factory.addSubtab('Port Channel', 'lan-pc-in-bits', 'In [b]', { metric: 'bits_data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-out-bits', 'Out [b]', { metric: 'bits_data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-in-bytes', 'In [B]', { metric: 'data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-out-bytes', 'Out [B]', { metric: 'data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-in-util', 'In [%]', { metric: 'utilization_in', default: MPDefault.LINE }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-out-util', 'Out [%]', { metric: 'utilization_out', default: MPDefault.LINE }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-unicast-pkts-in', 'Packets In', { metric: 'unicast_pkts_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-unicast-pkts-out', 'Packets Out', { metric: 'unicast_pkts_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-error-in', 'Errors In', { metric: 'error_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-error-out', 'Errors Out', { metric: 'error_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-discards-in', 'Discards In', { metric: 'discards_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
  factory.addSubtab('Port Channel', 'lan-pc-discards-out', 'Discards Out', { metric: 'discards_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
}

export class LanGlobalperformancePage extends LanSimplePage implements HasPerformanceIngredients {
  title: string = 'Performance View';

  async buildBoxIngredients() {
    let devices = await this.objectItemsRepository.find({
      relations: {
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'lan'
        }
      }
    });

    // ACL filter
    if (this.request) {
      const user = await User.getUserByRequest(this.request, true);
      const devicesIds = await ACLCheck.filterItems(user.groups.map(group => group.group_id), devices.map(device => device.item_id));

      devices = devices.filter(device => devicesIds.includes(device.item_id));
    }

    const itemIds = devices.map(device => device.item_id);
    const representativeHwType = (devices.length > 0 ? devices[0].hw_type : HwTypeKey.LANCISCO) as HwTypeKey;

    const typeProperty: GraphTableProperty = {
      label: 'Switch Type',
      search: true,
      values: Object.fromEntries(devices.map(device => [device.item_id, {
        value: device.hw_type_entity?.label ?? device.hw_type
      }]))
    };

    const builder = new GraphBuilder(ClassKey.LAN, representativeHwType, 'device');
    builder
      .addMetric('data_in')
      .addMetric('error_in')
      .addMetric('discards_in')
      .addMetric('data_out')
      .addMetric('error_out')
      .addMetric('discards_out')
      .addItems(itemIds)
      .setAggregated()
      .addProperty(typeProperty)
      .setFilterProperties(['Switch', 'Switch Type'])
      .addUrl();

    return { itemIds, properties: [typeProperty], filterProperties: ['Switch', 'Switch Type'], builder };
  }

  async getPage() {
    const { builder } = await this.buildBoxIngredients();
    const performanceBox = await builder.generatePerformanceBox();

    this.page = new Page(this.title, [{ title: 'Performance View', content: [performanceBox] }]);
    return this.page;
  }
}

/**
 * Consolidated per-switch Totals page for FortiSwitch — merges the former
 * Data / Packet / PoE / System pages into one page with subtab groups,
 * mirroring LanDevicetotalsPage / FirewallciscoDevicetotalsPage. PoE and
 * System subtab groups are gated the same way the old separate menu links
 * were (poe_capable / has_switch_health), since there's no longer a
 * top-level link to hide.
 */
export class FortiswitchDevicetotalsPage extends LanSimplePage {
  withItemId: boolean = true;

  async getPage() {
    const deviceId = this.itemId;
    const portIds = await resolveFortiswitchPhysicalIds(deviceId);
    const singleDef = Lan.technology[HwTypeKey.FORTISWITCH]?.['subsystems']?.['device']?.['single'];

    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.FORTISWITCH, 'physical', portIds);

    const addSingleDefSubtab = (group: string, tabId: string, key: string) => {
      const def = singleDef?.[key];
      if (!def) return;
      const usePortChildren = def.childSubsystem === 'physical' && portIds.length > 0;
      factory.setItems(usePortChildren ? portIds : [deviceId]);
      factory.setSubsystem(usePortChildren ? 'physical' : 'device');
      factory.addContentSubtab(group, tabId, def.label || key, [
        factory.buildBox(def.metrics, BOX_TYPE.FourGraphBox, undefined, { setAggregated: usePortChildren }),
      ]);
    };

    // ── Data ──────────────────────────────────────────────────────────────────
    addSingleDefSubtab('Data', 'fsw-data-in-bits', 'bits_data_in');
    addSingleDefSubtab('Data', 'fsw-data-out-bits', 'bits_data_out');
    addSingleDefSubtab('Data', 'fsw-data-in-bytes', 'data_in');
    addSingleDefSubtab('Data', 'fsw-data-out-bytes', 'data_out');
    addSingleDefSubtab('Data', 'fsw-data-in-util', 'utilization_in');
    addSingleDefSubtab('Data', 'fsw-data-out-util', 'utilization_out');

    // ── Packet (hand-built — not the combined singleDef 'packet' box) ───────────
    factory.setItems([deviceId]);
    factory.setSubsystem('device');
    factory.addSubtab('Packet', 'fsw-pkt-unicast-in', 'In', { metric: 'unicast_pkts_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Packet', 'fsw-pkt-unicast-out', 'Out', { metric: 'unicast_pkts_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // ── System (cond. — has_switch_health) ──────────────────────────────────────
    const healthProps = await ItemPropertiesWrapper.getProperty([deviceId], 'has_switch_health');
    if (isTruthyProp(healthProps[deviceId]?.value)) {
      addSingleDefSubtab('System', 'fsw-system-cpu-percent', 'cpu_percent');
      addSingleDefSubtab('System', 'fsw-system-memory-percent', 'memory_percent');
      addSingleDefSubtab('System', 'fsw-system-temperature', 'temperature');
    }

    // ── PoE (cond. — any child port with poe_capable) ───────────────────────────
    const poeProps = portIds.length ? await ItemPropertiesWrapper.getProperty(portIds, 'poe_capable') : {};
    if (Object.values(poeProps).some(p => isTruthyProp(p?.value))) {
      addSingleDefSubtab('PoE', 'fsw-poe-power', 'poe');
    }

    const summary = await (new Summary(this.itemId, this.request)).genSafe();
    this.page = new Page('Totals', [...(summary ? [summary] : []), ...factory.getTabs()]);
    return this.page;
  }
}

export class LanTopPage extends LanSimplePage {
  title: string = 'TOP';

  async getPage() {
    let tabs: Tab[] = [];

    const customPortTop = CustomTop.generateRequestBox(
      'lan',
      'physical',
      ['bits_data_in', 'bits_data_out', 'utilization_in', 'utilization_out', 'error_in', 'error_out', 'discards_in', 'discards_out'],
      ['device'],
      undefined,
      true,
      true
    );

    tabs.push({
      title: 'Port',
      content: [customPortTop],
    });

    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class LanHeatmapPage extends LanSimplePage {
  title: string = 'Heatmap';

  async getTab(tab: string) {
    if (tab === 'in') {
      const heatmap = new HeatmapLan(this.request);

      const heatmapBox = await heatmap.gen();
      const dataIn = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'data_in_util');

      return {
        title: 'LAN In',
        content: [],
        subTabs: [
          {
            title: 'Heatmap',
            content: [{
              type: BOX_TYPE.HeatmapBox,
              metrics: dataIn ? [dataIn] : []
            }, heatmapBox.textBox]
          }, {
            title: 'Table',
            content: dataIn ? [await heatmap.table("data_in_util")] : []
          }
        ]
      }
    } else if (tab === 'out') {
      const heatmap = new HeatmapLan(this.request);

      const heatmapBox = await heatmap.gen();
      const dataOut = (heatmapBox.heatmapBox as HeatmapBox).metrics.find(m => m.metric === 'data_out_util');

      return {
        title: 'LAN Out',
        content: [],
        subTabs: [
          {
            title: 'Heatmap',
            content: [{
              type: BOX_TYPE.HeatmapBox,
              metrics: dataOut ? [dataOut] : []
            }, heatmapBox.textBox]
          }, {
            title: 'Table',
            content: dataOut ? [await heatmap.table("data_out_util")] : []
          }
        ]
      }
    } else {
      throw new NotFoundException();
    }
  }

  async getPage() {
    let title = 'Heatmap';

    let tabs: Tab[] = [];

    const heatmap = new HeatmapLan(this.request);

    tabs.push({
      title: 'Heatmap',
      content:
        Object.values(await heatmap.gen())
      ,
    });

    tabs.push({
      title: 'Ports',
      content: [
        await heatmap.table()
      ],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class LanGrouptotalsPage extends LanSimplePage {
  title: string = 'Data';
  type: string;
  withItemId: boolean = true;

  constructor(pageType: string, itemId: string, request?: Request, group?: boolean) {
    super(itemId, request);
    this.type = pageType;
  }

  async getPage() {
    let title = 'Data';

    if (this.type === 'cpumemory') {
      title = 'System';
      const groupDevices = await this.objectItemsRepository.find({
        where: {
          subsystem: 'device',
          hw_type_entity: { class: 'lan' },
          parents: { parent: this.itemId },
        },
      });
      const tabs = await buildLanCpuMemoryTabs(this.objectItemsRepository, {
        parentDeviceIds: groupDevices.map(d => d.item_id),
      });
      this.page = new Page(title, tabs);
      return this.page;
    }

    let tabs: Tab[] = [];

    let subsys = "device";
    let options: FindManyOptions<ObjectItem> = {
      relations: {
        hw_type_entity: true,
        parents: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'lan'
        },
        parents: {
          parent: this.itemId
        }
      }
    }


    const devices = await this.objectItemsRepository.find(options);
    const devicesIds = devices.map((device) => device.item_id);

    const tabFactory = new TabFactory(ClassKey.LAN, HwTypeKey.LANCISCO, subsys, devicesIds);

    if (this.type === 'data') {
      tabs.push(
        tabFactory.createTab("In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-data-in-bits' }),
        tabFactory.createTab("Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: "lan-data-out-bits" }),
        tabFactory.createTab("In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: "lan-data-in-bytes" }),
        tabFactory.createTab("Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-data-out-bytes' }),
      );

      // SFP Power
      // only for devices from this group
      const ports = await this.objectItemsRepository.find({
        where: {
          parents: {
            _parent: {
              subsystem: 'device',
              hw_type: In(['lancisco']),
              item_id: In((devices.map(d => d.item_id))),
            }
          },
          hw_type: In(['lancisco']),
          subsystem: 'physical',
        },
        relations: {
          parents: {
            _parent: true
          }
        }
      });

      if (ports.length > 0) {
        // SFP Power graphs
        let portsIds: string[] = [];
        portsIds = ports.map((item) => item.item_id);

        const sfpFactory = new TabFactory(ClassKey.LAN, HwTypeKey.LANCISCO, 'physical', portsIds);
        const sfpParent: GraphBaseParent = { label: 'Switch Name', subsystem: 'device' };

        tabs.push(
          sfpFactory.createTab(
            'SFP Power in',
            new LanMetrics.Metric('sfp_power_in').getGraph(CHART_TYPE.line, false),
            { parent: sfpParent, skipNull: true, setAggregated: true, tabId: 'lan-sfp-power-in' },
          ),
        );

        tabs.push(
          sfpFactory.createTab(
            'SFP Power out',
            new LanMetrics.Metric('sfp_power_out').getGraph(CHART_TYPE.line, false),
            { parent: sfpParent, skipNull: true, setAggregated: true, tabId: 'lan-sfp-power-out' },
          ),
        );

        // SFP Power table
        let portTable = new Table()
          .addHeader({ value: 'Switch' })
          .addHeader({ value: 'Port' })
          .addHeader({ value: 'SFP Power in', unit: UNIT.sfp_power_in, number: true })
          .addHeader({ value: 'SFP Power out', unit: UNIT.sfp_power_out, number: true })

        for (const port of ports) {
          const device = port.parents.find(parent => parent._parent.subsystem === 'device');
          const lastValues = await (new MetricsWrapper(['sfp_power_in', 'sfp_power_out'], [port.item_id])).getLastHourValueFromTable();

          if (lastValues[port.item_id]) {
            const value_in = lastValues[port.item_id]['sfp_power_in'];
            const value_out = lastValues[port.item_id]['sfp_power_out'];
            if (value_in || value_out) { // show only ports with values
              portTable.addRow([
                { order: 0, value: device ? device._parent.label : 'undefined' },
                { order: 1, value: port.label, url: URL.generate(port.hw_type, 'physical', port.item_id) },
                { order: 2, value: value_in ? value_in : null },
                { order: 3, value: value_out ? value_out : null },
              ]);
            }
          }
        }

        portTable.sortByIndex(3, true);
        portTable.sortByIndex(2, true);

        tabs.push({
          title: 'SFP Power table',
          content: [portTable.generateBox()],
        });
      }

    } else if (this.type === 'packet') {
      tabs.push(
        tabFactory.createTab("In", { metric: "unicast_pkts_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-unicast-pkts-in' }),
        tabFactory.createTab("Out", { metric: "unicast_pkts_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-unicast-pkts-out' }),
        tabFactory.createTab("Errors In", { metric: "error_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-error-in' }),
        tabFactory.createTab("Errors Out", { metric: "error_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-error-out' }),
        tabFactory.createTab("Discards In", { metric: "discards_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-discards-in' }),
        tabFactory.createTab("Discards Out", { metric: "discards_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-discards-out' }),
      );
    } else if (this.type === 'portchannel') {
      tabs.push(
        tabFactory.createTab("In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-portchannel-in-bits' }),
        tabFactory.createTab("Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-portchannel-out-bits' }),
        tabFactory.createTab("In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: "lan-portchannel-in-bytes" }),
        tabFactory.createTab("Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true }),
        tabFactory.createTab("In [%]", { metric: "utilization_in", default: MPDefault.LINE }, { setAggregated: true, tabId: 'lan-portchannel-utilization-in' }),
        tabFactory.createTab("Out [%]", { metric: "utilization_out", default: MPDefault.LINE }, { setAggregated: true, tabId: 'lan-portchannel-utilization-out' }),
        tabFactory.createTab("Packets In", { metric: "unicast_pkts_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-portchannel-unicast-pkts-in' }),
        tabFactory.createTab("Packets Out", { metric: "unicast_pkts_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-portchannel-unicast-pkts-out' }),
        tabFactory.createTab("Errors In", { metric: "error_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-portchannel-error-in' }),
        tabFactory.createTab("Errors Out", { metric: "error_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-portchannel-error-out' }),
        tabFactory.createTab("Discards In", { metric: "discards_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-portchannel-discards-in' }),
        tabFactory.createTab("Discards Out", { metric: "discards_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-portchannel-discards-out' }),
      );
    }
    else if (this.type === 'vlan') {
      const routed = devices.filter(d => d.properties?.find(prop => prop.property_value === "routed")).map(i => i.item_id);
      const unrouted = devices.filter(d => d.properties?.find(prop => prop.property_value === "unrouted")).map(i => i.item_id);
      const showRoutedUnrouted = devices.some(d =>
        d.properties?.some(p => p.property_value === 'routed' || p.property_value === 'unrouted'),
      );

      if (showRoutedUnrouted) {
        tabFactory.setItems(routed);
        tabs.push(
          tabFactory.createTab("Routed In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-routed-in-bits' }),
          tabFactory.createTab("Routed Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: "lan-vlan-routed-out-bits" }),
          tabFactory.createTab("Routed In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-routed-in-bytes' }),
          tabFactory.createTab("Routed Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-routed-out-bytes' }),
        )
        tabFactory.setItems(unrouted);
        tabs.push(
          tabFactory.createTab("Unrouted In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-unrouted-in-bits' }),
          tabFactory.createTab("Unrouted Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-unrouted-out-bits' }),
          tabFactory.createTab("Unrouted In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-unrouted-in-bytes' }),
          tabFactory.createTab("Unrouted Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-unrouted-out-bytes' }),
        )
      }
      tabFactory.setItems(devicesIds);
      tabs.push(
        tabFactory.createTab("In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-in-bits' }),
        tabFactory.createTab("Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-out-bits' }),
        tabFactory.createTab("In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-in-bytes' }),
        tabFactory.createTab("Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-out-bytes' }),
        tabFactory.createTab("In [%]", { metric: "utilization_in", default: MPDefault.LINE }, { setAggregated: true, tabId: 'lan-vlan-utilization-in' }),
        tabFactory.createTab("Out [%]", { metric: "utilization_out", default: MPDefault.LINE }, { setAggregated: true, tabId: 'lan-vlan-utilization-out' }),
        tabFactory.createTab("Packets In", { metric: "unicast_pkts_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-unicast-pkts-in' }),
        tabFactory.createTab("Packets Out", { metric: "unicast_pkts_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-unicast-pkts-out' }),
        tabFactory.createTab("Errors In", { metric: "error_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-error-in' }),
        tabFactory.createTab("Errors Out", { metric: "error_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-error-out' }),
      );
      const omitVlanDiscards = devices.length > 0 && devices.every(d => d.hw_type === HwTypeKey.FORTIGATE);
      if (!omitVlanDiscards) {
        tabs.push(
          tabFactory.createTab("Discards In", { metric: "discards_in", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-discards-in' }),
          tabFactory.createTab("Discards Out", { metric: "discards_out", default: MPDefault.AREA_STACKED }, { setAggregated: true, tabId: 'lan-vlan-discards-out' }),
        );
      }
    }


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class LanDevicetotalsPage extends LanSimplePage {
  withItemId: boolean = true;

  async getPage() {
    const deviceId = this.itemId;
    const device = await this.objectItemsRepository.findOneBy({ item_id: deviceId });
    if (!device) return new Page('Totals', []);
    const hwType = device.hw_type as HwTypeKey;

    const physicalPorts = await this.objectItemsRepository.find({
      where: { subsystem: 'physical', parents: { parent: deviceId } }
    });
    const portIds = physicalPorts.map(p => p.item_id);

    const factory = new TabFactory(ClassKey.LAN, hwType, 'physical', portIds);

    // ── Data ──────────────────────────────────────────────────────────────────
    factory.addSubtab('Data', 'lan-data-in-bits', 'In [b]', { metric: 'bits_data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-bits', 'Out [b]', { metric: 'bits_data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-in-bytes', 'In [B]', { metric: 'data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-bytes', 'Out [B]', { metric: 'data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-in-util', 'In [%]', { metric: 'utilization_in', default: MPDefault.LINE }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-util', 'Out [%]', { metric: 'utilization_out', default: MPDefault.LINE }, { setAggregated: true });

    // ── Packet ────────────────────────────────────────────────────────────────
    factory.addSubtab('Packet', 'lan-unicast-pkts-in', 'In', { metric: 'unicast_pkts_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Packet', 'lan-unicast-pkts-out', 'Out', { metric: 'unicast_pkts_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // ── Error ─────────────────────────────────────────────────────────────────
    factory.addSubtab('Error', 'lan-error-in', 'Errors In', { metric: 'error_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-error-out', 'Errors Out', { metric: 'error_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-discards-in', 'Discards In', { metric: 'discards_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-discards-out', 'Discards Out', { metric: 'discards_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // ── System ────────────────────────────────────────────────────────────────
    const cpuMemTabs = await buildLanCpuMemoryTabs(this.objectItemsRepository, { parentDeviceId: deviceId });
    for (const tab of cpuMemTabs) {
      factory.addContentSubtab('System', tab.tabId ?? tab.title, tab.title, tab.content as Box[]);
    }

    // ── SFP Power (lancisco only) ─────────────────────────────────────────────
    if (hwType === HwTypeKey.LANCISCO && portIds.length > 0) {
      factory.setItems(portIds);
      factory.setSubsystem('physical');
      factory.addSubtab('SFP Power', 'lan-sfp-power-in', 'In', { metric: 'sfp_power_in', default: MPDefault.LINE }, { setAggregated: true, skipNull: true });
      factory.addSubtab('SFP Power', 'lan-sfp-power-out', 'Out', { metric: 'sfp_power_out', default: MPDefault.LINE }, { setAggregated: true, skipNull: true });

      const portTable = this.table()
        .addHeader({ value: 'Port' })
        .addHeader({ value: 'SFP Power in', unit: UNIT.sfp_power_in, number: true })
        .addHeader({ value: 'SFP Power out', unit: UNIT.sfp_power_out, number: true });

      const lastValues = await (new MetricsWrapper(['sfp_power_in', 'sfp_power_out'], portIds)).getLastHourValueFromTable();
      let hasData = false;
      for (const port of physicalPorts) {
        if (lastValues[port.item_id]) {
          const value_in = lastValues[port.item_id]['sfp_power_in'];
          const value_out = lastValues[port.item_id]['sfp_power_out'];
          if (value_in || value_out) {
            hasData = true;
            portTable.addRow([
              { order: 0, value: port.label, url: URL.generate(port.hw_type, 'physical', port.item_id) },
              { order: 1, value: value_in ?? null },
              { order: 2, value: value_out ?? null },
            ]);
          }
        }
      }
      if (hasData) {
        portTable.sortByIndex(2, true);
        portTable.sortByIndex(1, true);
        factory.addContentSubtab('SFP Power', 'lan-sfp-power-table', 'Table', [portTable.generateBox()]);
      }
    }

    // ── Port Channel / VLAN ───────────────────────────────────────────────────
    await addLanPortchannelSubtabs(factory, this.objectItemsRepository, deviceId);
    await addLanVlanSubtabs(factory, this.objectItemsRepository, deviceId);

    const summary = await (new Summary(this.itemId, this.request)).genSafe();
    this.page = new Page('Totals', [...(summary ? [summary] : []), ...factory.getTabs()]);
    return this.page;
  }
}

export class LanTotalsPage extends LanSimplePage {
  /** Restricts the page to these devices (LAN group); undefined = all LAN devices. */
  protected async getGroupDeviceIds(): Promise<string[] | undefined> {
    return undefined;
  }

  async getPage() {
    const title = 'Totals';

    const groupDeviceIds = await this.getGroupDeviceIds();
    if (groupDeviceIds && groupDeviceIds.length === 0) {
      this.page = new Page(title, []);
      return this.page;
    }

    const devicesIds = groupDeviceIds ?? (await this.objectItemsRepository.find({
      relations: { hw_type_entity: true },
      where: { subsystem: 'device', hw_type_entity: { class: 'lan' } }
    })).map((device) => device.item_id);

    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.LANCISCO, 'device', devicesIds);

    // Data tab
    factory.addSubtab('Data', 'lan-data-in-bits', 'In [b]', { metric: 'bits_data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-bits', 'Out [b]', { metric: 'bits_data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-in-bytes', 'In [B]', { metric: 'data_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Data', 'lan-data-out-bytes', 'Out [B]', { metric: 'data_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // Packet tab
    factory.addSubtab('Packet', 'lan-unicast-pkts-in', 'In', { metric: 'unicast_pkts_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Packet', 'lan-unicast-pkts-out', 'Out', { metric: 'unicast_pkts_out', default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // Error tab
    factory.addSubtab('Error', 'lan-error-in',    'Errors In',    { metric: 'error_in',    default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-error-out',   'Errors Out',   { metric: 'error_out',   default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-discards-in', 'Discards In',  { metric: 'discards_in', default: MPDefault.AREA_STACKED }, { setAggregated: true });
    factory.addSubtab('Error', 'lan-discards-out','Discards Out', { metric: 'discards_out',default: MPDefault.AREA_STACKED }, { setAggregated: true });

    // System tab — reuse existing CPU/Memory tab builder
    const cpuMemScope = groupDeviceIds ? { parentDeviceIds: groupDeviceIds } : undefined;
    for (const tab of await buildLanCpuMemoryTabs(this.objectItemsRepository, cpuMemScope)) {
      factory.addContentSubtab('System', tab.tabId ?? tab.title, tab.title, tab.content as Box[]);
    }

    // SFP Power tab
    const ports = await this.objectItemsRepository.find({
      where: {
        parents: { _parent: { subsystem: 'device', hw_type: In(['lancisco']), ...(groupDeviceIds ? { item_id: In(groupDeviceIds) } : {}) } },
        hw_type: In(['lancisco']),
        subsystem: 'physical'
      },
      relations: { parents: { _parent: true } }
    });

    if (ports.length > 0) {
      const portsIds = ports.map((p) => p.item_id);
      factory.setItems(portsIds);
      factory.setSubsystem('physical');

      factory.addSubtab('SFP Power', 'lan-sfp-power-in', 'In', { metric: 'sfp_power_in', default: MPDefault.LINE }, { setAggregated: true, skipNull: true, parent: { label: 'Switch Name', subsystem: 'device' } });
      factory.addSubtab('SFP Power', 'lan-sfp-power-out', 'Out', { metric: 'sfp_power_out', default: MPDefault.LINE }, { setAggregated: true, skipNull: true, parent: { label: 'Switch Name', subsystem: 'device' } });

      const portTable = this.table()
        .addHeader({ value: 'Switch' })
        .addHeader({ value: 'Port' })
        .addHeader({ value: 'SFP Power in', unit: UNIT.sfp_power_in, number: true })
        .addHeader({ value: 'SFP Power out', unit: UNIT.sfp_power_out, number: true });

      const lastValues = await (new MetricsWrapper(['sfp_power_in', 'sfp_power_out'], portsIds)).getLastHourValueFromTable();
      for (const port of ports) {
        const device = port.parents.find((parent) => parent._parent.subsystem === 'device');
        if (lastValues[port.item_id]) {
          const value_in = lastValues[port.item_id]['sfp_power_in'];
          const value_out = lastValues[port.item_id]['sfp_power_out'];
          if (value_in || value_out) {
            portTable.addRow([
              { order: 0, value: device ? device._parent.label : 'undefined' },
              { order: 1, value: port.label, url: URL.generate(port.hw_type, 'physical', port.item_id) },
              { order: 2, value: value_in ? value_in : null },
              { order: 3, value: value_out ? value_out : null },
            ]);
          }
        }
      }
      portTable.sortByIndex(3, true);
      portTable.sortByIndex(2, true);

      factory.addContentSubtab('SFP Power', 'lan-sfp-power-table', 'Table', [portTable.generateBox()]);
    }

    this.page = new Page(title, factory.getTabs());
    return this.page;
  }
}

/**
 * LAN group Total — same tabs/subtabs as the global LAN Total, limited to the
 * group's devices. Replaces the separate group Data / Packet / System menu
 * items (LanGroupdataPage & co. are kept for saved dashboard items).
 */
export class LanGrouptotalPage extends LanTotalsPage {
  protected async getGroupDeviceIds(): Promise<string[]> {
    return (await this.objectItemsRepository.find({
      where: {
        subsystem: 'device',
        hw_type_entity: { class: 'lan' },
        parents: { parent: this.itemId },
      },
    })).map((device) => device.item_id);
  }
}


/**
 * Per-FortiGate VDOM Summary — stacked sessions + line CPU/memory/setup rate
 * across all VDOMs of one device. Shown only when the device has 2+ VDOMs.
 */
export class LanVdomsummaryPage extends LanSimplePage {
  withItemId = true;

  constructor(itemId: string, request?: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getPage() {
    const deviceId = this.itemId?.split('&group_id')[0];
    const parentChildren = await this.itemRelationsRepository.find({
      relations: { _child: true },
      where: {
        parent: deviceId,
        _child: {
          hw_type: HwTypeKey.FORTIGATE,
          subsystem: 'vdom',
        },
      },
    });

    const vdomItems = parentChildren
      .map(c => c._child)
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));
    const vdomIds = vdomItems.map(i => i.item_id);

    if (vdomIds.length <= 1) {
      this.page = new Page('VDOM Summary', []);
      return this.page;
    }

    const summaryTabs = Lan.technology[HwTypeKey.FORTIGATE]?.subsystems?.vdom?.totals?.summary?.tabs;
    const tabOrder = ['cpu', 'memory', 'sessions', 'setup_rate'];
    const tabs: Tab[] = [];
    const vdomFactory = new TabFactory(ClassKey.LAN, HwTypeKey.FORTIGATE, 'vdom', vdomIds);
    for (const tabIndex of tabOrder) {
      const tab = summaryTabs?.[tabIndex];
      if (!tab) continue;
      tabs.push(vdomFactory.createTab(tab.label, tab.metrics ?? [], { setAggregated: true, tabId: `lan-vdom-summary-${tabIndex}` }));
    }

    this.page = new Page('VDOM Summary', tabs);
    return this.page;
  }
}





/** Resolve the FortiGate device ObjectItem parent of a managed-switch row. */
function fortigateDeviceParentForSwitch(sw: ObjectItem): ObjectItem | undefined {
  for (const rel of sw.parents || []) {
    const parent = rel._parent;
    if (parent?.hw_type === HwTypeKey.FORTIGATE && parent.subsystem === 'device') {
      return parent;
    }
  }
  return undefined;
}

/**
 * LAN-root folder listing every managed FortiSwitch across all FortiGate devices.
 * Labels are disambiguated with the parent firewall hostname.
 */
export class LanAllManagedSwitchFolder extends LanFolder {
  constructor(hwType: string, _subsystem?: string, _itemId?: string, request?: Request) {
    super(hwType, '', null, request);
    this.request = request;
  }

  async getChildren(): Promise<MenuItem[]> {
    let switches = await this.objectItemsRepository.find({
      where: { hw_type: HwTypeKey.FORTISWITCH, subsystem: 'device' },
      relations: { parents: { _parent: true } },
      order: { label: 'ASC' },
    });

    if (this.request) {
      switches = await ACLCheck.filterObjectItemsWithRequest(
        this.request,
        switches,
        HwTypeKey.FORTISWITCH,
        'device',
      );
    }

    // Each switch becomes its own LanDeviceFolder so the per-device subtree
    // (Summary / Data / Packet / PoE / Health Status / Configuration
    // / Topology / Port folder) is rendered by the fortiswitch branch of
    // LanDeviceFolder.getChildren added below.
    return switches.map(sw => {
      const fg = fortigateDeviceParentForSwitch(sw);
      const title = fg ? `${sw.label} (${fg.label})` : sw.label;
      return new MenuFolder(
        title,
        `${HwTypeKey.FORTISWITCH}/device?ids=${sw.item_id}`,
        HwTypeKey.FORTISWITCH,
        'device',
        sw.item_id,
        LanDeviceFolder,
      );
    });
  }
}

/**
 * Per-FortiGate device folder: one submenu entry per managed switch; ports nest
 * under each switch via {@link LanManagedSwitchPortsFolder}.
 */
export class LanFortigateManagedSwitchesFolder extends LanFolder {
  group_id?: string;

  constructor(
    hwType: string,
    _subsystem?: string,
    itemId?: string,
    request?: Request,
    group_id?: string,
  ) {
    super(hwType, '', itemId ?? '', request);
    this.hwType = hwType;
    this.itemId = itemId;
    this.request = request;
    this.group_id = group_id;
  }

  async getChildren(): Promise<MenuItem[]> {
    const parentChildren = await this.itemRelationsRepository.find({
      relations: { _child: true },
      where: {
        parent: this.itemId.toString(),
        _child: { hw_type: HwTypeKey.FORTISWITCH, subsystem: 'device' },
      },
    });

    let switches = parentChildren.map(r => r._child).filter(Boolean);
    switches.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    if (this.request) {
      switches = await ACLCheck.filterObjectItemsWithRequest(
        this.request,
        switches,
        HwTypeKey.FORTISWITCH,
        'device',
      );
    }

    const groupSuffix = this.group_id ? `&group_id=${this.group_id}` : '';
    const menuItems: MenuItem[] = [];
    for (const sw of switches) {
      menuItems.push(
        new MenuFolder(
          sw.label,
          `${HwTypeKey.FORTISWITCH}/managedswitch-port-items?ids=${sw.item_id}${groupSuffix}`,
          HwTypeKey.FORTISWITCH,
          'managedswitch-port',
          sw.item_id,
          LanManagedSwitchPortsFolder,
        ),
      );
    }
    return menuItems;
  }
}

/** Lists managed-switch-port children of a single FortiSwitch item. */
export class LanManagedSwitchPortsFolder extends LanFolder {
  group_id?: string;

  constructor(
    hwType: string,
    _subsystem?: string,
    itemId?: string,
    request?: Request,
    group_id?: string,
  ) {
    super(hwType, '', itemId ?? '', request);
    this.hwType = hwType;
    this.itemId = itemId;
    this.request = request;
    this.group_id = group_id;
  }

  async getChildren(): Promise<MenuItem[]> {
    const parentChildren = await this.itemRelationsRepository.find({
      relations: { _child: true },
      where: {
        parent: this.itemId.toString(),
        _child: { hw_type: HwTypeKey.FORTISWITCH, subsystem: 'physical' },
      },
    });

    let ports = parentChildren.map(r => r._child).filter(Boolean);
    ports.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }));

    if (this.request) {
      ports = await ACLCheck.filterObjectItemsWithRequest(
        this.request,
        ports,
        HwTypeKey.FORTISWITCH,
        'physical',
      );
    }

    return ports.map(port => {
      const groupedId = this.group_id ? `${port.item_id}&group_id=${this.group_id}` : port.item_id;
      return new MenuLink(
        port.label,
        `${HwTypeKey.FORTISWITCH}/physical?item_id=${groupedId}`,
        'physical',
        port.item_id,
      );
    });
  }
}

export class LanGroupdataPage extends LanGrouptotalsPage {
  constructor(itemId: string, request?: Request) {
    super('data', itemId, request);
  }
}

export class LanGrouppacketPage extends LanGrouptotalsPage {
  constructor(itemId: string, request?: Request) {
    super('packet', itemId, request);
  }
}

export class LanGroupcpumemoryPage extends LanGrouptotalsPage {
  constructor(itemId: string, request?: Request) {
    super('cpumemory', itemId, request);
  }
}

export class LanGroupvlantotalPage extends LanGrouptotalsPage {
  constructor(itemId: string, request?: Request) {
    super('vlan', itemId, request);
  }
}

export class LanGroupportchanneltotalPage extends LanGrouptotalsPage {
  constructor(itemId: string, request?: Request) {
    super('portchannel', itemId, request);
  }
}
export class LanMetrics {
  static Metric = class extends Metric {
    constructor(metric: string) {
      super();
      this.metric = metric;
      if (Lan.metrics[metric]) {
        const definition = Lan.metrics[metric];
        this.unit = definition.unit;
        this.shortcut = definition.shortcut;
        this.label = definition.label;
        this.defaultPrecision = definition.defaultPrecision ? definition.defaultPrecision : undefined;
        this.defaultPrefix = definition.defaultPrefix ? definition.defaultPrefix : undefined;
        this.unitLabel = definition.unitLabel ? definition.unitLabel : undefined;
      }
    }
    getGraph(type: ChartType, stacked?: boolean, order?: number, color?: string) {
      this.type = type;
      this.stacked = stacked ? stacked : false;
      this.order = order ? order : 0;
      this.color = color ? color : undefined;
      return this;
    }
  };
}

export class LanInterconnectPage extends LanSimplePage {
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getPage() {
    let portIds: string[] = [];
    let mapping: ItemSingleProperty = {};
    let sourceSwitch: ItemSingleProperty = {};
    let destinationSwitch: ItemSingleProperty = {};

    const lanDevices = await Topology.getLanSwitches(this.request);
    for (const switchId in lanDevices) {
      for (const port of lanDevices[switchId].ports) {
        if (port.connected_port.item_id) {
          portIds.push(port.item_id);
          mapping[port.item_id] = {
            value: port.connected_port.label,
            url: URL.generate(port.hw_type, 'physical', port.connected_port.item_id)
          };
          sourceSwitch[port.item_id] = {
            value: lanDevices[switchId].label,
            url: URL.generate(port.hw_type, 'device', lanDevices[switchId].item_id)
          };
          destinationSwitch[port.item_id] = {
            value: port.connected_switch.label,
            url: URL.generate(port.hw_type, 'device', port.connected_switch.item_id)
          }
        }
      }
    }

    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.LANCISCO, 'physical', portIds);

    const icProperties: GraphTableProperty[] = [
      { label: "Source Switch", values: sourceSwitch, search: true },
      { label: "Target Port", values: mapping, search: true },
      { label: "Target Switch", values: destinationSwitch, search: true }
    ];

    // Data tab
    factory.addSubtab('Data', 'ic-data-in-bits', 'In [b]', { metric: 'bits_data_in', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });
    factory.addSubtab('Data', 'ic-data-out-bits', 'Out [b]', { metric: 'bits_data_out', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });
    factory.addSubtab('Data', 'ic-data-in-bytes', 'In [B]', { metric: 'data_in', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });
    factory.addSubtab('Data', 'ic-data-out-bytes', 'Out [B]', { metric: 'data_out', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });
    factory.addSubtab('Data', 'ic-utilization-in', 'In [%]', { metric: 'utilization_in', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });
    factory.addSubtab('Data', 'ic-utilization-out', 'Out [%]', { metric: 'utilization_out', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });

    // Packet tab
    factory.addSubtab('Packet', 'ic-unicast-pkts-in', 'In', { metric: 'unicast_pkts_in', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });
    factory.addSubtab('Packet', 'ic-unicast-pkts-out', 'Out', { metric: 'unicast_pkts_out', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });

    // Error tab
    factory.addSubtab('Error', 'ic-error-in', 'In', { metric: 'error_in', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });
    factory.addSubtab('Error', 'ic-error-out', 'Out', { metric: 'error_out', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });
    factory.addSubtab('Error', 'ic-discards-in', 'Discards In', { metric: 'discards_in', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });
    factory.addSubtab('Error', 'ic-discards-out', 'Discards Out', { metric: 'discards_out', default: MPDefault.LINE }, { setAggregated: true, label: "Source Port", properties: icProperties });

    this.page = new Page("Interconnect", factory.getTabs());
    return this.page;
  }
}


export class LanHealthstatusPage extends LanSimplePage {
  title: string = 'Heatlh status';
  itemId: string;
  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getPage() {
    let title = 'Heatlh status';

    let tabs: Tab[] = [];

    let portHealthStatus: PortHealthStatusBox = {
      type: BOX_TYPE.PortHealthStatusBox,
      hwTypes: []
    }

    const user = await User.getUserByRequest(this.request);

    const hsColors = {
      ['yellow']: 'yellow',
      ['green']: 'green',
      ['red']: 'red',
      ['gray']: 'gray'
    }

    let colorMapping = {
      ['up']: hsColors.green,
      ['notPresent']: hsColors.gray,
      ['unknown']: hsColors.gray,
      ['down']: hsColors.yellow,
      ['testing']: hsColors.yellow,
      ['dormant']: hsColors.yellow,
      ['lowerLayerDown']: hsColors.red,
      // F5 BIG-IP interface states (tmsh `show net interface`)
      ['disabled']: hsColors.yellow,
      ['uninit']: hsColors.gray,
      ['miss']: hsColors.gray,
    }

    const legends: { [hwType: string]: PortHealthStatusLegend[] } = {
      'lancisco': [
        {
          'type': 'adminStatus',
          'label': "Admin status",
          "text": "The desired state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up', 'text': '' },
            { 'color': colorMapping['down'], 'label': 'down', 'text': '' },
            { 'color': colorMapping['testing'], 'label': 'testing', 'text': '' },
          ]
        },
        {
          'type': 'operationalStatus',
          'label': "Operational status",
          "text": "The current operational state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up' },
            { 'color': colorMapping['notPresent'], 'label': 'notPresent' },
            { 'color': colorMapping['unknown'], 'label': 'unknown' },
            { 'color': colorMapping['down'], 'label': 'down' },
            { 'color': colorMapping['testing'], 'label': 'testing' },
            { 'color': colorMapping['dormant'], 'label': 'dormant' },
            { 'color': colorMapping['lowerLayerDown'], 'label': 'lowerLayerDown' },
          ]
        }
      ],
      'lanothers': [
        {
          'type': 'adminStatus',
          'label': "Admin status",
          "text": "The desired state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up' },
            { 'color': colorMapping['down'], 'label': 'down' },
            { 'color': colorMapping['testing'], 'label': 'testing' },
          ]
        },
        {
          'type': 'operationalStatus',
          'label': "Operational status",
          "text": "The current operational state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up' },
            { 'color': colorMapping['notPresent'], 'label': 'notPresent' },
            { 'color': colorMapping['unknown'], 'label': 'unknown' },
            { 'color': colorMapping['down'], 'label': 'down' },
            { 'color': colorMapping['testing'], 'label': 'testing' },
            { 'color': colorMapping['dormant'], 'label': 'dormant' },
            { 'color': colorMapping['lowerLayerDown'], 'label': 'lowerLayerDown' },
          ]
        },
      ],
      'firewallcisco': [
        {
          'type': 'adminStatus',
          'label': "Admin status",
          "text": "The desired state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up' },
            { 'color': colorMapping['down'], 'label': 'down' },
            { 'color': colorMapping['testing'], 'label': 'testing' },
          ]
        },
        {
          'type': 'operationalStatus',
          'label': "Operational status",
          "text": "The current operational state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up' },
            { 'color': colorMapping['notPresent'], 'label': 'notPresent' },
            { 'color': colorMapping['unknown'], 'label': 'unknown' },
            { 'color': colorMapping['down'], 'label': 'down' },
            { 'color': colorMapping['testing'], 'label': 'testing' },
            { 'color': colorMapping['dormant'], 'label': 'dormant' },
            { 'color': colorMapping['lowerLayerDown'], 'label': 'lowerLayerDown' },
          ]
        },
      ],
      'f5loadbalancer': [
        {
          'type': 'adminStatus',
          'label': "Admin status",
          "text": "The desired state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up' },
            { 'color': colorMapping['down'], 'label': 'down' },
          ]
        },
        {
          'type': 'operationalStatus',
          'label': "Operational status",
          "text": "The current operational state of the interface.",
          'statuses': [
            { 'color': colorMapping['up'], 'label': 'up' },
            { 'color': colorMapping['down'], 'label': 'down' },
            { 'color': colorMapping['disabled'], 'label': 'disabled' },
            { 'color': colorMapping['uninit'], 'label': 'uninit' },
            { 'color': colorMapping['miss'], 'label': 'miss' },
          ]
        },
      ]
    }


    let devices: ObjectItem[] = [];
    if (this.itemId) {
      const perDevice = await this.objectItemsRepository.findOneBy({
        item_id: this.itemId,
      });
      const portPropertyNames =
        perDevice?.hw_type === HwTypeKey.FORTISWITCH
          ? ['operational_status', 'link_status', 'admin_status']
          : ['operational_status', 'admin_status'];

      devices = await this.objectItemsRepository.find({
        relations: {
          children: {
            _child: {
              properties: true,
              server_group_items: {
                _server_group: true
              }
            }
          },
          server_group_items: {
            _server_group: true
          }
        },
        where: {
          item_id: this.itemId,
          children: {
            _child: {
              subsystem: 'physical',
              properties: {
                property_name: In(portPropertyNames),
              },
            }
          }
        }
      });
    } else {
      devices = await this.objectItemsRepository.find({
        relations: {
          hw_type_entity: true,
          children: {
            _child: {
              properties: true,
              server_group_items: {
                _server_group: true
              }
            }
          },
          health_status: true,
          hostcfg_relations: {
            _hostcfg: true
          },
          server_group_items: {
            _server_group: true
          }
        },
        where: {
          hw_type_entity: {
            class: 'lan'
          },
          subsystem: 'device',
        }
      });
      let healthStatus = new HealthStatus().setAcl(this.request).generateBasicTable(devices, "Switch", user, this.group_id);
      tabs.push({
        title: 'Health Status',
        content: [await healthStatus],
      });
    }

    let lancisco: PortHealthStatusHwType = {
      label: 'Cisco',
      devices: [],
      legends: legends['lancisco']
    }
    let lanothers: PortHealthStatusHwType = {
      label: 'Other',
      devices: [],
      legends: legends['lanothers']
    }
    let firewallcisco: PortHealthStatusHwType = {
      label: 'Cisco Firewall',
      devices: [],
      legends: legends['firewallcisco']
    }
    // FortiGate / FortiSwitch use lanothers-style legend (up/down strings from FortiOS).
    let fortigate: PortHealthStatusHwType = {
      label: 'FortiGate',
      devices: [],
      legends: legends['lanothers']
    }
    let fortiswitch: PortHealthStatusHwType = {
      label: 'FortiSwitch',
      devices: [],
      legends: legends['lanothers'],
    }
    let paloalto: PortHealthStatusHwType = {
      label: 'Palo Alto',
      devices: [],
      legends: legends['lanothers'],
    }
    // Juniper reports plain up/down admin-status/oper-status, same legend shape as lanothers.
    let f5loadbalancer: PortHealthStatusHwType = {
      label: 'F5 BIG-IP',
      devices: [],
      legends: legends['f5loadbalancer'],
    }
    let juniper: PortHealthStatusHwType = {
      label: 'Juniper',
      devices: [],
      legends: legends['lanothers'],
    }

    const url = new URL();

    for (const device of devices) {
      let ports: PortHealthStatusPort[] = [];
      const deviceUrl = url.generateFromObject(device, undefined, this.group_id, user);

      for (const port of device.children) {
        if (!port._child || port._child.subsystem !== 'physical') {
          continue;
        }
        if (!port._child?.properties?.length) {
          continue;
        }

        const propertiesMap: Record<string, string> = {};
        for (const property of port._child.properties) {
          propertiesMap[property.property_name] = property.property_value;
        }
        const adminStatus =
          propertiesMap['admin_status'] ?? propertiesMap['link_status'];
        const operationalStatus = propertiesMap['operational_status'];
        if (!adminStatus && !operationalStatus) {
          continue;
        }

        if (device.hw_type === HwTypeKey.FORTIGATE && !isFortigateGraphTrafficPort(port._child)) {
          continue;
        }

        ports.push({
          label: port._child.label,
          url: url.generateFromObject(port._child, undefined, this.group_id, user),
          adminStatus,
          adminStatusColor: adminStatus ? colorMapping[adminStatus] : undefined,
          operationalStatus,
          operationalStatusColor: operationalStatus
            ? colorMapping[operationalStatus]
            : undefined,
        });
      }

      ports.sort((a, b) =>
        a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }),
      );

      // DeviceTable assumes ports[0] exists; skip devices with no eligible physical ports.
      if (ports.length === 0) {
        continue;
      }

      if (device.hw_type === 'lancisco') {
        lancisco['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports
        })
      } else if (device.hw_type === 'lanothers') {
        lanothers['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports
        })
      } else if (device.hw_type === 'firewallcisco') {
        firewallcisco['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports
        })
      } else if (device.hw_type === HwTypeKey.FORTIGATE) {
        fortigate['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports
        })
      } else if (device.hw_type === HwTypeKey.FORTISWITCH) {
        fortiswitch['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports,
        });
      } else if (device.hw_type === HwTypeKey.PALOALTO) {
        paloalto['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports,
        });
      } else if (device.hw_type === HwTypeKey.F5LOADBALANCER) {
        f5loadbalancer['devices'].push({
          label: device.label,
          url: deviceUrl,
          ports: ports,
        });
      } else if (device.hw_type === HwTypeKey.JUNIPER) {
        juniper['devices'].push({
          label: device.label,
          ports: ports,
        });
      }
    }

    if (lancisco.devices.length >= 1) {
      portHealthStatus.hwTypes.push(lancisco);
    }

    if (lanothers.devices.length >= 1) {
      portHealthStatus.hwTypes.push(lanothers);
    }

    if (firewallcisco.devices.length >= 1) {
      portHealthStatus.hwTypes.push(firewallcisco);
    }

    if (fortigate.devices.length >= 1) {
      portHealthStatus.hwTypes.push(fortigate);
    }

    if (fortiswitch.devices.length >= 1) {
      portHealthStatus.hwTypes.push(fortiswitch);
    }

    if (paloalto.devices.length >= 1) {
      portHealthStatus.hwTypes.push(paloalto);
    }

    if (f5loadbalancer.devices.length >= 1) {
      portHealthStatus.hwTypes.push(f5loadbalancer);
    }

    if (juniper.devices.length >= 1) {
      portHealthStatus.hwTypes.push(juniper);
    }

    tabs.push({
      title: 'Details',
      content: [portHealthStatus],
    });

    this.page = new Page(title, tabs);
    return this.page;
  }

}

export class LanConfigurationPage extends LanSimplePage {
  title: string = 'Configuration';
  itemId: string;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getPage() {
    let title = 'Configuration';
    let tabs: Tab[] = [];

    if (this.itemId) {
      // per device

      const device = await this.objectItemsRepository.findOneBy({
        item_id: this.itemId
      })

      if (device?.hw_type === HwTypeKey.FORTISWITCH) {
        const deviceCfg = Lan.technology[HwTypeKey.FORTISWITCH]?.subsystems?.device?.configuration;
        const deviceKeys = deviceCfg ? Object.keys(deviceCfg) : [];
        const switchTable = new ConfigurationTable([device.item_id], deviceKeys)
          .setAcl(this.request)
          .setGroup(this.group_id);
        switchTable.setItemLabel('Switch');
        tabs.push({
          title: 'Switch',
          tabId: 'lan-cfg-fortiswitch-device',
          content: [await switchTable.generate()],
        });

        const portRels = await this.itemRelationsRepository.find({
          relations: { _child: true },
          where: {
            parent: device.item_id,
            _child: { hw_type: HwTypeKey.FORTISWITCH, subsystem: 'physical' },
          },
        });
        const portIds = portRels
          .map(r => r._child?.item_id)
          .filter((id): id is string => Boolean(id));
        if (portIds.length > 0) {
          const portCfg = Lan.technology[HwTypeKey.FORTISWITCH]?.subsystems?.physical?.configuration;
          const portKeys = portCfg ? Object.keys(portCfg) : [];
          const portsTable = new ConfigurationTable(portIds, portKeys)
            .setAcl(this.request)
            .setGroup(this.group_id);
          portsTable.setItemLabel('Port');
          tabs.push({
            title: 'Ports',
            tabId: 'lan-cfg-fortiswitch-ports',
            content: [await portsTable.generate()],
          });
        }

        this.page = new Page(title, tabs);
        return this.page;
      }

      if (device?.hw_type === HwTypeKey.FORTIGATE) {
        const systemProps = [
          'model', 'firmware_version', 'serial', 'hostname', 'log_disk_status',
          'ntp_servers', 'ntp_selected', 'ntp_stratum', 'ntp_synchronized',
          'fortimanager_ip', 'fortimanager_status', 'fortimanager_registration',
          'fortianalyzer_device', 'fortianalyzer_status', 'fortianalyzer_registration',
          'central_mgmt_mode', 'central_mgmt_status', 'central_mgmt_server',
        ];
        tabs.push({
          title: 'System',
          tabId: 'lan-cfg-system',
          content: [await new ConfigurationTable([device.item_id], systemProps)
            .setAcl(this.request).setGroup(this.group_id).generate()],
        });

        const childRels = await this.itemRelationsRepository.find({
          relations: { _child: { properties: true } },
          where: {
            parent: device.item_id,
            _child: { hw_type: HwTypeKey.FORTIGATE },
          },
        });

        const idsBySubsystem = (subsystem: string) =>
          childRels
            .filter(r => r._child?.subsystem === subsystem)
            .map(r => r._child.item_id);

        const bgpIds = idsBySubsystem('bgpneighbor');
        const ospfIds = idsBySubsystem('ospfneighbor');
        if (bgpIds.length || ospfIds.length) {
          const routingContent: (TextBox | TableBox | TablePivotBox)[] = [];
          if (bgpIds.length) {
            const bgpCfg = Lan.technology[HwTypeKey.FORTIGATE]?.subsystems?.bgpneighbor?.configuration;
            const bgpKeys = bgpCfg ? Object.keys(bgpCfg) : [];
            const bgpTable = new ConfigurationTable(bgpIds, bgpKeys)
              .setAcl(this.request).setGroup(this.group_id);
            bgpTable.setItemLabel('Neighbor');
            routingContent.push(
              { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: 'BGP' } as TextBox,
              await bgpTable.generate(),
            );
          }
          if (ospfIds.length) {
            const ospfCfg = Lan.technology[HwTypeKey.FORTIGATE]?.subsystems?.ospfneighbor?.configuration;
            const ospfKeys = ospfCfg ? Object.keys(ospfCfg) : [];
            const ospfTable = new ConfigurationTable(ospfIds, ospfKeys)
              .setAcl(this.request).setGroup(this.group_id);
            ospfTable.setItemLabel('Neighbor');
            routingContent.push(
              { type: BOX_TYPE.TextBox, styleClass: TEXT_STYLE_CLASS.h2, text: 'OSPF' } as TextBox,
              await ospfTable.generate(),
            );
          }
          tabs.push({
            title: 'Routing',
            tabId: 'lan-cfg-routing',
            content: routingContent,
          });
        }

        const sslIds = childRels
          .filter(r => r._child?.subsystem === 'vpntunnel' && isFortigateSslVpnItem(r._child))
          .map(r => r._child.item_id);
        if (sslIds.length) {
          const sslKeys = ['vdom', 'user_name', 'remote_host'];
          const sslTable = new ConfigurationTable(sslIds, sslKeys)
            .setAcl(this.request).setGroup(this.group_id);
          sslTable.setItemLabel('User');
          sslTable.disableItemUrl();
          tabs.push({
            title: 'SSL VPN',
            tabId: 'lan-cfg-ssl-vpn',
            content: [await sslTable.generate()],
          });
        }

        this.page = new Page(title, tabs);
        return this.page;
      }

      if (device?.hw_type === HwTypeKey.F5LOADBALANCER) {
        const deviceCfg = Lan.technology[HwTypeKey.F5LOADBALANCER]?.subsystems?.device?.configuration;
        const deviceKeys = deviceCfg ? Object.keys(deviceCfg) : [];
        tabs.push({
          title: 'System',
          tabId: 'lan-cfg-f5-system',
          content: [await new ConfigurationTable([device.item_id], deviceKeys)
            .setAcl(this.request).setGroup(this.group_id).generate()],
        });

        // One tab per subsystem, in the device menu order. Parent columns (multi-parent
        // relations from the F5 microservice) replace the matching name properties.
        const f5Tabs: { subsystem: string; title: string; itemLabel: string; parents?: ParentColumnSpec[]; hiddenKeys?: string[]; }[] = [
          { subsystem: 'virtualserver', title: 'Virtual Server', itemLabel: 'Virtual Server', parents: [{ subsystem: 'virtualaddress', label: 'Virtual Address' }] },
          { subsystem: 'pool', title: 'Pool', itemLabel: 'Pool', parents: [{ subsystem: 'virtualserver', label: 'Virtual Server' }] },
          { subsystem: 'poolmember', title: 'Pool Member', itemLabel: 'Pool Member', parents: [{ subsystem: 'pool', label: 'Pool' }, { subsystem: 'node', label: 'Node' }], hiddenKeys: ['pool_name', 'node_name'] },
          { subsystem: 'node', title: 'Node', itemLabel: 'Node' },
          { subsystem: 'virtualaddress', title: 'Virtual Address', itemLabel: 'Virtual Address' },
          { subsystem: 'physical', title: 'Ports', itemLabel: 'Port', parents: [{ subsystem: 'portchannel', label: 'Port Channel' }], hiddenKeys: ['trunk_name'] },
          { subsystem: 'portchannel', title: 'Port Channel', itemLabel: 'Trunk' },
          { subsystem: 'vlan', title: 'VLAN', itemLabel: 'VLAN' },
        ];
        for (const f5Tab of f5Tabs) {
          const f5Items = await this.objectItemsRepository.findBy({
            subsystem: f5Tab.subsystem,
            parents: { parent: device.item_id },
          });
          if (!f5Items.length) continue;
          const cfg = Lan.technology[HwTypeKey.F5LOADBALANCER]?.subsystems?.[f5Tab.subsystem]?.configuration;
          const keys = (cfg ? Object.keys(cfg) : []).filter(key => !f5Tab.hiddenKeys?.includes(key));
          const table = new ConfigurationTable(f5Items.map(i => i.item_id), keys, f5Tab.parents)
            .setAcl(this.request).setGroup(this.group_id);
          if (f5Tab.parents) table.setOptionalParents();
          table.setItemLabel(f5Tab.itemLabel);
          tabs.push({
            title: f5Tab.title,
            tabId: `lan-cfg-f5-${f5Tab.subsystem}`,
            content: [await table.generate()],
          });
        }

        this.page = new Page(title, tabs);
        return this.page;
      }

      const physicalports = await this.objectItemsRepository.findBy({
        subsystem: 'physical',
        parents: {
          parent: this.itemId
        }
      });

      const portchannelports = await this.objectItemsRepository.findBy({
        subsystem: 'portchannel',
        parents: {
          parent: this.itemId
        }
      });

      const vlanports = await this.objectItemsRepository.findBy({
        subsystem: 'vlan',
        parents: {
          parent: this.itemId
        }
      });

      const vlancfgports = await this.objectItemsRepository.findBy({
        subsystem: 'vlancfg',
        parents: {
          parent: this.itemId
        }
      });

      const stackcfgports = await this.objectItemsRepository.findBy({
        subsystem: 'stackcfg',
        parents: {
          parent: this.itemId
        }
      });

      const fexcfgports = await this.objectItemsRepository.findBy({
        subsystem: 'fexcfg',
        parents: {
          parent: this.itemId
        }
      });

      const vsscfgports = await this.objectItemsRepository.findBy({
        subsystem: 'vsscfg',
        parents: {
          parent: this.itemId
        }
      });

      if (device.hw_type === 'lancisco' || device.hw_type === 'lanothers') {

        let tab_content = [];

        // switch cfg
        const switchesTable = new ConfigurationTable([device.item_id], ["ip_address", "sysLocation", "model", "version", "up_time", "serial", "total_ports", "isl_ports", "unused_ports"]).setAcl(this.request).setGroup(this.group_id);
        switchesTable.setItemLabel('Switch Name');
        tab_content.push(
          await switchesTable.generate(),
        );

        // vlan cfg
        if (vlancfgports.length > 0) {
          const vlancfgportsTable = new ConfigurationTable(vlancfgports.map(port => port.item_id), ["index", "unrouted_interface", "unrouted_ifalias", "unrouted_cfgalias", "routed_interface", "routed_ifalias", "routed_cfgalias"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          vlancfgportsTable.setItemLabel('VLAN');
          vlancfgportsTable.sortByColumn(2, 'asc', false);

          tab_content.push(
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: 'VLAN configuration'
            } as TextBox,
            await vlancfgportsTable.generate(),
          );
        }

        // stack cfg
        if (stackcfgports.length > 0) {
          const stackcfgportsTable = new ConfigurationTable(stackcfgports.map(port => port.item_id), ["role", "state", "serial_number", "model_number", "stackport1", "stackport1_status", "stackport2", "stackport2_status"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          stackcfgportsTable.setItemLabel('Stack');
          stackcfgportsTable.sortByColumn(0, 'desc', true);

          tab_content.push(
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: 'STACK configuration'
            } as TextBox,
            await stackcfgportsTable.generate(),
          );
        }

        // fex cfg
        if (fexcfgports.length > 0) {
          const fexcfgportsTable = new ConfigurationTable(fexcfgports.map(port => port.item_id), ["fex_serial", "fex_model", "fex_connection"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          fexcfgportsTable.setItemLabel('FEX');
          fexcfgportsTable.sortByColumn(0, 'desc', true);

          tab_content.push(
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: 'FEX configuration'
            } as TextBox,
            await fexcfgportsTable.generate(),
          );
        }

        // vss cfg
        if (vsscfgports.length > 0) {
          const vsscfgportsTable = new ConfigurationTable(vsscfgports.map(port => port.item_id), ["vss_role", "vss_serial_number", "vss_uptime", "vss_vsl", "vss_vsl_status"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          vsscfgportsTable.setItemLabel('VSS');
          vsscfgportsTable.sortByColumn(0, 'desc', true);

          tab_content.push(
            {
              type: BOX_TYPE.TextBox,
              styleClass: TEXT_STYLE_CLASS.h2,
              text: 'Virtual Switch System'
            } as TextBox,
            await vsscfgportsTable.generate(),
          );
        }

        tabs.push({
          title: 'Switch',
          content: tab_content,
        });

        // physical ports
        if (physicalports.length > 0) {
          const physicalportsTable = new ConfigurationTable(physicalports.map(port => port.item_id), ["alias", "vlan_id_list", "speed", "working_state", "operational_status", "admin_status", "isl", "mac_address", "sfp_model"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          physicalportsTable.setItemLabel('Port');
          physicalportsTable.setCustomPropertyLabels({ 'operational_status': 'Operational\nStatus', 'admin_status': 'Admin\nStatus' });
          physicalportsTable.sortByColumn(0, 'desc', true);

          tabs.push({
            title: 'Physical ports',
            content: [
              {
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: 'Physical Ports'
              } as TextBox,
              await physicalportsTable.generate(),
            ]
          });
        }

        // portchannel ports
        if (portchannelports.length > 0) {
          const portchannelportsTable = new ConfigurationTable(portchannelports.map(port => port.item_id), ["alias", "vlan_id_list", "speed", "working_state", "operational_status", "admin_status", "isl", "mac_address", "port_channel_members"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          portchannelportsTable.setItemLabel('Port');
          portchannelportsTable.setCustomPropertyLabels({ 'operational_status': 'Operational\nStatus', 'admin_status': 'Admin\nStatus' });
          portchannelportsTable.sortByColumn(0, 'desc', true);

          tabs.push({
            title: 'Portchannel Ports',
            content: [
              {
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: 'Portchannel Ports'
              } as TextBox,
              await portchannelportsTable.generate(),
            ]
          });
        }

        // vlan ports
        if (vlanports.length > 0) {
          const vlanportsTable = new ConfigurationTable(vlanports.map(port => port.item_id), ["alias", "vlan_id_list", "speed", "working_state", "operational_status", "admin_status", "isl", "mac_address"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          vlanportsTable.setItemLabel('Port');
          vlanportsTable.setCustomPropertyLabels({ 'operational_status': 'Operational\nStatus', 'admin_status': 'Admin\nStatus' });
          vlanportsTable.sortByColumn(0, 'desc', true);

          tabs.push({
            title: 'VLAN Ports',
            content: [
              {
                type: BOX_TYPE.TextBox,
                styleClass: TEXT_STYLE_CLASS.h2,
                text: 'VLAN Ports'
              } as TextBox,
              await vlanportsTable.generate(),
            ]
          });
        }
      } else if (device.hw_type === 'firewallcisco') {

        // device info
        const firewallTable = new ConfigurationTable([device.item_id], ["ip_address", "sysLocation", "model", "version", "up_time", "serial", "hw_platform", "sw_platform"]).setAcl(this.request).setGroup(this.group_id);
        firewallTable.setItemLabel('Firewall');
        tabs.push({
          title: 'Firewall',
          content: [await firewallTable.generate()],
        });

        // physical interfaces
        if (physicalports.length > 0) {
          const portsTable = new ConfigurationTable(physicalports.map(p => p.item_id), ["alias", "speed", "working_state", "operational_status", "admin_status", "description"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          portsTable.setItemLabel('Interface');
          portsTable.setCustomPropertyLabels({ 'operational_status': 'Operational\nStatus', 'admin_status': 'Admin\nStatus' });
          portsTable.sortByColumn(0, 'desc', true);
          tabs.push({
            title: 'Interfaces',
            content: [await portsTable.generate()],
          });
        }

      } else if (device.hw_type === HwTypeKey.JUNIPER) {

        // device info
        const deviceTable = new ConfigurationTable([device.item_id], ["serial", "hostname", "ip_address", "model", "product_name", "package_info", "os_version", "status", "up_time"]).setAcl(this.request).setGroup(this.group_id);
        deviceTable.setItemLabel('Device');
        tabs.push({
          title: 'Device',
          content: [await deviceTable.generate()],
        });

        // physical interfaces
        if (physicalports.length > 0) {
          const portsTable = new ConfigurationTable(physicalports.map(p => p.item_id), ["name", "admin_status", "operational_status", "speed", "portchannel", "vlan_id_list", "mac_address", "hardware_physical_address"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          portsTable.setItemLabel('Interface');
          portsTable.setCustomPropertyLabels({ 'operational_status': 'Operational\nStatus', 'admin_status': 'Admin\nStatus' });
          portsTable.sortByColumn(0, 'desc', true);
          tabs.push({
            title: 'Port',
            content: [await portsTable.generate()],
          });
        }

        // port channels (ae* / reth*)
        if (portchannelports.length > 0) {
          const portchannelTable = new ConfigurationTable(portchannelports.map(p => p.item_id), ["name", "admin_status", "operational_status", "speed", "members", "working_member_count", "lacp", "lacp_mode", "vlan_id_list", "mac_address"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          portchannelTable.setItemLabel('Port Channel');
          portchannelTable.setCustomPropertyLabels({ 'operational_status': 'Operational\nStatus', 'admin_status': 'Admin\nStatus' });
          portchannelTable.sortByColumn(0, 'desc', true);
          tabs.push({
            title: 'Port Channel',
            content: [await portchannelTable.generate()],
          });
        }

        // VLANs
        if (vlanports.length > 0) {
          const vlanTable = new ConfigurationTable(vlanports.map(p => p.item_id), ["name", "vlan_id", "routing_instance", "members", "l3_interface", "ip_address", "admin_status", "operational_status"], ["device"]).setAcl(this.request).setGroup(this.group_id);
          vlanTable.setItemLabel('VLAN');
          vlanTable.setCustomPropertyLabels({ 'operational_status': 'Operational\nStatus', 'admin_status': 'Admin\nStatus' });
          vlanTable.sortByColumn(0, 'desc', true);
          tabs.push({
            title: 'VLAN',
            content: [await vlanTable.generate()],
          });
        }

      }

    } else {
      // global

      // switches
      let switchesTable = new Table()
        .addHeader({ value: 'Switch Name' })
        .addHeader({ value: 'IP Address' })
        .addHeader({ value: 'Group', trim: true, trimLength: 25 })
        .addHeader({ value: 'Location' })
        .addHeader({ value: 'Model' })
        .addHeader({ value: 'OS version' })
        .addHeader({ value: 'Days up' })
        .addHeader({ value: 'Serial number' })
        .addHeader({ value: 'Total ports' })
        .addHeader({ value: 'ISL ports' })
        .addHeader({ value: 'Unused ports' });

      let firewallsTable = new Table()
        .addHeader({ value: 'Firewall Name' })
        .addHeader({ value: 'IP Address' })
        .addHeader({ value: 'Location' })
        .addHeader({ value: 'HW Platform' })
        .addHeader({ value: 'SW Platform' })
        .addHeader({ value: 'Model' })
        .addHeader({ value: 'OS version' })
        .addHeader({ value: 'Days up' })
        .addHeader({ value: 'Serial number' });

      const devicesWithProperties = await this.objectItemsRepository.find({
        relations: {
          hw_type_entity: true,
          properties: true,
          server_group_items: {
            _server_group: true
          }
        },
        where: {
          subsystem: 'device',
          hw_type_entity: {
            class: 'lan'
          }
        }
      })

      let user = null;
      if (this.request) {
        user = await User.getUserByRequest(this.request);
      }

      for (const device of devicesWithProperties) {
        let props = {};
        for (const property of device.properties) {
          props[property.property_name] = property.property_value;
        }

        const groupLabels = device.server_group_items ? device.server_group_items.filter(sg => sg._server_group.user_id === user.user_id).map(sg => sg._server_group.label).join(", ") : ' ';

        if (device.hw_type === 'firewallcisco') {
          firewallsTable.addRow([
            { order: 1, value: device.label, url: new URL().generateFromObject(device, null, this.group_id, user) },
            { order: 2, value: props['ip_address'] ? props['ip_address'] : ' ' },
            { order: 3, value: props['sysLocation'] ? props['sysLocation'] : ' ' },
            { order: 4, value: props['hw_platform'] ? props['hw_platform'] : ' ' },
            { order: 5, value: props['sw_platform'] ? props['sw_platform'] : ' ' },
            { order: 6, value: props['model'] ? props['model'] : ' ' },
            { order: 7, value: props['version'] ? props['version'] : ' ' },
            { order: 8, value: props['up_time'] ? props['up_time'] : ' ' },
            { order: 9, value: props['serial'] ? props['serial'] : ' ' },
          ]);
        } else if (![HwTypeKey.PALOALTO, HwTypeKey.F5LOADBALANCER].includes(device.hw_type as HwTypeKey)) {
          switchesTable.addRow([
            { order: 1, value: device.label, url: new URL().generateFromObject(device, null, this.group_id, user) },
            { order: 2, value: props['ip_address'] ? props['ip_address'] : ' ' },
            { order: 3, value: groupLabels },
            { order: 4, value: props['sysLocation'] ? props['sysLocation'] : ' ' },
            { order: 5, value: props['model'] ? props['model'] : ' ' },
            { order: 6, value: props['version'] ? props['version'] : ' ' },
            { order: 6, value: props['up_time'] ? props['up_time'] : ' ' },
            { order: 7, value: props['serial'] ? props['serial'] : ' ' },
            { order: 8, value: props['total_ports'] ? props['total_ports'] : ' ' },
            { order: 9, value: props['isl_ports'] ? props['isl_ports'] : ' ' },
            { order: 10, value: props['unused_ports'] ? props['unused_ports'] : ' ' },
          ]);
        }
      }

      const switchIds = devicesWithProperties
        .filter(device => !['firewallcisco', HwTypeKey.PALOALTO, HwTypeKey.F5LOADBALANCER].includes(device.hw_type))
        .map(device => device.item_id);
      switchesTable.addExport(switchIds, ["ip_address", "group", "sysLocation", "model", "version", "up_time", "serial", "total_ports", "isl_ports", "unused_ports"])

      const configurationTables: TableBox[] = [];
      if (switchIds.length) {
        configurationTables.push(switchesTable.generateBox());
      }

      const paloaltoIds = devicesWithProperties
        .filter(device => device.hw_type === HwTypeKey.PALOALTO)
        .map(device => device.item_id);
      if (paloaltoIds.length) {
        const paloaltoTable = ConfigurationTableWrapper.create(
          paloaltoIds,
          ClassKey.LAN,
          'device',
          HwTypeKey.PALOALTO,
          'Firewall',
        )
          .setAcl(this.request)
          .setGroup(this.group_id);
        const paloaltoBox = await paloaltoTable.generate();
        if (paloaltoBox.type === BOX_TYPE.TableBox) {
          configurationTables.push(paloaltoBox as TableBox);
        }
      }

      const f5Ids = devicesWithProperties
        .filter(device => device.hw_type === HwTypeKey.F5LOADBALANCER)
        .map(device => device.item_id);
      if (f5Ids.length) {
        const f5Table = ConfigurationTableWrapper.create(
          f5Ids,
          ClassKey.LAN,
          'device',
          HwTypeKey.F5LOADBALANCER,
          'Load Balancer',
        )
          .setAcl(this.request)
          .setGroup(this.group_id);
        const f5Box = await f5Table.generate();
        if (f5Box.type === BOX_TYPE.TableBox) {
          configurationTables.push(f5Box as TableBox);
        }
      }

      if (!configurationTables.length) {
        configurationTables.push(switchesTable.generateBox());
      }

      tabs.push({
        title: 'Configuration',
        content: [{
          type: BOX_TYPE.TableGroupBox,
          tables: configurationTables,
        } as TableGroupBox],
      });

      firewallsTable.addExport(devicesWithProperties.filter(d => d.hw_type === 'firewallcisco').map(i => i.item_id), ["ip_address", "sysLocation", "hw_platform", "sw_platform", "model", "version", "up_time", "serial"])

      if (devicesWithProperties.some(d => d.hw_type === 'firewallcisco')) {
        tabs.push({
          title: 'Firewalls',
          content: [firewallsTable.generateBox()],
        });
      }

    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class LanGroupconfigurationPage extends LanSimplePage {
  async getPage() {
    const hwTypes: MenuFormPageItem[] = [
      {
        hwType: "lancisco",
        subsystem: "device",
        class: ClassKey.LAN
      },
      {
        hwType: "lanothers",
        subsystem: "device",
        class: ClassKey.LAN
      },
      {
        hwType: HwTypeKey.FORTIGATE,
        subsystem: "device",
        class: ClassKey.LAN
      },
      {
        hwType: HwTypeKey.PALOALTO,
        subsystem: "device",
        class: ClassKey.LAN
      },
      {
        hwType: HwTypeKey.FIREWALLCISCO,
        subsystem: "device",
        class: ClassKey.LAN
      },
      {
        hwType: HwTypeKey.F5LOADBALANCER,
        subsystem: "device",
        class: ClassKey.LAN
      },
      {
        hwType: HwTypeKey.JUNIPER,
        subsystem: "device",
        class: ClassKey.LAN
      },
    ];
    this.page = new Page("LAN Groups Configuration", [], { title: "LAN", hwTypes: hwTypes });
    return this.page;
  }
}

export class LanGroupFolder extends LanSubsystemFolder {

  subsystem: string = "group";

  async getChildren(request?: Request, group_id?: string) {
    let menuItems = [];
    let user = null;
    if (this.request) {
      user = await User.getUserByRequest(this.request);
    } else if (request) {
      user = await User.getUserByRequest(request);
    }

    const sGroup = await this.serverGroupsRepository.findOne({
      where: {
        server_group_id: this.itemId,
        server_group_items: {
          isPrimary: true
        },
        user_id: user ? user.user_id : undefined
      },
      relations: {
        server_group_items: {
          _item: true
        }
      }
    });

    // Data / Packet / Error / System / SFP Power consolidated into one Total page (LanGrouptotalPage)
    menuItems.push(new MenuLink('Totals', 'lan/group-total?item_id=' + this.itemId, 'totals', undefined, true));

    if (sGroup) {
      for (const { _item: item } of sGroup.server_group_items) {
        menuItems.push(
          new MenuFolder(
            item.label,
            item.hw_type + "/device?ids=" + item.item_id + "&group_id=" + this.itemId,
            item.hw_type,
            "device",
            item.item_id,
            LanDeviceFolder
          )
        );
      }
    }

    this.children = menuItems;

    return menuItems;
  }
}

export class LanTopologyPage extends LanSimplePage {
  title: string = 'Topology';

  async getPage() {
    // Per-device view: narrow the table and the topology to this switch
    let targetSwitch: ObjectItem = null;
    if (this.itemId) {
      const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
      if (item?.hw_type === HwTypeKey.FORTISWITCH && item.subsystem === 'device') {
        const page = new FortiswitchTopologyPage(this.itemId, this.request, this.group_id);
        return page.getPage();
      }
      targetSwitch = item;
    }

    let title = targetSwitch ? targetSwitch.label : 'LAN Topology';
    let tabs: Tab[] = [];

    const help: Help = {
      url: 'https://xormon.com/LAN-Topology.php',
      text: 'How it works?'
    };

    const isFree = !(await License.checkTechnology('lan'));
    if (isFree) {
      this.page = new Page(title, [{
        title: 'Topology',
        content: [
          Topology.getTopologyLicenseBox('LAN')
        ],
        help: help
      }]);
      return this.page;
    } else {

      const lanDevices = await Topology.getLanSwitches(this.request);
      let table = new Table()
        .addHeader({ value: 'Switch' })
        .addHeader({ value: 'Port' })
        .addHeader({ value: 'Connected Switch' })
        .addHeader({ value: 'Connected Port' });

      // table, just one row per port
      const seenLinks = new Set<string>();
      for (const switchId in lanDevices) {
        for (const port of lanDevices[switchId].ports) {
          if (!port.connected_port.item_id) {
            continue;
          }
          if (targetSwitch) {
            if (switchId !== targetSwitch.item_id && port.connected_switch.item_id !== targetSwitch.item_id) {
              continue;
            }
            const linkKey = [port.item_id, port.connected_port.item_id].sort().join('|');
            if (seenLinks.has(linkKey)) {
              continue;
            }
            seenLinks.add(linkKey);
          }
          const flip = targetSwitch && switchId !== targetSwitch.item_id;
          const [localSwitch, localPort, remoteSwitch, remotePort] = flip
            ? [
              { label: port.connected_switch.label, item_id: port.connected_switch.item_id },
              port.connected_port,
              { label: lanDevices[switchId].label, item_id: lanDevices[switchId].item_id },
              { label: port.label, item_id: port.item_id },
            ]
            : [
              { label: lanDevices[switchId].label, item_id: lanDevices[switchId].item_id },
              { label: port.label, item_id: port.item_id },
              { label: port.connected_switch.label, item_id: port.connected_switch.item_id },
              port.connected_port,
            ];
          table.addRow([
            { order: 0, value: localSwitch.label, url: URL.generate(port.hw_type, 'device', localSwitch.item_id) },
            { order: 1, value: localPort.label, url: URL.generate(port.hw_type, 'physical', localPort.item_id) },
            { order: 2, value: remoteSwitch.label, url: URL.generate(port.hw_type, 'device', remoteSwitch.item_id) },
            { order: 3, value: remotePort.label, url: URL.generate(port.hw_type, 'physical', remotePort.item_id) },
          ]);
        }
      }

      table.sortByIndex(0);

      // `topologies[]` becomes the view picker in the topology sidebar; selecting
      // an entry fires its own POST /v1/topology. We expose:
      //   - "LAN" (Cisco/Others LLDP fleet) via Topology.lan dispatcher;
      //     with item_id set (per-switch page) it narrows the graph to the
      //     target switch and its neighbors
      //   - "Switch - Host" via Topology['lan-host'], which matches the ports'
      //     forwarding databases against host MAC addresses; with item_id set it
      //     narrows to that switch
      //   - "FortiGate" (FortiLink + FortiAP + IPsec fleet) via
      //     Topology.fortigate dispatcher with no item_id (= buildAll),
      //     fleet-wide page only.
      //   - "F5 BIG-IP" (VS/Pool/PoolMember/Node + L2 Port/VLAN chain) via
      //     Topology.f5loadbalancer dispatcher with no item_id (= buildAll),
      //     fleet-wide page only.
      // None of these fleets share LLDP/config edges with each other today,
      // so the topologies render independently. A future star-layout
      // refactor (see TODO 15-Star-topology-roadmap.md) could merge them.
      const topologies: TopologyRequestItem[] = [
        {
          label: "LAN Switch - Host",
          type: "lan-host",
          item_id: this.itemId ? this.itemId : undefined
        },
        {
          label: "LAN Switch - Switch",
          type: "lan",
          item_id: this.itemId ? this.itemId : undefined
        },
      ];
      // The FortiGate fleet graph belongs to the fleet-wide page only
      if (!this.itemId) {
        topologies.push({
          label: "FortiGate",
          type: HwTypeKey.FORTIGATE,
          hw_type: HwTypeKey.FORTIGATE,
        });
        topologies.push({
          label: "F5 BIG-IP",
          type: HwTypeKey.F5LOADBALANCER,
          hw_type: HwTypeKey.F5LOADBALANCER,
        });
      }
      tabs.push({
        title: 'Topology',
        content: [{
          type: BOX_TYPE.TopologyRequestBox,
          help: help,
          topologies
        } as TopologyRequestBox],
      });

      tabs.push({
        title: 'Table',
        content: [table.generateBox()],
        help: help
      });
    }

    this.page = new Page(title, tabs);
    return this.page;
  }
}

/**
 * Per-device FortiGate topology page. Returns a TopologyRequestBox that the
 * frontend uses to fetch the actual TopologyBox via POST /v1/topology with
 * body {type: 'fortigate', item_id}. The dispatcher Topology.fortigate()
 * delegates to FortigateTopologyBuilder.buildForDevice(itemId).
 *
 * Reached from per-device menu Topology link (gated by hwType=fortigate).
 */
export class FortigateTopologyPage extends LanSimplePage {
  title: string = 'Topology';

  async getPage() {
    const help: Help = {
      url: 'https://xormon.com/LAN-Topology.php',
      text: 'How it works?'
    };

    const isFree = !(await License.checkTechnology('lan'));
    if (isFree) {
      this.page = new Page('Topology', [{
        title: 'Topology',
        content: [Topology.getTopologyLicenseBox('LAN')],
        help: help
      }]);
      return this.page;
    }

    // Per-device topology page mirrors the LAN -> Topology layout: a
    // "Table" tab listing every (local iface) -> (endpoint) connection in
    // tabular form, plus a "Topology" tab rendering the same data as a
    // graph. The Table tab is rendered server-side via the FortigateTopologyBuilder
    // helper that flattens the topology graph; the graph itself is fetched
    // lazily by the FE when the user opens the Topology tab.
    const tabs: Tab[] = [];

    if (this.itemId) {
      const { FortigateTopologyBuilder } = await import('./topology/builders/FortigateTopologyBuilder');
      const rows = await FortigateTopologyBuilder.buildConnectionRowsForDevice(this.itemId);

      const table = new Table()
        .addHeader({ value: 'Interface' })
        .addHeader({ value: 'IP' })
        .addHeader({ value: 'Speed' })
        .addHeader({ value: 'Status' })
        .addHeader({ value: 'Type' })
        .addHeader({ value: 'Connected To' })
        .addHeader({ value: 'Remote Port' })
        .addHeader({ value: 'Edge' });

      // Render Status enum as readable single-word text. Renderer uses the
      // string directly (no badge today); the Edge column carries the same
      // information one level higher (worst-of local + remote).
      const statusLabel = (s?: string): string => {
        if (!s) return '--';
        if (s === 'ok') return 'UP';
        if (s === 'error') return 'DOWN';
        if (s === 'warning') return 'WARN';
        return s.toUpperCase();
      };

      // Speed formatting matches the topology label decorator: ">=1000 -> Gbit, else Mbit".
      const speedLabel = (bps: number): string => {
        if (!bps || bps <= 0) return '';
        const m = bps / 1_000_000;
        return m >= 1000 ? `${m / 1000}G` : `${m}M`;
      };

      for (const r of rows) {
        const localUrl = (r.localIfaceItemId && r.localIfaceSubsystem)
          ? URL.generate(HwTypeKey.FORTIGATE, r.localIfaceSubsystem, r.localIfaceItemId) || undefined
          : undefined;
        const remoteUrl = URL.generate(HwTypeKey.FORTIGATE, r.remoteSubsystem, r.remoteItemId) || undefined;
        const remotePortUrl = (r.remotePortItemId && r.remotePortSubsystem)
          ? URL.generate(HwTypeKey.FORTIGATE, r.remotePortSubsystem, r.remotePortItemId) || undefined
          : undefined;

        table.addRow([
          { order: 0, value: r.localIfaceLabel, url: localUrl },
          { order: 1, value: r.localIp || '--' },
          { order: 2, value: speedLabel(r.localSpeedBps) || '--' },
          { order: 3, value: statusLabel(r.localStatus) },
          { order: 4, value: r.remoteType },
          { order: 5, value: r.remoteLabel, url: remoteUrl },
          { order: 6, value: r.remotePortLabel, url: remotePortUrl },
          { order: 7, value: statusLabel(r.edgeStatus) },
        ]);
      }

      table.sortByIndex(0);
      tabs.push({
        title: 'Table',
        content: [table.generateBox()],
        help: help,
      });
    }

    tabs.push({
      title: 'Topology',
      content: [{
        type: BOX_TYPE.TopologyRequestBox,
        help: help,
        topologies: [{
          label: 'FortiGate',
          type: HwTypeKey.FORTIGATE,
          hw_type: HwTypeKey.FORTIGATE,
          item_id: this.itemId ? this.itemId : undefined,
        }],
      } as TopologyRequestBox],
    });

    this.page = new Page('FortiGate Topology', tabs);
    return this.page;
  }
}

/**
 * Per-fortiswitch topology page. The dispatcher receives the FortiSwitch's
 * own item_id; `FortigateTopologyBuilder.buildConnectionRowsForDevice` and
 * `buildForDevice` (Task 13.5) detect that and resolve the parent FortiGate
 * via ItemRelation, then filter the resulting graph down to this single
 * switch (APs and VPN tunnels of the parent FortiGate are hidden because
 * they are not related to a single switch).
 *
 * Renders the same shape as `FortigateTopologyPage` (Table tab + Topology
 * tab) but the Topology dispatcher receives the fortiswitch item_id so the
 * graph it renders is the per-switch view.
 */
export class FortiswitchTopologyPage extends LanSimplePage {
  title: string = 'Topology';

  async getPage() {
    const help: Help = {
      url: 'https://xormon.com/LAN-Topology.php',
      text: 'How it works?',
    };

    const isFree = !(await License.checkTechnology('lan'));
    if (isFree) {
      this.page = new Page('Topology', [{
        title: 'Topology',
        content: [Topology.getTopologyLicenseBox('LAN')],
        help: help,
      }]);
      return this.page;
    }

    const tabs: Tab[] = [];

    if (this.itemId) {
      const { FortigateTopologyBuilder } = await import('./topology/builders/FortigateTopologyBuilder');
      const rows = await FortigateTopologyBuilder.buildConnectionRowsForDevice(this.itemId);

      const table = new Table()
        .addHeader({ value: 'Interface' })
        .addHeader({ value: 'IP' })
        .addHeader({ value: 'Speed' })
        .addHeader({ value: 'Status' })
        .addHeader({ value: 'Type' })
        .addHeader({ value: 'Connected To' })
        .addHeader({ value: 'Remote Port' })
        .addHeader({ value: 'Edge' });

      const statusLabel = (s?: string): string => {
        if (!s) return '--';
        if (s === 'ok') return 'UP';
        if (s === 'error') return 'DOWN';
        if (s === 'warning') return 'WARN';
        return s.toUpperCase();
      };

      const speedLabel = (bps: number): string => {
        if (!bps || bps <= 0) return '';
        const m = bps / 1_000_000;
        return m >= 1000 ? `${m / 1000}G` : `${m}M`;
      };

      for (const r of rows) {
        // Row hwType fields are added to FortigateConnectionRow in Task 13.4.
        // Use a runtime cast to forward-compatibly read them; defaults map to
        // legacy 'fortigate' which keeps existing rows working.
        const rh = r as unknown as {
          localIfaceHwType?: string;
          remoteHwType?: string;
          remotePortHwType?: string;
        };
        const localHw = rh.localIfaceHwType || HwTypeKey.FORTIGATE;
        const remoteHw = rh.remoteHwType || HwTypeKey.FORTIGATE;
        const remotePortHw = rh.remotePortHwType || HwTypeKey.FORTIGATE;
        const localUrl = (r.localIfaceItemId && r.localIfaceSubsystem)
          ? URL.generate(localHw, r.localIfaceSubsystem, r.localIfaceItemId) || undefined
          : undefined;
        const remoteUrl = URL.generate(remoteHw, r.remoteSubsystem, r.remoteItemId) || undefined;
        const remotePortUrl = (r.remotePortItemId && r.remotePortSubsystem)
          ? URL.generate(remotePortHw, r.remotePortSubsystem, r.remotePortItemId) || undefined
          : undefined;

        table.addRow([
          { order: 0, value: r.localIfaceLabel, url: localUrl },
          { order: 1, value: r.localIp || '--' },
          { order: 2, value: speedLabel(r.localSpeedBps) || '--' },
          { order: 3, value: statusLabel(r.localStatus) },
          { order: 4, value: r.remoteType },
          { order: 5, value: r.remoteLabel, url: remoteUrl },
          { order: 6, value: r.remotePortLabel, url: remotePortUrl },
          { order: 7, value: statusLabel(r.edgeStatus) },
        ]);
      }

      table.sortByIndex(0);
      tabs.push({
        title: 'Table',
        content: [table.generateBox()],
        help: help,
      });
    }

    // The dispatcher key is still 'fortigate' (Topology.fortigate handles
    // both fortigate and fortiswitch input item_ids via resolveDeviceContext).
    tabs.push({
      title: 'Topology',
      content: [{
        type: BOX_TYPE.TopologyRequestBox,
        help: help,
        topologies: [{
          label: 'FortiSwitch',
          type: HwTypeKey.FORTIGATE,
          hw_type: HwTypeKey.FORTIGATE,
          item_id: this.itemId ? this.itemId : undefined,
        }],
      } as TopologyRequestBox],
    });

    this.page = new Page('FortiSwitch Topology', tabs);
    return this.page;
  }
}
