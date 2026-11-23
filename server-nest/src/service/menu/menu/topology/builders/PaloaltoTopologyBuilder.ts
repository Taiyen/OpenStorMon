import { Request } from 'express';
import { In } from 'typeorm';
import { HwTypeKey } from '@const/hwTypeKey.constants';
import { HealthStatus, Status, StatusType } from '@entity/healthStatus.entity';
import { ItemRelation } from '@entity/itemRelation.entity';
import { ObjectItem } from '@entity/objectItem.entity';
import { TopologyBox, TopologyItem } from '@dto/pageResponse.dto';
import { getDataSource } from '@xormon/config/dataSource';
import { TopologyBuilder } from '../../TopologyBuilder';
import { TopologyItemBuilder } from '../../TopologyItemBuilder';
import { URL } from '../../URL';
import { ACLCheck } from '../../../../acl/ACLCheck';

type PaloaltoNode = {
  id: string;
  label: string;
  type: string;
  url?: string;
  status?: Status;
};

export type PaloaltoTopologyRelation = {
  source: PaloaltoNode;
  target: PaloaltoNode;
  relation: string;
};

type PaloaltoTopologyModel = {
  nodes: Map<string, PaloaltoNode>;
  relations: PaloaltoTopologyRelation[];
};

export class PaloaltoTopologyBuilder {
  static async buildForDevice(deviceItemId: string, request?: Request): Promise<TopologyBox> {
    const model = await this.loadModel(deviceItemId, request);
    const renderModel = this.selectRenderableModel(model);
    const builder = new TopologyBuilder().setLimit(200);
    if (request) builder.setAcl(request);

    const groupDefinitions: Array<{ type: string; label: string }> = [
      { type: 'ha-member', label: 'HA' },
      { type: 'firewall', label: 'Firewall' },
      { type: 'virtual-system', label: 'VSYS' },
      { type: 'zone', label: 'Zones' },
      { type: 'interface', label: 'Interfaces' },
      { type: 'virtual-router', label: 'Virtual Routers' },
      { type: 'vpn', label: 'VPN' },
      { type: 'remote-endpoint', label: 'Remote Gateways' },
    ];

    for (const group of groupDefinitions) {
      const nodes = [...renderModel.nodes.values()]
        .filter(node => node.type === group.type)
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' }))
        .map(node => this.toTopologyItem(node));
      if (nodes.length) builder.addGroup(group.label, group.type, nodes);
    }

    for (const relation of renderModel.relations) {
      builder.addConnection(
        relation.source.id,
        relation.target.id,
        relation.source.type,
        relation.target.type,
        Math.max(this.statusPercent(relation.source.status), this.statusPercent(relation.target.status)),
        false,
        relation.relation
      );
    }

    builder.setOrder([
      ['ha-member'],
      ['firewall'],
      ['virtual-system'],
      ['zone'],
      ['interface'],
      ['virtual-router'],
      ['vpn'],
      ['remote-endpoint'],
    ]);
    return builder.build();
  }

  // The renderer cannot place isolated nodes or relations spanning columns.
  // Keep all rows in the table, but render only a connected projection.
  private static selectRenderableModel(model: PaloaltoTopologyModel): PaloaltoTopologyModel {
    const typeOrder = [
      'ha-member',
      'firewall',
      'virtual-system',
      'zone',
      'interface',
      'virtual-router',
      'vpn',
      'remote-endpoint',
    ];
    let nodes = new Map(model.nodes);
    let relations: PaloaltoTopologyRelation[] = [];

    while (nodes.size) {
      const presentTypes = typeOrder.filter(type => [...nodes.values()].some(node => node.type === type));
      const typeIndex = new Map(presentTypes.map((type, index) => [type, index]));
      relations = model.relations.filter(relation => {
        if (!nodes.has(relation.source.id) || !nodes.has(relation.target.id)) return false;
        const sourceIndex = typeIndex.get(relation.source.type);
        const targetIndex = typeIndex.get(relation.target.type);
        return sourceIndex !== undefined && targetIndex !== undefined && Math.abs(sourceIndex - targetIndex) === 1;
      });
      const connectedIds = new Set(relations.flatMap(relation => [relation.source.id, relation.target.id]));
      const filtered = new Map([...nodes].filter(([id]) => connectedIds.has(id)));
      if (filtered.size === nodes.size) break;
      nodes = filtered;
    }

    return { nodes, relations };
  }

