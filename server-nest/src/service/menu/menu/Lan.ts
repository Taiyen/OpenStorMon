import { BOX_TYPE, CHART_TYPE, TEXT_STYLE_CLASS } from '@xormon/common/constants/pageResponse.constants';
import { UNIT } from '@xormon/common/constants/subsystemMetricsResponse.constants';
import { MenuFolder, MenuItem, MenuLink, Newable } from '@xormon/common/menuResponse.dto';
import { ChartType, FourGraphBox, GraphBaseParent, GraphTableProperty, HeatmapBox, Help, HtmlTextBox, MenuFormPage, MenuFormPageItem, Metric, Page, PortHealthStatusBox, PortHealthStatusHwType, PortHealthStatusLegend, PortHealthStatusPort, SubTab, Tab, TableBox, TablePivotBox, TextBox, TopologyBox, TopologyItem, TopologyRequestBox, TopologyRequestItem } from '@xormon/common/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemRelation } from '@xormon/entity/itemRelation.entity';
import { Lan } from '@xormon/service/metrics/Classes';
import type { IFullMetric } from '@xormon/service/metrics/Classes';
import { HwTypeKey } from '@xormon/common/constants/hwTypeKey.constants';
import { ClassKey } from '@xormon/common/constants/class.constants'; import { FindManyOptions, In } from 'typeorm';
//import { HeatmapSan } from './Heatmap';
import { Request } from 'express';
import { HealthStatus } from './HealthStatus';
import { ConfigurationTable } from './ConfigurationTable';
import { getGroupFoldersMenu, StorUniversalGroupAbstractFolder, UniversalGroupAbstractPage, UniversalGroupStorAbstractPage } from './AbstractMenu';
import { MPDefault, TabFactory } from './TabFactory';
import { URL } from './URL';
import { Table } from './Table';
import { ServerGroup } from '@xormon/entity/serverGroup.entity';
import { ServerGroupItems } from '@xormon/entity/serverGroupItems.entity';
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

