import { BOX_TYPE, TOPOLOGY_ITEM_TYPE } from '@const/pageResponse.constants';
import {
  Help,
  HtmlTextBox,
  Page,
  Tab,
  TopologyBox,
  TopologyConnectionWwn,
  TopologyConnection,
  TopologyGroup,
  TopologyItem,
  TopologyRequest,
  TopologyRequestBox,
  TableBox
} from '@dto/pageResponse.dto';
import { Mode } from '@const/topology.constants';
import { STATUS } from '@const/healthStatus.constants';
import { Status } from '@dto/healthStatus.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { ItemProperty } from '@entity/itemProperty.entity';
import { ItemInterface } from '@entity/itemInterface.entity';
import { AgentMapping } from '@entity/agentMapping.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { ACLCheck } from '@xormon/service/acl/ACLCheck';
import { Crypto } from '@xormon/service/configuration/Crypto';
import { Request } from 'express';
import { Any, In, Not } from 'typeorm';
import { Mapping, MappingType } from './Mapping';
import { buildLinuxDiskIndex, matchAsmPath } from './AsmDiskMapping';
import { getDatabaseAgent, getLinuxExcludedIds } from './Linux';
import { URL } from './URL';
import { MenuFolder, MenuItem } from "@dto/menuResponse.dto";
import { Class } from "@entity/class.entity";
import { MetricsWrapper } from "../../metrics/MetricsWrapper";
import { ClassKey } from "@const/class.constants";
import { createTopologyBuilder, CustomLayout } from './TopologyBuilder';
import { createTopologyItemBuilder, TopologyItemBuilder } from './TopologyItemBuilder';
import { License } from "@config/License";
import { HwType } from "@entity/hwType.entity";
import { StorageMapping } from "@entity/storageMapping.entity";
import { ITopology, Storage } from "../../metrics/Classes";
import { PowerTSubsystems, loadSEAData } from './TopologyPowerLayers';
import { Subsystem } from "@entity/subsystem.entity";
import { Table } from "./Table";
import { NotFoundException } from "@nestjs/common";

interface LanTopologyPort {
  item_id: string;
  label: string;
  hw_type: string;
  data_out_util?: number;
  data_in_util?: number;
  connected_port: {
    item_id?: string;
    label: string;
  };
  connected_switch: {
    label: string;
    mac: string;
    item_id?: string;
  };
  macs: string[];
}

function isMacAddress(s: string): boolean {
  return /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(s);
}

// comma or space, lowercase
function parseLearnedMacs(value?: string): string[] {
  if (!value) {
    return [];
  }
  const macs = value.trim().split(/[\s,]+/)
    .map(mac => mac.toLowerCase())
    .filter(mac => isMacAddress(mac));
  return [...new Set(macs)];
}