  static async buildConnectionRowsForDevice(deviceItemId: string, request?: Request): Promise<PaloaltoTopologyRelation[]> {
    return (await this.loadModel(deviceItemId, request)).relations;
  }

  private static async loadModel(deviceItemId: string, request?: Request): Promise<PaloaltoTopologyModel> {
    const objectRepo = getDataSource().getRepository(ObjectItem);
    const relationRepo = getDataSource().getRepository(ItemRelation);
    const device = await objectRepo.findOne({
      where: {
        item_id: deviceItemId,
        hw_type: HwTypeKey.PALOALTO,
        subsystem: 'device',
      },
      relations: { properties: true },
    });
    if (!device) return { nodes: new Map(), relations: [] };

    const childRelations = await relationRepo.find({
      where: {
        parent: deviceItemId,
        _child: { hw_type: HwTypeKey.PALOALTO },
      },
      relations: {
        _child: {
          properties: true,
          parents: { _parent: true },
        },
      },
    });
    const items = [
      device,
      ...childRelations.map(relation => relation._child).filter((item): item is ObjectItem => Boolean(item)),
    ];
    let visibleItems = items;
    if (request) {
      const visibleIds = new Set(await ACLCheck.filterItemsWithRequest(request, items.map(item => item.item_id)));
      visibleItems = items.filter(item => visibleIds.has(item.item_id));
    }
    const uniqueItems = new Map(visibleItems.map(item => [item.item_id, item]));
    if (!uniqueItems.size) return { nodes: new Map(), relations: [] };
    const health = await this.loadHealth([...uniqueItems.keys()]);
    const nodes = new Map<string, PaloaltoNode>();
    const relations: PaloaltoTopologyRelation[] = [];
    const relationKeys = new Set<string>();

    const addNode = (node: PaloaltoNode): PaloaltoNode => {
      const existing = nodes.get(node.id);
      if (existing) return existing;
      nodes.set(node.id, node);
      return node;
    };
    const addRelation = (source: PaloaltoNode | undefined, target: PaloaltoNode | undefined, relation: string) => {
      if (!source || !target || source.id === target.id) return;
      const key = `${source.id}|${target.id}|${relation}`;
      if (relationKeys.has(key)) return;
      relationKeys.add(key);
      relations.push({ source, target, relation });
    };

    for (const item of uniqueItems.values()) {
      const type = this.nodeType(item.subsystem);
      // Other monitored objects are not network-topology nodes.
      if (!type) continue;
      addNode({
        id: item.item_id,
        label: item.label,
        type,
        url: this.hasDetailPage(item.subsystem)
          ? URL.generate(HwTypeKey.PALOALTO, item.subsystem, item.item_id) || undefined
          : undefined,
        status: health.get(item.item_id),
      });
    }

    const deviceNode = nodes.get(device.item_id);
    for (const item of uniqueItems.values()) {
      if (item.item_id === device.item_id) continue;
      const itemNode = nodes.get(item.item_id);
      const parentItems = (item.parents || []).map(parent => parent._parent).filter((parent): parent is ObjectItem => Boolean(parent));
      const immediateParents = parentItems.filter(parent => parent.item_id !== device.item_id);

      if (item.subsystem === 'vsys' || item.subsystem === 'hamember') {
        addRelation(deviceNode, itemNode, item.subsystem === 'vsys' ? 'contains' : 'HA member');
      } else if (['physical', 'portchannel', 'vlan', 'tunnel'].includes(item.subsystem)) {
        const vsysParent = immediateParents.find(parent => parent.subsystem === 'vsys');
        addRelation(vsysParent ? nodes.get(vsysParent.item_id) : deviceNode, itemNode, 'contains');
        const interfaceParent = immediateParents.find(parent =>
          ['physical', 'portchannel', 'vlan', 'tunnel'].includes(parent.subsystem)
        );
        if (interfaceParent) addRelation(nodes.get(interfaceParent.item_id), itemNode, 'subinterface');
        this.addInterfaceConfigurationNodes(item, itemNode, nodes, addRelation);
      } else if (item.subsystem === 'vpntunnel') {
        const tunnelParent = [...immediateParents].reverse().find(parent => parent.subsystem === 'tunnel');
        const vsysParent = immediateParents.find(parent => parent.subsystem === 'vsys');
        // Parent relations contain only a shallow ObjectItem.
        const canonicalTunnel = tunnelParent ? uniqueItems.get(tunnelParent.item_id) : undefined;
        const tunnelProperties = canonicalTunnel ? this.properties(canonicalTunnel) : {};
        const tunnelVsys = tunnelProperties.vsys || vsysParent?.label || 'shared';
        const virtualRouter = tunnelProperties.virtual_router
          ? [...nodes.values()].find(node =>
            node.type === 'virtual-router' &&
            node.id.endsWith(`_virtualrouter_${this.sanitize(tunnelVsys)}_${this.sanitize(tunnelProperties.virtual_router)}`)
          )
          : undefined;
        addRelation(
          virtualRouter || (tunnelParent ? nodes.get(tunnelParent.item_id) : vsysParent ? nodes.get(vsysParent.item_id) : deviceNode),
          itemNode,
          virtualRouter ? 'routes VPN tunnel' : 'IPsec tunnel'
        );
      } else if (item.subsystem === 'zone' || item.subsystem === 'virtualrouter') {
        const vsysParent = immediateParents.find(parent => parent.subsystem === 'vsys');
        addRelation(vsysParent ? nodes.get(vsysParent.item_id) : deviceNode, itemNode, 'contains');
      } else if (item.subsystem === 'vpnpeer') {
        const vpnParent = [...immediateParents].reverse().find(parent => parent.subsystem === 'vpntunnel');
        addRelation(vpnParent ? nodes.get(vpnParent.item_id) : deviceNode, itemNode, 'remote gateway');
      }
    }

    for (const relation of relations) {
      relation.source = nodes.get(relation.source.id) || relation.source;
      relation.target = nodes.get(relation.target.id) || relation.target;
    }
    return { nodes, relations };
  }