export const lanGlobalPages = (): MenuItem[] => {
  let menuItems: MenuItem[] = [];

  menuItems.push(new MenuLink('Data', 'lan/data', 'data', undefined, true));
  menuItems.push(new MenuLink('Packet', 'lan/packet', 'packet'));
  menuItems.push(new MenuLink('System', 'lan/cpumemory', 'cpu'));
  //menuItems.push(new MenuLink('Fabric', 'san/fabric', 'fabric'));
  menuItems.push(new MenuLink('Heatmap', 'lan/heatmap', 'heatmap'));
  menuItems.push(new MenuLink('Health Status', 'lan/health-status', 'healthstatus'));
  menuItems.push(new MenuLink('Interconnect', 'lan/interconnect', 'interconnect'));
  menuItems.push(new MenuLink('Configuration', 'lan/configuration', 'configuration'));
  menuItems.push(new MenuLink('TOP', 'lan/top', 'top'));
  menuItems.push(new MenuLink('Topology', 'lan/topology', 'topology'));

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

  constructor(hw_type: string, sus?: string, request?: Request, discardGroupFolders: boolean = false) {
    super(hw_type, "", null, request, undefined, discardGroupFolders);
    this.request = request;
  }

  async getChildren() {
    let menuItems: MenuItem[] = [];

    const scopedHwType = this.hwType && this.hwType !== 'lan' ? this.hwType : undefined;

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
      menuItems = lanGlobalPages();

      // (Top-level FortiSwitch fleet folder removed by user request — switches
      // appear as flat top-level entries in the device for-loop below.)
    }

    if (devices.length > 0) {
      menuItems.push(...await getGroupFoldersMenu(this.request, 'hw_type/lancisco/group', 'group', LanGroupFolder, "lan", undefined));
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
    menuItems.push(new MenuLink('Summary', this.hwType.toLowerCase() + '/device-summary?item_id=' + groupedItemId, 'device-summary', groupedItemId, true));

    menuItems.push(...[
      new MenuLink(
        'Data',
        this.hwType + '/data?item_id=' + groupedItemId,
        'data',
        groupedItemId,
      ),
      new MenuLink(
        'Packet',
        this.hwType + '/packet?item_id=' + groupedItemId,
        'packet',
        groupedItemId
      ),
    ]);
    if (this.hwType === "lancisco") {
      menuItems.push(
        new MenuLink(
          'System',
          this.hwType + '/cpumemory?item_id=' + groupedItemId,
          'cpu',
          groupedItemId
        )
      )
    }
    if (this.hwType === HwTypeKey.FORTIGATE) {
      menuItems.push(new MenuLink(
        'System',
        this.hwType + '/system?item_id=' + groupedItemId,
        'system',
        groupedItemId
      ));
    }

    if (this.hwType === HwTypeKey.FIREWALLCISCO) {
      menuItems.push(
        new MenuLink('Firewall', this.hwType + '/firewall-total?item_id=' + groupedItemId, 'firewall', groupedItemId),
        new MenuLink('VPN',      this.hwType + '/vpn-total?item_id='      + groupedItemId, 'vpn',      groupedItemId),
        new MenuLink('System',   this.hwType + '/system?item_id='         + groupedItemId, 'cpu',      groupedItemId),
      );
    }

    if (subsysCount.vlan && this.hwType !== HwTypeKey.FORTIGATE) {
      menuItems.push(new MenuLink('VLAN', this.hwType + '/vlan-total?item_id=' + groupedItemId, 'vlan', this.itemId));
    }

    if (subsysCount.portchannel && this.hwType !== HwTypeKey.FORTIGATE) {
      menuItems.push(new MenuLink('Port Channel', this.hwType + '/portchannel-total?item_id=' + groupedItemId, 'portchannel', this.itemId));
    }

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

    // Per-device Topology — only fortigate has the FortiLink/AP/HA/VPN data
    // sources that the FortigateTopologyBuilder consumes. For other LAN hw
    // types the global LAN topology page is used instead.
    if (this.hwType === HwTypeKey.FORTIGATE) {
      menuItems.push(new MenuLink(
        'Topology',
        this.hwType + '/topology?item_id=' + groupedItemId,
        'topology',
        this.itemId
      ));
    }

    const partialPath = (subsystem) => this.hwType + '/' + subsystem + '-items' + (groupedItemId !== null ? '?ids=' + groupedItemId : '');

    menuItems.push(new MenuFolder('Port', partialPath("physical"), this.hwType, "physical", this.itemId, LanSubsystemItemsFolder));

    if (subsysCount.vlan) {
      menuItems.push(new MenuFolder('VLAN', partialPath("vlan"), this.hwType, "vlan", this.itemId, LanSubsystemItemsFolder));
    }
    if (subsysCount.portchannel) {
      menuItems.push(new MenuFolder('Port Channel', partialPath("portchannel"), this.hwType, "portchannel", this.itemId, LanSubsystemItemsFolder));
    }

    // Note: a per-FortiGate "Managed Switches" subfolder was intentionally
    // removed. FortiSwitches are now top-level LAN devices surfaced under
    // the dedicated "FortiSwitch" fleet folder at the LAN root (each switch
    // labelled with its parent FortiGate hostname for disambiguation).
    // Keeping a duplicate per-FortiGate listing would be redundant.

    // Render extra per-device folders for any technology subsystem that has
    // child items under this device (count-based capability gating).
    const pushExtraFolders = (folders: { subsystem: string; label: string; }[]) => {
      for (const fld of folders) {
        const count = subsysCount[fld.subsystem];
        if (!count) continue;
        // Single-VDOM boxes expose nothing beyond System; hide the VDOM subtree.
        if (fld.subsystem === 'vdom' && count <= 1) continue;
        menuItems.push(new MenuFolder(fld.label, partialPath(fld.subsystem), this.hwType, fld.subsystem, this.itemId, LanSubsystemItemsFolder));
      }
    };
    pushExtraFolders([
      { subsystem: 'vdom', label: 'VDOM' },
      // Tunnel Interface (ssl.root / tunnel_* / to-* from interface/select) hidden
      // for now — use VPN Tunnel (vpntunnel) for IPsec throughput instead.
      // { subsystem: 'tunnel', label: 'Tunnel Interface' },
    ]);
    pushExtraFolders([
      { subsystem: 'vpntunnel', label: 'VPN Tunnel' },
      { subsystem: 'sdwanmember', label: 'SD-WAN' },
      { subsystem: 'linkmonitor', label: 'Link' },
      { subsystem: 'hamember', label: 'HA' },
      { subsystem: 'managedap', label: 'FortiAP' },
      { subsystem: 'cpucore', label: 'CPU' },
      { subsystem: 'sensor', label: 'Sensors' },
    ]);
    pushExtraFolders([
      { subsystem: 'ha',         label: 'HA' },
      { subsystem: 'ha_port',    label: 'HA Interface' },
      { subsystem: 'nat',        label: 'NAT' },
      { subsystem: 'inspection', label: 'Security Inspection' },
      { subsystem: 'bgp',        label: 'BGP' },
      { subsystem: 'qos',        label: 'QoS' },
    ]);

    this.children = menuItems;
    return menuItems;
  }

  /**
   * Per-fortiswitch menu — emits Summary / Data / Packet / [PoE] / System /
   * Health Status / Configuration / Topology + a Port subfolder. Uses
   * dedicated page classes (LanSwitchdataPage, LanSwitchpacketPage,
   * LanSwitchpoePage, LanSwitchsystemPage) wired to curated slices of
   * `Lan.technology.fortiswitch.subsystems.device.single`. System exposes
   * CPU / Memory / Temperature from managed-switch/health. VLAN is omitted:
   * there are no per-VLAN traffic counters for managed switches.
   */
  private async buildFortiswitchDeviceMenu(groupedItemId: string): Promise<MenuItem[]> {
    const partialPath = (subsystem: string) =>
      this.hwType + '/' + subsystem + '-items' + '?ids=' + groupedItemId;

    // PoE capability gating: at least one child port has poe_capable=true.
    // Resolve children of this switch via ItemRelation, then look up the
    // poe_capable property for each port. Cheap query, runs only when this
    // folder is expanded.
    const childRels = await this.itemRelationsRepository.find({
      relations: { _child: true },
      where: {
        parent: this.itemId.toString(),
        _child: { hw_type: HwTypeKey.FORTISWITCH, subsystem: 'physical' },
      },
    });
    const portIds = childRels.map(r => r._child?.item_id).filter(Boolean);
    let poeAvailable = false;
    if (portIds.length > 0) {
      const props = await ItemPropertiesWrapper.getProperty(portIds, 'poe_capable');
      poeAvailable = Object.values(props).some(p => {
        const v = String(p?.value ?? '').toLowerCase();
        return v === 'true' || v === '1';
      });
    }

    const items: MenuItem[] = [];

    items.push(new MenuLink(
      'Summary',
      `${this.hwType}/device-summary?item_id=${groupedItemId}`,
      'device-summary',
      groupedItemId,
      true,
    ));

    items.push(new MenuLink(
      'Data',
      `${this.hwType}/switch-data?item_id=${groupedItemId}`,
      'switch-data',
      groupedItemId,
    ));

    items.push(new MenuLink(
      'Packet',
      `${this.hwType}/switch-packet?item_id=${groupedItemId}`,
      'switch-packet',
      groupedItemId,
    ));

    if (poeAvailable) {
      items.push(new MenuLink(
        'PoE',
        `${this.hwType}/switch-poe?item_id=${groupedItemId}`,
        'switch-poe',
        groupedItemId,
      ));
    }

    items.push(new MenuLink(
      'System',
      `${this.hwType}/switch-system?item_id=${groupedItemId}`,
      'switch-system',
      groupedItemId,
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
        const shouldShowFortigateTotals = this.hwType === HwTypeKey.FORTIGATE && [
          'vlan',
          'vdom',
          'cpucore',
          'vpntunnel',
          'sdwanmember',
          'linkmonitor',
          'hamember',
          'managedap',
        ].includes(subsys);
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

        if (shouldShowFortigateTotals && totalsPageType) {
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
      } else {

        menuItems.push(new MenuLink('Summary', this.hwType.toLowerCase() + '/device-summary?item_id=' + this.itemId, 'device-summary', this.itemId, true));

        let i = 0;
        for (const page in Lan.technology[this.hwType]['subsystems'][this.subsystem]['totals']) {
          const item = Lan.technology[this.hwType]['subsystems'][this.subsystem]['totals'][page];
          //console.log(item);
          menuItems.push(
            new MenuLink(
              item['label'],
              this.hwType + '/' + this.subsystem + '-' + page + '?item_id=' + groupedItemId,
              this.subsystem + '-totals',
              undefined
            )
          );
          i++;
        }

        //menuItems.push(new MenuLink(
        //  'Health status',
        //  this.hwType + '/health-status?item_id=' + this.itemId,
        //  'healthstatus',
        //  this.itemId
        //));

        //menuItems.push(new MenuLink(
        //  'Configuration',
        //  this.hwType + '/configuration?item_id=' + this.itemId,
        //  'configuration',
        //  this.itemId
        //));

        //let path = this.hwType + '/' + this.subsystem + '-items' + (this.itemId !== null ? '?ids=' + this.itemId : '');
        //menuItems.push(new MenuFolder('Port', path, this.hwType, this.subsystem, this.itemId, LanSubsystemItemsFolder));
        //this.children = menuItems;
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

      // FortiGate CPU "Totals" gets two views of the same cpu_usage series:
      //   - "CPU %"   device-wide usage (one aggregated line)
      //   - "CPU all" per-core usage (one line per core)
      if (this.hwType === HwTypeKey.FORTIGATE && this.subsystem === 'cpucore' && this.pageType === 'profile') {
        const usageMetrics = Lan.technology[HwTypeKey.FORTIGATE]?.['subsystems']?.['cpucore']?.['totals']?.['profile']?.['tabs']?.usage?.metrics;
        if (usageMetrics) {
          tabs.push({
            title: 'CPU %',
            tabId: 'lan-cpucore-usage',
            content: [{ type: BOX_TYPE.FourGraphBox, metrics: usageMetrics, uuids: [this.itemId], aggregated: true } as FourGraphBox],
          });
          if (lanItems.length) {
            tabs.push({
              title: 'CPU all',
              tabId: 'lan-cpucore-all',
              // aggregated:true so the legend/table splits per core (one row per
              // core) instead of collapsing all cores into a single "CPU Usage"
              // row. The line metric still renders one line per core.
              content: [{ type: BOX_TYPE.FourGraphBox, metrics: usageMetrics, uuids: lanItems, aggregated: true } as FourGraphBox],
            });
          }
        }
        this.page = new Page(title, tabs);
        return this.page;
      }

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
        const graphBox = (metrics: IFullMetric[]): FourGraphBox => ({
          type: BOX_TYPE.FourGraphBox,
          metrics,
          uuids: lanItems,
          aggregated: true,
        } as FourGraphBox);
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
          const graphBox = (metrics: IFullMetric[]): FourGraphBox => ({
            type: BOX_TYPE.FourGraphBox,
            metrics,
            uuids: lanItems,
            aggregated: false,
          } as FourGraphBox);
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
      }
    }

    this.page = new Page(title, tabs);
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
              {
                type: BOX_TYPE.FourGraphBox,
                metrics: st.metrics,
                uuids: [this.itemId],
                aggregated: false,
              } as FourGraphBox,
            ],
          })),
        });
        continue;
      }
      tabs.push({
        title: tab.label || tabKey,
        tabId: `lan-system-${tabKey}`,
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: tab.metrics,
            uuids: [this.itemId],
            aggregated: false,
          } as FourGraphBox,
        ],
      });
    }

    this.page = new Page('System', tabs);
    return this.page;
  }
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