// Normalizes Cisco port names for comparison: strips description suffix, abbreviates prefix, replaces / and . with -
// e.g. "GigabitEthernet0/1 [uplink]" and "Gi0-1" both normalize to "Gi0-1"
function normalizePortName(label: string): string {
  const portPart = label.split(' [')[0];
  return portPart
    .replace(/^TenGigabitEthernet/i, 'Te')
    .replace(/^GigabitEthernet/i, 'Gi')
    .replace(/^FastEthernet/i, 'Fa')
    .replace(/^Ethernet/i, 'Et')
    .replace(/\//g, '-')
    .replace(/\./g, '-');
}

export class Topology {
  public static DEFAULT_LIMIT = 3000;

  // Maps Go agent's multipathHS* path_info values to health STATUS
  private static readonly MULTIPATH_HEALTH_STATUS: Record<string, Status> = {
    OK: STATUS.OK,
    ERROR: STATUS.CRITICAL,
    WARNING: STATUS.WARNING,
  };

  // TopologyRequestBox help links, filled in MenuHandler by the box's first topology
  private static readonly HELP_DEFAULT: Help = { url: 'https://xormon.com/Topology.php', text: 'Topology' };
  private static readonly HELP_SAN: Help = { url: 'https://xormon.com/SAN_Topology.php', text: 'SAN Topology' };
  private static readonly HELP_STORAGE: Help = { url: 'https://xormon.com/SAN_Topology-storage.php', text: 'Storage Topology' };
  private static readonly HELP_POWER: Help = { url: 'https://xormon.com/IBM-Power-SAN-Topology.php', text: 'IBM Power Topology' };
  private static readonly HELP_VMWARE: Help = { url: 'https://xormon.com/VMware-Topology.php', text: 'VMware Topology' };
  private static readonly HELP_TAPE: Help = { url: 'https://xormon.com/Tape-Topology.php', text: 'Tape Library Topology' };
  private static readonly HELP_LAN: Help = { url: 'https://xormon.com/LAN-Topology.php', text: 'LAN Topology' };
  private static readonly HELP_LINUX: Help = { url: 'https://xormon.com/Linux-Topology.php', text: 'Linux Topology' };
  private static readonly HELP_RHV: Help = { url: 'https://xormon.com/RHV-Topology.php', text: 'RHV, oVirt, OLVM Topology' };
  private static readonly HELP_ORACLEDB: Help = { url: 'https://xormon.com/database/monitoring/Oracle-DB/Oracle-ASM-monitoring.php', text: 'Oracle DB Topology' };

  static readonly topologyHelpByType: Record<string, Help> = {
    'switch-switch': Topology.HELP_SAN,
    'fabric': Topology.HELP_SAN,
    'san-overview': Topology.HELP_SAN,
    'switch-storage': Topology.HELP_STORAGE,
    'storage-vm-topology': Topology.HELP_STORAGE,
    'storage-backend-topology': Topology.HELP_STORAGE,
    'server-switch-topology': { url: 'https://xormon.com/Server-service-processor-Topology.php', text: 'Server Service Processor Topology' },
    'switch-power': Topology.HELP_POWER,
    'power-sea': Topology.HELP_POWER,
    'power-sriov': Topology.HELP_POWER,
    'switch-tape': Topology.HELP_TAPE,
    'tape-topology-v2': Topology.HELP_TAPE,
    'vmware-vm-topology': Topology.HELP_VMWARE,
    'vmware-esxi-topology': Topology.HELP_VMWARE,
    'vmware-datastore-topology': Topology.HELP_VMWARE,
    'vmware-rdm-topology': Topology.HELP_VMWARE,
    'nutanix-topology': { url: 'https://xormon.com/Nutanix-Topology.php', text: 'Nutanix Topology' },
    'proxmox-topology': { url: 'https://xormon.com/Proxmox-Topology.php', text: 'Proxmox Topology' },
    'windows-topology': { url: 'https://xormon.com/Windows-Topology.php', text: 'Windows Topology' },
    'windows-vm-topology': { url: 'https://xormon.com/Windows-Topology.php', text: 'Windows Topology' },
    'ovirt-vm-disk-topology': Topology.HELP_RHV,
    'ovirt-host-storage-topology': Topology.HELP_RHV,
    'ovirt-storagedomain-topology': Topology.HELP_RHV,
    'linux-volume': Topology.HELP_LINUX,
    'linux-disk-volume': Topology.HELP_LINUX,
    'linux-disk-volume-multipath': Topology.HELP_LINUX,
    'oracledb-asm': Topology.HELP_ORACLEDB,
    'oracledb-instance-storage': Topology.HELP_ORACLEDB,
    'lan': Topology.HELP_LAN,
    'lan-host': Topology.HELP_LAN,
    'fortigate': Topology.HELP_LAN,
    'paloalto': Topology.HELP_LAN,
  };

  // checked before type, for types shared across technologies (kubernetes-storage, storage-vm-topology)
  static readonly topologyHelpByHwType: Record<string, Help> = {
    kubernetes: { url: 'https://xormon.com/Kubernetes-Topology.php', text: 'Kubernetes Topology' },
    openshift: { url: 'https://xormon.com/RedHat-OpenShift-Topology.php', text: 'Red Hat OpenShift Topology' },
    ovirt: Topology.HELP_RHV,
  };

  static getTopologyHelp(topology: TopologyRequest): Help {
    return Topology.topologyHelpByHwType[topology.hw_type]
      ?? Topology.topologyHelpByType[topology.type]
      ?? Topology.HELP_DEFAULT;
  }

  // keeps help already set by the page
  static fillTopologyHelp<T extends Page | Tab>(content: T): T {
    if (!content) {
      return content;
    }
    const tabs: Tab[] = 'tabs' in content ? content.tabs ?? [] : [content as Tab];
    for (const tab of tabs) {
      for (const t of [tab, ...(tab.subTabs ?? [])]) {
        t.content?.forEach(box => {
          const requestBox = box as TopologyRequestBox;
          if (box.type === BOX_TYPE.TopologyRequestBox && !requestBox.help && requestBox.topologies?.length) {
            requestBox.help = Topology.getTopologyHelp(requestBox.topologies[0]);
          }
        });
      }
    }
    return content;
  }

  static async getPage(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    if (Topology[topologyRequest.type]) {
      return await Topology[topologyRequest.type](topologyRequest, request);
    }

    return {
      title: 'Topology',
      content: [],
    };
  }

  static async getTable(topologyRequest: TopologyRequest, request?: Request, propertiesBySubsystem?: { [subsystem: string]: string[]; }, requireConnection?: boolean, includeItemIds?: boolean): Promise<TableBox> {
    if (!Topology[topologyRequest.type]) {
      throw new NotFoundException(`Topology type ${topologyRequest.type} not found`);
    }

    const tab = await Topology.getPage(topologyRequest, request);
    const topologyBox = tab.content?.find(box => box.type === BOX_TYPE.TopologyBox) as TopologyBox;

    return await Topology.topologyToTable(topologyBox, topologyRequest.type, propertiesBySubsystem, requireConnection, includeItemIds);
  }

  private static slugifyColumnKey(label: string): string {
    return label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  }

  private static humanizeLabel(text: string): string {
    return text.replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase());
  }


  private static async topologyToTable(topologyBox: TopologyBox | undefined, exportLabel: string, propertiesBySubsystem?: { [subsystem: string]: string[]; }, requireConnection?: boolean, includeItemIds?: boolean): Promise<TableBox> {
    const table = new Table();
    table.setBoxExport(exportLabel);

    if (!topologyBox?.groups?.length) {
      return table.generateBox();
    }

    interface PathEntry {
      columnKey: string;
      columnLabel: string;
      id: string;
      label: string;
      url?: string;
    }

    const columnOrder: { key: string; label: string; }[] = [];
    const registerColumn = (key: string, label: string) => {
      if (!columnOrder.some(column => column.key === key)) {
        columnOrder.push({ key, label });
      }
    };

    const entriesByItemId = new Map<string, PathEntry[]>();
    const parentIdByItemId = new Map<string, string | undefined>();
    const ownColumnKeyByItemId = new Map<string, string>();
    const isLeaf = new Map<string, boolean>();

    const walk = (item: TopologyItem, columnKey: string, columnLabel: string, parentId: string | undefined) => {
      registerColumn(columnKey, columnLabel);
      entriesByItemId.set(item.id, [{ columnKey, columnLabel, id: item.id, label: item.label, url: item.url }]);
      parentIdByItemId.set(item.id, parentId);
      ownColumnKeyByItemId.set(item.id, columnKey);

      let hasDescendants = false;

      if (item.groups?.length) {
        hasDescendants = true;
        for (const group of item.groups) {
          for (const child of group.children ?? []) {
            walk(child, group.type, group.label, item.id);
          }
        }
      }

      if (item.children?.length) {
        hasDescendants = true;
        const childKey = `${columnKey}::${item.childrenLabel ? Topology.slugifyColumnKey(item.childrenLabel) : 'item'}`;
        const childLabel = item.childrenLabel ?? `${columnLabel} Item`;
        for (const child of item.children) {
          walk(child, childKey, childLabel, item.id);
        }
      }

      isLeaf.set(item.id, !hasDescendants);
    };

    for (const group of topologyBox.groups) {
      for (const item of group.children ?? []) {
        walk(item, group.type, group.label, undefined);
      }
    }

    // Assembles the full row-path for `id` by walking parent pointers root-to-leaf. Computed
    // on demand (after augmentation runs) so it always reflects each ancestor's latest entries.
    const getFullPath = (id: string): PathEntry[] => {
      const idsLeafToRoot: string[] = [];
      let currentId: string | undefined = id;
      while (currentId !== undefined) {
        idsLeafToRoot.push(currentId);
        currentId = parentIdByItemId.get(currentId);
      }
      return idsLeafToRoot.reverse().flatMap(itemId => entriesByItemId.get(itemId) ?? []);
    };

    // Re-orient every connection so its "left" endpoint is whichever side sits in the
    // earlier table column, regardless of how sourceId/destinationId were recorded.
    const columnIndex = new Map(columnOrder.map((column, index) => [column.key, index]));
    const outgoing = new Map<string, string[]>();
    const hasIncoming = new Set<string>();

    for (const connection of topologyBox.connections ?? []) {
      const sourceColumnKey = ownColumnKeyByItemId.get(connection.sourceId);
      const destinationColumnKey = ownColumnKeyByItemId.get(connection.destinationId);
      if (!sourceColumnKey || !destinationColumnKey) continue;

      const sourceIndex = columnIndex.get(sourceColumnKey) ?? -1;
      const destinationIndex = columnIndex.get(destinationColumnKey) ?? -1;

      const [leftId, rightId] = destinationIndex < sourceIndex
        ? [connection.destinationId, connection.sourceId]
        : [connection.sourceId, connection.destinationId];

      if (leftId === rightId) continue;

      const existing = outgoing.get(leftId) ?? [];
      if (!existing.includes(rightId)) {
        existing.push(rightId);
        outgoing.set(leftId, existing);
      }
      hasIncoming.add(rightId);
    }

    if (propertiesBySubsystem && Object.keys(propertiesBySubsystem).length > 0) {
      const allIds = [...ownColumnKeyByItemId.keys()];
      const items = allIds.length > 0
        ? await getDataSource().getRepository(ObjectItem).find({
          where: { item_id: In(allIds) },
          select: ['item_id', 'subsystem']
        })
        : [];
      const subsystemByItemId = new Map(items.map(item => [item.item_id, item.subsystem]));

      const idsByOwnColumnKey = new Map<string, string[]>();
      for (const [id, ownColumnKey] of ownColumnKeyByItemId) {
        const ids = idsByOwnColumnKey.get(ownColumnKey) ?? [];
        ids.push(id);
        idsByOwnColumnKey.set(ownColumnKey, ids);
      }

      const propertyNamesByOwnColumnKey = new Map<string, string[]>();
      const valueByItemId = new Map<string, Map<string, string>>();

      for (const [ownColumnKey, ids] of idsByOwnColumnKey) {
        const subsystem = subsystemByItemId.get(ids[0]);
        if (!subsystem) continue;

        const propertyNames = propertiesBySubsystem[subsystem];
        if (!propertyNames?.length) continue;

        propertyNamesByOwnColumnKey.set(ownColumnKey, propertyNames);

        const properties = await getDataSource().getRepository(ItemProperty).findBy({
          item_id: In(ids),
          property_name: In(propertyNames)
        });
        for (const property of properties) {
          const values = valueByItemId.get(property.item_id) ?? new Map<string, string>();
          values.set(property.property_name, property.property_value);
          valueByItemId.set(property.item_id, values);
        }
      }

      for (const [ownColumnKey, propertyNames] of propertyNamesByOwnColumnKey) {
        let insertAfterKey = ownColumnKey;
        for (const propertyName of propertyNames) {
          const propertyColumnKey = `${ownColumnKey}::${propertyName}`;
          const insertAfterIndex = columnOrder.findIndex(column => column.key === insertAfterKey);
          columnOrder.splice(insertAfterIndex + 1, 0, { key: propertyColumnKey, label: Topology.humanizeLabel(propertyName) });
          insertAfterKey = propertyColumnKey;
        }
      }

      for (const [id, ownColumnKey] of ownColumnKeyByItemId) {
        const propertyNames = propertyNamesByOwnColumnKey.get(ownColumnKey);
        if (!propertyNames?.length) continue;

        for (const propertyName of propertyNames) {
          entriesByItemId.get(id)!.push({
            columnKey: `${ownColumnKey}::${propertyName}`,
            columnLabel: Topology.humanizeLabel(propertyName),
            id: `${id}::${propertyName}`,
            label: valueByItemId.get(id)?.get(propertyName) ?? '',
          });
        }
      }
    }

    if (includeItemIds) {
      const idColumnKeyByOwnColumnKey = new Map<string, string>();
      for (const [id, ownColumnKey] of ownColumnKeyByItemId) {
        let idColumnKey = idColumnKeyByOwnColumnKey.get(ownColumnKey);

        if (!idColumnKey) {
          idColumnKey = `${ownColumnKey}::id`;
          idColumnKeyByOwnColumnKey.set(ownColumnKey, idColumnKey);
          const ownColumn = columnOrder.find(column => column.key === ownColumnKey);
          const insertAfterIndex = columnOrder.findIndex(column => column.key === ownColumnKey);
          columnOrder.splice(insertAfterIndex + 1, 0, { key: idColumnKey, label: `${ownColumn?.label ?? ''} ID`.trim() });
        }

        entriesByItemId.get(id)!.push({
          columnKey: idColumnKey,
          columnLabel: 'ID',
          id: `${id}::id`,
          label: id,
        });
      }
    }

    // Walks forward across connections, deduplicating any ancestor already present in the
    // row (e.g. two branches sharing the same top-level parent) and branching on fan-out.
    const expand = (id: string, visited: Set<string>): PathEntry[][] => {
      const nextIds = (outgoing.get(id) ?? []).filter(nextId => !visited.has(nextId) && ownColumnKeyByItemId.has(nextId));
      if (nextIds.length === 0) {
        return [[]];
      }

      const extensions: PathEntry[][] = [];
      for (const nextId of nextIds) {
        const nextPath = getFullPath(nextId);
        const newEntries = nextPath.filter(entry => !visited.has(entry.id));
        const nextVisited = new Set(visited);
        newEntries.forEach(entry => nextVisited.add(entry.id));

        for (const subExtension of expand(nextId, nextVisited)) {
          extensions.push([...newEntries, ...subExtension]);
        }
      }
      return extensions;
    };

    // Rows start from tree leaves that aren't reached via a connection from elsewhere,
    // so each chain is only emitted once, from its true starting point.
    const anchorIds = [...ownColumnKeyByItemId.keys()].filter(id => isLeaf.get(id) && !hasIncoming.has(id));

    const rows: PathEntry[][] = [];
    for (const anchorId of anchorIds) {
      const basePath = getFullPath(anchorId);
      const visited = new Set(basePath.map(entry => entry.id));
      for (const extension of expand(anchorId, visited)) {
        // An empty extension means this branch never resolved a connection to anything else.
        if (requireConnection && extension.length === 0) continue;
        rows.push([...basePath, ...extension]);
      }
    }

    for (const column of columnOrder) {
      table.addHeader({ value: column.label });
    }

    for (const row of rows) {
      const cellByColumn = new Map(row.map(entry => [entry.columnKey, entry]));
      table.addRow(columnOrder.map((column, order) => {
        const entry = cellByColumn.get(column.key);
        return {
          order,
          value: entry?.label ?? '',
          url: entry?.url,
        };
      }));
    }

    return table.generateBox();
  }

  static async getTopologyRequestTab(hwType: string, subsystem?: string, itemId?: string, tabLabel: string = 'Topology'): Promise<Tab> {
    const hwTypeDefinition = await getDataSource().getRepository(HwType).findOne({ where: { hw_type: hwType }, relations: { _class: true } });
    let content: Array<HtmlTextBox | TopologyRequestBox> = [];
    const isFree = !(await License.checkTechnology(hwType));
    if (isFree) {
      const technologyLabel = ['storage', 'san', 'lan', 'serversp', 'tape'].includes(hwTypeDefinition.class)
        ? hwTypeDefinition._class.label
        : hwTypeDefinition.label;

      content.push(
        Topology.getTopologyLicenseBox(technologyLabel)
      );
    } else {
      let topologies: ITopology = {};
      if (hwTypeDefinition.class === 'storage' && subsystem === 'volume') {
        // tmp workaround until we have per-subsystem topologies
        topologies = Storage.defaultVolumeTopologies;
      } else {
        topologies = MetricsWrapper.getTopologies(hwTypeDefinition.class as ClassKey, hwType, subsystem);
      }

      content.push({
        type: BOX_TYPE.TopologyRequestBox,
        topologies: Object.keys(topologies).map(key => {
          const value = topologies[key];
          return {
            label: typeof value === 'string' ? value : value.label,
            type: key,
            hw_type: hwType,
            item_id: itemId
          };
        })
      } as TopologyRequestBox);
    }

    return {
      title: tabLabel,
      content: content,
    };
  }

  static hasTopology(_class: ClassKey, hwType: string, subsystem?: string): boolean {
    return Object.keys(MetricsWrapper.getTopologies(_class, hwType, subsystem)).length > 0;
  }

  static getTopologyLicenseBox(technology: string): HtmlTextBox {
    return {
      type: BOX_TYPE.HtmlTextBox,
      html: `To view topology, you must have purchased XorMon <a href="https://xormon.com/support-ng.php">${technology} edition</a>.<br><a href="https://xormon.com/Topology.php">Topology examples</a>`,
    };
  }

  static async fabric(topologyRequest: TopologyRequest, request?: Request) {
    return await Topology['switch-switch'](topologyRequest, request);
  }

  static async 'kubernetes-storage'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const clusterItems: TopologyItem[] = [];

    const item = topologyRequest.item_id
      ? await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          parents: {
            _parent: true
          }
        }
      })
      : undefined;
    let clusterId: string = undefined;
    let podIds: string[] = undefined;
    if (item) {
      if (item.subsystem === 'cluster') {
        clusterId = item.item_id;
      } else if (item.parents.findIndex(relation => relation._parent.subsystem === 'cluster') !== -1) {
        clusterId = item.parents.find(relation => relation._parent.subsystem === 'cluster').parent;
        if (['project', 'namespace'].includes(item.subsystem)) {
          podIds = (await getDataSource().getRepository(ObjectItem).find({
            where: {
              hw_type: topologyRequest.hw_type,
              subsystem: 'pod',
              parents: {
                parent: item.item_id
              }
            }, relations: {
              parents: true
            }
          })).map(pod => pod.item_id);
        }
      }
    }

    let claims = await ACLCheck.filterObjectItemsWithRequest(request,
      await getDataSource().getRepository(ObjectItem).find({
        relations: {
          children: true,
          parents: {
            _parent: true
          }
        },
        where: [{
          hw_type: topologyRequest.hw_type,
          subsystem: 'persistentvolumeclaim',
          parents: {
            _parent: {
              subsystem: Not(In(['namespace', 'project'])),
            }
          }
        }]
      }));

    if (clusterId) {
      claims = claims.filter(claim => claim.parents.findIndex(relation => relation._parent.subsystem === 'cluster' && relation._parent.item_id === clusterId) !== -1);
    }
    if (item && item.subsystem !== 'cluster') {
      claims = claims.filter(claim => claim.parents.findIndex(relation => relation._parent.item_id === item.item_id || podIds?.includes(relation._parent.item_id)) !== -1);
    }
    const pvIds = claims.flatMap(claim => claim.children.map(relation => relation.child));

    let clusters = await ACLCheck.filterObjectItemsWithRequest(request,
      await getDataSource()
        .getRepository(ObjectItem)
        .find({
          where: {
            hw_type: topologyRequest.hw_type,
            subsystem: 'cluster',
            item_id: clusterId
              ? clusterId
              : undefined,
            children: {
              _child: {
                subsystem: 'storageclass',
                children: {
                  child: Any(pvIds)
                }
              },
            },
          },
          relations: {
            children: {
              _child: {
                children: {
                  _child: true
                }
              },
            },
          },
        }));

    const subsystems = await getDataSource().getRepository(Subsystem).findBy({
      hw_type: topologyRequest.hw_type,
    });

    for (const cluster of clusters) {
      const clusterBuilder = createTopologyItemBuilder(cluster.label, cluster.item_id);

      let pvIds = cluster.children.flatMap(relation => relation._child.children.map(rel => rel._child.item_id));
      const clusterClaims = claims.filter(claim => claim.parents.findIndex(rel => rel.parent === cluster.item_id) !== -1);

      let persistentVolumesWithoutStorageClass = await ACLCheck.filterObjectItemsWithRequest(request,
        await getDataSource().getRepository(ObjectItem).find({
          where: {
            hw_type: topologyRequest.hw_type,
            subsystem: 'persistentvolume',
            parents: {
              parent: Any(clusterClaims.flatMap(claim => claim.item_id))
            },
            item_id: Not(In(pvIds))
          }, relations: {
            parents: true
          }
        }));

      const storageItems: TopologyItem[] = [];
      const items: TopologyItem[] = [];

      if (persistentVolumesWithoutStorageClass.length > 0) {
        cluster.children.push({
          _child: {
            label: 'Unclassified PVs',
            item_id: 'unclassified-pvs',
            children: persistentVolumesWithoutStorageClass.map(pv => ({
              _child: pv
            }))
          }
        } as any); // add dummy child to represent unclassified PVs
      }

      for (const relation of cluster.children) {

        const claimItems: TopologyItem[] = [];
        const volumeItems: TopologyItem[] = [];

        const storageClass = relation._child;
        const storageClassBuilder = createTopologyItemBuilder(storageClass.label, storageClass.item_id);

        for (const storageRelation of storageClass.children) {
          const pv = storageRelation._child;

          volumeItems.push(
            createTopologyItemBuilder(pv.label, pv.item_id, true)
              .build()
          );
        }

        const storageVolumeClaims = claims.filter(claim => claim.parents.findIndex(rel => rel.parent === storageClass.item_id) !== -1);
        for (const storageVolumeClaim of storageVolumeClaims) {
          const pvIds = storageVolumeClaim.children.map(relation => relation.child);
          claimItems.push(
            createTopologyItemBuilder(storageVolumeClaim.label, storageVolumeClaim.item_id, true).build()
          );
          pvIds.forEach(pvId => {
            builder.addConnection(
              pvId,
              storageVolumeClaim.item_id,
              'volume',
              'claim'
            );
          });
        }

        storageClassBuilder.addGroup({
          label: 'Volume',
          type: 'volume',
          children: volumeItems
        });

        storageClassBuilder.addGroup({
          label: 'Volume Claim',
          type: 'claim',
          children: claimItems
        });

        storageItems.push(
          storageClassBuilder.build()
        );
      }

      clusterBuilder.addGroup({
        label: 'Storage Class',
        type: 'storage',
        children: storageItems
      });

      let itemIds: string[] = [];
      for (const claim of clusterClaims) {
        for (const parentRelation of claim.parents) {
          const parent = parentRelation._parent;
          if (!parent || parent.subsystem === 'storageclass' || parent.subsystem === 'cluster') {
            continue;
          }

          if (!itemIds.includes(parent.item_id)) {
            const subsystem = subsystems.find(s => s.subsystem === parent.subsystem);
            items.push(
              createTopologyItemBuilder(`${`[${subsystem?.label}] ` || ''}${parent.label}`, parent.item_id, true).build()
            );
            itemIds.push(parent.item_id);
          }

          builder.addConnection(
            claim.item_id,
            parent.item_id,
            'claim',
            'item'
          );
        }
      }

      clusterBuilder.addGroup({
        label: 'Items',
        type: 'item',
        children: items
      });

      clusterItems.push(
        clusterBuilder.build()
      );
    }

    builder
      .addGroup('Cluster', 'cluster', clusterItems);

    builder.setExclude([Mode.PARENT]);

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'nutanix-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    try {
      const storagePoolItems: TopologyItem[] = [];
      const storageContainerItems: TopologyItem[] = [];
      const clusterItems: TopologyItem[] = [];
      const volumeGroupItems: TopologyItem[] = [];


      const item = topologyRequest.item_id
        ? await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: topologyRequest.item_id })
        : undefined;

      let clusterIds: string[] = undefined;
      if (['vdisk', 'storage_container', 'storage_pool', 'volume_group'].includes(item?.subsystem)) {
        const clusters = await getDataSource().getRepository(ObjectItem).find({
          where: {
            subsystem: 'cluster',
            hw_type: 'nutanix',
            children: {
              child: item.item_id
            }
          }, relations: {
            children: true,
          }
        });
        clusterIds = clusters.map(i => i.item_id);
      }

      let clusters = await ACLCheck.filterObjectItemsWithRequest(request,
        await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: 'nutanix',
              subsystem: 'cluster',
              item_id: item?.subsystem === 'cluster'
                ? item.item_id
                : item?.subsystem === 'storage_container'
                  ? In(clusterIds)
                  : undefined,
              children: {
                _child: {
                  subsystem: 'vm',
                  item_id: item?.subsystem === 'vm' ? item.item_id : undefined,
                },
              },
            },
            relations: {
              children: {
                _child: true,
              },
            },
          }));

      const vmIds = clusters.flatMap(i => i.children.map(r => r._child.item_id));

      const storagePools = await ACLCheck.filterObjectItemsWithRequest(request,
        await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: 'nutanix',
              subsystem: 'storage_pool',
              children: {
                _child: {
                  subsystem: 'storage_container',
                }
              }
            }, relations: {
              children: {
                _child: true
              }
            }
          }));

      const storageContainerIds = storagePools.flatMap(i => i.children.map(r => r._child.item_id));

      const vdisks = await ACLCheck.filterObjectItemsWithRequest(request,
        await getDataSource()
          .getRepository(ObjectItem)
          .find({
            where: {
              hw_type: 'nutanix',
              subsystem: 'vdisk',
              item_id: item?.subsystem === 'vdisk' ? item.item_id : undefined,
              parents: {
                parent: Any([...storageContainerIds, ...vmIds])
              }
            },
            relations: {
              parents: {
                _parent: true,
              },
            },
          }));

      for (const storagePool of storagePools) {
        const poolBuilder = createTopologyItemBuilder(storagePool.label, storagePool.item_id, true);

        const storageContainers = storagePool.children.map(relation => relation._child);
        for (const storageContainer of storageContainers) {
          const containerBuilder = createTopologyItemBuilder(storageContainer.label, storageContainer.item_id);
          const virtualDisks = vdisks.filter((vdisk) => vdisk.parents.find((parent) => parent.parent === storageContainer.item_id));

          for (const vdisk of virtualDisks) {
            containerBuilder.addChild(
              createTopologyItemBuilder(vdisk.label, vdisk.item_id, true)
                .withUrl(new URL().generateFromObject(vdisk))
                .build()
            );

            const connectedVm = vdisk.parents.find((parent) => parent._parent.subsystem === 'vm')?._parent;
            if (connectedVm) {
              builder.addConnection(
                connectedVm.item_id,
                vdisk.item_id,
                'vm',
                'vdisk'
              );
            }

            builder.addConnection(
              vdisk.item_id,
              storagePool.item_id,
              'vdisk',
              'storage_pool'
            );
          }

          if (containerBuilder.toDebugObject().childrenCount > 0) {
            storageContainerItems.push(
              containerBuilder
                .withUrl(new URL().generateFromObject(storageContainer))
                .withChildrenLabel('Virtual Disk')
                .build()
            );
          }
        }

        storagePoolItems.push(
          poolBuilder
            .withUrl(new URL().generateFromObject(storagePool))
            .build()
        );
      }

      // Fetch volume groups connected to VMs in this topology
      const volumeGroups = vmIds.length > 0 || item?.subsystem === 'volume_group'
        ? await ACLCheck.filterObjectItemsWithRequest(request,
          await getDataSource()
            .getRepository(ObjectItem)
            .find({
              where: {
                hw_type: 'nutanix',
                subsystem: 'volume_group',
                item_id: item?.subsystem === 'volume_group' ? item.item_id : undefined,
                parents: item?.subsystem === 'volume_group' ? undefined : {
                  parent: Any(vmIds),
                }
              },
              relations: {
                parents: {
                  _parent: true,
                },
              },
            }))
        : [];

      for (const vg of volumeGroups) {
        volumeGroupItems.push(
          createTopologyItemBuilder(vg.label, vg.item_id, true)
            .withUrl(new URL().generateFromObject(vg))
            .build()
        );

        // Connect VG to attached VMs
        const vmParents = vg.parents.filter(p => p._parent?.subsystem === 'vm');
        for (const vmParent of vmParents) {
          builder.addConnection(
            vmParent._parent.item_id,
            vg.item_id,
            'vm',
            'volumegroup'
          );
        }
      }

      for (const cluster of clusters) {
        const clusterBuilder = createTopologyItemBuilder(cluster.label, cluster.item_id);

        for (const relation of cluster.children) {
          const vm = relation._child;
          if (!vm) continue;

          clusterBuilder.addChild(
            createTopologyItemBuilder(vm.label, vm.item_id, true)
              .withUrl(new URL().generateFromObject(vm))
              .build()
          );
        }

        if (clusterBuilder.toDebugObject().childrenCount > 0) {
          clusterItems.push(
            clusterBuilder
              .withUrl(new URL().generateFromObject(cluster))
              .withChildrenLabel('VM')
              .build()
          );
        }
      }

      builder
        .addGroup('Cluster', 'vm', clusterItems)
        .addGroup('Volume Group', 'volumegroup', volumeGroupItems)
        .addGroup('Storage Container', 'vdisk', storageContainerItems)
        .addGroup('Storage Pool', 'storage_pool', storagePoolItems)
        .setOrder([['vm'], ['volumegroup'], ['vdisk'], ['storage_pool']]);

      if (['storage_container', 'storage_pool', 'vdisk', 'vm', 'volume_group'].includes(item?.subsystem)) {
        builder.setExclude([Mode.PARENT]);
      }

      const topology = await builder.build();

      return {
        title: 'Topology',
        content: [topology],
      };

    } catch (error) {
      console.error('Failed to build topology:', error);

      const emptyTopology = await builder.build();
      return {
        title: 'Topology',
        content: [emptyTopology],
      };
    }
  }

  static async 'xenserver-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let pools = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: 'xenserver',
          subsystem: 'pool',
          item_id: undefined,
          children: {
            _child: {
              subsystem: In(['storage', 'vm']),
            }
          }
        }, relations: {
          children: {
            _child: {
              parents: true,
              mappings: true
            }
          },
        }
      })
    );

    let wwnMapping: { [wwn: string]: string; } = {};
    const poolItems: TopologyItem[] = [];

    for (const pool of pools) {
      const poolBuilder = createTopologyItemBuilder(pool.label, pool.item_id)
        .withUrl(new URL().generateFromObject(pool));

      const storages: ObjectItem[] = [];
      const storageItems: TopologyItem[] = [];
      const vmItems: TopologyItem[] = [];

      for (const relation of pool.children?.filter(r => r._child && r._child.subsystem === 'storage')) {
        const storage = relation._child;
        if (!storage) {
          continue;
        }
        storages.push(storage);
        storageItems.push(
          createTopologyItemBuilder(storage.label, storage.item_id, true)
            .withUrl(new URL().generateFromObject(storage))
            .build()
        );
        for (const mapping of storage.mappings) {
          wwnMapping[mapping.wwn] = storage.item_id;
        }
      }

      for (const relation of pool.children?.filter(r => r._child && r._child.subsystem === 'vm')) {
        const vm = relation._child;
        if (!vm) {
          continue;
        }
        vmItems.push(
          createTopologyItemBuilder(vm.label, vm.item_id, true)
            .withUrl(new URL().generateFromObject(vm))
            .build()
        );
        const parentPool = storages.find(storage => vm.parents?.map(p => p.parent).includes(storage.item_id));
        if (parentPool) {
          builder.addConnection(
            vm.item_id,
            parentPool.item_id,
            'vm',
            'storage_pool',
          );
        }
      }

      poolBuilder.addGroups([
        {
          label: 'VM',
          children: vmItems,
          type: 'vm'
        },
        {
          label: 'Storage',
          children: storageItems,
          type: 'storage_pool'
        },
      ]);

      poolItems.push(poolBuilder.build());
    }


    const [storageItems, connections] = await this.handleStorageVolumes('storage_pool', Object.keys(wwnMapping), wwnMapping);
    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder.addGroup('Cluster', 'cluster', poolItems);

    if (storageItems.length > 0) {
      builder
        .addGroup('Storage', 'volume', storageItems)
        .setOrder([['cluster'], ['volume']]);
    } else {
      builder.setOrder([['cluster']]);
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'windows-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    // Implement the Windows topology building logic here

    let servers = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: 'windows',
          subsystem: 'server',
          item_id: undefined,
          children: {
            _child: {
              subsystem: In(['fixed_disk']),
            }
          }
        }, relations: {
          children: {
            _child: {
              mappings: true
            }
          },
        }
      })
    );

    let wwnMapping: { [wwn: string]: string[]; } = {};
    const serverItems: TopologyItem[] = [];

    for (const server of servers) {
      const serverBuilder = createTopologyItemBuilder(server.label, server.item_id)
        .withUrl(new URL().generateFromObject(server))
        .withChildrenLabel('Disk');

      if (server.children && server.children.length > 0) {
        for (const relation of server.children) {
          if (!relation._child) {
            continue;
          }

          const disk = relation._child;
          serverBuilder.addChild(
            createTopologyItemBuilder(disk.label, disk.item_id, true)
              .withUrl(new URL().generateFromObject(disk))
              .build()
          );

          for (const mapping of disk.mappings) {
            (wwnMapping[mapping.wwn] ??= []).push(disk.item_id);
          }
        }
      }

      serverItems.push(serverBuilder.build());
    }

    const [storageItems, connections] = await this.handleStorageVolumes('disk', Object.keys(wwnMapping), wwnMapping);
    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder.addGroup('Server', 'disk', serverItems);

    if (storageItems.length > 0) {
      builder
        .addGroup('Storage', 'volume', storageItems)
        .setOrder([['disk'], ['volume']]);
    } else {
      builder.setOrder([['disk']]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  private static windowsVhdDiskKey(path: string): string {
    const [drive, folder, volume] = path.split('\\');
    return (folder?.toLowerCase() === 'clusterstorage' && volume
      ? `ClusterStorage_${drive}ClusterStorage${volume}`
      : `Local_Fixed_Disk_${drive}`).toLowerCase();
  }

  /**
   * WWNs of the volumes holding the VHDs of Hyper-V VMs: VM -> controller (VHD path) -> fixed_disk of its server -> mappings
   * @param vms windows VMs with parents._parent loaded
   */
  private static async windowsVmVolumeIds(vms: ObjectItem[]): Promise<{ [vmId: string]: string[]; }> {
    const result: { [vmId: string]: string[]; } = {};
    if (vms.length === 0) {
      return result;
    }

    const vmServer: { [vmId: string]: string; } = {};
    for (const vm of vms) {
      vmServer[vm.item_id] = vm.parents?.find(relation => relation._parent?.subsystem === 'server')?._parent.item_id;
    }

    const controllers = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'windows',
        subsystem: 'controller',
        parents: {
          parent: Any(Object.keys(vmServer))
        }
      }, relations: {
        properties: true,
        parents: true
      }
    });

    const disks = await getDataSource().getRepository(ObjectItem).find({
      where: {
        hw_type: 'windows',
        subsystem: 'fixed_disk',
        parents: {
          parent: Any(Object.values(vmServer).filter(Boolean))
        }
      }, relations: {
        mappings: true
      }
    });
    const disksById = new Map(disks.map(disk => [disk.item_id.toLowerCase(), disk]));

    for (const controller of controllers) {
      const vmId = controller.parents.find(relation => vmServer[relation.parent])?.parent;
      const path = controller.properties.find(property => property.property_name === 'Path')?.property_value;
      const disk = vmId && path ? disksById.get(`${vmServer[vmId]}_${Topology.windowsVhdDiskKey(path)}`.toLowerCase()) : undefined;
      if (disk) {
        result[vmId] = [...new Set([...(result[vmId] ?? []), ...disk.mappings.map(mapping => mapping.wwn)])];
      }
    }

    return result;
  }

  static async 'windows-vm-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT)
      .setAcl(request);

    // controllers carry the VHD path of the VM, e.g. C:\ClusterStorage\Volume2\vm.vhdx
    let servers = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: 'windows',
          subsystem: 'server',
          item_id: topologyRequest.item_id || undefined,
          children: {
            _child: {
              subsystem: In(['vm', 'controller', 'fixed_disk']),
            }
          }
        }, relations: {
          children: {
            _child: {
              mappings: true,
              properties: true,
              parents: true
            }
          },
        }
      })
    );

    let wwnMapping: { [wwn: string]: string[]; } = {};
    const serverItems: TopologyItem[] = [];

    for (const server of servers) {
      const children = server.children.map(relation => relation._child).filter(Boolean);

      const prefix = `${server.item_id}_`;
      const disksByKey = new Map<string, ObjectItem>();
      for (const disk of children.filter(child => child.subsystem === 'fixed_disk' && child.item_id.startsWith(prefix))) {
        disksByKey.set(disk.item_id.slice(prefix.length).toLowerCase(), disk);
      }

      const vms = children.filter(child => child.subsystem === 'vm');
      const vmIds = new Set(vms.map(vm => vm.item_id));

      const vmDisks: { [vmId: string]: Set<string>; } = {};
      const usedDisks = new Map<string, ObjectItem>();
      for (const controller of children.filter(child => child.subsystem === 'controller')) {
        const vmId = controller.parents.find(relation => vmIds.has(relation.parent))?.parent;
        const path = controller.properties.find(property => property.property_name === 'Path')?.property_value;
        const disk = vmId && path ? disksByKey.get(Topology.windowsVhdDiskKey(path)) : undefined;
        if (!disk) {
          continue;
        }

        usedDisks.set(disk.item_id, disk);
        (vmDisks[vmId] ??= new Set()).add(disk.item_id);
      }

      if (vms.length === 0) {
        continue;
      }

      for (const vmId in vmDisks) {
        for (const diskId of vmDisks[vmId]) {
          builder.addConnection(vmId, diskId, 'vm', 'disk');
        }
      }

      for (const disk of usedDisks.values()) {
        for (const mapping of disk.mappings) {
          (wwnMapping[mapping.wwn] ??= []).push(disk.item_id);
        }
      }

      serverItems.push(
        createTopologyItemBuilder(server.label, server.item_id)
          .withUrl(new URL().generateFromObject(server))
          .addGroup({
            label: 'VM',
            type: 'vm',
            children: vms.map(vm => createTopologyItemBuilder(vm.label, vm.item_id, true)
              .withUrl(new URL().generateFromObject(vm))
              .build())
          })
          .addGroup({
            label: 'Disk',
            type: 'disk',
            children: [...usedDisks.values()].map(disk => createTopologyItemBuilder(disk.label, disk.item_id, true)
              .withUrl(new URL().generateFromObject(disk))
              .build())
          })
          .build()
      );
    }

    const [storageItems, connections] = await this.handleStorageVolumes('disk', Object.keys(wwnMapping), wwnMapping);
    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder.addGroup('Server', 'server', serverItems);

    if (storageItems.length > 0) {
      builder
        .addGroup('Storage', 'volume', storageItems)
        .setOrder([['server'], ['volume']]);
    } else {
      builder.setOrder([['server']]);
    }

    // the UI bridges connections through hidden types, so hiding disks draws VM -> storage
    builder.setLayouts([
      { label: 'VM - Storage', excludeTypes: ['disk'], default: true },
      { label: 'VM - Disk - Storage', excludeTypes: [] },
    ], { overview: false, all: false });

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'proxmox-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let item: ObjectItem = undefined;
    let nodeIds: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          parents: {
            _parent: true
          },
          children: {
            _child: true
          }
        }
      });
      if (item.subsystem === 'node') {
        nodeIds = [item.item_id];
      } else if (item.subsystem === 'vm' || item.subsystem === 'lxc' || item.subsystem === 'storage') {
        nodeIds = item.parents.filter(relation => relation._parent?.subsystem === 'node').map((relation) => relation._parent.item_id);
      } else if (item.subsystem === 'cluster') {
        nodeIds = item.children.filter(relation => relation._child?.subsystem === 'node').map((relation) => relation._child.item_id);
      }
    }

    const nodeItems: TopologyItem[] = [];

    let nodes = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: 'proxmox',
          subsystem: 'node',
          item_id: nodeIds ? Any(nodeIds) : undefined,
          children: {
            _child: {
              subsystem: In(['vm', 'lxc']),
            }
          }
        }, relations: {
          children: {
            _child: {
              children: true
            }
          },
        }
      })
    );

    let diskIds: Set<string> = new Set();
    let vmDisk: { [diskId: string]: string[]; } = {};
    let nodeBuilderMapping: { [nodeId: string]: TopologyItemBuilder; } = {};
    for (const node of nodes) {
      const nodeBuilder = createTopologyItemBuilder(node.label, node.item_id)
        .withUrl(new URL().generateFromObject(node));

      let vmItems: TopologyItem[] = [];

      for (const relation of node.children) {
        const vm = relation._child;

        if (!vm) continue;

        if (item && ((item.subsystem === 'vm' && vm.subsystem === 'vm' && vm.item_id !== item.item_id)
          || (item.subsystem === 'lxc' && vm.subsystem === 'lxc' && vm.item_id !== item.item_id))) {
          continue;
        }

        const subsysLabel = vm.subsystem === 'vm' ? 'VM' : 'LXC';

        if (vm.children) {
          vmItems.push(
            createTopologyItemBuilder(`${subsysLabel} ${vm.label}`, vm.item_id, true)
              .withUrl(new URL().generateFromObject(vm))
              .build()
          );

          for (const vmChildRelation of vm.children) {
            if (vmDisk[vmChildRelation.child]) {
              vmDisk[vmChildRelation.child].push(vm.item_id);
            } else {
              vmDisk[vmChildRelation.child] = [vm.item_id];
            }
            diskIds.add(vmChildRelation.child);
          }
        }
      }

      nodeBuilder.addGroup({
        label: 'VM/LXC',
        type: 'vm',
        children: vmItems
      });

      nodeBuilderMapping[node.item_id] = nodeBuilder;
    }

    const storages = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: 'proxmox',
          subsystem: 'storage',
          children: {
            _child: {
              item_id: In([...diskIds])
            }
          },
          parents: {
            _parent: {
              subsystem: 'node'
            }
          }
        }, relations: {
          children: {
            _child: true
          },
          mappings: true,
          parents: {
            _parent: true
          }
        }
      })
    );

    let wwnMapping: { [wwn: string]: string; } = {};
    let nodeStorages: { [nodeId: string]: TopologyItem[]; } = {};
    for (const storage of storages) {

      if (item && item.subsystem === 'storage' && storage.item_id !== item.item_id) {
        continue;
      }

      const nodeId = storage.parents[0]?._parent?.item_id;
      if (!nodeId) continue;

      if (!nodeStorages[nodeId]) {
        nodeStorages[nodeId] = [];
      }

      const storageBuilder = createTopologyItemBuilder(storage.label, storage.item_id)
        .withUrl(new URL().generateFromObject(storage));

      if (!storage.mappings) continue;

      for (const relation of storage.children) {
        const disk = relation._child;

        if (vmDisk[disk.item_id]) {
          storageBuilder.addChild(
            createTopologyItemBuilder(disk.label, disk.item_id, true)
              .build()
          );

          for (const vmId of vmDisk[disk.item_id]) {
            builder.addConnection(
              vmId,
              disk.item_id,
              'vm',
              'disk',
            );
          }

          for (const mapping of storage.mappings) {
            wwnMapping[mapping.wwn] = disk.item_id;
          }
        }
      }

      nodeStorages[nodeId].push(
        storageBuilder.build()
      );
    }

    for (const node in nodeStorages) {
      if (nodeBuilderMapping[node]) {
        nodeBuilderMapping[node].addGroup({
          label: 'Storage',
          type: 'disk',
          children: nodeStorages[node]
        });
        nodeItems.push(
          nodeBuilderMapping[node].build()
        );
      }
    }

    const [storageItems, connections] = await this.handleStorageVolumes('disk', Object.keys(wwnMapping), wwnMapping);
    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder
      .addGroup('Node', 'host', nodeItems);

    if (storageItems.length > 0) {
      builder
        .addGroup('Storage', 'volume', storageItems)
        .setOrder([['host'], ['volume']]);
    } else {
      builder.setOrder([['host']]);
    }

    if (item && ['node', 'vm', 'lxc', 'storage'].includes(item.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'server-switch-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let item: ObjectItem = undefined;
    let filterWwns: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }
      });
      if (item.subsystem === 'sanport') {
        // SAN Port side
        filterWwns = (await getDataSource().getRepository(StorageMapping).find({
          where: {
            item_id: item.item_id,
          }
        })).flatMap(m => [m.wwn.toLowerCase(), m.wwn.toUpperCase()]);
      }
    }

    const serverItems: TopologyItem[] = [];
    const switchItems: TopologyItem[] = [];

    const serverSpHwTypes = (await getDataSource().getRepository(HwType).findBy({ class: 'serversp' }))
      .map(h => h.hw_type);
    let servers = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: In(['vmware', 'power', 'windows', ...serverSpHwTypes]),
          subsystem: In(['esxi', 'server', 'device']),
          children: {
            _child: {
              subsystem: In(['fibrechannel', 'fiber', 'fc']),
              mappings: filterWwns ? {
                wwn: Any(filterWwns)
              } : undefined
            }
          },
        },
        relations: {
          children: {
            _child: {
              mappings: true,
            }
          }
        }
      }));

    let wwns: string[] = [];

    let serverWwns: string[] = [];
    for (const server of servers.filter(s => !serverSpHwTypes.includes(s.hw_type))) {
      for (const relation of server.children) {
        const wwn = relation._child.mappings[0]?.wwn?.toUpperCase().replaceAll(":", "");
        if (wwn) {
          serverWwns.push(wwn);
        }
      }
    }

    for (const server of servers) {
      server.children = server.children.filter(relation => relation._child.mappings[0] !== undefined); // filter out ports without WWN

      if (server.children.length === 0) {
        continue; // skip servers without any ports with WWN
      }

      const serverBuilder = createTopologyItemBuilder(server.label, server.item_id);

      if (serverSpHwTypes.includes(server.hw_type) && server.children.find(r => r._child.mappings[0]?.wwn && serverWwns.includes(r._child.mappings[0].wwn.toUpperCase())) !== undefined) {
        continue; // skip server SP if it has a port with same WWN as main server to avoid duplicates in topology
      }

      for (const relation of server.children) {
        const item = relation._child;
        if (!item) continue;

        const wwn = relation._child.mappings[0]?.wwn?.toUpperCase().replaceAll(":", "");
        if (!wwn) continue;

        wwns.push(wwn);

        serverBuilder.addChild(
          createTopologyItemBuilder(item.label, item.item_id, true)
            .withWwn(wwn)
            .build()
        );
      }

      serverItems.push(
        serverBuilder
          .withUrl(new URL().generateFromObject(server))
          .build()
      );
    }

    let [switchDevices, switchWwnConnections, switchWwnsTarget, switchWwnsSource] = await this.handleSanSwitches('server', wwns);
    wwns.push(...switchWwnsSource);

    for (const switchDevice of switchDevices) {
      // filter ports without connections
      switchDevice.children = switchDevice.children.filter((child) => {
        return child.wwn && wwns.includes(child.wwn);
      });

      if (switchDevice.children.length > 0) {
        const switchBuilder = createTopologyItemBuilder(switchDevice.label, switchDevice.id);

        for (const port of switchDevice.children) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.id, true)
              .withUrl(port.url)
              .withWwn(port.wwn)
              .build()
          );
        }

        switchItems.push(
          switchBuilder
            .withUrl(switchDevice.url)
            .build()
        );
      }
    }

    // filter connections
    switchWwnConnections = switchWwnConnections.filter((conn) => {
      return conn.sourceWwn && conn.destinationWwn && wwns.includes(conn.sourceWwn) && wwns.includes(conn.destinationWwn);
    });

    for (const connection of switchWwnConnections) {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    }

    builder
      .addGroup('Server', 'server', serverItems)
      .addGroup('Switch', 'san', switchItems)
      .setOrder([['server'], ['san']]);

    if (['switch', 'sanport'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };

  }

  static async 'vmware-rdm-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const vcenterItems = [] as TopologyItem[];

    let item: ObjectItem = undefined;
    let vmIds: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          parents: {
            _parent: true
          },
          children: {
            _child: true
          }
        }
      });
      if (item.subsystem === 'vm') {
        vmIds = [item.item_id];
      } else if (item.subsystem === 'cluster' || item.subsystem === 'vcenter') {
        vmIds = item.children.filter(relation => relation._child?.subsystem === 'vm').map((relation) => relation._child.item_id);
      }
    }

    const vms = await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: vmIds ? Any(vmIds) : undefined,
        subsystem: 'vm',
        hw_type: 'vmware',
        parents: {
          _parent: {
            subsystem: In(['cluster', 'vcenter']),
          }
        }
      }, relations: {
        mappings: true,
        parents: {
          _parent: true
        }
      }
    });

    const mapping: { [volumeId: string]: string[]; } = {};
    const vmMapping: { [vmId: string]: string[]; } = {};
    for (const vm of vms) {
      vmMapping[vm.item_id] = [];
      for (const m of vm.mappings) {
        if (!mapping[m.wwn]) {
          mapping[m.wwn] = [];
        }
        mapping[m.wwn].push(vm.item_id);
        vmMapping[vm.item_id].push(m.wwn);
      }
    }

    const [storageItems, connections] = await this.handleStorageVolumes('vm', Object.keys(mapping), mapping);

    let vCenterMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};
    let clusterMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};
    let vCenterClusters: { [vcenterId: string]: string[]; } = {};

    for (const vm of vms) {
      if (connections.findIndex(conn => conn.destinationWwn === vm.item_id) !== -1) {

        const vcenter = vm.parents.find(relation => relation._parent?.subsystem === 'vcenter')?._parent;
        if (!vcenter) continue;
        if (vCenterMappingBuilder[vcenter.item_id] === undefined) {
          vCenterMappingBuilder[vcenter.item_id] = createTopologyItemBuilder(vcenter.label, vcenter.item_id)
            .withUrl(new URL().generateFromObject(vcenter));
          vCenterClusters[vcenter.item_id] = [];
        }

        const cluster = vm.parents.find(relation => relation._parent?.subsystem === 'cluster')?._parent;
        if (!cluster) continue;
        if (clusterMappingBuilder[cluster.item_id] === undefined) {
          clusterMappingBuilder[cluster.item_id] = createTopologyItemBuilder(cluster.label, cluster.item_id);
          vCenterClusters[vcenter.item_id].push(cluster.item_id);
        }

        clusterMappingBuilder[cluster.item_id].addChild(
          createTopologyItemBuilder(vm.label, vm.item_id, true)
            .withUrl(new URL().generateFromObject(vm))
            .build()
        );
      }
    }

    for (const vCenterId in vCenterMappingBuilder) {
      let clusterItems: TopologyItem[] = [];
      const clusterIds = vCenterClusters[vCenterId];
      for (const clusterId of clusterIds) {
        clusterItems.push(
          clusterMappingBuilder[clusterId].build()
        );
      }

      vCenterMappingBuilder[vCenterId].addChildren(clusterItems);

      vcenterItems.push(
        vCenterMappingBuilder[vCenterId].build()
      );
    }

    if (storageItems.length > 0) {
      for (const connection of connections) {
        builder.addConnection(connection.sourceWwn, connection.destinationWwn, connection.sourceType, connection.destinationType, connection.percent, connection.isWwn);
      }
    }

    builder
      .addGroup('vCenter', 'vm', vcenterItems)
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['vm'], ['volume']]);

    builder.setExclude([Mode.PARENT, Mode.CUSTOM]);

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'vmware-esxi-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const esxiItems: TopologyItem[] = [];
    const switchItems: TopologyItem[] = [];

    let esxiIds: string[];
    let filterWwns: string[] = [];
    let item: ObjectItem = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          children: {
            _child: true
          }
        }
      });
      if (item.subsystem === 'esxi') {
        // ESXi side
        esxiIds = [item.item_id];
      } else if (['vcenter', 'cluster'].includes(item.subsystem)) {
        // vcenter or cluster side
        esxiIds = item.children.filter(relation => relation._child?.subsystem === 'esxi').map((relation) => relation._child.item_id);
      } else if (item.subsystem === 'device') {
        // Switch side
        filterWwns = (await getDataSource().getRepository(StorageMapping).find({
          relations: {
            _item: {
              parents: true
            }
          }, where: {
            _item: {
              parents: {
                parent: item.item_id
              }
            }
          }
        })).map(m => m.wwn);
      } else if (item.subsystem === 'sanport') {
        // SAN Port side
        filterWwns = (await getDataSource().getRepository(StorageMapping).find({
          where: {
            item_id: item.item_id,
          }
        })).map(m => m.wwn);
      }
    }

    let esxis = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          hw_type: 'vmware',
          subsystem: 'esxi',
          item_id: esxiIds ? Any(esxiIds) : undefined,
          children: {
            _child: {
              subsystem: 'fibrechannel',
              mappings: filterWwns.length > 0 ? {
                wwn: Any(filterWwns)
              } : undefined
            }
          },
        },
        relations: {
          children: {
            _child: {
              mappings: true,
            }
          }
        }
      }));

    let wwns: string[] = [];
    for (const esxi of esxis) {
      const esxiBuilder = createTopologyItemBuilder(esxi.label, esxi.item_id);

      for (const relation of esxi.children) {
        const item = relation._child;
        if (!item) continue;

        const wwn = relation._child.mappings[0]?.wwn;
        wwns.push(wwn);

        esxiBuilder.addChild(
          createTopologyItemBuilder(item.label, item.item_id, true)
            .withUrl(new URL().generateFromObject(item))
            .withWwn(wwn)
            .build()
        );
      }

      esxiItems.push(
        esxiBuilder
          .withUrl(new URL().generateFromObject(esxi))
          .build()
      );
    }

    let [switchDevices, switchWwnConnections, switchWwnsTarget, switchWwnsSource] = await this.handleSanSwitches('esxi', wwns);
    wwns.push(...switchWwnsSource);


    for (const switchDevice of switchDevices) {
      // filter ports without connections
      switchDevice.children = switchDevice.children.filter((child) => {
        return child.wwn && wwns.includes(child.wwn);
      });

      if (switchDevice.children.length > 0) {
        const switchBuilder = createTopologyItemBuilder(switchDevice.label, switchDevice.id);

        for (const port of switchDevice.children) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.id, true)
              .withUrl(port.url)
              .withWwn(port.wwn)
              .build()
          );
        }

        switchItems.push(
          switchBuilder
            .withUrl(switchDevice.url)
            .build()
        );
      }
    }

    // filter connections
    switchWwnConnections = switchWwnConnections.filter((conn) => {
      return conn.sourceWwn && conn.destinationWwn && wwns.includes(conn.sourceWwn) && wwns.includes(conn.destinationWwn);
    });

    for (const connection of switchWwnConnections) {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    }

    builder
      .addGroup('ESXi', 'esxi', esxiItems)
      .addGroup('Switch', 'san', switchItems)
      .setOrder([['esxi'], ['san']]);

    if (['esxi', 'switch', 'sanport', 'cluster', 'vcenter'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'vmware-datastore-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const vcenterItems: TopologyItem[] = [];
    let vcenters = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          subsystem: 'vcenter',
          hw_type: 'vmware',
          children: {
            _child: {
              subsystem: 'datastore'
            }
          }
        }, relations: {
          children: {
            _child: true
          }
        }
      }));

    for (const vcenter of vcenters) {
      const vcenterBuilder = createTopologyItemBuilder(vcenter.label, vcenter.item_id);

      for (const relation of vcenter.children) {
        const datastore = relation._child;
        if (!datastore) continue;

        vcenterBuilder.addChild(
          createTopologyItemBuilder(datastore.label, datastore.item_id, true)
            .withUrl(new URL().generateFromObject(datastore))
            .build()
        );
      }

      vcenterItems.push(
        vcenterBuilder
          .withUrl(new URL().generateFromObject(vcenter))
          .withChildrenLabel('Datastore')
          .build()
      );
    }

    let datastoreIds: string[] = vcenters.flatMap(i => i.children.map(r => r._child.item_id));
    let volumesIds: string[] = [];
    let datastoreMapping: { [itemId: string]: string[]; } = {};
    let wwnToId: { [wwn: string]: string; } = {};
    let properties = await getDataSource()
      .getRepository(ItemProperty)
      .findBy({
        item_id: Any(datastoreIds),
        property_name: 'disk_uids',
        property_value: Not(''),
      });
    for (const property of properties) {
      const vIds = property.property_value.toUpperCase().replace(' ', '').split(',');
      vIds.forEach(vId => {
        wwnToId[vId] = property.item_id;
      });
      volumesIds.push(...vIds);
      datastoreMapping[property.item_id] = vIds;
    }

    const [storageItems, connections] = await this.handleStorageVolumes('datastore', volumesIds, wwnToId);

    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder
      .addGroup('vCenter', 'datastore', vcenterItems)
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['datastore'], ['volume']]);

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'vmware-vm-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const vcenterItems: TopologyItem[] = [];

    let item: ObjectItem = undefined;
    let datastoreIds: string[] = [];
    let vmIds: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          parents: {
            _parent: true
          },
          children: {
            _child: true
          }
        }
      });
      if (item.subsystem === 'vm') {
        vmIds = [item.item_id];
      } else if (item.subsystem === 'cluster' || item.subsystem === 'vcenter') {
        vmIds = item.children.filter(relation => relation._child?.subsystem === 'vm').map((relation) => relation._child.item_id);
      } else if (item.subsystem === 'datastore') {
        vmIds = item.children.filter(relation => relation._child?.subsystem === 'vm').map((relation) => relation._child.item_id);
      }
    }

    let vms = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          subsystem: 'vm',
          hw_type: 'vmware',
          item_id: vmIds ? Any(vmIds) : undefined,
          parents: {
            _parent: {
              subsystem: In(['cluster', 'vcenter', 'datastore']),
            }
          }
        }, relations: {
          parents: {
            _parent: true
          }
        }
      }));

    let vCenterMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};
    let clusterMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};
    let datastoreMappingBuilder: { [itemId: string]: TopologyItemBuilder; } = {};

    let vCenterDatastores: { [vcenterId: string]: string[]; } = {};
    let vCenterClusters: { [vcenterId: string]: string[]; } = {};

    for (const vm of vms) {
      const vcenter = vm.parents.find(relation => relation._parent?.subsystem === 'vcenter')?._parent;
      if (!vcenter) continue;
      if (vCenterMappingBuilder[vcenter.item_id] === undefined) {
        vCenterMappingBuilder[vcenter.item_id] = createTopologyItemBuilder(vcenter.label, vcenter.item_id)
          .withUrl(new URL().generateFromObject(vcenter));
        vCenterDatastores[vcenter.item_id] = [];
        vCenterClusters[vcenter.item_id] = [];
      }
      const cluster = vm.parents.find(relation => relation._parent?.subsystem === 'cluster')?._parent;
      if (!cluster) continue;
      if (clusterMappingBuilder[cluster.item_id] === undefined) {
        clusterMappingBuilder[cluster.item_id] = createTopologyItemBuilder(cluster.label, cluster.item_id);
        vCenterClusters[vcenter.item_id].push(cluster.item_id);
      }
      const dastastores = vm.parents.filter(relation => relation._parent?.subsystem === 'datastore').map((relation) => relation._parent);
      for (const datastore of dastastores) {
        if (datastoreMappingBuilder[datastore.item_id] === undefined) {
          datastoreMappingBuilder[datastore.item_id] = createTopologyItemBuilder(datastore.label, datastore.item_id, true)
            .withUrl(new URL().generateFromObject(datastore));
          vCenterDatastores[vcenter.item_id].push(datastore.item_id);
          datastoreIds.push(datastore.item_id);
        }

        builder.addConnection(
          vm.item_id,
          datastore.item_id,
          'vm',
          'datastore'
        );
      }

      clusterMappingBuilder[cluster.item_id].addChild(
        createTopologyItemBuilder(vm.label, vm.item_id, true)
          .withUrl(new URL().generateFromObject(vm))
          .build()
      );
    }

    for (const vCenterId in vCenterMappingBuilder) {
      const datastoresIds = vCenterDatastores[vCenterId];
      let datastoreItems: TopologyItem[] = [];
      for (const datastoreId of datastoresIds) {
        datastoreItems.push(
          datastoreMappingBuilder[datastoreId].build()
        );
      }

      let clusterItems: TopologyItem[] = [];
      const clusterIds = vCenterClusters[vCenterId];
      for (const clusterId of clusterIds) {
        clusterItems.push(
          clusterMappingBuilder[clusterId].build()
        );
      }

      vCenterMappingBuilder[vCenterId].addGroups([{
        label: 'Cluster',
        children: clusterItems,
        type: 'vm'
      }, {
        label: 'Datastore',
        children: datastoreItems,
        type: 'datastore'
      }]);

      vcenterItems.push(
        vCenterMappingBuilder[vCenterId].build()
      );
    }

    let volumesIds: string[] = [];
    let datastoreMapping: { [itemId: string]: string[]; } = {};
    let wwnToId: { [wwn: string]: string; } = {};
    let properties = await getDataSource()
      .getRepository(ItemProperty)
      .findBy({
        item_id: Any(datastoreIds),
        property_name: 'disk_uids',
        property_value: Not(''),
      });
    for (const property of properties) {
      const vIds = property.property_value.toUpperCase().replace(' ', '').split(',');
      vIds.forEach(vId => {
        wwnToId[vId] = property.item_id;
      });
      volumesIds.push(...vIds);
      datastoreMapping[property.item_id] = vIds;
    }

    const [storageItems, connections] = await this.handleStorageVolumes('datastore', volumesIds, wwnToId);

    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder
      .addGroup('vCenter', 'vcenter', vcenterItems)
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['vcenter'], ['volume']]);

    if (['datastore', 'vm'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'ovirt-storagedomain-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT)
      .setAcl(request);

    // oVirt storage domains grouped under their datacenter. Block domains carry
    // the backing array LUN WWN in storage_mappings (target_wwns emitted by the
    // collector); match those against monitored storage-array volumes. Mirrors
    // vmware-datastore-topology but reads mappings instead of the disk_uids property.
    const dcItems: TopologyItem[] = [];
    const datacenters = await ACLCheck.filterObjectItemsWithRequest(request, await getDataSource()
      .getRepository(ObjectItem)
      .find({
        where: {
          subsystem: 'datacenter',
          hw_type: 'ovirt',
          children: {
            _child: {
              subsystem: 'storage_domain'
            }
          }
        }, relations: {
          children: {
            _child: {
              mappings: true
            }
          }
        }
      }));

    const volumesIds: string[] = [];
    const wwnToId: { [wwn: string]: string; } = {};

    for (const dc of datacenters) {
      const dcBuilder = createTopologyItemBuilder(dc.label, dc.item_id);

      for (const relation of dc.children) {
        const sd = relation._child;
        if (!sd || sd.subsystem !== 'storage_domain') continue;

        dcBuilder.addChild(
          createTopologyItemBuilder(sd.label, sd.item_id, true)
            .withUrl(new URL().generateFromObject(sd))
            .build()
        );

        for (const m of sd.mappings || []) {
          if (!m.wwn) continue;
          wwnToId[m.wwn] = sd.item_id;
          volumesIds.push(m.wwn);
        }
      }

      dcItems.push(
        dcBuilder
          .withUrl(new URL().generateFromObject(dc))
          .withChildrenLabel('Storage Domain')
          .build()
      );
    }

    const [storageItems, connections] = await this.handleStorageVolumes('storage_domain', volumesIds, wwnToId);

    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder
      .addGroup('Datacenter', 'storage_domain', dcItems)
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['storage_domain'], ['volume']]);

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'ovirt-vm-disk-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    // VM → disk → storage domain → volume. The whole chain hangs off the disk
    // item: the collector gives every disk its vm / storage_domain / cluster /
    // datacenter parents, and block storage domains carry the backing array LUN
    // in storage_mappings (target_wwns from the REST API). Direct-LUN (RDM)
    // disks are not in the DWH — they carry the WWN on the VM itself and show up
    // in the "VM - Storage" topology instead, which is what separates the two.
    const builder = createTopologyBuilder()
      // one more column than the other oVirt topologies (every disk is an item),
      // so the default 100 would flag even a mid-size engine as over the limit
      .setLimit(250)
      .setAcl(request);

    const objectItems = getDataSource().getRepository(ObjectItem);

    const item = topologyRequest.item_id
      ? await objectItems.findOneBy({ item_id: topologyRequest.item_id })
      : undefined;

    // Every scope except a single disk is "disks having X as a parent" —
    // datacenter, cluster, storage_domain and vm are all disk parents. Resolved
    // as ids first: a relation filter in the main query would also strip the
    // other parents from the loaded items.
    let diskIds: string[] = undefined;
    if (item) {
      diskIds = item.subsystem === 'disk'
        ? [item.item_id]
        : (await objectItems.find({
          where: {
            hw_type: 'ovirt',
            subsystem: 'disk',
            parents: { parent: item.item_id }
          }, relations: {
            parents: true
          }
        })).map(disk => disk.item_id);
    }

    const disks = diskIds && diskIds.length === 0
      ? []
      : await ACLCheck.filterObjectItemsWithRequest(request, await objectItems.find({
        where: {
          hw_type: 'ovirt',
          subsystem: 'disk',
          item_id: diskIds ? Any(diskIds) : undefined
        }, relations: {
          parents: {
            _parent: true
          }
        }
      }));

    const diskItems: TopologyItem[] = [];
    const datacenterBuilders: { [itemId: string]: TopologyItemBuilder; } = {};
    const vmIds = new Set<string>();
    const storageDomains: { [itemId: string]: ObjectItem; } = {};

    for (const disk of disks) {
      const parents = disk.parents.map(relation => relation._parent).filter(Boolean);
      const storageDomain = parents.find(parent => parent.subsystem === 'storage_domain');
      if (!storageDomain) continue; // no domain, no chain to the array

      const vm = parents.find(parent => parent.subsystem === 'vm');
      const datacenter = parents.find(parent => parent.subsystem === 'datacenter');

      if (vm) {
        vmIds.add(vm.item_id);
      }

      // disk column — flat leaves, no per-VM wrapper: a synthetic wrapper id has
      // no ObjectItem to rate, so ACL would drop the whole box (and its disks)
      // for non-admins and cut the chain. The vm → disk connections carry the
      // association anyway.
      diskItems.push(
        createTopologyItemBuilder(disk.label, disk.item_id, true)
          .withUrl(new URL().generateFromObject(disk))
          .build()
      );

      // storage domain column, grouped by datacenter (mirrors ovirt-storagedomain-topology)
      if (!storageDomains[storageDomain.item_id]) {
        storageDomains[storageDomain.item_id] = storageDomain;
        const datacenterId = datacenter ? datacenter.item_id : 'ovirt-unassigned-storage-domain';
        if (!datacenterBuilders[datacenterId]) {
          datacenterBuilders[datacenterId] = createTopologyItemBuilder(datacenter ? datacenter.label : 'Unassigned', datacenterId)
            .withChildrenLabel('Storage Domain');
          if (datacenter) {
            datacenterBuilders[datacenterId].withUrl(new URL().generateFromObject(datacenter));
          }
        }
        datacenterBuilders[datacenterId].addChild(
          createTopologyItemBuilder(storageDomain.label, storageDomain.item_id, true)
            .withUrl(new URL().generateFromObject(storageDomain))
            .build()
        );
      }

      if (vm) {
        builder.addConnection(vm.item_id, disk.item_id, 'vm', 'disk');
      }
      builder.addConnection(disk.item_id, storageDomain.item_id, 'disk', 'storage_domain');
    }

    // VM column, grouped by cluster. The cluster is read from the VM item, not
    // from the disk: the collector derives a disk's cluster/host parents from
    // the host the VM currently runs on, so disks of a powered-off VM have
    // neither and their VM would end up under "Unassigned".
    const clusterBuilders: { [itemId: string]: TopologyItemBuilder; } = {};
    if (vmIds.size > 0) {
      const vms = await ACLCheck.filterObjectItemsWithRequest(request, await objectItems.find({
        where: {
          item_id: Any([...vmIds])
        }, relations: {
          parents: {
            _parent: true
          }
        }
      }));

      for (const vm of vms) {
        const cluster = vm.parents
          .map(relation => relation._parent)
          .filter(Boolean)
          .find(parent => parent.subsystem === 'cluster');
        const clusterId = cluster ? cluster.item_id : 'ovirt-unassigned-vm';
        if (!clusterBuilders[clusterId]) {
          clusterBuilders[clusterId] = createTopologyItemBuilder(cluster ? cluster.label : 'Unassigned', clusterId)
            .withChildrenLabel('VM');
          if (cluster) {
            clusterBuilders[clusterId].withUrl(new URL().generateFromObject(cluster));
          }
        }
        clusterBuilders[clusterId].addChild(
          createTopologyItemBuilder(vm.label, vm.item_id, true)
            .withUrl(new URL().generateFromObject(vm))
            .build()
        );
      }
    }

    // array LUNs behind the block storage domains; file domains (NFS/Gluster)
    // and engines without REST credentials simply have no mappings and the
    // chain ends at the storage domain
    const volumesIds: string[] = [];
    const wwnToId: { [wwn: string]: string; } = {};
    if (Object.keys(storageDomains).length > 0) {
      const domainsWithMappings = await objectItems.find({
        where: {
          item_id: Any(Object.keys(storageDomains))
        }, relations: {
          mappings: true
        }
      });
      for (const storageDomain of domainsWithMappings) {
        for (const mapping of storageDomain.mappings || []) {
          if (!mapping.wwn) continue;
          wwnToId[mapping.wwn] = storageDomain.item_id;
          volumesIds.push(mapping.wwn);
        }
      }
    }

    let storageItems: TopologyItem[] = [];
    if (volumesIds.length > 0) {
      const [items, connections] = await this.handleStorageVolumes('storage_domain', volumesIds, wwnToId);
      storageItems = items;

      connections.forEach(connection => {
        builder.addConnection(
          connection.sourceWwn,
          connection.destinationWwn,
          connection.sourceType,
          connection.destinationType,
          connection.percent,
          connection.isWwn
        );
      });
    }

    builder
      .addGroup('Cluster', 'vm', Object.values(clusterBuilders))
      .addGroup('Disk', 'disk', diskItems)
      .addGroup('Datacenter', 'storage_domain', Object.values(datacenterBuilders))
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['vm'], ['disk'], ['storage_domain'], ['volume']]);

    if (['vm', 'disk', 'storage_domain'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'ovirt-host-storage-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    // Storage domain → host → volume. Everything comes from /hosts/{id}/storage:
    // the collector puts every LUN WWID a host sees on the host item and turns
    // the domains those LUNs back into the host's storage_domain parents. The
    // host sits in the middle because it is the one item both sides connect to
    // — a domain LUN reads domain → host → volume, a direct-LUN/RDM (or a LUN
    // merely presented to the host) simply has no domain on its left.
    // oVirt exposes no HBA WWPN, so the host is matched to the array by LUN —
    // which is also why there is no host ↔ SAN switch view the way VMware has
    // one for ESXi.
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT)
      .setAcl(request);

    const objectItems = getDataSource().getRepository(ObjectItem);

    const item = topologyRequest.item_id
      ? await objectItems.findOneBy({ item_id: topologyRequest.item_id })
      : undefined;

    // cluster, datacenter and storage_domain are all host parents, so one
    // filter covers every scope but the host itself. Ids first — a relation
    // filter in the main query would strip the other parents from the results.
    let hostIds: string[] = undefined;
    if (item) {
      hostIds = item.subsystem === 'host'
        ? [item.item_id]
        : (await objectItems.find({
          where: {
            hw_type: 'ovirt',
            subsystem: 'host',
            parents: { parent: item.item_id }
          }, relations: {
            parents: true
          }
        })).map(host => host.item_id);
    }

    const hosts = hostIds && hostIds.length === 0
      ? []
      : await ACLCheck.filterObjectItemsWithRequest(request, await objectItems.find({
        where: {
          hw_type: 'ovirt',
          subsystem: 'host',
          item_id: hostIds ? Any(hostIds) : undefined
        }, relations: {
          parents: {
            _parent: true
          },
          mappings: true
        }
      }));

    const clusterBuilders: { [itemId: string]: TopologyItemBuilder; } = {};
    const storageDomainIds = new Set<string>();

    for (const host of hosts) {
      const parents = host.parents.map(relation => relation._parent).filter(Boolean);
      const cluster = parents.find(parent => parent.subsystem === 'cluster');
      const clusterId = cluster ? cluster.item_id : 'ovirt-unassigned-host';

      if (!clusterBuilders[clusterId]) {
        clusterBuilders[clusterId] = createTopologyItemBuilder(cluster ? cluster.label : 'Unassigned', clusterId)
          .withChildrenLabel('Host');
        if (cluster) {
          clusterBuilders[clusterId].withUrl(new URL().generateFromObject(cluster));
        }
      }
      clusterBuilders[clusterId].addChild(
        createTopologyItemBuilder(host.label, host.item_id, true)
          .withUrl(new URL().generateFromObject(host))
          .build()
      );

      for (const storageDomain of parents.filter(parent => parent.subsystem === 'storage_domain')) {
        storageDomainIds.add(storageDomain.item_id);
        builder.addConnection(host.item_id, storageDomain.item_id, 'host', 'storage_domain');
      }
    }

    // storage domain column, grouped by datacenter (mirrors the other oVirt views)
    const datacenterBuilders: { [itemId: string]: TopologyItemBuilder; } = {};
    const wwnToId: { [wwn: string]: string | string[]; } = {};
    const volumesIds: string[] = [];

    if (storageDomainIds.size > 0) {
      const storageDomains = await objectItems.find({
        where: {
          item_id: Any([...storageDomainIds])
        }, relations: {
          parents: {
            _parent: true
          },
          mappings: true
        }
      });

      for (const storageDomain of storageDomains) {
        const datacenter = storageDomain.parents
          .map(relation => relation._parent)
          .filter(Boolean)
          .find(parent => parent.subsystem === 'datacenter');
        const datacenterId = datacenter ? datacenter.item_id : 'ovirt-unassigned-storage-domain';

        if (!datacenterBuilders[datacenterId]) {
          datacenterBuilders[datacenterId] = createTopologyItemBuilder(datacenter ? datacenter.label : 'Unassigned', datacenterId)
            .withChildrenLabel('Storage Domain');
          if (datacenter) {
            datacenterBuilders[datacenterId].withUrl(new URL().generateFromObject(datacenter));
          }
        }
        datacenterBuilders[datacenterId].addChild(
          createTopologyItemBuilder(storageDomain.label, storageDomain.item_id, true)
            .withUrl(new URL().generateFromObject(storageDomain))
            .build()
        );
      }
    }

    // Volumes always attach to the host, never to the storage domain: the
    // renderer only draws edges between neighbouring layers, so with the host
    // in the middle both a domain LUN (domain → host → volume) and a
    // direct-LUN/RDM (host → volume, no domain) stay drawable. Routing domain
    // LUNs straight to the domain would skip the host layer and blow up
    // processApiData.
    for (const host of hosts) {
      for (const mapping of host.mappings || []) {
        if (!mapping.wwn) continue;
        const known = wwnToId[mapping.wwn];
        wwnToId[mapping.wwn] = known
          ? [...(Array.isArray(known) ? known : [known]), host.item_id]
          : host.item_id;
        volumesIds.push(mapping.wwn);
      }
    }

    let storageItems: TopologyItem[] = [];
    if (volumesIds.length > 0) {
      const [items, connections] = await this.handleStorageVolumes('host', volumesIds, wwnToId);
      storageItems = items;

      connections.forEach(connection => {
        builder.addConnection(
          connection.sourceWwn,
          connection.destinationWwn,
          connection.sourceType,
          connection.destinationType,
          connection.percent,
          connection.isWwn
        );
      });
    }

    builder
      .addGroup('Datacenter', 'storage_domain', Object.values(datacenterBuilders))
      .addGroup('Cluster', 'host', Object.values(clusterBuilders))
      .addGroup('Volume', 'volume', storageItems)
      .setOrder([['storage_domain'], ['host'], ['volume']]);

    if (['host', 'storage_domain'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'storage-vm-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT)
      .setAcl(request);

    const virtItems: TopologyItem[] = [];

    let item: ObjectItem = undefined;
    let lunIdFilter: string[] = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: topologyRequest.item_id });
      if (['device', 'pool', 'volume'].includes(item?.subsystem)) {
        const itemWithMappings = await getDataSource().getRepository(ObjectItem).find({
          where: {
            subsystem: 'volume',
            item_id: item.subsystem === 'volume' ? topologyRequest.item_id : undefined,
            parents: ['pool', 'device'].includes(item.subsystem) ? { parent: item.item_id } : undefined
          }, relations: {
            mappings: true,
            properties: true, // tmp
            parents: ['pool', 'device'].includes(item.subsystem) ? true : undefined
          }
        });
        lunIdFilter = [...itemWithMappings.flatMap(i => i.mappings.map(m => m.wwn)), itemWithMappings.flatMap(i => i.properties.find(p => p.property_name === 'lun_id')?.property_value)].flat().filter(Boolean);
      }
    }

    // When the topology is opened from a virtualization technology (e.g. oVirt)
    // the request carries its hw_type; scope the VM side to it so one technology
    // does not show another's VMs. Storage-side callers (Storage - Server/VM on a
    // volume) pass a storage hw_type and must keep the cross-technology view.
    let vmHwType: string = undefined;
    if (topologyRequest.hw_type) {
      const reqHwType = await getDataSource().getRepository(HwType).findOneBy({ hw_type: topologyRequest.hw_type });
      if (reqHwType?.class === 'virtualization') {
        vmHwType = topologyRequest.hw_type;
      }
    }

    const osAgentHwTypes = ['linux', 'windows'];

    let items = (await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: item?.subsystem === 'vm' ? item.item_id : undefined,
        hw_type: vmHwType ? In([vmHwType, ...osAgentHwTypes]) : undefined,
        subsystem: In(['node', 'host', 'server', 'vm', 'ec2']),
        hw_type_entity: {
          class: 'virtualization'
        }
      }, relations: {
        hw_type_entity: true,
        agent_host: true,
        parents: {
          _parent: true
        },
        mappings: true
      }
    }));

    // Windows reports its WWNs on the fixed_disk children, not on the server itself
    const windowsServers = items.filter(i => i.hw_type === 'windows' && i.subsystem === 'server');
    if (windowsServers.length > 0) {
      const windowsDisks = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: 'windows',
          subsystem: 'fixed_disk',
          parents: {
            parent: Any(windowsServers.map(i => i.item_id))
          }
        }, relations: {
          parents: true,
          mappings: true
        }
      });
      for (const server of windowsServers) {
        const diskMappings = windowsDisks
          .filter(disk => disk.parents.some(p => p.parent === server.item_id))
          .flatMap(disk => disk.mappings);
        server.mappings = [...server.mappings, ...diskMappings];
      }
    }

    if (vmHwType) {
      const agentItems = items.filter(i => osAgentHwTypes.includes(i.hw_type) && i.agent_host && i.mappings.length > 0);
      const itemIds = new Set(items.filter(i => i.hw_type === vmHwType).map(i => i.item_id));
      items = [...items.filter(i => i.hw_type === vmHwType), ...agentItems.filter(i => itemIds.has(i.agent_host.item_id))];
    }


    let parentsMapping: { [itemId: string]: string; } = {};
    let parents: { [itemId: string]: TopologyItemBuilder; } = {
      'os-agent': createTopologyItemBuilder('OS Agent', 'os-agent').withChildrenLabel('VM'),
      'unassigned-vm': createTopologyItemBuilder('Unassigned', 'unassigned-vm').withChildrenLabel('VM'),
    };

    items.forEach(i => {
      if (['server', 'host', 'node'].includes(i.subsystem) && !osAgentHwTypes.includes(i.hw_type)) {
        const serverFakeId = i.item_id + "-parent";
        parents[serverFakeId] = createTopologyItemBuilder(i.label, serverFakeId).withChildrenLabel('VM');
        parentsMapping[i.item_id] = serverFakeId;
      } else if (i.hw_type === 'windows' && i.subsystem === 'vm') {
        // Hyper-V node box holds its VMs and the node itself (as 'Server' instead of under OS Agent)
        const server = i.parents.find(p => p._parent?.subsystem === 'server')?._parent;
        if (server) {
          const serverFakeId = server.item_id + "-parent";
          parents[serverFakeId] ??= createTopologyItemBuilder(server.label, serverFakeId).withChildrenLabel('VM');
          parentsMapping[i.item_id] = serverFakeId;
          if (!items.find(s => s.item_id === server.item_id)?.agent_host) {
            parentsMapping[server.item_id] = serverFakeId;
          }
        }
      } else {
        for (const parent of i.parents.filter(p => ['server', 'node', 'host', 'esxi'].includes(p._parent?.subsystem))) {
          if (!parents[parent._parent.item_id]) {
            parents[parent._parent.item_id] = createTopologyItemBuilder(parent._parent.label, parent._parent.item_id).withChildrenLabel('VM');
          }
          parentsMapping[i.item_id] = parent._parent.item_id;
        }
      }
    });

    let wwns: string[] = [];
    let wwnMapping: { [lunId: string]: string[]; } = {};

    // Items are walked twice below — once for volumes derived from a datastore
    // or storage domain, once for their own storage_mappings — and some appear
    // in both passes (a VM with an RDM, an oVirt host seeing its domain's LUN).
    // Both the wwn map and the parent boxes therefore have to be idempotent,
    // otherwise the item shows up twice and its volume edge is drawn twice.
    const placed = new Set<string>();
    const mapWwnToItem = (wwn: string, itemId: string) => {
      if (!wwnMapping[wwn]) {
        wwnMapping[wwn] = [itemId];
      } else if (!wwnMapping[wwn].includes(itemId)) {
        wwnMapping[wwn].push(itemId);
      }
    };

    let agentMapped: { [itemId: string]: string[]; } = {};
    for (const item of items.filter(i => osAgentHwTypes.includes(i.hw_type) && i.agent_host && i.mappings.length > 0)) {
      agentMapped[item.agent_host.item_id] = item.mappings.map(m => m.wwn);
    }

    // vmware datastore volume ids
    const vmToVolumeIds: { [vmId: string]: string[]; } = {};
    const vmwareVmIds = items.filter(i => i.hw_type === 'vmware').map(i => i.item_id);
    const vmWithDatastores = await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: Any(vmwareVmIds),
        parents: {
          _parent: {
            subsystem: 'datastore',
            properties: {
              property_name: 'disk_uids',
              property_value: Not('')
            }
          }
        }
      }, relations: {
        parents: {
          _parent: {
            properties: true
          }
        }
      }
    });
    for (const vm of vmWithDatastores) {
      const lunIds = new Set();
      for (const datastore of vm.parents) {
        for (const property of datastore._parent?.properties) {
          const vIds = property.property_value.toUpperCase().replace(' ', '').split(',');
          vIds.forEach(vId => lunIds.add(vId));
        }
      }
      vmToVolumeIds[vm.item_id] = Array.from(lunIds) as string[];
    }

    // ovirt/xenserver storage
    const storageVmIds = items.filter(i => ['ovirt', 'xenserver'].includes(i.hw_type)).map(i => i.item_id);
    const vmWithStorages = await getDataSource().getRepository(ObjectItem).find({
      where: {
        item_id: Any(storageVmIds),
        parents: {
          _parent: {
            subsystem: In(['storage_domain', 'storage']),
          }
        }
      }, relations: {
        parents: {
          _parent: {
            mappings: true
          }
        }
      }
    });
    for (const vm of vmWithStorages) {
      const lunIds = new Set();
      for (const relation of vm.parents) {
        const swwns = relation._parent?.mappings?.map(m => m.wwn);
        if (swwns) {
          swwns.forEach(vId => lunIds.add(vId));
        }
      }
      vmToVolumeIds[vm.item_id] = Array.from(lunIds) as string[];
    }

    const isHypervVm = (i: ObjectItem) => i.hw_type === 'windows' && i.subsystem === 'vm';
    Object.assign(vmToVolumeIds, await this.windowsVmVolumeIds(items.filter(isHypervVm)));

    for (const item of items.filter(i => ['vmware', 'ovirt', 'xenserver'].includes(i.hw_type) || isHypervVm(i))) {
      const volumeIds = vmToVolumeIds[item.item_id] || [];
      if (volumeIds.length > 0 || agentMapped[item.item_id]) {
        if (volumeIds.length > 0) {

          wwns.push(...volumeIds);

          volumeIds.forEach(vId => mapWwnToItem(vId, item.item_id));
        }

        const parentId = parentsMapping[item.item_id] || 'unassigned-vm';
        parents[parentId].addChild(
          createTopologyItemBuilder(item.label, item.item_id, true)
            .withUrl(new URL().generateFromObject(item))
            .build()
        );
        parents[parentId].withChildrenLabel('VM');
        placed.add(item.item_id);
      }
    }


    for (const item of items.filter(i => i.mappings.length > 0 || agentMapped[i.item_id])) {
      if (item.mappings.length > 0) {
        wwns.push(...item.mappings.map(m => m.wwn));
      }

      item.mappings.forEach(m => {
        mapWwnToItem(m.wwn, item.agent_host?.item_id ? item.agent_host?.item_id : item.item_id);
      });

      // an item can reach this loop through its own mappings after the loop
      // above already placed it for volumes derived from its datastore or
      // storage domain (a VM with an RDM, an oVirt host) — adding it twice
      // yields a duplicate child id and a duplicate volume connection
      if (placed.has(item.item_id)) {
        continue;
      }

      if (parentsMapping[item.item_id]) {
        parents[parentsMapping[item.item_id]].addChild(
          createTopologyItemBuilder(['server', 'host', 'node'].includes(item.subsystem) ? `Server` : item.label, item.item_id, true)
            .withChildrenLabel("VM")
            .withUrl(new URL().generateFromObject(item))
            .build()
        );
      } else if (osAgentHwTypes.includes(item.hw_type) && !item.agent_host && !vmHwType) {
        // without mapping
        parents['os-agent'].addChild(
          createTopologyItemBuilder(item.label, item.item_id, true)
            .withChildrenLabel("VM")
            .withUrl(new URL().generateFromObject(item))
            .build()
        );
      } else if (!vmHwType || vmHwType === 'power' && item.item_id.startsWith("nohmc_")) {
        parents['unassigned-vm'].addChild(
          createTopologyItemBuilder(item.label, item.item_id, true)
            .withChildrenLabel("VM")
            .withUrl(new URL().generateFromObject(item))
            .build()
        );
      }
    }

    for (const itemId in parents) {
      if (parents[itemId].toDebugObject().childrenCount > 0) {
        virtItems.push(parents[itemId].build());
      }
    }

    if (lunIdFilter) {
      let wwnMappingFiltered: { [lunId: string]: string[]; } = {};
      for (const lunId of lunIdFilter) {
        if (wwnMapping[lunId.toLocaleLowerCase()]) {
          wwnMappingFiltered[lunId.toLocaleLowerCase()] = wwnMapping[lunId.toLocaleLowerCase()];
        } else if (wwnMapping[lunId.toUpperCase()]) {
          wwnMappingFiltered[lunId.toUpperCase()] = wwnMapping[lunId.toUpperCase()];
        }
      }
      wwnMapping = wwnMappingFiltered;
    }

    const [storageItems, connections] = await this.handleStorageVolumes('vm', Object.keys(wwnMapping), wwnMapping, "Volume");

    connections.forEach(connection => {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    });

    builder
      .addGroup('Server', 'vm', virtItems)
      .addGroup('Storage', 'volume', storageItems)
      .setOrder([['vm'], ['volume']]);

    if (['device', 'pool', 'volume'].includes(item?.subsystem)) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'storage-backend-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT)
      .setAcl(request);

    let item: ObjectItem | undefined;
    let deviceIdFilter: string | undefined;
    let mdiskIdFilter: string | undefined;

    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOneBy({ item_id: topologyRequest.item_id });
      if (item?.subsystem === 'device') {
        deviceIdFilter = item.item_id;
      } else if (item?.subsystem === 'mdisk') {
        mdiskIdFilter = item.item_id;
      }
    }

    const swizItems: TopologyItem[] = [];
    const lunToMdiskId: { [lunId: string]: string[]; } = {};
    const lunIds: string[] = [];

    if (item?.subsystem !== 'volume') {
      const devices = await ACLCheck.filterObjectItemsWithRequest(request,
        await getDataSource().getRepository(ObjectItem).find({
          where: {
            hw_type: 'swiz',
            subsystem: 'device',
            item_id: deviceIdFilter,
            children: {
              _child: {
                subsystem: 'mdisk',
                item_id: mdiskIdFilter,
              }
            }
          },
          relations: {
            children: {
              _child: {
                properties: true,
              }
            }
          }
        })
      );

      for (const device of devices) {
        const deviceBuilder = createTopologyItemBuilder(device.label, device.item_id)
          .withUrl(new URL().generateFromObject(device));

        for (const relation of device.children) {
          const mdisk = relation._child;
          if (!mdisk || mdisk.subsystem !== 'mdisk') continue;

          deviceBuilder.addChild(
            createTopologyItemBuilder(mdisk.label, mdisk.item_id, true)
              .withUrl(new URL().generateFromObject(mdisk))
              .build()
          );

          const lunId = mdisk.properties.find(p => p.property_name === 'remote_lun_id')?.property_value;
          if (lunId) {
            if (!lunToMdiskId[lunId]) {
              lunToMdiskId[lunId] = [];
            }
            if (!lunToMdiskId[lunId].includes(mdisk.item_id)) {
              lunToMdiskId[lunId].push(mdisk.item_id);
              lunIds.push(lunId);
            }
          }
        }

        if (deviceBuilder.toDebugObject().childrenCount > 0) {
          swizItems.push(deviceBuilder.build());
        }
      }
    } else {
      // Volume side: find swiz mdsiks that map to this volume via remote_lun_id ↔ lun_id
      const volumeProperties = await getDataSource().getRepository(ItemProperty).findBy({ item_id: item.item_id });
      const volumeLunId = volumeProperties.find(p => p.property_name === 'lun_id')?.property_value;

      if (volumeLunId) {
        const mdiskPropertyEntries = await getDataSource().getRepository(ItemProperty).find({
          where: [
            { property_name: 'remote_lun_id', property_value: volumeLunId.toLowerCase() },
            { property_name: 'remote_lun_id', property_value: volumeLunId.toUpperCase() },
          ]
        });
        const mdiskIds = [...new Set(mdiskPropertyEntries.map(p => p.item_id))];

        if (mdiskIds.length > 0) {
          const swizDevices = await ACLCheck.filterObjectItemsWithRequest(request,
            await getDataSource().getRepository(ObjectItem).find({
              where: {
                hw_type: 'swiz',
                subsystem: 'device',
                children: {
                  _child: {
                    subsystem: 'mdisk',
                    item_id: In(mdiskIds),
                  }
                }
              },
              relations: {
                children: {
                  _child: {
                    properties: true,
                  }
                }
              }
            })
          );

          for (const device of swizDevices) {
            const deviceBuilder = createTopologyItemBuilder(device.label, device.item_id)
              .withUrl(new URL().generateFromObject(device));

            for (const relation of device.children) {
              const mdisk = relation._child;
              if (!mdisk || mdisk.subsystem !== 'mdisk') continue;
              if (!mdiskIds.includes(mdisk.item_id)) continue;

              deviceBuilder.addChild(
                createTopologyItemBuilder(mdisk.label, mdisk.item_id, true)
                  .withUrl(new URL().generateFromObject(mdisk))
                  .build()
              );

              const lunId = mdisk.properties.find(p => p.property_name === 'remote_lun_id')?.property_value;
              if (lunId) {
                if (!lunToMdiskId[lunId]) lunToMdiskId[lunId] = [];
                if (!lunToMdiskId[lunId].includes(mdisk.item_id)) {
                  lunToMdiskId[lunId].push(mdisk.item_id);
                  lunIds.push(lunId);
                }
              }
            }

            if (deviceBuilder.toDebugObject().childrenCount > 0) {
              swizItems.push(deviceBuilder.build());
            }
          }
        }
      }
    }

    const [storageItems, connections] = await this.handleStorageVolumes('swiz', lunIds, lunToMdiskId);

    for (const connection of connections) {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    }

    builder
      .addGroup('Storwize', 'swiz', swizItems)
      .addGroup('Backend Storage', 'volume', storageItems)
      .setOrder([['swiz'], ['volume']]);

    if (item?.subsystem === 'mdisk') {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'linux-disk-volume-multipath'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    return this["linux-disk-volume"](topologyRequest, request, true);
  }

  static async 'linux-disk-volume'(topologyRequest: TopologyRequest, request?: Request, multipath?: boolean): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const servers = await getDataSource().getRepository(ObjectItem).findBy({
      hw_type: 'linux',
      subsystem: 'server',
      item_id: topologyRequest.item_id ? topologyRequest.item_id : Not(In(await getLinuxExcludedIds())),
    });

    const properties = await getDataSource().getRepository(ItemProperty).findBy({
      property_name: In(['disk_wwn_topo']),
      item_id: Any(servers.map(s => s.item_id)),
    });

    const serverItems: TopologyItem[] = [];
    const volumeToDiskMapping: { [volumeId: string]: string[]; } = {};

    for (const server of servers) {
      const serverBuilder = createTopologyItemBuilder(server.label, server.item_id);
      const serverProperties = properties.find(p => p.property_name === 'disk_wwn_topo' && p.item_id === server.item_id);
      if (!serverProperties) {
        continue;
      }

      const data: {
        [disk: string]: {
          filesystem: string;
          wwn: string;
          mpath?: {
            mpath_wwn: string;
            mpath_name: string;
            path_info: string;
          };
        };
      } = JSON.parse(serverProperties.property_value);

      const [fsItems, diskItems, multipathItems] = [[] as TopologyItem[], [] as TopologyItem[], [] as TopologyItem[]];

      for (const disk in data) {
        const fs = data[disk].filesystem;
        const wwn = data[disk].wwn;
        const fsId = `${server.item_id}-${disk}-${fs}`;
        const diskId = `${server.item_id}-${disk}`;

        diskItems.push(
          createTopologyItemBuilder(disk, diskId, true)
            .build()
        );

        if (multipath && data[disk].mpath) {
          const mpathId = `${server.item_id}-${data[disk].mpath.mpath_name}`;
          const pathInfo = data[disk].mpath?.path_info;
          if (!multipathItems.find(item => item.id === mpathId)) {
            multipathItems.push(
              createTopologyItemBuilder(data[disk].mpath.mpath_name, mpathId, true)
                .build()
            );
            // multipath to volume
            if (!volumeToDiskMapping[wwn]) {
              volumeToDiskMapping[wwn] = [];
            }
            volumeToDiskMapping[wwn].push(mpathId);
          }
          builder.addConnection(
            diskId,
            mpathId,
            'disk',
            'multipath',
            undefined,
            false,
            undefined,
            Topology.MULTIPATH_HEALTH_STATUS[pathInfo]
          );
        }

        if (!multipath) {
          // disk to volume
          if (disk !== "-" && wwn !== '-') {
            if (!volumeToDiskMapping[wwn]) {
              volumeToDiskMapping[wwn] = [];
            }
            volumeToDiskMapping[wwn].push(diskId);
          }
        }

        // fsItems.push(
        //   createTopologyItemBuilder(fs, fsId, true)
        //     .build()
        // );

        // builder.addConnection(
        //   fsId,
        //   diskId,
        //   'filesystem',
        //   'disk',
        //   0,
        //   false
        // );


      }

      serverBuilder
        // .addGroup({
        //   label: 'Filesystem',
        //   type: 'filesystem',
        //   children: fsItems,
        // })
        .addGroup({
          label: 'Disk',
          type: 'disk',
          children: diskItems,
        });

      if (multipath) {
        serverBuilder.addGroup({
          label: 'Multipath',
          type: 'multipath',
          children: multipathItems,
        });
      }

      serverItems.push(serverBuilder.build());
    }

    const [storageItems, connections] = await this.handleStorageVolumes(multipath ? 'multipath' : 'disk', Object.keys(volumeToDiskMapping), volumeToDiskMapping);
    builder.addGroup('Server', 'server', serverItems);

    if (storageItems.length > 0) {
      builder.addGroup('Storage', 'volume', storageItems);
      for (const connection of connections) {
        builder.addConnection(connection.sourceWwn, connection.destinationWwn, connection.sourceType, connection.destinationType, connection.percent, connection.isWwn);
      }
    }

    if (topologyRequest.item_id) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build(undefined, undefined, undefined, false);

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'linux-volume'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let order = [[]];

    const servers = await getDataSource().getRepository(ObjectItem).findBy({
      hw_type: 'linux',
      subsystem: 'server',
      item_id: topologyRequest.item_id ? topologyRequest.item_id : Not(In(await getLinuxExcludedIds())),
    });

    const fsDataPropertiesAll = await getDataSource().getRepository(ItemProperty).findBy({
      property_name: In(['volgroup_list', 'linux_volgroup_list']),
      item_id: Any(servers.map(s => s.item_id)),
    });

    const [serverItems] = [[] as TopologyItem[]];
    const volumeToDiskMapping: { [volumeId: string]: string[]; } = {};
    let vgStyle: boolean = undefined;

    for (const server of servers) {

      const serverBuilder = createTopologyItemBuilder(server.label, server.item_id);

      const [fsItems, vgItems, diskItems] = [[] as TopologyItem[], [] as TopologyItem[], [] as TopologyItem[]];

      const fsDataProperties = fsDataPropertiesAll.filter(p => p.item_id === server.item_id);
      const linuxVolGroupProperty = fsDataProperties.find(p => p.property_name === 'linux_volgroup_list');
      const volGroupProperty = fsDataProperties.find(p => p.property_name === 'volgroup_list');

      if (linuxVolGroupProperty && (vgStyle === undefined || vgStyle === true)) {
        const volumeGroups: {
          [volume_group: string]: {
            logical_volumes?: { [lv: string]: { filesystem?: string; disks?: string[]; }; };
            disks?: Record<string, string>;
          };
        } = JSON.parse(linuxVolGroupProperty.property_value);

        const vIds: string[] = [];

        for (const volumeGroupName in volumeGroups) {

          // TMP FIX - skip volume groups without disks
          let emptyDisks: boolean = true;
          for (const logicalVolume in volumeGroups[volumeGroupName].logical_volumes) {
            const lDisks = volumeGroups[volumeGroupName].logical_volumes[logicalVolume].disks || [];
            if (lDisks.length > 0) {
              emptyDisks = false;
              break;
            }
          }
          if (emptyDisks) {
            continue;
          }
          // END TMP FIX

          const volumeGroup = createTopologyItemBuilder(volumeGroupName, `${server.item_id}-${volumeGroupName}`);

          const fileSystems: TopologyItem[] = [];
          const disks: TopologyItem[] = [];
          const lVolumes: TopologyItem[] = [];

          for (const logicalVolume in volumeGroups[volumeGroupName].logical_volumes) {
            const filesystem = volumeGroups[volumeGroupName].logical_volumes[logicalVolume].filesystem;

            const id = `${server.item_id}-${volumeGroupName}-${logicalVolume}-${filesystem}`;

            if (fileSystems.find(fs => fs.id === id) === undefined) {
              fileSystems.push(
                createTopologyItemBuilder(filesystem, id, true)
                  .build()
              );

              builder.addConnection(
                id,
                `${server.item_id}-${logicalVolume}`,
                'filesystem',
                'logicalvolume'
              );
            }

            const lDisks = volumeGroups[volumeGroupName].logical_volumes[logicalVolume].disks || [];
            for (const disk of lDisks) {
              if (disks.find(d => d.id === disk) === undefined) {
                disks.push(
                  createTopologyItemBuilder(disk, `${server.item_id}-${disk}`, true)
                    .build()
                );

                builder.addConnection(
                  `${server.item_id}-${logicalVolume}`,
                  `${server.item_id}-${disk}`,
                  'logicalvolume',
                  'disk'
                );
              }
            }

            lVolumes.push(
              createTopologyItemBuilder(logicalVolume, `${server.item_id}-${logicalVolume}`, true)
                .build()
            );
          }

          volumeGroup.addGroups([
            {
              label: 'File System',
              type: 'filesystem',
              children: fileSystems,
            },
            {
              label: 'Volume',
              type: 'logicalvolume',
              children: lVolumes,
            },
            {
              label: 'Disk',
              type: 'disk',
              children: disks,
            }
          ]);

          for (const disk in volumeGroups[volumeGroupName].disks) {
            if (volumeGroups[volumeGroupName].disks[disk] !== '-') {
              vIds.push(volumeGroups[volumeGroupName].disks[disk]);
              if (volumeToDiskMapping[volumeGroups[volumeGroupName].disks[disk]]) {
                volumeToDiskMapping[volumeGroups[volumeGroupName].disks[disk]].push(`${server.item_id}-${disk}`);
              } else {
                volumeToDiskMapping[volumeGroups[volumeGroupName].disks[disk]] = [`${server.item_id}-${disk}`];
              }
            }
          }

          vgItems.push(volumeGroup.build());
        }

        if (vgItems.length > 0) {
          serverBuilder
            .addGroup({
              label: 'Volume Group',
              type: 'volumegroup',
              children: vgItems,
            });

          serverItems.push(serverBuilder.build());
          vgStyle = true;
        }

      } else if (volGroupProperty && (vgStyle === undefined || vgStyle === false)) {

        const volumeGroups: {
          [vgName: string]: {
            filesystems?: string[];
            'disk-lun_id'?: { [disk: string]: string; };
          };
        } = JSON.parse(volGroupProperty.property_value);

        for (const volumeGroupName in volumeGroups) {

          vgItems.push(
            createTopologyItemBuilder(volumeGroupName, `${server.item_id}-${volumeGroupName}`, true)
              .build()
          );

          const filesystems = volumeGroups[volumeGroupName].filesystems || [];
          for (const filesystem of filesystems) {
            if (!filesystem || filesystem === '-') continue;
            const id = await Crypto.md5(`${server.item_id}-${filesystem}`);

            fsItems.push(
              createTopologyItemBuilder(filesystem, id, true)
                .build()
            );

            builder.addConnection(
              id,
              `${server.item_id}-${volumeGroupName}`,
              'filesystem',
              'volumegroup'
            );
          }

          const diskMap = volumeGroups[volumeGroupName]['disk-lun_id'] || {};
          for (const disk in diskMap) {
            const lunId = diskMap[disk]?.toLowerCase();

            diskItems.push(
              createTopologyItemBuilder(disk, `${server.item_id}-${disk}`, true)
                .build()
            );

            builder.addConnection(
              `${server.item_id}-${volumeGroupName}`,
              `${server.item_id}-${disk}`,
              'volumegroup',
              'disk'
            );

            if (lunId && lunId !== '-') {
              volumeToDiskMapping[lunId] = [`${server.item_id}-${disk}`];
            }
          }
        }

        serverBuilder.addGroups([{
          label: 'File System',
          type: 'filesystem',
          children: fsItems,
        }, {
          label: 'Volume Group',
          type: 'volumegroup',
          children: vgItems,
        }, {
          label: 'Disk',
          type: 'disk',
          children: diskItems,
        }]);

        serverItems.push(serverBuilder.build());
        vgStyle = false;
      }

    }

    const [storageItems, connections] = await this.handleStorageVolumes('disk', Object.keys(volumeToDiskMapping), volumeToDiskMapping);

    builder.addGroup('Server', 'server', serverItems);
    order = [['server']];
    if (storageItems.length > 0) {
      for (const connection of connections) {
        builder.addConnection(connection.sourceWwn, connection.destinationWwn, connection.sourceType, connection.destinationType, connection.percent, connection.isWwn);
      }
      builder.addGroup('Volume', 'volume', storageItems);
      order.push(['volume']);
      builder.setOrder(order);
    } else {
      builder.setOrder(order);
    }

    if (!topologyRequest.item_id) {
      builder.setLayouts([
        { label: 'Disk - Volume', excludeTypes: ['filesystem', 'logicalvolume'], default: true }
      ], { overview: false, all: true });
    } else {
      builder.setExclude([Mode.PARENT, Mode.CUSTOM]);
    }

    const topology = await builder.build(undefined, undefined, undefined, false);

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  /**
   * The LUNs behind the ASM disks of every database in scope: one entry per LUN, carrying the
   * diskgroups it backs. Both ASM topologies draw that same edge and differ only in what else they
   * put on screen, so the grouping is done here rather than twice over a raw disk list.
   *
   * `diskCount` and `unmatched` are the coverage numbers for #logAsmCoverage.
   */
  static async #asmStorageLinks(folderIds?: string[]): Promise<{
    folders: ObjectItem[];
    diskgroups: ObjectItem[];
    diskgroupsByFolder: Map<string, ObjectItem[]>;
    instancesByFolder: Map<string, ObjectItem[]>;
    lunToDiskgroupIds: { [lunId: string]: string[]; };
    diskCount: number;
    unmatched: number;
  }> {
    const itemsRepository = getDataSource().getRepository(ObjectItem);
    const propertiesRepository = getDataSource().getRepository(ItemProperty);

    // An empty `folderIds` is a request that named something unplaceable: `In([])` matches no
    // folder, so the empty result below falls out of the ordinary path — see #asmRequestFolders.
    const folders = await itemsRepository.find({
      where: folderIds ? { subsystem: 'odbfolder', item_id: In(folderIds) } : { subsystem: 'odbfolder' },
    });

    const empty = {
      folders, diskgroups: [] as ObjectItem[], diskCount: 0, unmatched: 0,
      lunToDiskgroupIds: {} as { [lunId: string]: string[]; },
      diskgroupsByFolder: new Map<string, ObjectItem[]>(),
      instancesByFolder: new Map<string, ObjectItem[]>(),
    };
    if (!folders.length) {
      return empty;
    }

    const ids = folders.map(folder => folder.item_id);
    const [diskgroups, disks, instances] = await Promise.all([
      itemsRepository.find({ where: { subsystem: 'asmdiskgroup', parents: { _parent: { item_id: In(ids) } } }, relations: { parents: true } }),
      itemsRepository.find({ where: { subsystem: 'asmdisk', parents: { _parent: { item_id: In(ids) } } }, relations: { parents: true } }),
      itemsRepository.find({ where: { subsystem: 'instance', parents: { _parent: { item_id: In(ids) } } }, relations: { parents: true } }),
    ]);
    if (!diskgroups.length || !disks.length) {
      return { ...empty, diskgroups };
    }

    const folderIdSet = new Set(ids);
    const folderOf = (item: ObjectItem) => item.parents?.map(p => p.parent).find(id => folderIdSet.has(id));

    const groupByFolder = (items: ObjectItem[]) => {
      const byFolder = new Map<string, ObjectItem[]>();
      for (const item of items) {
        const folderId = folderOf(item);
        if (!folderId) {
          continue;
        }
        const folderItems = byFolder.get(folderId);
        if (folderItems) {
          folderItems.push(item);
        } else {
          byFolder.set(folderId, [item]);
        }
      }
      return byFolder;
    };
    const diskgroupsByFolder = groupByFolder(diskgroups);
    const instancesByFolder = groupByFolder(instances);

    // The metadata is read off the items rather than a folder's `ASM disks` JSON blob — see
    // README.md#asm-item-properties in the collector docs for why the collector writes both.
    // Every property is fetched, not a fixed list, because the per-instance paths are named after
    // the instances: `path:<instance_name>`, see README.md#asm-per-instance-path.
    const asmProperties = await propertiesRepository.findBy({
      item_id: In([...diskgroups, ...disks].map(item => item.item_id)),
    });
    // Indexed rather than scanned: every disk is looked up once per node, over the properties of
    // every disk in the install.
    const asmPropertyIndex = new Map(asmProperties.map(p => [`${p.item_id} ${p.property_name}`, p.property_value]));
    const propertyOf = (itemId: string, name: string) => asmPropertyIndex.get(`${itemId} ${name}`);

    // Diskgroup names repeat across databases — nearly every install has several called DATA — so
    // the key carries the folder, or a disk resolves to some other database's diskgroup.
    const diskgroupByKey = new Map<string, ObjectItem>();
    for (const diskgroup of diskgroups) {
      const name = propertyOf(diskgroup.item_id, 'name') ?? diskgroup.label;
      diskgroupByKey.set(`${folderOf(diskgroup)} ${name}`, diskgroup);
    }

    // ---- the OS nodes, per database ---------------------------------------------------------
    // Each instance carries its own ip_address — a standalone's too, not just a cluster's — so
    // agents are resolved per instance and deduplicated.
    //
    // Instance names are kept alongside the agent because they select which of a disk's per-node
    // paths applies. Two instances can share an agent — Flex ASM, or a lab where both nodes are
    // the same host — hence a list.
    const instanceProperties = instances.length
      ? await propertiesRepository.findBy({
        item_id: In(instances.map(instance => instance.item_id)),
        property_name: 'instance_name',
      })
      : [];

    type Node = {
      agent: ObjectItem;
      instanceNames: string[];
      index?: ReturnType<typeof buildLinuxDiskIndex>;
    };
    const nodesByFolder = new Map<string, Map<string, Node>>();

    // Resolved in parallel but merged in instance order: the root-level view covers every database
    // in the install, and one round trip per instance in series is the slowest thing here. Merging
    // in the original order keeps instanceNames deterministic, which decides which per-node path
    // is tried first.
    const resolved = await Promise.all(
      instances.map(async instance => ({ instance, agent: await getDatabaseAgent(instance.item_id) })));

    for (const { instance, agent } of resolved) {
      const folderId = folderOf(instance);
      if (!folderId || !agent) {
        continue;
      }
      const perFolder = nodesByFolder.get(folderId) ?? new Map<string, Node>();
      const node = perFolder.get(agent.item_id) ?? { agent, instanceNames: [] };
      node.instanceNames.push(
        instanceProperties.find(p => p.item_id === instance.item_id)?.property_value ?? instance.label);
      perFolder.set(agent.item_id, node);
      nodesByFolder.set(folderId, perFolder);
    }

    const agentIds = [...new Set([...nodesByFolder.values()].flatMap(perFolder => [...perFolder.keys()]))];
    const agentProperties = agentIds.length
      ? await propertiesRepository.findBy({
        item_id: In(agentIds),
        property_name: In(['disk_table', 'MULTILIN']),
      })
      : [];
    const agentPropertyIndex = new Map(agentProperties.map(p => [`${p.item_id} ${p.property_name}`, p.property_value]));
    const agentProperty = (itemId: string, name: string) => agentPropertyIndex.get(`${itemId} ${name}`);

    // parsed once per agent rather than once per (database, agent) — one host can serve several
    const indexes = new Map(agentIds.map(id => [id,
      buildLinuxDiskIndex(agentProperty(id, 'disk_table'), agentProperty(id, 'MULTILIN'))]));
    for (const perFolder of nodesByFolder.values()) {
      for (const node of perFolder.values()) {
        node.index = indexes.get(node.agent.item_id);
      }
    }

    // ---- the disks: walked for their LUNs, never drawn ---------------------------------------
    // A LUN can back diskgroups of several databases, so the map is the edge list both topologies
    // draw: every diskgroup reachable from a LUN, deduplicated across the nodes that saw it.
    const lunToDiskgroupIds: { [lunId: string]: string[]; } = {};
    let unmatched = 0;

    for (const disk of disks) {
      const folderId = folderOf(disk);
      const diskgroupName = propertyOf(disk.item_id, 'diskgroup');
      const diskgroup = folderId && diskgroupName
        ? diskgroupByKey.get(`${folderId} ${diskgroupName}`)
        : undefined;
      if (!diskgroup) {
        // Counted with the unmatched: the disk yields no edge either way, and calling it resolved
        // is what the coverage log exists to avoid.
        unmatched++;
        continue;
      }

      let matchedSomewhere = false;
      for (const node of nodesByFolder.get(folderId)?.values() ?? []) {
        // A device name is only meaningful on the node that reported it: the same LUN can be
        // /dev/rhdisk5 on one node and /dev/rhdisk9 on another. Matching one node's path against
        // another node's device list is how a diskgroup gets wired to a volume that is not its
        // own, so each node is asked about its *own* path — README.md#asm-per-instance-path.
        // Plain `path` is the fallback for a collector old enough to have written only the one
        // column; every architecture, standalone included, emits the per-instance ones now.
        const path = node.instanceNames
          .map(instanceName => propertyOf(disk.item_id, `path:${instanceName}`))
          .find(Boolean) ?? propertyOf(disk.item_id, 'path');

        const match = matchAsmPath(path, node.index);
        if (!match) {
          continue;
        }
        matchedSomewhere = true;

        if (match.wwid) {
          const lun = match.wwid.toLowerCase();
          lunToDiskgroupIds[lun] = lunToDiskgroupIds[lun] ?? [];
          if (!lunToDiskgroupIds[lun].includes(diskgroup.item_id)) {
            lunToDiskgroupIds[lun].push(diskgroup.item_id);
          }
        }
      }

      if (!matchedSomewhere) {
        unmatched++;
      }
    }

    return {
      folders, diskgroups, diskgroupsByFolder, instancesByFolder,
      lunToDiskgroupIds, diskCount: disks.length, unmatched,
    };
  }

  /**
   * Resolves whatever item a request names back to the database folders to work over.
   *
   * `undefined` means every database — the root-level view. An empty array means the request named
   * something that could not be placed, which is not the same thing and must not silently widen:
   * #asmStorageLinks matches no folder for it and draws nothing.
   */
  static async #asmRequestFolders(itemId?: string): Promise<string[] | undefined> {
    if (!itemId) {
      return undefined;
    }

    const requested = await getDataSource().getRepository(ObjectItem).findOne({
      where: { item_id: itemId },
      relations: { parents: { _parent: true } },
    });
    if (!requested) {
      return [];
    }

    const folderId = requested.subsystem === 'odbfolder'
      ? requested.item_id
      : requested.parents?.find(parent => parent?._parent?.subsystem === 'odbfolder')?._parent?.item_id;

    return folderId ? [folderId] : [];
  }

  static #logAsmCoverage(type: string, diskCount: number, unmatched: number, lunCount: number): void {
    if (!diskCount) {
      return;
    }
    // ASMLib and ASM Filter Driver paths name a label no OS agent collects, so an unmatched disk
    // is expected rather than a fault — it just contributes no edge, as does one whose diskgroup
    // could not be resolved. Logging both numbers is what separates "the matching failed" from
    // "the storage array is not monitored", which look identical from an empty diagram.
    console.info(`[Topology] ${type}: ${diskCount - unmatched} of ${diskCount} ASM disk(s) resolved to an OS device, yielding ${lunCount} LUN(s)`);
  }

  /**
   * ASM diskgroup -> storage volume.
   *
   * Two columns, but four hops: a diskgroup reaches a volume through its ASM disks, the OS device
   * each disk sits on, and that device's LUN id. Only the ends are drawn — the middle is how the
   * edge is derived, not something worth a column.
   *
   * Diskgroups hang off the database *folder*, because ASM storage is shared and every instance of
   * a cluster sees the same disks. The OS side is per node, so every node's agent is consulted and
   * the LUNs are unioned: a volume reachable from either node is a volume that backs the diskgroup.
   */
  static async 'oracledb-asm'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT)
      .setExclude([Mode.PARENT, Mode.CUSTOM]);

    const folderIds = await this.#asmRequestFolders(topologyRequest.item_id);
    const { diskgroups, lunToDiskgroupIds, diskCount, unmatched } =
      await this.#asmStorageLinks(folderIds);

    this.#logAsmCoverage('oracledb-asm', diskCount, unmatched, Object.keys(lunToDiskgroupIds).length);

    const diskgroupItems = diskgroups.map(diskgroup =>
      createTopologyItemBuilder(diskgroup.label, diskgroup.item_id, true)
        .withUrl(new URL().generateFromObject(diskgroup))
        .build()
    );

    const [storageItems, storageConnections] = await this.handleStorageVolumes(
      'asmdiskgroup', Object.keys(lunToDiskgroupIds), lunToDiskgroupIds);

    builder
      .addGroup('Diskgroup', 'asmdiskgroup', diskgroupItems)
      .addGroup('Volume', 'volume', storageItems)
      .addConnections(storageConnections)
      .setOrder([['asmdiskgroup'], ['volume']]);

    return {
      title: 'Topology',
      content: [await builder.build(undefined, undefined, undefined, false)],
    };
  }

  /**
   * Database instance -> ASM diskgroup -> storage volume, across every Oracle database by default.
   *
   * The full chain, where `oracledb-asm` draws only its two ends. The middle column is what makes
   * it readable at install scale: without it every instance of a cluster fans out to the same
   * volumes and the diagram is a mesh with nothing to hang an explanation on.
   *
   * Instances are nested under their database, because at root level a flat list of instance names
   * is unreadable the moment two databases both have one called `prod1`.
   *
   * **The two edges are not derived the same way, and that is deliberate.** Instance to diskgroup
   * is structural: every instance of a RAC mounts every diskgroup of its database, so the edge is
   * drawn from the item tree and is always right. Diskgroup to volume is *matched*, through each
   * node's own device paths, so it is only as complete as the path matching — see
   * AsmDiskMapping for what resolves and what cannot. Deriving the first edge from the match too
   * would make an ASMLib database look as though its instances mount nothing.
   *
   * Only ASM-backed databases take part. One on filesystem storage has no diskgroups and so
   * contributes nothing; its instances are left out rather than drawn unconnected.
   */
  static async 'oracledb-instance-storage'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT)
      .setExclude([Mode.PARENT, Mode.CUSTOM]);

    const folderIds = await this.#asmRequestFolders(topologyRequest.item_id);
    const { folders, diskgroupsByFolder, instancesByFolder, lunToDiskgroupIds, diskCount, unmatched } =
      await this.#asmStorageLinks(folderIds);

    this.#logAsmCoverage('oracledb-instance-storage', diskCount, unmatched, Object.keys(lunToDiskgroupIds).length);

    // Diskgroup names repeat across databases — nearly every install has several called DATA — so
    // once more than one database is on screen the name alone does not say which one it belongs to.
    const qualify = folders.length > 1;

    const databaseItems: TopologyItem[] = [];
    const diskgroupItems: TopologyItem[] = [];

    for (const folder of folders) {
      const folderDiskgroups = diskgroupsByFolder.get(folder.item_id) ?? [];
      if (!folderDiskgroups.length) {
        continue;
      }

      const folderInstances = instancesByFolder.get(folder.item_id) ?? [];
      const children = folderInstances.map(instance =>
        createTopologyItemBuilder(instance.label, instance.item_id, true)
          .withUrl(new URL().generateFromObject(instance))
          .build()
      );
      if (!children.length) {
        continue;
      }

      databaseItems.push(
        createTopologyItemBuilder(folder.label, folder.item_id)
          .withUrl(new URL().generateFromObject(folder))
          .addChildren(children)
          .withChildrenLabel('Instance')
          .build()
      );

      for (const diskgroup of folderDiskgroups) {
        diskgroupItems.push(
          createTopologyItemBuilder(
            qualify ? `${folder.label} / ${diskgroup.label}` : diskgroup.label,
            diskgroup.item_id, true)
            .withUrl(new URL().generateFromObject(diskgroup))
            .build()
        );

        for (const instance of folderInstances) {
          builder.addConnection(instance.item_id, diskgroup.item_id, 'instance', 'asmdiskgroup');
        }
      }
    }

    const [storageItems, storageConnections] = await this.handleStorageVolumes(
      'asmdiskgroup', Object.keys(lunToDiskgroupIds), lunToDiskgroupIds);

    builder
      .addGroup('Database', 'instance', databaseItems)
      .addGroup('Diskgroup', 'asmdiskgroup', diskgroupItems)
      .addGroup('Volume', 'volume', storageItems)
      .addConnections(storageConnections)
      .setOrder([['instance'], ['asmdiskgroup'], ['volume']]);

    return {
      title: 'Topology',
      content: [await builder.build(undefined, undefined, undefined, false)],
    };
  }

  static async 'san-overview'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    const switchItems: TopologyItem[] = [];
    const storageAndTapesItems: TopologyItem[] = [];

    const mergeSanDevices = (items: TopologyItem[]) => {
      for (const switchItem of items) {
        const existingSwitch = switchItems.find(i => i.id === switchItem.id);
        if (!existingSwitch) {
          switchItems.push(switchItem);
        } else {
          // merge children
          for (const child of switchItem.children) {
            if (!existingSwitch.children.find(c => c.id === child.id)) {
              existingSwitch.children.push(child);
            }
          }
        }
      }
    };

    const addConnections = (connections: TopologyConnection[], rewriteSourceType?: string, rewriteDestinationType?: string, isWwn?: boolean) => {
      for (const connection of connections) {
        builder.addConnection(
          connection.sourceId,
          connection.destinationId,
          rewriteSourceType || connection.sourceType,
          rewriteDestinationType || connection.destinationType,
          connection.percent,
          isWwn === true // already resolved IDs from a built topology
        );
      }
    };

    const addTopology = async (type: string, groups: { [group: string]: Function; }, rewriteSourceType?: string, rewriteDestinationType?: string, isWwn?: boolean) => {
      if (this[type] === undefined) return;
      const topology = await this[type](topologyRequest, request) as Tab<TopologyBox>;
      const content = topology.content[0];
      for (const item of content.groups) {
        if (groups[item.type]) {
          groups[item.type](item.children);
        } else {
          builder.addGroup(item.label, item.type, item.children);
        }
      }
      addConnections(content.connections, rewriteSourceType, rewriteDestinationType, isWwn);
    };

    let promises: Promise<void>[] = [];

    // Server - Switch
    promises.push(
      addTopology('server-switch-topology', {
        'san': (children: TopologyItem[]) => {
          mergeSanDevices(children);
        }
      }, undefined, undefined, true)
    );

    // Switch - Tape
    promises.push(
      addTopology('switch-tape', {
        'san': (children: TopologyItem[]) => {
          mergeSanDevices(children);
        },
        'tape': (children: TopologyItem[]) => {
          for (const tapeItem of children) {
            storageAndTapesItems.push({
              ...tapeItem,
              childrenLabel: undefined, // remove children label
            });
          }
        }
      }, undefined, 'storage', true)
    );

    // Switch - Storage
    promises.push(
      addTopology('switch-storage', {
        'san': (children: TopologyItem[]) => {
          mergeSanDevices(children);
        },
        'storage': (children: TopologyItem[]) => {
          for (const storageItem of children) {
            storageAndTapesItems.push({
              ...storageItem,
              childrenLabel: undefined, // remove children label
            });
          }
        }
      }, undefined, undefined, true)
    );

    // Disabled for now
    // Switch - Switch
    // promises.push(
    //   addTopology('switch-switch', {
    //     'san': (children: TopologyItem[]) => {
    //       mergeSanDevices(children);
    //     },
    //     'switch': (children: TopologyItem[]) => {
    //       mergeSanDevices(children);
    //     }
    //   }, 'san', 'san', true)
    // );

    await Promise.all(promises);

    builder.addGroup('SAN', 'san', switchItems);
    builder.addGroup('Storage/Tape', 'storage', storageAndTapesItems);

    builder.setOrder([['server'], ['san'], ['storage']]);

    const topology = await builder.build(undefined, undefined, false);

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  static async 'switch-switch'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let fabric: ObjectItem = undefined;
    if (topologyRequest.item_id) {
      fabric = await getDataSource().getRepository(ObjectItem).findOneBy({
        item_id: topologyRequest.item_id,
      });
    }

    let devices = await this.#getSanSwitches(topologyRequest.item_id, fabric ? fabric.hw_type === 'sancisco' : undefined);

    // ACL Check
    if (request) {
      devices = await ACLCheck.filterObjectItemsWithRequest(request, devices);
    }

    const switchItems: TopologyItem[] = [];
    let [sourceWwns, targetWwns] = [[] as string[], [] as string[]];

    for (const device of devices) {
      const switchBuilder = createTopologyItemBuilder(device.label, device.item_id)
        .withUrl(new URL().generateFromObject(device));

      for (const relation of device.children) {
        const port = relation._child;

        const myWwn = port.mappings.find((wwn) => wwn.target === false)?.wwn;
        const targetWwn = port.mappings.find((wwn) => wwn.target === true)?.wwn;

        // skip ports without own WWN
        if (myWwn) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.item_id, true)
              .withWwn(myWwn)
              .withUrl(URL.generate(port.hw_type, port.subsystem, port.item_id))
              .build()
          );

          if (targetWwn) {
            targetWwns.push(targetWwn);
          }
          sourceWwns.push(myWwn);

          if (targetWwn && !targetWwns.includes(myWwn)) {
            let data_in_util: number;
            let data_out_util: number;
            if (port.heatmaps.length >= 2) {
              data_in_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_in_util')?.value;
              data_out_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_out_util')?.value;
            }

            builder.addConnection(
              myWwn,
              targetWwn,
              'switch',
              'switch',
              data_out_util !== undefined && data_in_util !== undefined
                ? +((data_out_util + data_in_util) / 2).toFixed(2)
                : undefined,
              true
            );
          }
        }
      }

      if (switchBuilder.toDebugObject().childrenCount > 0) {
        switchItems.push(
          switchBuilder
            .withChildrenLabel('Port')
            .build()
        );
      }
    }

    builder
      .addGroup('Switch', 'switch', switchItems)
      .setOrder([['switch']]);

    const topology = await builder.build();

    return {
      title: 'Switch Switch',
      content: [topology],
    };
  }

  static async 'switch-storage'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let item: ObjectItem = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id
        }, relations: {
          hw_type_entity: true
        }
      });
    }

    let devices = await this.#getSanSwitches(undefined, undefined, item?.hw_type_entity.class === 'san' && item?.subsystem === 'device' ? topologyRequest.item_id : undefined, item?.hw_type_entity.class === 'san' && item?.subsystem !== 'device' ? topologyRequest.item_id : undefined);

    // ACL Check
    if (request) {
      devices = await ACLCheck.filterObjectItemsWithRequest(request, devices);
    }

    const switchItems: TopologyItem[] = [];
    const storageItems: TopologyItem[] = [];
    const allConnections: TopologyConnectionWwn[] = [];
    let wwns: string[] = [];

    for (const device of devices) {
      const switchBuilder = createTopologyItemBuilder(device.label, device.item_id)
        .withUrl(new URL().generateFromObject(device));

      for (const relation of device.children) {
        const port = relation._child;
        const myWwn = port.mappings.find((wwn) => wwn.target === false)?.wwn;

        // skip ports without own WWN
        if (myWwn) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.item_id, true)
              .withWwn(myWwn)
              .withUrl(URL.generate(port.hw_type, port.subsystem, port.item_id))
              .build()
          );

          for (const mapping of port.mappings) {
            if (mapping.target === false) {
              continue;
            }
            wwns.push(mapping.wwn);

            let data_in_util: number;
            let data_out_util: number;
            if (port.heatmaps.length >= 2) {
              data_in_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_in_util')?.value;
              data_out_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_out_util')?.value;
            }

            allConnections.push({
              sourceWwn: myWwn,
              destinationWwn: mapping.wwn,
              sourceType: 'san',
              destinationType: 'storage',
              percent: data_out_util !== undefined && data_in_util !== undefined
                ? +((data_out_util + data_in_util) / 2).toFixed(2)
                : undefined,
              isWwn: true,
              text: ''
            });
          }
        }
      }

      if (switchBuilder.toDebugObject().childrenCount > 0) {
        switchItems.push(
          switchBuilder
            .withChildrenLabel('Port')
            .build()
        );
      }
    }

    let mappedDevices = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        relations: {
          hw_type_entity: true,
          children: {
            _child: {
              mappings: true,
            },
          },
        },
        where: {
          item_id: item?.hw_type_entity.class === 'storage' && item.subsystem === 'device' ? item.item_id : undefined,
          hw_type_entity: {
            class: 'storage',
          },
          subsystem: 'device',
          children: {
            _child: {
              subsystem: In(['port', 'fcport', 'feport']),
              item_id: item?.hw_type_entity.class === 'storage' && item.subsystem !== 'device' ? item.item_id : undefined,
              mappings: {
                wwn: In(wwns),
                target: false,
              },
            },
          },
        },
      });

    // ACL Check
    if (request) {
      mappedDevices = await ACLCheck.filterObjectItemsWithRequest(request, mappedDevices);
    }

    for (const device of mappedDevices) {
      const storageBuilder = createTopologyItemBuilder(device.label, device.item_id)
        .withUrl(new URL().generateFromObject(device));

      for (const child of device.children) {
        const childItem = child._child;
        if (!childItem) continue;

        const wwn = childItem.mappings[0] ? childItem.mappings[0].wwn : undefined;

        storageBuilder.addChild(
          createTopologyItemBuilder(childItem.label, childItem.item_id, true)
            .withWwn(wwn)
            .withUrl(URL.generate(childItem.hw_type, childItem.subsystem, childItem.item_id))
            .build()
        );

        const connection = allConnections.find(conn => conn.destinationWwn === wwn);
        if (connection) {
          builder.addConnection(
            connection.sourceWwn,
            wwn,
            connection.sourceType,
            connection.destinationType,
            connection.percent,
            connection.isWwn,
            connection.text
          );
        }
      }

      if (storageBuilder.toDebugObject().childrenCount > 0) {
        storageItems.push(
          storageBuilder
            .withChildrenLabel('Port')
            .build()
        );
      }
    }

    builder
      .addGroup('SAN', 'san', switchItems)
      .addGroup('Storage', 'storage', storageItems)
      .setOrder([['san'], ['storage']]);

    if (item) {
      builder.setExclude([Mode.PARENT]);
    }

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  /**
   * Switch-Tape Topology - SAN/Port → Tape/Port topology using Builder Pattern
   * Clean implementation using SwitchTapeTopologyBuilder and SwitchTapeTopologyFactory
   */
  static async 'switch-tape'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const startTime = Date.now();

    try {
      // Import topology classes (dynamic import to avoid circular dependencies)
      const { SwitchTapeTopologyFactory, SwitchTapeTopologyBuilder } = await import('./topology/index');

      //console.log('[Topology] switch-tape: Building topology using Builder Pattern');

      // Create builder configuration
      const config = {
        itemId: topologyRequest.item_id,
        hwType: topologyRequest.hw_type,
        limit: Topology.DEFAULT_LIMIT
      };

      // Use factory to create hierarchy
      const hierarchy = await SwitchTapeTopologyFactory.createHierarchy(config, request);
      //console.log(`[Topology] switch-tape: Created hierarchy with ${hierarchy.connections.length} connections`);

      // Use builder to create topology
      const result = await SwitchTapeTopologyBuilder.buildFor(hierarchy, config);

      if (result.errors.length > 0) {
        console.error('[Topology] switch-tape: Build errors:', result.errors);
        const emptyTopology: TopologyBox = await createTopologyBuilder()
          .setLimit(Topology.DEFAULT_LIMIT)
          .build();
        return {
          title: 'SAN - Tape',
          content: [emptyTopology],
        };
      }

      //console.log(`[Topology] switch-tape: Built successfully in ${result.buildTimeMs}ms`);
      //console.log(`[Topology] switch-tape: ${result.switchCount} switches, ${result.tapeDeviceCount} tape devices, ${result.connectionCount} connections`);

      return {
        title: 'SAN - Tape',
        content: [result.topology]
      };

    } catch (error) {
      console.error('[Topology] switch-tape: Failed to build topology:', error);
      const emptyTopology: TopologyBox = await createTopologyBuilder()
        .setLimit(Topology.DEFAULT_LIMIT)
        .build();
      return {
        title: 'SAN - Tape',
        content: [emptyTopology],
      };
    }
  }

  static async 'switch-power'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    let viosName: string;
    let item: ObjectItem = undefined;
    if (topologyRequest.item_id) {
      item = await getDataSource()
        .getRepository(ObjectItem)
        .findOne({
          where: {
            item_id: topologyRequest.item_id,
          },
          relations: {
            parents: {
              _parent: true,
            },
            properties: true,
          },
        });
      if (item?.subsystem === 'server') {
      } else if (item?.subsystem === 'vm') {
        const type = item.properties.find((prop) => prop.property_name === 'PartitionType');
        if (type && type.property_value === 'Virtual IO Server') {
          viosName = item.label;
        }
      }
    }

    let wwns = new Set<string>();
    const [serverItems, switchItems] = [[] as TopologyItem[], [] as TopologyItem[], [] as TopologyItem[]];

    let servers = await getDataSource()
      .getRepository(ObjectItem)
      .find({
        relations: {
          children: {
            _child: {
              mappings: true,
            },
          },
        },
        where: {
          item_id: item?.subsystem === 'server' ? item.item_id : undefined,
          hw_type: 'power',
          subsystem: 'server',
          children: {
            _child: [{
              subsystem: 'virtualfibrenpiv',
              mappings: {
                //wwn: In(wwns.concat(wwns.map((w) => w.toLowerCase()))),
                target: false,
              },
            }, {
              subsystem: 'vm'
            }]
          },
        },
      });


    // ACL Check
    if (request) {
      servers = await ACLCheck.filterObjectItemsWithRequest(request, servers);
    }

    // Map NPIV properties
    const npivIds: string[] = [];
    servers.forEach((device) => {
      npivIds.push(...device.children.filter(r => r._child.subsystem === 'virtualfibrenpiv').map((r) => r.child));
    });

    let npivMapping: { [item_id: string]: {}; } = {};
    const npivProperties = await getDataSource()
      .getRepository(ItemProperty)
      .findBy({
        property_name: In(['AssociatedLogicalPartition', 'PartitionName', 'AdapterName', 'viosName']),
        item_id: In(npivIds),
      });
    npivProperties.forEach((prop) => {
      if (!npivMapping[prop.item_id]) {
        npivMapping[prop.item_id] = {
          [prop.property_name]: prop.property_value,
        };
      } else {
        npivMapping[prop.item_id][prop.property_name] = prop.property_value;
      }
    });

    for (const server of servers) {
      const serverBuilder = createTopologyItemBuilder(server.label, server.item_id)
        .withUrl(new URL().generateFromObject(server));

      const [vmItems, viosItems] = [[] as TopologyItem[], [] as TopologyItem[]];

      const lpars = server.children.filter(r => r._child.subsystem === 'vm').map(r => r._child);
      let connectedLparIds = new Set<string>();

      for (const virtualfibrenpivRelation of server.children.filter(r => r._child.subsystem === 'virtualfibrenpiv')) {
        const virtualfibrenpiv = virtualfibrenpivRelation._child;
        if (!virtualfibrenpiv) continue;

        if (npivMapping[virtualfibrenpiv.item_id]) {
          if (!npivMapping[virtualfibrenpiv.item_id]['AssociatedLogicalPartition']) {
            continue;
          }

          if (item?.subsystem === 'vm' && npivMapping[virtualfibrenpiv.item_id]['AssociatedLogicalPartition'].toLowerCase() !== item.item_id.toLowerCase()
            || (viosName && (viosName !== npivMapping[virtualfibrenpiv.item_id]['viosName']))) {
            continue;
          }

          const vios = lpars.find(
            (lpar) => lpar.label === npivMapping[virtualfibrenpiv.item_id]['viosName']
          );
          if (!vios) {
            continue;
          }

          const wwn = virtualfibrenpiv.mappings[0] ? virtualfibrenpiv.mappings[0].wwn.toUpperCase() : undefined;
          wwns.add(wwn);

          const connectedLpar = npivMapping[virtualfibrenpiv.item_id]['AssociatedLogicalPartition'].toLowerCase();
          if (!connectedLparIds.has(connectedLpar)) {
            connectedLparIds.add(connectedLpar);
          }

          let viosTopologyItem = viosItems.find(v => v.id === vios.item_id);
          if (!viosTopologyItem) {
            viosTopologyItem = createTopologyItemBuilder(vios.label, vios.item_id)
              .withUrl(new URL().generateFromObject(vios))
              .setEmptyGroups()
              .build();
            viosItems.push(viosTopologyItem);
          }

          let vhostGroup = viosTopologyItem.groups?.find(g => g.type === 'vhost');
          if (!vhostGroup) {
            vhostGroup = {
              type: 'vhost',
              label: 'vhost',
              children: [],
            };
            viosTopologyItem.groups.push(vhostGroup);
          }

          vhostGroup.children.push(
            createTopologyItemBuilder(npivMapping[virtualfibrenpiv.item_id]['AdapterName'], virtualfibrenpiv.item_id, true)
              .build()
          );

          let fcGroup = viosTopologyItem.groups?.find(g => g.type === 'fcport');
          if (!fcGroup) {
            fcGroup = {
              type: 'fcport',
              label: 'FC Port',
              children: [],
            };
            viosTopologyItem.groups.push(fcGroup);
          }

          if (!fcGroup.children.find(c => c.id === wwn)) {
            fcGroup.children.push(
              createTopologyItemBuilder(virtualfibrenpiv.label.split(' ')[1], wwn, true)
                .withWwn(wwn)
                .build()
            );
          }

          builder.addConnection(
            wwn,
            virtualfibrenpiv.item_id,
            'fcport',
            'vhost'
          );

          builder.addConnection(
            virtualfibrenpiv.item_id,
            npivMapping[virtualfibrenpiv.item_id]['AssociatedLogicalPartition'],
            'vhost',
            'vm'
          );
        }
      }

      for (const lpar of lpars.filter(l => connectedLparIds.has(l.item_id.toLowerCase()))) {
        if (!lpar) continue;

        vmItems.push(
          createTopologyItemBuilder(lpar.label, lpar.item_id, true)
            .withUrl(new URL().generateFromObject(lpar))
            .build()
        );
      }

      if (viosItems.length > 0 && vmItems.length > 0) {

        serverBuilder.addGroups([{
          type: 'vm',
          label: 'VM',
          children: vmItems,
        }, {
          type: 'vios',
          label: 'VIOS',
          children: viosItems,
        }]);

        serverItems.push(
          serverBuilder
            .build()
        );
      }
    }

    let [switchDevices, switchWwnConnections, switchWwnsTarget, switchWwnsSource] = await this.handleSanSwitches('fcport', Array.from(wwns));
    switchWwnsSource.forEach(wwn => wwns.add(wwn));

    for (const switchDevice of switchDevices) {
      // filter ports without connections
      switchDevice.children = switchDevice.children.filter((child) => {
        return child.wwn && (wwns.has(child.wwn.toLocaleUpperCase()) || wwns.has(child.wwn.toLowerCase()));
      });

      if (switchDevice.children.length > 0) {
        const switchBuilder = createTopologyItemBuilder(switchDevice.label, switchDevice.id);

        for (const port of switchDevice.children) {
          switchBuilder.addChild(
            createTopologyItemBuilder(port.label, port.id, true)
              .withUrl(port.url)
              .withWwn(port.wwn)
              .build()
          );
        }

        switchItems.push(
          switchBuilder
            .withUrl(switchDevice.url)
            .build()
        );
      }
    }

    // filter connections
    switchWwnConnections = switchWwnConnections.filter((conn) => {
      return conn.sourceWwn && conn.destinationWwn && wwns.has(conn.sourceWwn) && wwns.has(conn.destinationWwn);
    });

    for (const connection of switchWwnConnections) {
      builder.addConnection(
        connection.sourceWwn,
        connection.destinationWwn,
        connection.sourceType,
        connection.destinationType,
        connection.percent,
        connection.isWwn
      );
    }

    builder
      .addGroup('Server', 'server', serverItems)
      .addGroup('SAN', 'san', switchItems)
      .setOrder([['server'], ['san']]);


    const layouts: CustomLayout[] = [
      { label: 'LPAR - VIOS - SAN', excludeTypes: ['vhost', 'fcport'], default: true }
    ];

    if (switchItems.length > 0) {
      layouts.push({ label: 'VIOS - SAN', excludeTypes: ['vm', 'vhost', 'fcport'] });
    }

    builder.setLayouts(layouts, { overview: false, all: true });

    const topology = await builder.build();

    return {
      title: 'Topology',
      content: [topology],
    };
  }

  /**
   * IBM Power: SEA Topology
   * TODO outline:
   * - use topology builder
   * - use guiding nesting tree (-> reshape for free)
   */
  static async 'power-sea'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {

    let tab: Tab = {
      title: 'VIOS - Adapter',
      content: [],
    };

    const level = topologyRequest.level ? topologyRequest.level : 'all';

    let pageServerId: string = topologyRequest.item_id;
    if (level == 'vios' || level == 'lpar') {
      const item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id,
        },
        relations: {
          parents: {
            _parent: true,
          },
          properties: true,
        },
        withDeleted: true,
      });

      const server = item?.parents.find((parent) => parent._parent.subsystem === 'server');
      pageServerId = server ? server._parent.item_id : undefined;
    }

    const data = await loadSEAData(pageServerId, level, topologyRequest, request);

    const rawMappings = data.rawMappings;
    const subsystemIdNames = data.subsystemIdNames;
    const cnaLocationMap = data.cnaLocationMap;
    const seaLocationMap = data.seaLocationMap;
    const virtualEthernets = data.virtualEthernets;

    //console.dir(rawMappings, {depth: null});

    //-----------------------------------------------------------------------------------------------------------------
    //
    // LOAD CONNECTIONS INTO TOPOLOGYBOX
    //
    let connections: TopologyConnectionWwn[] = [];

    // arrays below could be handled during prev generation of connections
    // TODO: automatic for each subsys


    let groups: Record<string, TopologyGroup> = {
      server_all_groups: {
        label: "Server",
        children: [],
        type: "server"
      },
    };

    for (const serverId in subsystemIdNames[PowerTSubsystems.SERVER]) {
      const serverName = subsystemIdNames[PowerTSubsystems.SERVER][serverId];

      try {

        // Sets - looked up in nested loops
        let connectionsToLPAR: Record<'CNA' | 'SEA' | 'vSwitch' | 'VLAN' | 'trunk' | 'REA', Set<string>> = {
          'CNA': new Set(),
          'vSwitch': new Set(),
          'VLAN': new Set(),
          'SEA': new Set(),
          'trunk': new Set(),
          'REA': new Set(),
        };

        if (
          !rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.LPAR][serverId]?.length
          || !rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.VIRTUAL_SWITCH][serverId]?.length
          || !rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.VIOS][serverId]?.length
        ) {
          continue;
        }

        let singleServerLparsChildren = [];
        let singleServerAdaptersChildren = [];
        let singleServerVSwitchChildren = [];
        let singleServerREAChildren = [];
        let singleServerVIOSChildren = [];

        for (const lparId of rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.LPAR][serverId]) {

          if (level == 'lpar') {
            if (topologyRequest.item_id != lparId) {
              continue;
            }
          }

          if (!rawMappings[PowerTSubsystems.LPAR][PowerTSubsystems.CLIENT_NETWORK_ADAPTER][lparId]?.length) {
            continue;
          }

          singleServerLparsChildren.push({
            label: subsystemIdNames[PowerTSubsystems.LPAR][lparId],
            id: lparId,
            url: URL.generate('power', 'vm', lparId),
            wwn: lparId,
          });

          for (const clientAdaperId of rawMappings[PowerTSubsystems.LPAR][PowerTSubsystems.CLIENT_NETWORK_ADAPTER][lparId]) {
            singleServerAdaptersChildren.push({
              label: subsystemIdNames[PowerTSubsystems.CLIENT_NETWORK_ADAPTER][clientAdaperId],
              id: clientAdaperId,
              url: cnaLocationMap[clientAdaperId] ?
                virtualEthernets[cnaLocationMap[clientAdaperId]] ?
                  URL.generate('power', 'virtualethernet', cnaLocationMap[clientAdaperId])
                  :
                  undefined
                :
                undefined,
              wwn: clientAdaperId,
            });
            connectionsToLPAR.CNA.add(clientAdaperId);
            connections.push({
              sourceWwn: lparId,
              destinationWwn: clientAdaperId,
              sourceType: "lpar",
              destinationType: "cna",
              text: "",
              isWwn: false
            });
          }
        }

        //
        // vSwitch / VLAN
        //
        // - unique identifier of VLAN on vSwitch is combination: VLAN ID + vSwitch ID
        for (const vswitchId of rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.VIRTUAL_SWITCH][serverId]) {
          if (!rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.VIRTUAL_NETWORK][vswitchId]?.length) {
            continue;
          }
          if (!Array.isArray(rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.CLIENT_NETWORK_ADAPTER][vswitchId])) {
            console.log("Power Topology: No connection: VIRTUAL_SWITCH - CLIENT_NETWORK_ADAPTER: ", vswitchId);
            continue;
          }

          let groupSingleVSwitchVLAN = {
            label: serverName,
            id: `${serverId}-${vswitchId}-vlan`,
            children: [],
            childrenLabel: "VLAN"
          };

          for (const clientAdaperId of rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.CLIENT_NETWORK_ADAPTER][vswitchId]) {
            if (!connectionsToLPAR.CNA.has(clientAdaperId)) {
              // iterate through them instead?
              continue;
            }

            if (!Array.isArray(rawMappings[PowerTSubsystems.CLIENT_NETWORK_ADAPTER][PowerTSubsystems.VIRTUAL_NETWORK][clientAdaperId])) {
              console.log("Power Topology: No connection: Client Adapter - VLAN: ", clientAdaperId);
              continue;
            }

            for (const VLANUID of rawMappings[PowerTSubsystems.CLIENT_NETWORK_ADAPTER][PowerTSubsystems.VIRTUAL_NETWORK][clientAdaperId]) {

              if (!connectionsToLPAR.VLAN.has(VLANUID)) {
                if (!connectionsToLPAR.VLAN.has(VLANUID)) {
                  connectionsToLPAR.VLAN.add(VLANUID);
                  groupSingleVSwitchVLAN.children.push({
                    label: `${subsystemIdNames[PowerTSubsystems.VIRTUAL_NETWORK][VLANUID]}`,
                    id: VLANUID,
                    wwn: VLANUID,
                  });
                }
              }

              if (!Array.isArray(rawMappings[PowerTSubsystems.VIRTUAL_NETWORK][PowerTSubsystems.TRUNK][VLANUID])) {
                console.log("Power Topology: No connection: VIRTUAL_NETWORK - TRUNK: ", VLANUID);
                continue;
              }

              for (const trunkId of rawMappings[PowerTSubsystems.VIRTUAL_NETWORK][PowerTSubsystems.TRUNK][VLANUID]) {
                if (!connectionsToLPAR.trunk.has(trunkId)) {
                  connectionsToLPAR.trunk.add(trunkId);
                }
              }

              connections.push({
                sourceWwn: clientAdaperId,
                destinationWwn: VLANUID,
                sourceType: "cna",
                destinationType: "vlan",
                text: "",
                isWwn: false
              });


            }
          }

          if (!connectionsToLPAR.vSwitch.has(vswitchId)) {
            if (!groupSingleVSwitchVLAN.children.length) {
              continue;
            }
            connectionsToLPAR.vSwitch.add(vswitchId);
            singleServerVSwitchChildren.push({
              label: subsystemIdNames[PowerTSubsystems.VIRTUAL_SWITCH][vswitchId],
              id: vswitchId,
              //url: URL.generate('power', 'vm', vswitchId),
              children: groupSingleVSwitchVLAN.children,
              //groups: [
              //  {
              //    label: 'VLAN',
              //    children: groupSingleVSwitchVLAN.children,
              //    type: 'vlan'
              //  },
              //],
            });

            if (!rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.TRUNK][vswitchId]?.length) {
              continue;
            }
            //for (const trunkId of rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.TRUNK][vswitchId]) {
            //  if (!connectionsToLPAR.trunk.includes(trunkId)) {
            //    connectionsToLPAR.trunk.push(trunkId);
            //  }
            //}
          }

        }

        //
        // SEA TRUNK
        //
        for (const viosId of rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.VIOS][serverId]) {
          const viosName = subsystemIdNames[PowerTSubsystems.VIOS][viosId];

          let groupSingleVIOSTrunk = {
            label: viosName,
            id: `${viosId}-trunk`,
            children: [],
            childrenLabel: "Trunk"
          };

          if (!Array.isArray(rawMappings[PowerTSubsystems.VIOS][PowerTSubsystems.TRUNK][viosId])) {
            console.log("Power Topology: No connection: VIOS - TRUNK: ", viosId);
            continue;
          }


          for (const trunkId of rawMappings[PowerTSubsystems.VIOS][PowerTSubsystems.TRUNK][viosId]) {
            if (!connectionsToLPAR.trunk.has(trunkId)) {
              continue;
            }
            if (!Array.isArray(rawMappings[PowerTSubsystems.TRUNK][PowerTSubsystems.VIRTUAL_NETWORK][trunkId])) {
              console.log("Power Topology: No connection: TRUNK - VIRTUAL_NETWORK: ", trunkId);
              continue;
            }

            groupSingleVIOSTrunk.children.push({
              label: subsystemIdNames[PowerTSubsystems.TRUNK][trunkId],
              id: trunkId,
              url: virtualEthernets[trunkId.replace("-trunk", "")]
                ?
                URL.generate('power', 'virtualethernet', trunkId.replace("-trunk", ""))
                :
                undefined,
              wwn: trunkId,
            });

            for (const VLANUID of rawMappings[PowerTSubsystems.TRUNK][PowerTSubsystems.VIRTUAL_NETWORK][trunkId]) {
              if (!Array.isArray(rawMappings[PowerTSubsystems.TRUNK][PowerTSubsystems.VIRTUAL_SWITCH][trunkId])) {
                console.log("Power Topology: No connection: TRUNK - VIRTUAL_SWITCH: ", trunkId);
                continue;
              }
              for (const vSwitch of rawMappings[PowerTSubsystems.TRUNK][PowerTSubsystems.VIRTUAL_SWITCH][trunkId]) {

                if (!rawMappings[PowerTSubsystems.VIRTUAL_SWITCH][PowerTSubsystems.VIRTUAL_NETWORK][vSwitch].includes(VLANUID)) {
                  continue;
                }
                if (!connectionsToLPAR.VLAN.has(VLANUID)) {
                  continue;
                }

                connections.push({
                  sourceWwn: VLANUID,
                  destinationWwn: trunkId,
                  sourceType: "vlan",
                  destinationType: "sea_trunk",
                  text: "",
                  isWwn: false
                });
              }
            }
          }

          //
          // SEA
          //
          let groupSingleVIOSSea = {
            label: viosName,
            id: `${viosId}-sea`,
            children: [],
            childrenLabel: "SEA"
          };

          if (!Array.isArray(rawMappings[PowerTSubsystems.VIOS][PowerTSubsystems.TRUNK][viosId])) {
            console.log("Power Topology: No connection: VIOS - TRUNK: ", viosId);
            continue;
          }

          for (const seaId of rawMappings[PowerTSubsystems.VIOS][PowerTSubsystems.SEA][viosId]) {

            if (!Array.isArray(rawMappings[PowerTSubsystems.SEA][PowerTSubsystems.TRUNK][seaId])) {
              console.log("Power Topology: No connection: SEA - TRUNK: ", seaId);
              continue;
            }
            for (const trunkId of rawMappings[PowerTSubsystems.SEA][PowerTSubsystems.TRUNK][seaId]) {
              if (!connectionsToLPAR.trunk.has(trunkId)) {
                continue;
              }
              if (!connectionsToLPAR.SEA.has(seaId)) {
                connectionsToLPAR.SEA.add(seaId);

                groupSingleVIOSSea.children.push({
                  label: subsystemIdNames[PowerTSubsystems.SEA][seaId],
                  id: seaId,
                  url: seaLocationMap[seaId] ? URL.generate('power', 'sea', seaLocationMap[seaId]) : undefined,
                  wwn: seaId,
                });

              }

              connections.push({
                sourceWwn: trunkId,
                destinationWwn: seaId,
                sourceType: "sea_trunk",
                destinationType: "sea",
                text: "",
                isWwn: false
              });
            }
          }


          if (groupSingleVIOSTrunk.children.length && groupSingleVIOSSea.children.length) {
            singleServerVIOSChildren.push({
              label: viosName,
              id: viosId,
              url: URL.generate('power', 'vm', viosId),
              groups: [
                {
                  label: 'SEA Trunk (PVID)',
                  children: groupSingleVIOSTrunk.children,
                  type: 'sea_trunk'
                },
                {
                  label: 'SEA',
                  children: groupSingleVIOSSea.children,
                  type: 'sea'
                }
              ],
            });
          }

        }

        //
        // Physical Adapter
        //

        if (!rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.ETHERNET_ADAPTER].hasOwnProperty(serverId)) {
          console.log(`No Ethernet Adapter found at ${subsystemIdNames[PowerTSubsystems.SERVER][serverId]}`);
          continue;
        }

        for (const reaId of rawMappings[PowerTSubsystems.SERVER][PowerTSubsystems.ETHERNET_ADAPTER][serverId]) {
          // SEAs backed by this adapter - direct lookup, an SEA can have more adapters (HA)
          const seaIds: string[] = rawMappings[PowerTSubsystems.ETHERNET_ADAPTER][PowerTSubsystems.SEA][reaId] ?? [];

          for (const seaId of seaIds) {
            if (!connectionsToLPAR.SEA.has(seaId)) {
              continue;
            }

            if (!connectionsToLPAR.REA.has(reaId)) {
              connectionsToLPAR.REA.add(reaId);
              singleServerREAChildren.push({
                label: subsystemIdNames[PowerTSubsystems.ETHERNET_ADAPTER][reaId],
                id: reaId,
                url: subsystemIdNames[PowerTSubsystems.ETHERNET_ADAPTER][reaId].match(/\(.*\)/) ?
                  URL.generate('power', 'generic', reaId.replace("-sea_physical", ""))
                  :
                  undefined,
                wwn: reaId,
              });
            }
            connections.push({
              sourceWwn: seaId,
              destinationWwn: reaId,
              sourceType: "sea",
              destinationType: "sea_physical",
              text: "",
              isWwn: false
            });
          }
        }

        //
        // fill SERVER
        //
        const serverBuilder = createTopologyItemBuilder(serverName, serverId)
          .withUrl(URL.generate('power', 'server', serverId));

        if (singleServerLparsChildren.length) {
          serverBuilder.addGroups(
            [
              {
                label: 'LPAR',
                children: singleServerLparsChildren,
                type: 'lpar'
              },
              {
                label: 'CNA',
                children: singleServerAdaptersChildren,
                type: 'cna'
              },
              {
                label: 'vSwitch / VLAN',
                children: singleServerVSwitchChildren,
                type: 'vlan'
              },
              {
                label: 'VIOS',
                children: singleServerVIOSChildren,
                type: 'vios'
              },
              {
                label: 'REA',
                children: singleServerREAChildren,
                type: 'sea_physical'
              }
            ]
          );
          groups.server_all_groups.children.push(serverBuilder.build());
        }
      }
      catch (error) {
        if (pageServerId === serverId) {
          throw new Error(error);
        } else {
          console.warn("ERROR: Power SEA Topology - " + serverName);
          console.warn(error);
        }

      }
    }

    const topologyBuilder = createTopologyBuilder()
      .addConnections(connections)
      .setExclude([Mode.PARENT])
      .setLimit(100)
      .addGroup(groups.server_all_groups.label, groups.server_all_groups.type, groups.server_all_groups.children)
      .setOrder([["server"]]); // lpar + cna + vSwitch + trunk + sea + rea

    // // TEST
    // topologyBuilder.setLayouts([
    //   {
    //     label: "LPAR - REA",
    //     excludeTypes: ['cna', 'vlan', 'vios'],
    //   }
    // ], { overview: false, all: true });
    // // END TEST

    //let fs = require('fs');
    //fs.writeFile("/home/lpar2rrd/nextgen/nextgen/topology_debug.json", JSON.stringify(custom_data), function(err) {
    //    if (err) {
    //        console.log(err);
    //    }
    //});
    //fs.writeFile("/home/lpar2rrd/nextgen/nextgen/topology_debug_subsystems.json", JSON.stringify(subsystemIdNames), function(err) {
    //    if (err) {
    //        console.log(err);
    //    }
    //});
    //fs.writeFile("/home/lpar2rrd/nextgen/nextgen/topology_debug_raw_mapping.json", JSON.stringify(rawMappings), function(err) {
    //    if (err) {
    //        console.log(err);
    //    }
    //});


    return {
      title: 'Topology',
      content: [await topologyBuilder.build()],
    };
  }


  /**
   * IBM Power SR-IOV Topology
   *
   * Topology Structure:
   *
   * - Server / LPAR
   * - LPAR - LP 1:n
   * - VIOS / LP
   * - LP - SR-IOV Physical n:1
   * - Server / SR-IOV Physical
   * - SR-IOV Physical - SR-IOV 1:1
   * - Server / SR-IOV
   *
   * Server/LPAR - VIOS/SR-IOV Logical - Server/SR-IOV Physical - Server/SR-IOV
   *
   */
  static async 'power-sriov'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {

    let tab: Tab = {
      title: 'SR-IOV',
      content: [],
    };

    const level = topologyRequest.level ? topologyRequest.level : 'all';
    let serverId: string = topologyRequest.item_id;

    if (level == 'vios' || level == 'lpar') {
      const item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: topologyRequest.item_id,
        },
        relations: {
          parents: {
            _parent: true,
          },
          properties: true,
        },
        withDeleted: true,
      });

      const server = item?.parents.find((parent) => parent._parent?.subsystem === 'server');
      serverId = server ? server._parent.item_id : undefined;
    }

    enum mappingPrescription {
      server_LPAR,  // Server / LPAR
      LPAR_LP,      // LPAR - LP 1:n

      server_VIOS,
      VIOS_LP,      // VIOS / LP
      LP_SRIOV,     // LP - SR-IOV n:1
      LP_VIOS, // mapping helper

      LP_SRIOV_PHYS,
      SERVER_SRIOV_PHYS,  // Server / SR-IOV Physical

      SERVER_SRIOV, // Server / SR-IOV
      SRIOV_PHYS_SRIOV,   // SR-IOV - SR-IOV Physical 1:1
    }

    let rawMappings = {};
    rawMappings[mappingPrescription.server_LPAR] = {};
    rawMappings[mappingPrescription.server_VIOS] = {};
    rawMappings[mappingPrescription.LPAR_LP] = {};
    rawMappings[mappingPrescription.VIOS_LP] = {};
    rawMappings[mappingPrescription.LP_SRIOV] = {};
    rawMappings[mappingPrescription.LP_VIOS] = {};
    rawMappings[mappingPrescription.LP_SRIOV_PHYS] = {};
    rawMappings[mappingPrescription.SERVER_SRIOV_PHYS] = {};
    rawMappings[mappingPrescription.SERVER_SRIOV] = {};
    rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV] = {};

    enum Subsystems {
      server = 'server',
      LPAR = 'lpar',
      VIOS = 'vios',
      sriovlogical = 'sriovlogical',
      sriovphysical = 'sriovphysical',
      sriov = 'sriov',
    }

    let subsystemIdNames = {};
    subsystemIdNames[Subsystems.server] = {};
    subsystemIdNames[Subsystems.LPAR] = {};
    subsystemIdNames[Subsystems.VIOS] = {};
    subsystemIdNames[Subsystems.sriovlogical] = {};
    subsystemIdNames[Subsystems.sriovphysical] = {};
    subsystemIdNames[Subsystems.sriov] = {};

    enum relationPropertyName {
      SERVER = 'server',
      VIOS = 'related_vios',
      LPAR = 'related_lpar',
      SRIOV = 'related_sriov',
      SRIOV_PHYS = 'related_sriov_physical',
    }


    // TODO: filter out VIOSs
    //
    // Servers
    //
    {

      let allServers = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: 'power',
          subsystem: 'server',
        },
      });

      if (serverId) {
        allServers = allServers.filter(item => item.item_id == serverId);
      }

      if (request) {
        allServers = await ACLCheck.filterObjectItemsWithRequest(request, allServers);
      };
      for (let server of allServers) {
        subsystemIdNames[Subsystems.server][server.item_id] = server.alias ? server.alias : server.label;
      }

    }
    //
    // LPAR
    //
    {
      let allLparItems = await getDataSource().getRepository(ObjectItem).find({
        relations: {
          parents: {
            _parent: true
          },
          properties: true,
        },
        where: {
          hw_type: 'power',
          subsystem: 'vm',
          properties: [{
            property_name: "PartitionType",
          }],
          parents: serverId ? {
            parent: serverId,
          } : undefined,
        },
        withDeleted: true,
      });


      if (request) {
        allLparItems = await ACLCheck.filterObjectItemsWithRequest(request, allLparItems);
      };

      for (const lpar of allLparItems) {
        // LPAR level = allow only current LPAR
        subsystemIdNames[Subsystems.LPAR][lpar.item_id] = lpar.alias ? lpar.alias : lpar.label;

        // map servers
        // collect labels
        const serverId = lpar.parents.filter(par => par._parent.subsystem == 'server')?.[0]?.parent;
        if (!serverId) {
          console.log(`Missing server parent for ${lpar}`);
          continue;
        }
        const lparType = lpar.properties.filter(property => property.property_name == "PartitionType")[0]?.property_value;
        if (lparType && lparType == 'Virtual IO Server') {
          if (!Array.isArray(rawMappings[mappingPrescription.server_VIOS][serverId]) || !rawMappings[mappingPrescription.server_VIOS][serverId].length) {
            rawMappings[mappingPrescription.server_VIOS][serverId] = [];
          }
          rawMappings[mappingPrescription.server_VIOS][serverId].push(lpar.item_id);

        }

        if (level == 'lpar') {
          if (lpar.item_id != topologyRequest.item_id) {
            continue;
          }
        }

        if (!Array.isArray(rawMappings[mappingPrescription.server_LPAR][serverId]) || !rawMappings[mappingPrescription.server_LPAR][serverId].length) {
          rawMappings[mappingPrescription.server_LPAR][serverId] = [];
        }

        rawMappings[mappingPrescription.server_LPAR][serverId].push(lpar.item_id);
      }

    }
    //
    // SR-IOV Logical
    //
    {

      const sriovLogical: ObjectItem[] = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: 'power',
          subsystem: 'sriovlogical',
          properties: [
            {
              property_name: relationPropertyName.LPAR,
            },
            {
              property_name: relationPropertyName.VIOS,
            },
            {
              property_name: relationPropertyName.SRIOV,
            },
            {
              property_name: relationPropertyName.SRIOV_PHYS,
            },
          ],
          parents: serverId ? {
            parent: serverId,
          } : undefined,
        },
        relations: {
          properties: true,
          parents: {
            _parent: true
          },
        },
        withDeleted: true,
      });

      for (const item of sriovLogical) {
        let sriovLogLabel = item.alias ? item.alias : item.label;
        //sriovLogLabel = sriovLogLabel.replace(/.+\-S/i, "S");
        sriovLogLabel = sriovLogLabel.replace(/.+\./i, "");
        subsystemIdNames[Subsystems.sriovlogical][item.item_id] = sriovLogLabel;
        //
        // LPAR - LP
        //
        let LPARID = item.properties.filter(property => property.property_name == relationPropertyName.LPAR)[0]?.property_value;

        if (level == 'lpar') {
          if (LPARID != topologyRequest.item_id) {
            continue;
          }
        }

        if (!Array.isArray(rawMappings[mappingPrescription.LPAR_LP][LPARID]) || !rawMappings[mappingPrescription.LPAR_LP][LPARID].length) {
          rawMappings[mappingPrescription.LPAR_LP][LPARID] = [];
        }
        rawMappings[mappingPrescription.LPAR_LP][LPARID].push(item.item_id);

        //
        // SERVER - LP
        //
        //let serverId  = item.parents.filter(par=>par._parent.subsystem=='server')[0].parent;
        //if (! Array.isArray(rawMappings[mappingPrescription.SERVER_LP][serverId]) || ! rawMappings[mappingPrescription.SERVER_LP][serverId].length) {
        //    rawMappings[mappingPrescription.SERVER_LP][serverId] = [];
        //}
        //rawMappings[mappingPrescription.SERVER_LP][serverId].push(item.item_id)
        //
        // VIOS - LP
        //
        const VIOSID = item.properties.filter(property => property.property_name == relationPropertyName.VIOS)[0]?.property_value;
        if (!Array.isArray(rawMappings[mappingPrescription.VIOS_LP][VIOSID]) || !rawMappings[mappingPrescription.VIOS_LP][VIOSID].length) {
          rawMappings[mappingPrescription.VIOS_LP][VIOSID] = [];
        }
        rawMappings[mappingPrescription.VIOS_LP][VIOSID].push(item.item_id);
        //rawMappings[mappingPrescription.LP_VIOS][item.item_id] = [VIOSID];

        //
        // LP - SRIOV
        //
        const SRIOVID = item.properties.filter(property => property.property_name == relationPropertyName.SRIOV)[0]?.property_value;
        if (!Array.isArray(rawMappings[mappingPrescription.LP_SRIOV][item.item_id]) || !rawMappings[mappingPrescription.LP_SRIOV][item.item_id].length) {
          rawMappings[mappingPrescription.LP_SRIOV][item.item_id] = [];
        }
        rawMappings[mappingPrescription.LP_SRIOV][item.item_id].push(SRIOVID);
        //
        // LP - SRIOV PHYSICAL
        //
        const SRIOVPHYSID = item.properties.filter(property => property.property_name == relationPropertyName.SRIOV_PHYS)[0]?.property_value;
        subsystemIdNames[Subsystems.sriovphysical][SRIOVPHYSID] = SRIOVPHYSID;
        if (!Array.isArray(rawMappings[mappingPrescription.LP_SRIOV_PHYS][item.item_id]) || !rawMappings[mappingPrescription.LP_SRIOV_PHYS][item.item_id].length) {
          rawMappings[mappingPrescription.LP_SRIOV_PHYS][item.item_id] = [];
        }
        rawMappings[mappingPrescription.LP_SRIOV_PHYS][item.item_id].push(SRIOVPHYSID);
      }

    }
    //
    // SR-IOV Phys
    //
    {

      const sriovPhysical: ObjectItem[] = await getDataSource().getRepository(ObjectItem).find({
        where: {
          hw_type: 'power',
          subsystem: 'sriovphysical',
          properties: [
            {
              property_name: relationPropertyName.LPAR,
            },
            {
              property_name: relationPropertyName.SRIOV,
            },
            //{
            //  property_name: "PhysicalPortID",
            //},
          ],
          parents: serverId ? {
            parent: serverId,
          } : undefined,
        },
        relations: {
          properties: true,
          parents: {
            _parent: true
          },
        },
        withDeleted: true,
      });

      for (const item of sriovPhysical) {
        //
        // SERVER - Phys Port
        //
        if (level == "lpar") {
          if (!(item.item_id in subsystemIdNames[Subsystems.sriovphysical])) {
            continue;
          }
        }
        //
        // SERVER / SR-IOV Physical
        //
        let sriovphysLabel = item.alias ? item.alias : item.label;
        //sriovphysLabel = sriovphysLabel.replace(/.+\-T/i, "T");
        sriovphysLabel = sriovphysLabel.replace(/.+\./i, "");
        //let sriovPortID  = item.properties.filter(property=>property.property_name=="PhysicalPortID")[0].property_value;
        subsystemIdNames[Subsystems.sriovphysical][item.item_id] = sriovphysLabel;

        const serverId = item.parents.filter(par => par._parent.subsystem == 'server')?.[0]?.parent;
        if (!serverId) {
          console.log(`Missing server parent for ${item}`);
          continue;
        }
        if (!Array.isArray(rawMappings[mappingPrescription.SERVER_SRIOV_PHYS][serverId]) || !rawMappings[mappingPrescription.SERVER_SRIOV_PHYS][serverId].length) {
          rawMappings[mappingPrescription.SERVER_SRIOV_PHYS][serverId] = [];
        }
        rawMappings[mappingPrescription.SERVER_SRIOV_PHYS][serverId].push(item.item_id);
        //
        // Server / SR-IOV
        //
        const sriovID = item.properties.filter(property => property.property_name == relationPropertyName.SRIOV)[0]?.property_value;
        if (!Array.isArray(rawMappings[mappingPrescription.SERVER_SRIOV][serverId]) || !rawMappings[mappingPrescription.SERVER_SRIOV][serverId].length) {
          rawMappings[mappingPrescription.SERVER_SRIOV][serverId] = [];
        }
        rawMappings[mappingPrescription.SERVER_SRIOV][serverId].push(sriovID);
        //
        // SR-IOV Physical - SR-IOV
        //
        if (!Array.isArray(rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][item.item_id]) || !rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][item.item_id].length) {
          rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][item.item_id] = [];
        }
        rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][item.item_id].push(sriovID);

      }

    }

    //console.dir(rawMappings, { depth: null });

    //-----------------------------------------------------------------------------------------------------------------
    // MAPPING INTO TOPOLOGY BOX
    //-----------------------------------------------------------------------------------------------------------------
    let connections: TopologyConnectionWwn[] = [];

    let groups: Record<string, TopologyGroup> = {
      server_all_groups: {
        label: "Server",
        children: [],
        type: "server"
      },
    };

    for (const serverId in subsystemIdNames[Subsystems.server]) {
      const serverName = subsystemIdNames[Subsystems.server][serverId];

      if (!rawMappings[mappingPrescription.server_VIOS][serverId]) {
        continue;
      }


      let groupSingleServerLpars = {
        label: serverName,
        id: `${serverId}-lpar`,
        url: URL.generate('power', 'server', serverId),
        children: [],
        childrenLabel: "LPAR"
      };
      let groupSingleServerVIOSSriovlogical = {
        label: serverName,
        id: `${serverId}-sriovlog`,
        url: URL.generate('power', 'server', serverId),
        children: [],
        childrenLabel: "SR-IOV Phys"
      };

      let groupSingleServerPhysPorts = {
        label: serverName,
        id: `${serverId}-sriovphys`,
        url: URL.generate('power', 'server', serverId),
        children: [],
        childrenLabel: "SR-IOV Phys"
      };

      let groupSingleServerSriovAdapter = {
        label: serverName,
        id: `${serverId}-sriov`,
        url: URL.generate('power', 'server', serverId),
        children: [],
        childrenLabel: "SR-IOV Adapter"
      };
      //
      // SERVER/LPAR
      //
      for (const lparId of rawMappings[mappingPrescription.server_LPAR][serverId]) {
        if (!rawMappings[mappingPrescription.LPAR_LP][lparId]) {
          continue;
        }
        groupSingleServerLpars.children.push({
          label: subsystemIdNames[Subsystems.LPAR][lparId],
          id: lparId,
          url: URL.generate('power', 'vm', lparId),
          wwn: lparId,
        });
      }
      if (!groupSingleServerLpars.children.length) {
        continue;
      }

      //
      // VIOS/LP
      //
      for (const viosID of rawMappings[mappingPrescription.server_VIOS][serverId]) {

        const viosName = subsystemIdNames[Subsystems.LPAR][viosID];
        let groupSingleVIOSLogPorts = {
          label: viosName,
          id: `${viosID}-sriovlogical`,
          url: URL.generate('power', 'vm', viosID),
          children: [],
          childrenLabel: "SR-IOV Logical"
        };

        if (!rawMappings[mappingPrescription.VIOS_LP][viosID]) {
          continue;
        }
        for (const LogPort of rawMappings[mappingPrescription.VIOS_LP][viosID]) {
          groupSingleVIOSLogPorts.children.push({
            label: subsystemIdNames[Subsystems.sriovlogical][LogPort],
            id: LogPort,
            url: URL.generate('power', 'sriovlogical', LogPort),
            wwn: LogPort,
          });

        }

        if (groupSingleVIOSLogPorts.children.length) {
          groupSingleServerVIOSSriovlogical.children.push({
            label: viosName,
            id: viosID,
            groups: [
              {
                label: 'SR-IOV Logical',
                children: groupSingleVIOSLogPorts.children,
                type: 'sriovlogical'
              },
            ],
          });

        }

      }

      //
      // LPAR - LP
      // VIOS/SRIOV Phys
      // LP - SRIOV Phys
      //
      let connectedPhysPorts = [];
      let connectedPhysToSriov = [];

      for (const lparId of rawMappings[mappingPrescription.server_LPAR][serverId]) {
        if (!rawMappings[mappingPrescription.LPAR_LP][lparId]) {
          continue;
        }
        for (const LogPort of rawMappings[mappingPrescription.LPAR_LP][lparId]) {
          //let cna_combined_label = `${subsystemIdNames[Subsystems.LPAR][lparId]}`;
          connections.push({
            sourceWwn: lparId,
            destinationWwn: LogPort,
            sourceType: "lpar",
            destinationType: "sriovlogical",
            text: "",
            isWwn: false
          });

          for (const PhysPort of rawMappings[mappingPrescription.LP_SRIOV_PHYS][LogPort]) {
            if (!connectedPhysPorts.includes(PhysPort)) {
              connectedPhysPorts.push(PhysPort);
              groupSingleServerPhysPorts.children.push({
                label: subsystemIdNames[Subsystems.sriovphysical][PhysPort],//subsystemIdNames[Subsystems.sriovlogical][LogPort],
                id: PhysPort,
                url: URL.generate('power', 'sriovphysical', PhysPort),
                wwn: PhysPort,
              });
            }
            connections.push({
              sourceWwn: LogPort,
              destinationWwn: PhysPort,
              sourceType: "sriovlogical",
              destinationType: "sriovphysical",
              text: "",
              isWwn: false
            });

            for (const sriov of rawMappings[mappingPrescription.SRIOV_PHYS_SRIOV][PhysPort]) {
              if (!connectedPhysToSriov.includes(PhysPort)) {
                connectedPhysToSriov.push(PhysPort);
                groupSingleServerSriovAdapter.children.push({
                  label: sriov,//subsystemIdNames[Subsystems.sriovlogical][LogPort],
                  id: sriov,
                  wwn: sriov,
                });

                connections.push({
                  sourceWwn: PhysPort,
                  destinationWwn: sriov,
                  sourceType: "sriovphysical",
                  destinationType: "sriov",
                  text: "",
                  isWwn: false
                });
              }
            }
          }
        }
      }

      if (!groupSingleServerPhysPorts.children.length) {
        console.log("Skipping: groupSingleServerPhysPorts.children.length");
        continue;
      }


      const serverBuilder = createTopologyItemBuilder(serverName, serverId)
        .withUrl(URL.generate('power', 'server', serverId));

      if (groupSingleServerPhysPorts.children.length) {
        serverBuilder.addGroups(
          [
            {
              label: 'LPAR',
              children: groupSingleServerLpars.children,
              type: 'lpar'
            },
            {
              label: 'VIOS',
              children: groupSingleServerVIOSSriovlogical.children,
              type: 'vios'
            },
            {
              label: 'SR-IOV Physical',
              children: groupSingleServerPhysPorts.children,
              type: 'sriovphysical'
            },
            {
              label: 'SR-IOV Adapter',
              children: groupSingleServerSriovAdapter.children,
              type: 'sriov'
            },
          ]
        );
        groups.server_all_groups.children.push(serverBuilder.build());

      }



    } // eof server cycle

    const topologyBuilder = createTopologyBuilder()
      .addConnections(connections)
      .setExclude([Mode.PARENT])
      .setLimit(300)
      .addGroup(groups.server_all_groups.label, groups.server_all_groups.type, groups.server_all_groups.children)
      .setOrder([["server"]]);

    //console.dir(custom_data, {depth: null});

    return {
      title: 'Topology',
      content: [await topologyBuilder.build()],
    };
  }

  static async handleStorageVolumes(destinationType: string, volumeIds: string[], destinationLunToId: { [lunId: string]: string | string[]; }, childLabel?: string): Promise<[TopologyItem[], TopologyConnectionWwn[]]> {
    const storageItems: TopologyItem[] = [];
    const connections: TopologyConnectionWwn[] = [];

    // merge duplicate LUN IDs (case-insensitive) into a single entry in destinationLunToId
    for (const lunId in destinationLunToId) {
      if (lunId.toLowerCase() !== lunId) {
        const lowerLunId = lunId.toLowerCase();
        if (destinationLunToId[lowerLunId]) {
          if (Array.isArray(destinationLunToId[lowerLunId])) {
            destinationLunToId[lowerLunId] = [...new Set([...destinationLunToId[lowerLunId], ...(Array.isArray(destinationLunToId[lunId]) ? destinationLunToId[lunId] : [destinationLunToId[lunId]])])];
          } else {
            destinationLunToId[lowerLunId] = [destinationLunToId[lowerLunId], ...(Array.isArray(destinationLunToId[lunId]) ? destinationLunToId[lunId] : [destinationLunToId[lunId]])];
          }
        } else {
          destinationLunToId[lowerLunId] = destinationLunToId[lunId];
        }
        delete destinationLunToId[lunId];
      }
    }

    const storages = await getDataSource().getRepository(ObjectItem).find({
      relations: {
        children: {
          _child: {
            mappings: true,
            properties: true // tmp
          }
        }
      }, where: {
        subsystem: 'device',
        children: {
          // Backing storage exposed to a VMware datastore can be a file
          // 'volume' (NFS) or a block 'lun' (FC/iSCSI). NetApp models FC LUNs
          // as subsystem 'lun' with the host NAA in storage_mappings, so both
          // must be matched or LUN-backed VMFS datastores never pair.
          _child: [{
            subsystem: In(['volume', 'lun']),
            mappings: [
              {
                target: false,
                wwn: Any(volumeIds.map((v) => v.toLowerCase())),
              },
              {
                target: false,
                wwn: Any(volumeIds.map((v) => v.toUpperCase())),
              },
            ]
          }, {
            subsystem: In(['volume', 'lun']),
            properties: [{
              property_name: 'lun_id',
              property_value: Any(volumeIds.map((v) => v.toLowerCase())),
            }, {
              property_name: 'lun_id',
              property_value: Any(volumeIds.map((v) => v.toUpperCase())),
            }]
          }]
        },
      }
    });

    let mappedWwns: string[] = [];
    for (const storage of storages) {
      const storageBuilder = createTopologyItemBuilder(storage.label, storage.item_id);

      if (childLabel) {
        storageBuilder.withChildrenLabel(childLabel);
      }

      for (const relation of storage.children) {
        const volume = relation?._child;
        if (!volume) {
          continue;
        }

        let mappingLunId = volume.mappings.find(m => !m.target)?.wwn;
        let propertyLunId = volume.properties.find(p => p.property_name === 'lun_id')?.property_value;

        storageBuilder.addChild(
          createTopologyItemBuilder(volume.label, volume.item_id, true)
            .withUrl(new URL().generateFromObject(volume))
            //.withWwn(lunId)
            .build()
        );

        const validId = (id: string | undefined) => id && id !== '-' ? id : undefined;
        const mLun = validId(mappingLunId);
        const pLun = validId(propertyLunId);
        const mLunMapped = mLun ? destinationLunToId[mLun.toLowerCase()] || destinationLunToId[mLun.toUpperCase()] : undefined;
        const pLunMapped = pLun ? destinationLunToId[pLun.toLowerCase()] || destinationLunToId[pLun.toUpperCase()] : undefined;

        const destination = mLunMapped || pLunMapped;

        if (!destination) {
          continue;
        }

        if (mLunMapped) {
          mappedWwns.push(mLun as string);
        } else {
          mappedWwns.push(pLun as string);
        }

        if (Array.isArray(destination)) {
          for (const dest of destination) {
            if (validId(dest)) {
              connections.push({
                sourceWwn: volume.item_id,
                destinationWwn: dest,
                sourceType: 'volume',
                destinationType: destinationType,
                text: '',
                isWwn: false,
              });
            }
          }
        } else {
          connections.push({
            sourceWwn: volume.item_id,
            destinationWwn: destination,
            sourceType: 'volume',
            destinationType: destinationType,
            text: '',
            isWwn: false,
          });
        }
      }

      storageItems.push(
        storageBuilder
          .withUrl(new URL().generateFromObject(storage))
          .build()
      );
    }

    const otherMappings = Object.keys(destinationLunToId).filter((lun) => !mappedWwns.includes(lun.toLowerCase()) && !mappedWwns.includes(lun.toUpperCase()));
    if (otherMappings.length) {

      const storageBuilder = createTopologyItemBuilder("Unknown volume", "unmapped-volumes");

      for (const lun of otherMappings) {
        const destination = destinationLunToId[lun];

        if (destination) {
          const id = `unmapped-${lun}`;
          storageBuilder.addChild(
            createTopologyItemBuilder(lun, id, true)
              //.withWwn(lunId)
              .build()
          );

          const validId = (id: string | undefined) => id && id !== '-' ? id : undefined;
          if (Array.isArray(destination)) {
            for (const dest of destination) {
              if (validId(dest)) {
                connections.push({
                  sourceWwn: id,
                  destinationWwn: dest,
                  sourceType: 'volume',
                  destinationType: destinationType,
                  text: '',
                  isWwn: false,
                });
              }
            }
          } else {
            connections.push({
              sourceWwn: id,
              destinationWwn: destination,
              sourceType: 'volume',
              destinationType: destinationType,
              text: '',
              isWwn: false,
            });
          }
        }
      }

      storageItems.push(
        storageBuilder
          .build()
      );
    }


    return [storageItems, connections];
  }

  static async handleSanSwitches(destinationType: string, destinationWwns?: string[]): Promise<[TopologyItem[], TopologyConnectionWwn[], string[], string[]]> {
    const devices = await this.#getSanSwitches();
    let wwnConnections: TopologyConnectionWwn[] = [];
    let items: TopologyItem[] = [];
    let wwnsTarget: string[] = [];
    let wwnsSource: string[] = [];

    for (const device of devices) {
      let children: TopologyItem[] = [];
      for (const relation of device.children) {
        const port = relation._child;

        const myWwn = port.mappings.find((wwn) => wwn.target === false);

        // skip ports without own WWN
        if (myWwn) {
          for (const mapping of port.mappings) {
            if (mapping.target === false) {
              continue;
            }

            if (destinationWwns && !destinationWwns.includes(mapping.wwn)) {
              continue;
            }

            wwnsTarget.push(mapping.wwn);
            wwnsSource.push(myWwn.wwn);

            if (port.heatmaps.length >= 2) {
              const data_in_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_in_util');
              const data_out_util = port.heatmaps.find((heatmap) => heatmap.metric === 'data_out_util');
              if (data_out_util && data_in_util) {
                wwnConnections.push({
                  sourceWwn: myWwn.wwn,
                  destinationWwn: mapping.wwn,
                  sourceType: 'san',
                  destinationType: destinationType,
                  percent: +((data_out_util.value + data_in_util.value) / 2).toFixed(2),
                  text: '',
                  isWwn: true,
                });
              }
            } else {
              wwnConnections.push({
                sourceWwn: myWwn.wwn,
                destinationWwn: mapping.wwn,
                sourceType: 'san',
                destinationType: destinationType,
                text: '',
                isWwn: true,
              });
            }
          }
          children.push({
            label: port.label,
            id: port.item_id,
            url: new URL().generateFromObject(port),
            wwn: myWwn.wwn,
          });
        }
      }
      items.push({
        label: device.label,
        id: device.item_id,
        url: new URL().generateFromObject(device),
        childrenLabel: 'Port',
        children: children,
      });
    }

    return [items, wwnConnections, wwnsTarget, wwnsSource];
  }

  static async #getSanSwitches(fabric_id?: string, cisco?: boolean, device_id?: string, port_id?: string): Promise<ObjectItem[]> {
    return await getDataSource()
      .getRepository(ObjectItem)
      .find({
        relations: {
          hw_type_entity: true,
          children: {
            _child: {
              mappings: true,
              heatmaps: true,
              parents: cisco && fabric_id ? true : undefined,
            },
          },
          parents: !cisco && fabric_id ? true : undefined,
        },
        where: {
          subsystem: 'device',
          item_id: device_id,
          hw_type_entity: {
            class: 'san',
          },
          children: {
            _child: {
              subsystem: 'sanport',
              mappings: true,
              item_id: port_id,
              parents:
                cisco && fabric_id
                  ? {
                    parent: fabric_id,
                  }
                  : undefined,
            },
          },
          parents:
            !cisco && fabric_id
              ? {
                parent: fabric_id,
              }
              : undefined,
        },
      });
  }

  static async getLanSwitches(request: Request): Promise<{ [switchId: string]: { label: string; item_id: string; ports: LanTopologyPort[]; }; }> {
    let devices = await getDataSource().getRepository(ObjectItem).find({
      relations: {
        children: {
          _child: {
            heatmaps: true
          }
        },
        hw_type_entity: true
      },
      where: {
        hw_type_entity: {
          class: 'lan'
        },
        subsystem: 'device',
      }
    });

    devices = await ACLCheck.filterObjectItemsWithRequest(request, devices);

    const portIds: string[] = [];
    devices.forEach(device => {
      device.children.forEach(relation => {
        if (relation._child) {
          portIds.push(relation._child.item_id);
        }
      });
    });

    // CDP: also load cdpLocChassisId (MAC-based lookup) and sysName (hostname-based lookup)
    const devicesProperties = await getDataSource().getRepository(ItemProperty).find({
      where: {
        item_id: In(devices.map(device => device.item_id)),
        property_name: In(['lldpLocChassisId', 'cdpLocChassisId', 'sysName'])
      }, relations: {
        _item: true
      }
    });
    // MAC → device: used for LLDP (lldp_neighbor_mac) and CDP when remote_system is a MAC
    const devicePropertiesMap = new Map<string, { label: string; item_id: string; }>();
    // sysName → device: used for CDP when remote_system is a hostname
    const deviceSysNameMap = new Map<string, { label: string; item_id: string; }>();
    devicesProperties.forEach(prop => {
      if (prop.property_name === 'sysName') {
        deviceSysNameMap.set(prop.property_value.toLowerCase(), {
          label: prop._item.label,
          item_id: prop.item_id
        });
      } else {
        devicePropertiesMap.set(prop.property_value, {
          label: prop._item.label,
          item_id: prop.item_id
        });
      }
    });

    //console.log(devicePropertiesMap);

    // CDP: also load remote_system and remote_port (stored by LanCisco.pm from cdpCacheDeviceId/cdpCacheDevicePort)
    const properties = await getDataSource().getRepository(ItemProperty).find({
      where: {
        item_id: In(portIds),
        property_name: In(['lldp_neighbor_mac', 'lldp_neighbor_name', 'lldp_neighbor_port', 'remote_system', 'remote_port', 'mac_address'])
      }
    });
    const propertiesMap = new Map<string, { lldp_neighbor_mac: string; lldp_neighbor_name: string; lldp_neighbor_port: string; remote_system: string; remote_port: string; mac_address: string; }>();
    properties.forEach(prop => {
      if (!propertiesMap.has(prop.item_id)) {
        propertiesMap.set(prop.item_id, {
          lldp_neighbor_mac: '',
          lldp_neighbor_name: '',
          lldp_neighbor_port: '',
          remote_system: '',
          remote_port: '',
          mac_address: ''
        });
      }
      propertiesMap.get(prop.item_id)[prop.property_name] = prop.property_value;
    });

    const switchWithPorts: { [switchId: string]: { label: string; item_id: string; ports: LanTopologyPort[]; }; } = {};
    for (const device of devices) {
      const connectedPorts: LanTopologyPort[] = [];
      for (const relation of device.children) {
        const port = relation._child;

        // skip soft deleted ports
        if (!port) {
          continue;
        }

        const portProperties = propertiesMap.get(port.item_id);
        // skip ports wihtout properties
        //if (!portProperties) {
        //  continue;
        //}

        // CDP takes priority over LLDP; LLDP is used as fallback when no CDP data is available
        const remoteSystem = portProperties?.remote_system;
        const hasLldp = !!(portProperties?.lldp_neighbor_mac || portProperties?.lldp_neighbor_port);

        let neighborPort: string;
        let connectedSwitchInfo: { label: string; mac: string; item_id: string; };

        if (remoteSystem) {
          // CDP – has priority; remote_system is either a MAC or a hostname (sysName)
          neighborPort = portProperties.remote_port;
          let resolvedSwitch: { label: string; item_id: string; } | undefined;
          if (isMacAddress(remoteSystem)) {
            resolvedSwitch = devicePropertiesMap.get(remoteSystem);
          } else {
            resolvedSwitch = deviceSysNameMap.get(remoteSystem.toLowerCase());
          }
          connectedSwitchInfo = {
            label: resolvedSwitch?.label ?? remoteSystem,
            mac: remoteSystem,
            item_id: resolvedSwitch?.item_id ?? null
          };
        } else if (hasLldp) {
          // LLDP – fallback
          const neighborMac = portProperties.lldp_neighbor_mac;
          neighborPort = portProperties.lldp_neighbor_port;
          connectedSwitchInfo = {
            label: devicePropertiesMap.get(neighborMac)?.label ?? null,
            mac: neighborMac,
            item_id: devicePropertiesMap.get(neighborMac)?.item_id ?? null
          };
        }

        connectedPorts.push({
          item_id: port.item_id,
          label: port.label,
          hw_type: port.hw_type,
          data_in_util: port.heatmaps.find((heatmap) => heatmap.metric === 'data_in_util')?.value,
          data_out_util: port.heatmaps.find((heatmap) => heatmap.metric === 'data_out_util')?.value,
          connected_port: {
            label: neighborPort,
            item_id: null
          },
          connected_switch: connectedSwitchInfo ?? { label: null, mac: null, item_id: null },
          macs: parseLearnedMacs(portProperties?.mac_address)
        });
      }
      switchWithPorts[device.item_id] = {
        label: device.label,
        item_id: device.item_id,
        ports: connectedPorts
      };
    }

    // connect ports
    for (const switchId in switchWithPorts) {
      for (const port of switchWithPorts[switchId].ports) {
        if (!port.connected_port.item_id && port.connected_switch.item_id) {
          const connectedDevice = switchWithPorts[port.connected_switch.item_id];
          if (connectedDevice) {
            // normalizePortName handles full Cisco names (e.g. "Ethernet0/1") and abbreviated ones (e.g. "Et0-1")
            const needle = normalizePortName(port.connected_port.label);
            const connectedPort = connectedDevice.ports.find(p => normalizePortName(p.label) === needle);
            if (connectedPort) {
              port.connected_port.item_id = connectedPort.item_id;
              port.connected_port.label = connectedPort.label;
            }
          }
        }
      }
    }

    //console.log(JSON.stringify(switchWithPorts, null, 2));

    return switchWithPorts;
  }

  private static async cyberneticsVtlTopology(
    view:
      | "library-drives"
      | "drive-mounted-tapes"
      | "cyraid-storage-disks"
      | "physical-library-drives"
      | "physical-drive-tapes"
      | "virtual-drive-physical-drives",
    topologyRequest: TopologyRequest,
    request?: Request
  ): Promise<Tab> {
    try {
      const { CyberneticsVtlTopologyBuilder } = await import("./topology/builders/CyberneticsVtlTopologyBuilder");
      const topology = await CyberneticsVtlTopologyBuilder.build(view, topologyRequest, request);
      return {
        title: "Topology",
        content: [topology],
      };
    } catch (error) {
      console.error(`Cybernetics VTL topology '${view}' failed:`, error);
      const emptyTopology = await createTopologyBuilder().setLimit(Topology.DEFAULT_LIMIT).build();
      return {
        title: "Topology",
        content: [emptyTopology],
      };
    }
  }

  static async "cyberneticsvtl-library-drives"(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    return this.cyberneticsVtlTopology("library-drives", topologyRequest, request);
  }

  static async "cyberneticsvtl-drive-mounted-tapes"(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    return this.cyberneticsVtlTopology("drive-mounted-tapes", topologyRequest, request);
  }

  static async "cyberneticsvtl-cyraid-storage-disks"(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    return this.cyberneticsVtlTopology("cyraid-storage-disks", topologyRequest, request);
  }

  static async "cyberneticsvtl-physical-library-drives"(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    return this.cyberneticsVtlTopology("physical-library-drives", topologyRequest, request);
  }

  static async "cyberneticsvtl-physical-drive-tapes"(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    return this.cyberneticsVtlTopology("physical-drive-tapes", topologyRequest, request);
  }

  static async "cyberneticsvtl-virtual-drive-physical-drives"(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    return this.cyberneticsVtlTopology("virtual-drive-physical-drives", topologyRequest, request);
  }

  static async 'tape-topology-v2'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    try {
      const {
        TapeTopologyBuilder,
        TapeTopologyFactory
      } = await import('./topology/index');

      // Determine vendor and hardware type from request
      const hwType = topologyRequest.hw_type as string;
      const vendor = TapeTopologyFactory.getVendorFromHwType(hwType);

      // // Validate supported hardware type
      // if (!TapeTopologyFactory.isSupportedHwType(hwType)) {
      //   const warningBox = new TextBox();
      //   warningBox.text = `Unsupported hardware type for tape topology: ${hwType}`;
      //   return {
      //     title: 'Topology',
      //     content: [warningBox]
      //   };
      // }

      // Build hierarchy using factory
      const hierarchy = await TapeTopologyFactory.createHierarchy(
        topologyRequest.item_id || '',
        vendor,
        hwType as any,
        request
      );

      // Build topology with validation
      const buildResult = await TapeTopologyBuilder.buildFor(
        vendor,
        hwType as any,
        hierarchy
      );

      // Create response tab
      const tab: Tab = {
        title: 'Topology',
        content: []
      };

      if (buildResult.errors.length > 0) {
        console.error(`Tape Topology V2: Errors=${buildResult.errors}`);
        const emptyTopology: TopologyBox = await createTopologyBuilder()
          .setLimit(Topology.DEFAULT_LIMIT)
          .setExclude([Mode.CHILD])
          .build();
        tab.content.push(emptyTopology);
      } else {
        // Show topology
        tab.content.push(buildResult.topology);

        // // Show warnings if any
        // if (buildResult.warnings.length > 0) {
        //   const warningHtml = `
        //     <div class="alert alert-warning">
        //       <h6>Topology Warnings</h6>
        //       <ul>
        //         ${buildResult.warnings.map(w => `<li>${w}</li>`).join('')}
        //       </ul>
        //       <small>Build time: ${buildResult.buildTimeMs}ms</small>
        //     </div>
        //   `;

        //   const warningBox = new HtmlTextBox();
        //   warningBox.html = warningHtml;
        //   tab.content.push(warningBox);
        // }
      }

      return tab;

    } catch (error) {
      console.warn(`Tape Topology V2: Error=${error}`);
      const emptyTopology: TopologyBox = await createTopologyBuilder()
        .setLimit(Topology.DEFAULT_LIMIT)
        .setExclude([Mode.CHILD])
        .build();
      return {
        title: 'Topology',
        content: [emptyTopology],
      };
    }
  }

  static async getTopologyMenuTree(rootItems: MenuItem[], request?: Request): Promise<MenuItem[]> {
    const menuItems: MenuItem[] = [];
    const stupidClasses = [ClassKey.STORAGE, ClassKey.LAN, ClassKey.SAN];

    const isActiveMap: Record<string, boolean> = {};
    for (const rootItem of rootItems) {
      if (rootItem.isActive && rootItem.class) {
        isActiveMap[rootItem.class] = true;
        for (const child of rootItem.children || []) {
          isActiveMap[child.hwType || ''] = true;
        }
      }
    }

    const allClasses = await getDataSource().getRepository(Class).find({ select: ["_class", "label"], order: { class_order: "ASC" } });
    for (const className of allClasses) {
      if (!isActiveMap[className._class]) {
        continue;
      }
      const classDefinition = MetricsWrapper.getFullClassDefinition(className._class as ClassKey);
      if (!classDefinition) continue;
      if (classDefinition.topology?.isRootLevel) {
        // Add root level class to menu
        menuItems.push(
          {
            ...classDefinition.topology.menuItem,
            class: className._class,
          }
        );
      } else {
        let folder = null;
        if (!stupidClasses.includes(className._class as ClassKey)) {
          for (const [techKey, tech] of Object.entries(classDefinition.technology).sort((a, b) => a[1].order - b[1].order)) {
            if (!isActiveMap[techKey]) {
              continue;
            }
            if (tech.topology && tech.topology.menuItem) {
              if (!folder) {
                folder = new MenuFolder(className.label, className._class + "-topology");
                folder.class = className._class,
                  folder.children = [];
              }
              folder.children.push({
                ...tech.topology.menuItem,
                hw_type: techKey,
              });
            }
          }
        }
        if (folder && folder.children.length) {
          menuItems.push(folder);
        }
      }
    }

    return menuItems;
  }

  static async 'lan'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    try {
      // Optional narrowing to a single switch (subsystem 'device') or a single
      // port (subsystem 'physical'), mirroring 'switch-storage'
      let item: ObjectItem;
      if (topologyRequest.item_id) {
        item = await getDataSource().getRepository(ObjectItem).findOne({
          where: {
            item_id: topologyRequest.item_id
          }, relations: {
            hw_type_entity: true
          }
        });
      }
      const deviceFilter = item?.hw_type_entity.class === 'lan' && item?.subsystem === 'device' ? item.item_id : undefined;
      const portFilter = item?.hw_type_entity.class === 'lan' && item?.subsystem !== 'device' ? item.item_id : undefined;

      // Get data; the whole fleet is always needed to resolve LLDP/CDP
      // neighbors (MAC/sysName maps, port-name matching), filtering happens
      // on the resolved result below
      const lanSwitches = await this.getLanSwitches(request);

      // Prepare switch items
      const switchItems: TopologyItem[] = [];
      const connectedIds: string[] = [];

      // Filter for connected ports; with an item filter only connections
      // touching the target switch/port are kept
      const idsFilter: string[] = [];
      for (const itemId in lanSwitches) {
        for (const port of lanSwitches[itemId].ports) {
          if (!port.connected_port.item_id) {
            continue;
          }
          if (deviceFilter && itemId !== deviceFilter && port.connected_switch.item_id !== deviceFilter) {
            continue;
          }
          if (portFilter && port.item_id !== portFilter && port.connected_port.item_id !== portFilter) {
            continue;
          }
          idsFilter.push(port.connected_port.item_id, port.item_id);
        }
      }

      // Create switch items with ports using TopologyItemBuilder
      for (const itemId in lanSwitches) {
        const device = lanSwitches[itemId];
        let hwType: string;

        // Use TopologyItemBuilder for the switch device
        const switchBuilder = createTopologyItemBuilder(device.label, device.item_id);

        for (const port of device.ports) {
          if (idsFilter.includes(port.item_id)) {
            // Add port as child using TopologyItemBuilder
            switchBuilder.addChild(
              createTopologyItemBuilder(port.label, port.item_id, true)
                .withWwn(port.item_id)
                .withUrl(URL.generate(port.hw_type, 'physical', port.item_id))
                .build()
            );

            // Add connection via builder
            if (port.connected_port.item_id && !connectedIds.includes(port.connected_port.item_id)) {
              builder.addConnection(
                port.item_id,
                port.connected_port.item_id,
                'switch',
                'switch',
                port.data_out_util !== undefined && port.data_in_util !== undefined
                  ? +((port.data_out_util + port.data_in_util) / 2).toFixed(2)
                  : undefined,
                false
              );
              connectedIds.push(port.connected_port.item_id, port.item_id);
            }

            if (!hwType) {
              hwType = port.hw_type;
            }
          }
        }

        // Only add switch if it has ports
        if (switchBuilder.toDebugObject().childrenCount > 0) {
          switchItems.push(
            switchBuilder
              .withUrl(URL.generate(hwType, 'device', device.item_id))
              .withChildrenLabel('Port')
              .build()
          );
        }
      }

      // Build topology
      builder
        .addGroup('Switch', 'switch', switchItems)
        .setOrder([['switch']]);

      if (item) {
        builder.setExclude([Mode.PARENT]);
      }

      const topology = await builder.build();

      return {
        title: 'LAN',
        content: [topology],
      };

    } catch (error) {
      console.error('Failed to build LAN topology:', error);

      const emptyTopology = await builder.build();
      return {
        title: 'LAN',
        content: [emptyTopology],
      };
    }
  }

  // LAN PHYSICAL TOPO - OVERVIEW only

  // lan switch hwtypes with mac_address ports
  private static readonly LAN_HOST_SWITCH_HW_TYPES = ['lancisco', 'lanothers'];

  // only these subsystems as physical hosts to LAN switch
  private static readonly LAN_HOST_SUBSYSTEMS = ['server', 'host', 'esxi', 'node'];

  // hwtype with 'virtualization' prop from agent
  private static readonly LAN_HOST_AGENT_HW_TYPES = ['linux'];

  static async 'lan-host'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    const builder = createTopologyBuilder()
      .setLimit(Topology.DEFAULT_LIMIT);

    try {
      const narrowTo = topologyRequest.item_id;
      const lanSwitches = await this.getLanSwitches(request);
      const portConnectionUtilization: Map<string, number> = new Map();

      // MAC -> ports that learned it
      const macToPorts = new Map<string, { switchId: string; port: LanTopologyPort; }[]>();
      for (const switchId in lanSwitches) {
        for (const port of lanSwitches[switchId].ports) {
          // skip inter-switch links - test item_id, not .mac: .mac is filled for any
          // LLDP/CDP neighbour and that is usually a host, ESXi sends CDP too
          if (!Topology.LAN_HOST_SWITCH_HW_TYPES.includes(port.hw_type) || port.connected_switch.item_id) {
            continue;
          }
          for (const mac of port.macs) {
            if (!macToPorts.has(mac)) {
              macToPorts.set(mac, []);
            }
            macToPorts.get(mac).push({ switchId, port });
          }
        }
      }

      // one MAC on several ports -> fewest learned wins, closest to the host; ties kept
      for (const [mac, ports] of macToPorts) {
        if (ports.length > 1) {
          const fewest = Math.min(...ports.map(entry => entry.port.macs.length));
          macToPorts.set(mac, ports.filter(entry => entry.port.macs.length === fewest));
        }
      }

      if (macToPorts.size > 0) {
        const { items: hostItems, macs: hostMacs } = await this.getHostMacs(request);

        let links: { switchId: string; portId: string; hostId: string; mac: string; }[] = [];
        for (const { item_id, mac } of hostMacs) {
          for (const { switchId, port } of macToPorts.get(mac) ?? []) {
            links.push({ switchId, portId: port.item_id, hostId: item_id, mac });
          }
        }

        // narrow only after the whole fleet is resolved, otherwise an uplink could win
        if (narrowTo) {
          links = links.filter(link => link.switchId === narrowTo
            || link.portId === narrowTo
            || link.hostId === narrowTo);
        }

        const matchedPortIds = new Set(links.map(link => link.portId));
        const switchItems: TopologyItem[] = [];
        for (const switchId in lanSwitches) {
          const device = lanSwitches[switchId];
          const ports = device.ports.filter(port => matchedPortIds.has(port.item_id));
          if (ports.length === 0) {
            continue;
          }

          const switchBuilder = createTopologyItemBuilder(device.label, device.item_id)
            .withUrl(URL.generate(ports[0].hw_type, 'device', device.item_id))
            .withChildrenLabel('Port');

          for (const port of ports) {
            switchBuilder.addChild(
              createTopologyItemBuilder(port.label, port.item_id, true)
                .withUrl(URL.generate(port.hw_type, 'physical', port.item_id))
                .build()
            );

            // connection util
            portConnectionUtilization.set(port.item_id, port.data_out_util !== undefined && port.data_in_util !== undefined
              ? +((port.data_out_util + port.data_in_util) / 2).toFixed(2)
              : undefined);
          }

          switchItems.push(switchBuilder.build());
        }

        // power server without hmc has no item, only MTMS in item_id; grouped as in Power menu
        const frames = new Map<string, { id: string; label: string; url: string; }>();
        for (const item of hostItems) {
          const mtms = item.item_id.startsWith('nohmc_') && item.item_id.match(/.{4}-.{3}-.{7}/)?.[0];
          if (mtms) {
            frames.set(item.item_id, {
              id: `agentstandalone|${mtms}`,
              label: mtms.replace(/(.{4}-.{3})-(.{7})/, '$1*$2'),
              url: `/api/menu/v1/page/power/agentstandalone?ids=${mtms}`
            });
          }
        }

        // hosts are leaves and the edge ends on them; a node without an edge is not drawn
        const hostsById = new Map(hostItems.map(item => [item.item_id, item]));
        const hostNodes = new Map<string, TopologyItem>();
        for (const link of links) {
          const frame = frames.get(link.hostId);
          const host = hostsById.get(link.hostId);
          const nodeId = frame?.id ?? link.hostId;

          if (!hostNodes.has(nodeId)) {
            hostNodes.set(nodeId, createTopologyItemBuilder(frame?.label ?? host?.label, nodeId, true)
              .withUrl(frame?.url ?? new URL().generateFromObject(host))
              .build());
          }
        }

        for (const link of links) {
          const portUtil = portConnectionUtilization.get(link.portId);
          builder.addConnection(link.portId,
            frames.get(link.hostId)?.id ?? link.hostId,
            'switch', 'host', portUtil, false, link.mac);
        }

        builder
          .addGroup('Switch', 'switch', switchItems)
          .addGroup('Host', 'host', [...hostNodes.values()])
          .setOrder([['switch'], ['host']])
          // overview only; PARENT must stay unset even when narrowing, or build() would
          // drop both layouts and the graph would not render at all
          .setExclude([Mode.CHILD]);
      }

      const topology = await builder.build();

      return {
        title: 'Switch - Host',
        content: [topology],
      };

    } catch (error) {
      console.error('Failed to build LAN switch-host topology:', error);

      const emptyTopology = await builder.build();
      return {
        title: 'Switch - Host',
        content: [emptyTopology],
      };
    }
  }

  // host MACs, ACL filtered; both sources needed - property is all imported data has,
  // item_interfaces covers agents whose aggregate property comes malformed
  static async getHostMacs(request?: Request): Promise<{ items: ObjectItem[]; macs: { item_id: string; mac: string; }[]; }> {
    // agent on a VM duplicates the guest; only signal for windows, needs monitored hypervisor
    const virtualAgents = await getDataSource().getRepository(AgentMapping).find({
      where: { _item: { subsystem: 'vm' } },
      relations: { _item: true }
    });

    // selfmonitoring marks the appliance itself, same as getSelfMonitoringAgent()
    const hostFlags = await getDataSource().getRepository(ItemProperty).findBy({
      property_name: In(['selfmonitoring', 'virtualization'])
    });

    const excludedIds = new Set([
      ...virtualAgents.map(mapping => mapping.agent_id),
      ...hostFlags.filter(property => property.property_name === 'selfmonitoring'
        && property.property_value?.trim().toLowerCase() === 'yes')
        .map(property => property.item_id)
    ]);

    // only 'none' is drawn; missing value can't be told from a guest, works without hypervisor
    const virtualization = new Map(hostFlags
      .filter(property => property.property_name === 'virtualization')
      .map(property => [property.item_id, property.property_value?.trim().toLowerCase()]));

    const runsPhysical = (item: ObjectItem) =>
      !(Topology.LAN_HOST_AGENT_HW_TYPES.includes(item.hw_type) && item.subsystem === 'server')
      || item.item_id.startsWith('nohmc_') // agent on power without hmc
      || virtualization.get(item.item_id) === 'none'; // agent prop

    const macProperties = await getDataSource().getRepository(ItemProperty).find({
      where: {
        property_name: 'mac_address',
        _item: { subsystem: In(Topology.LAN_HOST_SUBSYSTEMS) }
      },
      relations: { _item: true }
    });

    const interfaces = await getDataSource().getRepository(ItemInterface).find({
      where: { _item: { subsystem: In(Topology.LAN_HOST_SUBSYSTEMS) } },
      relations: { _item: true }
    });

    // frame and SEA adapter have no MAC; LPAR addresses reach the wire, credited to the frame
    const powerLpars = await getDataSource().getRepository(ItemProperty).find({
      where: {
        property_name: 'mac_address',
        _item: { hw_type: 'power', subsystem: 'vm' }
      },
      relations: { _item: { parents: { _parent: true } } }
    });

    const frameMacs: { frame: ObjectItem; mac: string; }[] = [];
    for (const property of powerLpars) {
      const lpar = property._item;
      const frame = (lpar?.parents ?? [])
        .map(relation => relation._parent)
        .find(parent => parent?.hw_type === 'power' && parent.subsystem === 'server');

      if (frame) {
        for (const mac of parseLearnedMacs(property.property_value)) {
          frameMacs.push({ frame, mac });
        }
      }
    }

    const itemsById = new Map<string, ObjectItem>();
    const add = (item?: ObjectItem) => {
      if (item && !excludedIds.has(item.item_id) && runsPhysical(item)) {
        itemsById.set(item.item_id, item);
      }
    };
    macProperties.forEach(property => add(property._item));
    interfaces.forEach(iface => add(iface._item));
    frameMacs.forEach(({ frame }) => add(frame));

    const items = await ACLCheck.filterObjectItemsWithRequest(request, [...itemsById.values()]);
    const allowedIds = new Set(items.map(item => item.item_id));

    const macsByKey = new Map<string, { item_id: string; mac: string; }>();
    const addMac = (item_id: string, mac: string) => {
      if (!allowedIds.has(item_id) || !isMacAddress(mac)) {
        return;
      }
      const key = `${item_id}|${mac.toLowerCase()}`;
      if (!macsByKey.has(key)) {
        macsByKey.set(key, { item_id, mac: mac.toLowerCase() });
      }
    };

    macProperties.forEach(property => parseLearnedMacs(property.property_value)
      .forEach(mac => addMac(property.item_id, mac)));
    interfaces.forEach(iface => addMac(iface.item_id, iface.mac));
    frameMacs.forEach(({ frame, mac }) => addMac(frame.item_id, mac));

    return { items, macs: [...macsByKey.values()] };
  }

  /**
   * FortiGate topology dispatcher. Builds a per-device or fleet-wide
   * topology graph from FortiGate ecosystem data (FortiLink, FortiAP,
   * HA, VPN tunnels) using the FortigateTopologyBuilder helper.
   *
   * Reached via POST /v1/topology with body {type: 'fortigate', item_id?}.
   */
  static async 'fortigate'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    try {
      const { FortigateTopologyBuilder } = await import('./topology/builders/FortigateTopologyBuilder');
      const topology = topologyRequest.item_id
        ? await FortigateTopologyBuilder.buildForDevice(topologyRequest.item_id, request)
        : await FortigateTopologyBuilder.buildAll(request);

      return {
        title: 'FortiGate',
        content: [topology],
      };
    } catch (error) {
      console.error('Failed to build FortiGate topology:', error);
      const emptyTopology = await createTopologyBuilder().build();
      return {
        title: 'FortiGate',
        content: [emptyTopology],
      };
    }
  }

  /**
   * F5 BIG-IP topology dispatcher. Builds a per-device or fleet-wide chain
   * graph (Device -> Virtual Server -> Pool -> Pool Member -> Node) from F5
   * ecosystem data using the F5TopologyBuilder helper.
   *
   * Reached via POST /v1/topology with body {type: 'f5loadbalancer', item_id?}.
   */
  static async 'f5loadbalancer'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    try {
      const { F5TopologyBuilder } = await import('./topology/builders/F5TopologyBuilder');
      const topology = topologyRequest.item_id
        ? await F5TopologyBuilder.buildForDevice(topologyRequest.item_id, request)
        : await F5TopologyBuilder.buildAll(request);

      return {
        title: 'F5 BIG-IP',
        content: [topology],
      };
    } catch (error) {
      console.error('Failed to build F5 topology:', error);
      const emptyTopology = await createTopologyBuilder().build();
      return {
        title: 'F5 BIG-IP',
        content: [emptyTopology],
      };
    }
  }

  static async 'paloalto'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    try {
      const { PaloaltoTopologyBuilder } = await import('./topology/builders/PaloaltoTopologyBuilder');
      const topology = topologyRequest.item_id
        ? await PaloaltoTopologyBuilder.buildForDevice(topologyRequest.item_id, request)
        : await createTopologyBuilder().build();
      return {
        title: 'Palo Alto',
        content: [topology],
      };
    } catch (error) {
      console.error('Failed to build Palo Alto topology:', error);
      const emptyTopology = await createTopologyBuilder().build();
      return {
        title: 'Palo Alto',
        content: [emptyTopology],
      };
    }
  }


  /**
   * Example method demonstrating TopologyBuilder usage
   * Refactored version of simple topology with automatic validation
   */
  static async 'example-topology'(topologyRequest: TopologyRequest, request?: Request): Promise<Tab> {
    try {
      // Create builder with configuration
      const builder = createTopologyBuilder()
        .setLimit(Topology.DEFAULT_LIMIT)
        .setExclude([Mode.CUSTOM]); // Exclude custom mode from UI

      // Create servers using TopologyItemBuilder for cleaner construction
      const servers = [
        createTopologyItemBuilder('Server 1', 'srv1')
          .withWwn('srv1-wwn')
          .withUrl('/server/1')
          .build(),
        createTopologyItemBuilder('Server 2', 'srv2')
          .withWwn('srv2-wwn')
          .withUrl('/server/2')
          .build()
      ];

      // Create complex switch with ports using TopologyItemBuilder
      const switchWithPorts = createTopologyItemBuilder('Switch A', 'sw1')
        .withWwn('sw1-wwn')
        .withUrl('/switch/1')
        .addChild(
          createTopologyItemBuilder('Port 1', 'sw1-p1', true)
            .withWwn('sw1-p1-wwn')
            .build()
        )
        .addChild(
          createTopologyItemBuilder('Port 2', 'sw1-p2', true)
            .withWwn('sw1-p2-wwn')
            .build()
        )
        .withChildrenLabel('Port')
        .build();

      // Add groups - TopologyBuilder can now accept builders or items
      builder
        .addGroup('Servers', 'server', servers)
        .addGroup('Switches', 'switch', [switchWithPorts]);

      // Add connections with automatic validation
      builder
        .addConnection('srv1-wwn', 'sw1-p1-wwn', 'server', 'switch', 85.5, true, 'High traffic')
        .addConnection('srv2-wwn', 'sw1-p2-wwn', 'server', 'switch', 42.3, true);

      // Can add invalid connection for validation demonstration
      builder.addConnection('non-existent', 'also-fake', 'server', 'switch');

      // Set display order
      builder.setOrder([['server'], ['switch']]);

      // Get statistics before building
      const stats = builder.getStats();
      console.log('Topology stats:', stats);

      // Build topology with automatic filtering of invalid connections
      const topology = await builder.build(false, true); // non-strict, auto-filter

      return {
        title: 'Example Topology (Builder Pattern)',
        content: [topology],
      };

    } catch (error) {
      console.error('Failed to build topology:', error);

      // Fallback - empty topology
      const emptyTopology = await createTopologyBuilder()
        .setLimit(Topology.DEFAULT_LIMIT)
        .build();

      return {
        title: 'Example Topology (Error)',
        content: [emptyTopology],
      };
    }
  }
}