  private static addInterfaceConfigurationNodes(
    item: ObjectItem,
    interfaceNode: PaloaltoNode,
    nodes: Map<string, PaloaltoNode>,
    addRelation: (source: PaloaltoNode | undefined, target: PaloaltoNode | undefined, relation: string) => void
  ): void {
    const props = this.properties(item);
    const vsys = props.vsys || 'shared';
    if (props.zone) {
      const zone = [...nodes.values()].find(node =>
        node.type === 'zone' && node.id.endsWith(`_zone_${this.sanitize(vsys)}_${this.sanitize(props.zone)}`)
      );
      addRelation(zone, interfaceNode, 'zone interface');
    }
    if (props.virtual_router) {
      const router = [...nodes.values()].find(node =>
        node.type === 'virtual-router' && node.id.endsWith(`_virtualrouter_${this.sanitize(vsys)}_${this.sanitize(props.virtual_router)}`)
      );
      addRelation(interfaceNode, router, 'routing interface');
    }
  }

  private static async loadHealth(itemIds: string[]): Promise<Map<string, Status>> {
    if (!itemIds.length) return new Map();
    const rows = await getDataSource().getRepository(HealthStatus).find({
      where: { item_id: In(itemIds), type: StatusType.HEALTH },
    });
    return new Map(rows.map(row => [row.item_id, row.status]));
  }

  private static properties(item: ObjectItem): Record<string, string> {
    return Object.fromEntries((item.properties || []).map(property => [property.property_name, property.property_value || '']));
  }

  private static nodeType(subsystem: string): string | undefined {
    if (subsystem === 'device') return 'firewall';
    if (subsystem === 'vsys') return 'virtual-system';
    if (subsystem === 'hamember') return 'ha-member';
    if (subsystem === 'vpntunnel') return 'vpn';
    if (subsystem === 'zone') return 'zone';
    if (subsystem === 'virtualrouter') return 'virtual-router';
    if (subsystem === 'vpnpeer') return 'remote-endpoint';
    if (['physical', 'portchannel', 'vlan', 'tunnel'].includes(subsystem)) return 'interface';
    return undefined;
  }

  private static hasDetailPage(subsystem: string): boolean {
    return ['device', 'vsys', 'physical', 'portchannel', 'vlan', 'tunnel', 'vpntunnel', 'hamember'].includes(subsystem);
  }

  private static toTopologyItem(node: PaloaltoNode): TopologyItem {
    const builder = new TopologyItemBuilder(node.label, node.id, true).withWwn(node.id);
    if (node.url) builder.withUrl(node.url);
    return builder.build();
  }

  private static statusPercent(status?: Status): number {
    if (status === Status.ERROR) return 90;
    if (status === Status.WARNING) return 60;
    if (status === Status.UNKNOWN) return 30;
    return 0;
  }

  private static sanitize(value: string): string {
    // Must match ObjectHierarchyHelper's item ID normalization.
    return String(value || 'unknown').replace(/[^a-zA-Z0-9_-]/g, '_');
  }
}