/** Fleet / group System page: lancisco (cpu/memory subsystems) + fortigate (device). */
async function buildLanCpuMemoryTabs(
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
  if (opts?.parentDeviceId) {
    const item = await repo.findOneBy({ item_id: opts.parentDeviceId, hw_type: HwTypeKey.FORTIGATE, subsystem: 'device' });
    if (item) fortigateIds = [item.item_id];
  } else if (opts?.parentDeviceIds?.length) {
    const fgDevices = await repo.find({
      where: {
        subsystem: 'device',
        hw_type: HwTypeKey.FORTIGATE,
        item_id: In(opts.parentDeviceIds),
      },
    });
    fortigateIds = fgDevices.map(d => d.item_id);
  } else {
    const fgDevices = await repo.find({
      where: { subsystem: 'device', hw_type: HwTypeKey.FORTIGATE },
    });
    fortigateIds = fgDevices.map(d => d.item_id);
  }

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
        undefined,
        switchParent,
        true,
        'lan-cpu-lancisco',
      ).content[0] as FourGraphBox,
    );
  }
  if (fortigateIds.length) {
    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.FORTIGATE, 'device', fortigateIds);
    cpuContent.push(
      factory.createTab(
        'CPU',
        { metric: 'cpu_usage', default: MPDefault.LINE },
        undefined,
        undefined,
        true,
        'lan-cpu-fortigate',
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
        undefined,
        switchParent,
        true,
        'lan-memory-lancisco',
      ).content[0] as FourGraphBox,
    );
  }
  if (fortigateIds.length) {
    const factory = new TabFactory(ClassKey.LAN, HwTypeKey.FORTIGATE, 'device', fortigateIds);
    memoryContent.push(
      factory.createTab(
        'Memory',
        { metric: 'memory_used_percent', default: MPDefault.LINE },
        undefined,
        undefined,
        true,
        'lan-memory-fortigate',
      ).content[0] as FourGraphBox,
    );
  }
  if (memoryContent.length) {
    tabs.push({ title: 'Memory', tabId: 'lan-memory-used-percent', content: memoryContent });
  }

  return tabs;
}

/**
 * Renders a curated subset of `Lan.technology.fortiswitch.subsystems.device.single`
 * as Tabs (one FourGraphBox per single-key). Used by FortiSwitch per-device
 * pages (Data / Packet / PoE) that share the same device.single
 * source block but expose different tab sets. The URL-slug to class-name
 * mapping is enforced by `MenuHandler.formatTypeName` dash-stripping logic:
 * `switch-data` -> LanSwitchdataPage, `switch-packet` -> LanSwitchpacketPage,
 * etc.
 */
abstract class LanFortiswitchSinglePage extends LanSingleItemPage {
  protected abstract title: string;
  protected abstract singleKeys: string[];
  subsystem = 'device';
  withItemId: boolean = true;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(HwTypeKey.FORTISWITCH, null, itemId, request);
    this.group_id = group_id;
  }

  async getPage() {
    const singleDef = Lan.technology[HwTypeKey.FORTISWITCH]?.['subsystems']?.['device']?.['single'];
    const tabs: Tab[] = [];
    const portIds = await resolveFortiswitchPhysicalIds(this.itemId);
    if (singleDef) {
      for (const key of this.singleKeys) {
        const def = singleDef[key];
        if (!def) continue;
        const usePortChildren = def.childSubsystem === 'physical' && portIds.length > 0;
        const uuids = usePortChildren ? portIds : [this.itemId];
        const aggregated = usePortChildren;
        const graphBox = (metrics: IFullMetric[]): FourGraphBox => ({
          type: BOX_TYPE.FourGraphBox,
          metrics,
          uuids,
          aggregated,
        } as FourGraphBox);
        if (def.subTabs?.length) {
          tabs.push({
            title: def.label || key,
            tabId: `${HwTypeKey.FORTISWITCH}-${this.title.toLowerCase()}-${key}`,
            content: [],
            subTabs: def.subTabs.map(st => ({
              title: st.label,
              tabId: st.tabId ?? st.label,
              content: [graphBox(st.metrics)],
            })),
          });
          continue;
        }
        tabs.push({
          title: def.label || key,
          tabId: `${HwTypeKey.FORTISWITCH}-${this.title.toLowerCase()}-${key}`,
          content: [graphBox(def.metrics)],
        });
      }
    }
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class LanSwitchdataPage extends LanFortiswitchSinglePage {
  protected title = 'Data';
  protected singleKeys = [
    'bits_data_in',
    'bits_data_out',
    'data_in',
    'data_out',
    'utilization_in',
    'utilization_out',
  ];
}

export class LanSwitchpacketPage extends LanSimplePage {
  title = 'Packet';
  withItemId = true;

  constructor(itemId: string, request: Request, group_id?: string) {
    super(itemId, request, group_id);
  }

  async getPage() {
    const tabFactory = new TabFactory(ClassKey.LAN, HwTypeKey.FORTISWITCH, 'device', [this.itemId]);
    const stacked = MPDefault.AREA_STACKED;
    const tabs: Tab[] = [
      tabFactory.createTab('Packet [pkts] In',  { metric: 'unicast_pkts_in',  default: stacked }, undefined, undefined, true, 'fsw-pkt-unicast-in'),
      tabFactory.createTab('Packet [pkts] Out', { metric: 'unicast_pkts_out', default: stacked }, undefined, undefined, true, 'fsw-pkt-unicast-out'),
    ];
    this.page = new Page(this.title, tabs);
    return this.page;
  }
}

export class LanSwitchpoePage extends LanFortiswitchSinglePage {
  protected title = 'PoE';
  protected singleKeys = ['poe'];
}

export class LanSwitchsystemPage extends LanFortiswitchSinglePage {
  protected title = 'System';
  protected singleKeys = ['cpu_percent', 'memory_percent', 'temperature'];
}

export class LanTotalsPage extends LanSimplePage {
  title: string = 'Data';
  type: string;
  withItemId: boolean = true;

  constructor(pageType: string, itemId: string, request?: Request, group_id?: string) {
    super(itemId, request);
    this.type = pageType;
    this.group_id = group_id;
  }

  /** Per-hw_type filter for device-level Data/Packet physical port lists. */
  protected filterPhysicalPortsForTotals(_parent: ObjectItem | null, ports: ObjectItem[]): ObjectItem[] {
    return ports;
  }

  async getPage() {
    let title = 'Data';

    if (this.type === 'cpumemory') {
      title = 'System';
      const tabs = await buildLanCpuMemoryTabs(
        this.objectItemsRepository,
        this.itemId ? { parentDeviceId: this.itemId } : undefined,
      );
      this.page = new Page(title, tabs);
      return this.page;
    }

    let tabs: Tab[] = [];

    let subsys = "device";
    let options: FindManyOptions<ObjectItem> = {
      relations: {
        hw_type_entity: true
      },
      where: {
        subsystem: 'device',
        hw_type_entity: {
          class: 'lan'
        }
      }
    }
    if (this.itemId) {
      options.relations = {
        hw_type_entity: undefined,
        parents: true
      }

      if (this.type === "data" || this.type === "packet") {
        subsys = "physical";
        options.relations = {
          hw_type_entity: undefined,
          parents: true,
          properties: true,
        };
        options.where = {
          subsystem: subsys,
          parents: {
            parent: this.itemId
          }
        }
      }
      else if (this.type === "vlan") {
        subsys = "vlan";
        options.relations = {
          hw_type_entity: true,
          properties: true
        }
        options.where = {
          subsystem: subsys,
          parents: {
            parent: this.itemId
          },
          properties: true
        }
      }
      else if (this.type === "portchannel") {
        subsys = "portchannel";
        options.where = {
          subsystem: subsys,
          parents: {
            parent: this.itemId
          }
        }
      }
    }

    let devices: ObjectItem[];
    let devicesIds: string[];

    if (this.itemId && (this.type === 'data' || this.type === 'packet')) {
      const parentItem = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
      if (parentItem?.hw_type === HwTypeKey.FORTISWITCH) {
        // Rolled-up port metrics live on fortiswitch/device after fetch.
        subsys = 'device';
        devicesIds = [this.itemId];
        devices = parentItem ? [parentItem] : [];
      } else {
        devices = await this.objectItemsRepository.find(options);
        devices = this.filterPhysicalPortsForTotals(parentItem ?? null, devices);
        devicesIds = devices.map((device) => device.item_id);
      }
    } else {
      devices = await this.objectItemsRepository.find(options);
      devicesIds = devices.map((device) => device.item_id);
    }

    const tabFactoryHwType = this.itemId
      ? (await this.objectItemsRepository.findOneBy({ item_id: this.itemId }))?.hw_type as HwTypeKey
        ?? HwTypeKey.LANCISCO
      : HwTypeKey.LANCISCO;
    const tabFactory = new TabFactory(ClassKey.LAN, tabFactoryHwType, subsys, devicesIds);

    if (this.type === 'data') {
      tabs.push(
        tabFactory.createTab("In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-in-bits"),
        tabFactory.createTab("Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-out-bits"),
        tabFactory.createTab("In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-in-bytes"),
        tabFactory.createTab("Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-out-bytes"),
      );

      if (this.itemId) {
        tabs.push(
          tabFactory.createTab("In [%]", { metric: "utilization_in", default: MPDefault.LINE }, undefined, undefined, true, "lan-utilization-in"),
          tabFactory.createTab("Out [%]", { metric: "utilization_out", default: MPDefault.LINE }, undefined, undefined, true, "lan-utilization-out"),
        );
      }

      // SFP Power
      let ports = [];
      if (this.itemId) {
        // SFP Power for single device
        // find ports only for this device
        ports = await this.objectItemsRepository.find({
          where: {
            parents: {
              _parent: {
                subsystem: 'device',
                hw_type: In(['lancisco']),
                item_id: In([this.itemId])
              }
            },
            hw_type: In(['lancisco']),
            subsystem: 'physical'
          },
          relations: {
            parents: {
              _parent: true
            }
          }
        });
      }
      else {
        // SFP Power global
        ports = await this.objectItemsRepository.find({
          where: {
            parents: {
              _parent: {
                subsystem: 'device',
                hw_type: In(['lancisco']),
              }
            },
            hw_type: In(['lancisco']),
            subsystem: 'physical'
          },
          relations: {
            parents: {
              _parent: true
            }
          }
        });
      }

      if (ports.length > 0) {
        // SFP Power graphs
        let portsIds: string[] = [];
        portsIds = ports.map((item) => item.item_id);

        tabs.push({
          title: 'SFP Power in',
          tabId: `lan-sfp-power-in`,
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new LanMetrics.Metric('sfp_power_in')
                  .getGraph(CHART_TYPE.line, false)
              ],
              parent: {
                label: "Switch Name",
                subsystem: "device",
              },
              uuids: portsIds,
              skipNull: true,
              aggregated: true,
            } as FourGraphBox
          ],
        });

        tabs.push({
          title: 'SFP Power out',
          tabId: `lan-sfp-power-out`,
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new LanMetrics.Metric('sfp_power_out')
                  .getGraph(CHART_TYPE.line, false)
              ],
              parent: {
                label: "Switch Name",
                subsystem: "device",
              },
              uuids: portsIds,
              skipNull: true,
              aggregated: true,
            } as FourGraphBox
          ],
        });

        // SFP Power table
        let portTable = new Table()
          .addHeader({ value: 'Switch' })
          .addHeader({ value: 'Port' })
          .addHeader({ value: 'SFP Power in', unit: UNIT.sfp_power_in, number: true })
          .addHeader({ value: 'SFP Power out', unit: UNIT.sfp_power_out, number: true })

        const lastValues = await (new MetricsWrapper(['sfp_power_in', 'sfp_power_out'], ports.map(port => port.item_id))).getLastHourValueFromTable();

        for (const port of ports) {
          const device = port.parents.find(parent => parent._parent.subsystem === 'device');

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
      const packetTabs = [
        tabFactory.createTab("In", { metric: "unicast_pkts_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-unicast-pkts-in"),
        tabFactory.createTab("Out", { metric: "unicast_pkts_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-unicast-pkts-out"),
        tabFactory.createTab("Errors In", { metric: "error_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-error-in"),
        tabFactory.createTab("Errors Out", { metric: "error_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-error-out"),
      ];
      // FortiOS interface/select has no discard counters.
      if (tabFactoryHwType !== HwTypeKey.FORTIGATE) {
        packetTabs.push(
          tabFactory.createTab("Discards In", { metric: "discards_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-discards-in"),
          tabFactory.createTab("Discards Out", { metric: "discards_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-discards-out"),
        );
      }
      tabs.push(...packetTabs);

    } else if (this.type === 'portchannel') {
      tabs.push(
        tabFactory.createTab("In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-in-bits"),
        tabFactory.createTab("Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-out-bits"),
        tabFactory.createTab("In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-in-bytes"),
        tabFactory.createTab("Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-out-bytes"),
        tabFactory.createTab("In [%]", { metric: "utilization_in", default: MPDefault.LINE }, undefined, undefined, true, "lan-portchannel-utilization-in"),
        tabFactory.createTab("Out [%]", { metric: "utilization_out", default: MPDefault.LINE }, undefined, undefined, true, "lan-portchannel-utilization-out"),
        tabFactory.createTab("Packets In", { metric: "unicast_pkts_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-unicast-pkts-in"),
        tabFactory.createTab("Packets Out", { metric: "unicast_pkts_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-unicast-pkts-out"),
        tabFactory.createTab("Errors In", { metric: "error_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-error-in"),
        tabFactory.createTab("Errors Out", { metric: "error_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-error-out"),
        tabFactory.createTab("Discards In", { metric: "discards_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-discards-in"),
        tabFactory.createTab("Discards Out", { metric: "discards_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-discards-out"),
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
          tabFactory.createTab("Routed In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-routed-in-bits"),
          tabFactory.createTab("Routed Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-routed-out-bits"),
          tabFactory.createTab("Routed In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-routed-in-bytes"),
          tabFactory.createTab("Routed Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-routed-out-bytes"),
        )
        tabFactory.setItems(unrouted);
        tabs.push(
          tabFactory.createTab("Unrouted In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-unrouted-in-bits"),
          tabFactory.createTab("Unrouted Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-unrouted-out-bits"),
          tabFactory.createTab("Unrouted In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-unrouted-in-bytes"),
          tabFactory.createTab("Unrouted Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-unrouted-out-bytes"),
        )
      }
      tabFactory.setItems(devicesIds);
      tabs.push(
        tabFactory.createTab("In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-in-bits"),
        tabFactory.createTab("Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-out-bits"),
        tabFactory.createTab("In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-in-bytes"),
        tabFactory.createTab("Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-out-bytes"),
        tabFactory.createTab("In [%]", { metric: "utilization_in", default: MPDefault.LINE }, undefined, undefined, true, "lan-utilization-in"),
        tabFactory.createTab("Out [%]", { metric: "utilization_out", default: MPDefault.LINE }, undefined, undefined, true, "lan-utilization-out"),
        tabFactory.createTab("Packets In", { metric: "unicast_pkts_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-unicast-pkts-in"),
        tabFactory.createTab("Packets Out", { metric: "unicast_pkts_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-unicast-pkts-out"),
        tabFactory.createTab("Errors In", { metric: "error_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-error-in"),
        tabFactory.createTab("Errors Out", { metric: "error_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-error-out"),
      );
      if (tabFactoryHwType !== HwTypeKey.FORTIGATE) {
        tabs.push(
          tabFactory.createTab("Discards In", { metric: "discards_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-discards-in"),
          tabFactory.createTab("Discards Out", { metric: "discards_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-discards-out"),
        );
      }
    }


    this.page = new Page(title, tabs);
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
        tabFactory.createTab("In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-data-in-bits'),
        tabFactory.createTab("Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-out-bits"),
        tabFactory.createTab("In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-data-in-bytes"),
        tabFactory.createTab("Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-data-out-bytes'),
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

        tabs.push({
          title: 'SFP Power in',
          tabId: `lan-sfp-power-in`,
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new LanMetrics.Metric('sfp_power_in')
                  .getGraph(CHART_TYPE.line, false)
              ],
              parent: {
                label: "Switch Name",
                subsystem: "device",
              },
              uuids: portsIds,
              skipNull: true,
              aggregated: true,
            } as FourGraphBox
          ],
        });

        tabs.push({
          title: 'SFP Power out',
          tabId: `lan-sfp-power-out`,
          content: [
            {
              type: BOX_TYPE.FourGraphBox,
              metrics: [
                new LanMetrics.Metric('sfp_power_out')
                  .getGraph(CHART_TYPE.line, false)
              ],
              parent: {
                label: "Switch Name",
                subsystem: "device",
              },
              uuids: portsIds,
              skipNull: true,
              aggregated: true,
            } as FourGraphBox
          ],
        });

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
        tabFactory.createTab("In", { metric: "unicast_pkts_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-unicast-pkts-in'),
        tabFactory.createTab("Out", { metric: "unicast_pkts_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-unicast-pkts-out'),
        tabFactory.createTab("Errors In", { metric: "error_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-error-in'),
        tabFactory.createTab("Errors Out", { metric: "error_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-error-out'),
        tabFactory.createTab("Discards In", { metric: "discards_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-discards-in'),
        tabFactory.createTab("Discards Out", { metric: "discards_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-discards-out'),
      );
    } else if (this.type === 'portchannel') {
      tabs.push(
        tabFactory.createTab("In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-portchannel-in-bits'),
        tabFactory.createTab("Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-portchannel-out-bits'),
        tabFactory.createTab("In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-portchannel-in-bytes"),
        tabFactory.createTab("Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true),
        tabFactory.createTab("In [%]", { metric: "utilization_in", default: MPDefault.LINE }, undefined, undefined, true, 'lan-portchannel-utilization-in'),
        tabFactory.createTab("Out [%]", { metric: "utilization_out", default: MPDefault.LINE }, undefined, undefined, true, 'lan-portchannel-utilization-out'),
        tabFactory.createTab("Packets In", { metric: "unicast_pkts_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-portchannel-unicast-pkts-in'),
        tabFactory.createTab("Packets Out", { metric: "unicast_pkts_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-portchannel-unicast-pkts-out'),
        tabFactory.createTab("Errors In", { metric: "error_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-portchannel-error-in'),
        tabFactory.createTab("Errors Out", { metric: "error_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-portchannel-error-out'),
        tabFactory.createTab("Discards In", { metric: "discards_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-portchannel-discards-in'),
        tabFactory.createTab("Discards Out", { metric: "discards_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-portchannel-discards-out'),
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
          tabFactory.createTab("Routed In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-routed-in-bits'),
          tabFactory.createTab("Routed Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, "lan-vlan-routed-out-bits"),
          tabFactory.createTab("Routed In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-routed-in-bytes'),
          tabFactory.createTab("Routed Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-routed-out-bytes'),
        )
        tabFactory.setItems(unrouted);
        tabs.push(
          tabFactory.createTab("Unrouted In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-unrouted-in-bits'),
          tabFactory.createTab("Unrouted Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-unrouted-out-bits'),
          tabFactory.createTab("Unrouted In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-unrouted-in-bytes'),
          tabFactory.createTab("Unrouted Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-unrouted-out-bytes'),
        )
      }
      tabFactory.setItems(devicesIds);
      tabs.push(
        tabFactory.createTab("In [b]", { metric: "bits_data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-in-bits'),
        tabFactory.createTab("Out [b]", { metric: "bits_data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-out-bits'),
        tabFactory.createTab("In [B]", { metric: "data_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-in-bytes'),
        tabFactory.createTab("Out [B]", { metric: "data_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-out-bytes'),
        tabFactory.createTab("In [%]", { metric: "utilization_in", default: MPDefault.LINE }, undefined, undefined, true, 'lan-vlan-utilization-in'),
        tabFactory.createTab("Out [%]", { metric: "utilization_out", default: MPDefault.LINE }, undefined, undefined, true, 'lan-vlan-utilization-out'),
        tabFactory.createTab("Packets In", { metric: "unicast_pkts_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-unicast-pkts-in'),
        tabFactory.createTab("Packets Out", { metric: "unicast_pkts_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-unicast-pkts-out'),
        tabFactory.createTab("Errors In", { metric: "error_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-error-in'),
        tabFactory.createTab("Errors Out", { metric: "error_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-error-out'),
      );
      const omitVlanDiscards = devices.length > 0 && devices.every(d => d.hw_type === HwTypeKey.FORTIGATE);
      if (!omitVlanDiscards) {
        tabs.push(
          tabFactory.createTab("Discards In", { metric: "discards_in", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-discards-in'),
          tabFactory.createTab("Discards Out", { metric: "discards_out", default: MPDefault.AREA_STACKED }, undefined, undefined, true, 'lan-vlan-discards-out'),
        );
      }
    }


    this.page = new Page(title, tabs);
    return this.page;
  }
}

export class LanDataPage extends LanTotalsPage {
  constructor(itemId: string, request?: Request, group_id?: string) {
    super('data', itemId, request, group_id);
  }
}

export class LanPacketPage extends LanTotalsPage {
  constructor(itemId: string, request?: Request, group_id?: string) {
    super('packet', itemId, request, group_id);
  }
}

export class LanCpumemoryPage extends LanTotalsPage {
  constructor(itemId: string, request?: Request, group_id?: string) {
    super('cpumemory', itemId, request, group_id);
  }
}

export class LanVlantotalPage extends LanTotalsPage {
  constructor(itemId: string, request?: Request, group_id?: string) {
    super('vlan', itemId, request, group_id);
  }
}

export class LanPortchanneltotalPage extends LanTotalsPage {
  constructor(itemId: string, request?: Request, group_id?: string) {
    super('portchannel', itemId, request, group_id);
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
    for (const tabIndex of tabOrder) {
      const tab = summaryTabs?.[tabIndex];
      if (!tab) continue;
      tabs.push({
        title: tab.label,
        tabId: `lan-vdom-summary-${tabIndex}`,
        content: [{
          type: BOX_TYPE.FourGraphBox,
          metrics: tab.metrics,
          uuids: vdomIds,
          aggregated: true,
        } as FourGraphBox],
      });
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
    let tabs: Tab[] = [];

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

    const properties: GraphTableProperty[] = [
      {
        label: "Source Switch",
        values: sourceSwitch,
        search: true
      },
      {
        label: "Target Port",
        values: mapping,
        search: true
      },
      {
        label: "Target Switch",
        values: destinationSwitch,
        search: true
      }
    ];

    const graphs = [
      { title: 'Data In [b]', tabId: 'ic-data-in-bits', metric: 'bits_data_in' },
      { title: 'Data Out [b]', tabId: 'ic-data-out-bits', metric: 'bits_data_out' },
      { title: 'Data In [B]', tabId: 'ic-data-in-bytes', metric: 'data_in' },
      { title: 'Data Out [B]', tabId: 'ic-data-out-bytes', metric: 'data_out' },
      { title: 'Utilization In [%]', tabId: 'ic-utilization-in', metric: 'utilization_in' },
      { title: 'Utilization Out [%]', tabId: 'ic-utilization-out', metric: 'utilization_out' },
      { title: 'Packets In', tabId: 'ic-unicast-pkts-in', metric: 'unicast_pkts_in' },
      { title: 'Packets Out', tabId: 'ic-unicast-pkts-out', metric: 'unicast_pkts_out' },
      { title: 'Errors In', tabId: 'ic-error-in', metric: 'error_in' },
      { title: 'Errors Out', tabId: 'ic-error-out', metric: 'error_out' },
      { title: 'Discards In', tabId: 'ic-discards-in', metric: 'discards_in' },
      { title: 'Discards Out', tabId: 'ic-discards-out', metric: 'discards_out' },
    ];

    for (const graph of graphs) {
      tabs.push({
        title: graph.title,
        tabId: graph.tabId,
        content: [
          {
            type: BOX_TYPE.FourGraphBox,
            metrics: [
              new LanMetrics.Metric(graph.metric)
                .getGraph(CHART_TYPE.line, false)
            ],
            uuids: portIds,
            aggregated: true,
            label: "Source Port",
            properties: properties
          } as FourGraphBox
        ],
      });
    }

    this.page = new Page("Interconnect", tabs);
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

    const url = new URL();

    for (const device of devices) {
      let ports: PortHealthStatusPort[] = [];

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
          ports: ports
        })
      } else if (device.hw_type === 'lanothers') {
        lanothers['devices'].push({
          label: device.label,
          ports: ports
        })
      } else if (device.hw_type === 'firewallcisco') {
        firewallcisco['devices'].push({
          label: device.label,
          ports: ports
        })
      } else if (device.hw_type === HwTypeKey.FORTIGATE) {
        fortigate['devices'].push({
          label: device.label,
          ports: ports
        })
      } else if (device.hw_type === HwTypeKey.FORTISWITCH) {
        fortiswitch['devices'].push({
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
        } else {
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

      switchesTable.addExport(devicesWithProperties.filter(d => d.hw_type !== 'firewallcisco').map(i => i.item_id), ["ip_address", "group", "sysLocation", "model", "version", "up_time", "serial", "total_ports", "isl_ports", "unused_ports"])

      tabs.push({
        title: 'Configuration',
        content: [switchesTable.generateBox()],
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

export class LanDevicesummaryPage extends LanSimplePage {
  async getPage() {
    let title = 'Summary';

    let tabs: Tab[] = [];
    const summary = await (new Summary(this.itemId, this.request)).gen();
    if (summary) {
      tabs.push(summary);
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

    menuItems.push(new MenuLink('Data', 'lan/group-data?item_id=' + this.itemId, 'data', undefined, true));
    menuItems.push(new MenuLink('Packet', 'lan/group-packet?item_id=' + this.itemId, 'packet'));
    menuItems.push(new MenuLink('System', 'lan/group-cpumemory?item_id=' + this.itemId, 'cpu'));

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
    if (this.itemId) {
      const item = await this.objectItemsRepository.findOneBy({ item_id: this.itemId });
      if (item?.hw_type === HwTypeKey.FORTISWITCH && item.subsystem === 'device') {
        const page = new FortiswitchTopologyPage(this.itemId, this.request, this.group_id);
        return page.getPage();
      }
    }

    let title = 'SAN Topology';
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

      for (const switchId in lanDevices) {
        for (const port of lanDevices[switchId].ports) {
          if (port.connected_port.item_id) {
            table.addRow([
              { order: 0, value: lanDevices[switchId].label, url: URL.generate(port.hw_type, 'device', lanDevices[switchId].item_id) },
              { order: 1, value: port.label, url: URL.generate(port.hw_type, 'physical', port.item_id) },
              { order: 2, value: port.connected_switch.label, url: URL.generate(port.hw_type, 'device', port.connected_switch.item_id) },
              { order: 3, value: port.connected_port.label, url: URL.generate(port.hw_type, 'physical', port.connected_port.item_id) },
            ]);
          }
        }
      }

      table.sortByIndex(0);
      tabs.push({
        title: 'Table',
        content: [table.generateBox()],
        help: help
      });

      // Top-level LAN -> Topology shows multiple fleet-wide topologies in
      // one tab. Each TopologyRequestBox in `topologies[]` triggers a
      // separate POST /v1/topology call from the frontend; renderer stacks
      // them vertically. We expose:
      //   - "LAN" (Cisco/Others LLDP fleet) via Topology.lan dispatcher
      //   - "FortiGate" (FortiLink + FortiAP + IPsec fleet) via
      //     Topology.fortigate dispatcher with no item_id (= buildAll).
      // FortiGate fleet has no shared LLDP edges with the LAN fleet today,
      // so the two topologies render independently. A future star-layout
      // refactor (see TODO 15-Star-topology-roadmap.md) could merge them.
      tabs.push({
        title: 'Topology',
        content: [{
          type: BOX_TYPE.TopologyRequestBox,
          help: help,
          topologies: [
            {
              label: "LAN",
              type: "lan",
              item_id: this.itemId ? this.itemId : undefined
            },
            {
              label: "FortiGate",
              type: HwTypeKey.FORTIGATE,
              hw_type: HwTypeKey.FORTIGATE,
            },
          ]
        } as TopologyRequestBox],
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
