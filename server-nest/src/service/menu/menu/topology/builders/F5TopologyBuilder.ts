import { Request } from 'express';
import { In } from 'typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { ItemProperty } from '@entity/itemProperty.entity';
import { HealthStatus, Status, StatusType } from '@entity/healthStatus.entity';
import { TopologyBox } from '@dto/pageResponse.dto';
import { TopologyBuilder } from '../../TopologyBuilder';

/**
 * F5 BIG-IP topology builder.
 *
 * Constructs a `TopologyBox` describing two branches off the device:
 *   - traffic-flow chain: Device -> Virtual Address -> Virtual Server -> Pool -> Pool Member -> Node
 *   - L2 layer: Device -> Physical Port <-> Port Channel <-> VLAN
 *
 * Simpler than FortigateTopologyBuilder: every F5 object (virtualserver,
 * virtualaddress, pool, poolmember, node, physical, portchannel, vlan) is
 * already a flat direct child of the device in `ObjectItem` (no nested-child
 * synthesis or WWN/port placeholders needed - see FortigateTopologyBuilder
 * for why that one needs them), and the cross-references between them are
 * plain, already-collected config properties written by the F5 processors.
 * LTM objects are matched by their partition path (`full_path` property) -
 * names repeat across partitions:
 *  - virtualserver's `pool` property (e.g. "/Common/pool_web")
 *  - virtualserver's `destination` property (e.g. "/Common/10.1.1.1:80" or
 *    "/Common/vs_web_http_address:80") - matched against virtual-address by
 *    `address` first, then by path; VS whose destination doesn't match
 *    any real virtual-address object get a synthesized placeholder node
 *    (built inline in `assemble()`) so every VS always has exactly one VA parent.
 *  - poolmember's `pool_name` property (e.g. "/Common/pool_web")
 *  - poolmember's `node_name` property (e.g. "/Common/10.0.1.10")
 * Interfaces and trunks are global (no partition), matched by name (`label`):
 *  - physical's `trunk_name` property (e.g. "trunk_ext", if the port is a trunk member)
 *  - vlan's `interfaces` property (comma-joined physical/trunk names tagged on the VLAN)
 *
 * `physical` and `portchannel` are merged into ONE `l2port` group type in
 * `assemble()` (like Fortigate's `endpoint` group) because the FE topology
 * renderer only draws edges between array-adjacent `groups` entries - see
 * the comment above the `addGroup` calls in `assemble()` for the full
 * rationale. `virtualaddress` sits between `device` and `virtualserver` in
 * that same array for the same reason - the direct device<->virtualserver
 * edge from earlier versions of this builder is gone, replaced by
 * device<->virtualaddress<->virtualserver.
 *
 * Two entry points:
 *  - buildAll(request)                      -- all F5 fleet topology
 *  - buildForDevice(deviceItemId, request)  -- subgraph for a single device
 */
export class F5TopologyBuilder {
  private static readonly SUBSYSTEMS = [
    'device', 'virtualserver', 'virtualaddress', 'pool', 'poolmember', 'node',
    'physical', 'portchannel', 'vlan',
  ];

  /** Build topology graph for the entire F5 fleet (each device wired on its own, see `assemble`). */
  static async buildAll(request: Request): Promise<TopologyBox> {
    const items = await this.fetchItems();
    const byDevice = new Map<string, ObjectItem[]>();
    for (const device of items.filter(i => i.subsystem === 'device')) byDevice.set(device.item_id, [device]);
    for (const item of items) {
      if (item.subsystem === 'device') continue;
      const parent = (item.parents || []).find(p => byDevice.has(p._parent?.item_id));
      if (parent) byDevice.get(parent._parent.item_id).push(item);
    }
    return this.assemble(request, [...byDevice.values()]);
  }

  /** Build topology graph centered on a single F5 device. */
  static async buildForDevice(deviceItemId: string, request: Request): Promise<TopologyBox> {
    const items = await this.fetchItems(deviceItemId);
    if (items.length === 0) {
      return new TopologyBuilder().setAcl(request).build();
    }
    return this.assemble(request, [items]);
  }

  /**
   * Flatten the same source data used by `buildForDevice` into row tuples
   * suitable for a `Table` rendering - one row per (Virtual Server -> Pool
   * -> Pool Member -> Node) chain. Used by `F5loadbalancerTopologyPage`'s
   * "Table" tab.
   */
  static async buildConnectionRowsForDevice(deviceItemId: string): Promise<F5ConnectionRow[]> {
    const items = await this.fetchItems(deviceItemId);
    if (items.length === 0) return [];

    const { poolByPath, nodeByPath, vsPoolProp, memberPoolNameProp, memberNodeNameProp } =
      await this.indexItems(items);

    const healthMap = await this.loadHealthMap(items.map(i => i.item_id));

    const rows: F5ConnectionRow[] = [];
    const virtualServers = items.filter(i => i.subsystem === 'virtualserver');
    const poolMembers = items.filter(i => i.subsystem === 'poolmember');

    for (const vs of virtualServers) {
      const pool = this.resolveByPath(vsPoolProp.get(vs.item_id), poolByPath);
      const members = pool ? poolMembers.filter(m => this.resolveByPath(memberPoolNameProp.get(m.item_id), poolByPath)?.item_id === pool.item_id) : [];

      if (members.length === 0) {
        rows.push({
          virtualServerItemId: vs.item_id,
          virtualServerLabel: vs.label,
          poolItemId: pool?.item_id,
          poolLabel: pool?.label,
          poolMemberItemId: undefined,
          poolMemberLabel: undefined,
          nodeItemId: undefined,
          nodeLabel: undefined,
          edgeStatus: healthMap.get(vs.item_id),
        });
        continue;
      }

      for (const member of members) {
        const node = this.resolveByPath(memberNodeNameProp.get(member.item_id), nodeByPath);
        rows.push({
          virtualServerItemId: vs.item_id,
          virtualServerLabel: vs.label,
          poolItemId: pool?.item_id,
          poolLabel: pool?.label,
          poolMemberItemId: member.item_id,
          poolMemberLabel: member.label,
          nodeItemId: node?.item_id,
          nodeLabel: node?.label,
          edgeStatus: combineHealth(healthMap.get(vs.item_id), healthMap.get(pool?.item_id), healthMap.get(member.item_id), healthMap.get(node?.item_id)),
        });
      }
    }
    return rows;
  }

  /** Fetch every F5 topology-relevant ObjectItem, optionally scoped to one device's children. */
  private static async fetchItems(parentDeviceId?: string): Promise<ObjectItem[]> {
    const repo = getDataSource().getRepository(ObjectItem);
    const items = await repo.find({
      where: { hw_type: 'f5loadbalancer', subsystem: In(this.SUBSYSTEMS) },
      relations: { parents: { _parent: true } },
    });
    if (!parentDeviceId) return items;
    return items.filter(item =>
      item.item_id === parentDeviceId
      || (item.parents || []).some(p => p._parent?.item_id === parentDeviceId && p._parent?.hw_type === 'f5loadbalancer'),
    );
  }

  /** Build name-indexed lookup maps + batched property maps shared by `assemble`/`buildConnectionRowsForDevice`. */
  private static async indexItems(items: ObjectItem[]) {
    const byId = new Map(items.map(i => [i.item_id, i]));
    const physicalByName = new Map(items.filter(i => i.subsystem === 'physical').map(i => [i.label, i]));
    const portchannelByName = new Map(items.filter(i => i.subsystem === 'portchannel').map(i => [i.label, i]));

    const vsIds = items.filter(i => i.subsystem === 'virtualserver').map(i => i.item_id);
    const memberIds = items.filter(i => i.subsystem === 'poolmember').map(i => i.item_id);
    const physicalIds = items.filter(i => i.subsystem === 'physical').map(i => i.item_id);
    const vlanIds = items.filter(i => i.subsystem === 'vlan').map(i => i.item_id);
    const vaIds = items.filter(i => i.subsystem === 'virtualaddress').map(i => i.item_id);
    const pathIds = items.filter(i => ['pool', 'node', 'virtualaddress'].includes(i.subsystem)).map(i => i.item_id);

    const propRepo = getDataSource().getRepository(ItemProperty);
    const [vsProps, memberProps, physicalProps, vlanProps, vaProps, pathProps] = await Promise.all([
      vsIds.length > 0
        ? propRepo.find({ where: { item_id: In(vsIds), property_name: In(['pool', 'destination']) } })
        : Promise.resolve([]),
      memberIds.length > 0
        ? propRepo.find({ where: { item_id: In(memberIds), property_name: In(['pool_name', 'node_name']) } })
        : Promise.resolve([]),
      physicalIds.length > 0
        ? propRepo.find({ where: { item_id: In(physicalIds), property_name: In(['trunk_name', 'speed']) } })
        : Promise.resolve([]),
      vlanIds.length > 0
        ? propRepo.find({ where: { item_id: In(vlanIds), property_name: 'interfaces' } })
        : Promise.resolve([]),
      vaIds.length > 0
        ? propRepo.find({ where: { item_id: In(vaIds), property_name: 'address' } })
        : Promise.resolve([]),
      pathIds.length > 0
        ? propRepo.find({ where: { item_id: In(pathIds), property_name: 'full_path' } })
        : Promise.resolve([]),
    ]);

    // Partition path -> item, per subsystem (pool / node / virtualaddress).
    const byPath = (subsystem: string) => new Map(pathProps
      .filter(p => p.property_value && byId.get(p.item_id)?.subsystem === subsystem)
      .map(p => [p.property_value, byId.get(p.item_id)] as [string, ObjectItem]));
    const poolByPath = byPath('pool');
    const nodeByPath = byPath('node');
    const vaByPath = byPath('virtualaddress');

    const vsPoolProp = new Map(vsProps.filter(p => p.property_name === 'pool').map(p => [p.item_id, p.property_value]));
    const vsDestinationProp = new Map(vsProps.filter(p => p.property_name === 'destination').map(p => [p.item_id, p.property_value]));
    const memberPoolNameProp = new Map(
      memberProps.filter(p => p.property_name === 'pool_name').map(p => [p.item_id, p.property_value]),
    );
    const memberNodeNameProp = new Map(
      memberProps.filter(p => p.property_name === 'node_name').map(p => [p.item_id, p.property_value]),
    );
    const physicalTrunkNameProp = new Map(
      physicalProps.filter(p => p.property_name === 'trunk_name').map(p => [p.item_id, p.property_value]),
    );
    const physicalSpeedProp = new Map(
      physicalProps.filter(p => p.property_name === 'speed').map(p => [p.item_id, p.property_value]),
    );
    const vlanInterfacesProp = new Map(vlanProps.map(p => [p.item_id, p.property_value]));
    const vaByAddress = new Map<string, ObjectItem>();
    for (const p of vaProps) {
      if (!p.property_value) continue;
      const item = byId.get(p.item_id);
      if (item) vaByAddress.set(p.property_value, item);
    }

    return {
      byId, poolByPath, nodeByPath, physicalByName, portchannelByName, vaByPath, vaByAddress,
      vsPoolProp, vsDestinationProp, memberPoolNameProp, memberNodeNameProp,
      physicalTrunkNameProp, physicalSpeedProp, vlanInterfacesProp,
    };
  }

  /**
   * Extract the bare address (no partition prefix, no port) from a virtual
   * server's `destination` config value, e.g. "/Common/10.1.1.1:80" -> "10.1.1.1".
   */
  private static extractDestinationAddress(destination: string | undefined): string | undefined {
    if (!destination) return undefined;
    const bare = destination.split('/').filter(Boolean).pop() ?? destination;
    const colon = bare.lastIndexOf(':');
    return colon > 0 ? bare.slice(0, colon) : bare;
  }

  /**
   * LTM cross-reference (pool, pool_name, node_name, destination without the port)
   * -> object, by partition path. A bare name is in /Common.
   */
  private static resolveByPath(value: string | undefined, byPath: Map<string, ObjectItem>): ObjectItem | undefined {
    if (!value) return undefined;
    return byPath.get(value.startsWith('/') ? value : `/Common/${value}`);
  }

  /** "/Common/vs_web_http_address:80" -> "/Common/vs_web_http_address". */
  private static stripPort(destination: string | undefined): string | undefined {
    if (!destination) return undefined;
    const colon = destination.lastIndexOf(':');
    return colon > destination.lastIndexOf('/') ? destination.slice(0, colon) : destination;
  }

  /** Interfaces / trunks are global: matched by their name, the last `/`-segment of the value. */
  private static resolveByLastSegment(value: string | undefined, byName: Map<string, ObjectItem>): ObjectItem | undefined {
    if (!value) return undefined;
    const bare = value.split('/').filter(Boolean).pop() ?? value;
    return byName.get(bare);
  }

  /** Load device/virtualserver/pool/poolmember/node health_status rows in one batched query. */
  private static async loadHealthMap(itemIds: string[]): Promise<Map<string, Status>> {
    if (itemIds.length === 0) return new Map();
    const rows = await getDataSource().getRepository(HealthStatus).find({
      where: { item_id: In(itemIds), type: StatusType.HEALTH },
    });
    return new Map(rows.map(r => [r.item_id, r.status]));
  }

  /**
   * One graph from the items of one or more devices. Each device is indexed and wired on
   * its own - LTM paths (`/Common/pool_web`) and interface names repeat across devices, so
   * a fleet-wide index would cross-link them. Layers are merged afterwards.
   */
  private static async assemble(request: Request, itemsByDevice: ObjectItem[][]): Promise<TopologyBox> {
    const builder = new TopologyBuilder().setAcl(request).setLimit(150);
    const layers: F5Layers = { node: [], poolmember: [], pool: [], virtualserver: [], virtualaddress: [], device: [], l2port: [], vlan: [] };
    for (const items of itemsByDevice) {
      await this.addDevice(builder, layers, items);
    }

    // addGroup() call order matters: the FE topology renderer derives a
    // linear chain from `groups` insertion order and only draws edges
    // between array-adjacent layers (see FortigateTopologyBuilder.ts's
    // "endpoint" merge for the same constraint). `device` sits between its
    // two branches - the VS/VA/Pool/PoolMember/Node chain and the L2 layer -
    // and `virtualaddress` sits between `device` and `virtualserver` so the
    // (synthesized-if-needed) VA node is always reachable from both sides.
    builder.addGroup('Node', 'node', layers.node);
    builder.addGroup('Pool Member', 'poolmember', layers.poolmember);
    builder.addGroup('Pool', 'pool', layers.pool);
    builder.addGroup('Virtual Server', 'virtualserver', layers.virtualserver);
    builder.addGroup('Virtual Address', 'virtualaddress', layers.virtualaddress);
    builder.addGroup('F5 BIG-IP', 'device', layers.device);
    builder.addGroup('L2 Interfaces', 'l2port', layers.l2port);
    builder.addGroup('VLAN', 'vlan', layers.vlan);

    // F5 items have no nested children, so the generic Overview would render the same
    // layers as All connections - use two partial views instead: the LTM chain and the
    // L2 side (ports / port channels / VLANs), plus All connections with everything.
    builder
      .setOrder([['node'], ['poolmember'], ['pool'], ['virtualserver'], ['virtualaddress'], ['device'], ['l2port'], ['vlan']])
      .setLayouts([
        { label: 'Load Balancing', default: true, excludeTypes: ['l2port', 'vlan'] },
        { label: 'Network', excludeTypes: ['node', 'poolmember', 'pool', 'virtualserver', 'virtualaddress'] },
      ], { overview: false, all: true });

    return builder.build(false, true);
  }

  /** Layer items + connections of ONE device (its items only). */
  private static async addDevice(builder: TopologyBuilder, layers: F5Layers, items: ObjectItem[]): Promise<void> {
    const {
      poolByPath, nodeByPath, physicalByName, portchannelByName, vaByPath, vaByAddress,
      vsPoolProp, vsDestinationProp, memberPoolNameProp, memberNodeNameProp,
      physicalTrunkNameProp, physicalSpeedProp, vlanInterfacesProp,
    } = await this.indexItems(items);
    const healthMap = await this.loadHealthMap(items.map(i => i.item_id));

    const devices = items.filter(i => i.subsystem === 'device');
    const virtualServers = items.filter(i => i.subsystem === 'virtualserver');
    const virtualAddresses = items.filter(i => i.subsystem === 'virtualaddress');
    const pools = items.filter(i => i.subsystem === 'pool');
    const poolMembers = items.filter(i => i.subsystem === 'poolmember');
    const nodes = items.filter(i => i.subsystem === 'node');
    const physicals = items.filter(i => i.subsystem === 'physical');
    const portchannels = items.filter(i => i.subsystem === 'portchannel');
    const vlans = items.filter(i => i.subsystem === 'vlan');

    layers.node.push(...nodes.map(n => ({ label: n.label, id: n.item_id })));
    layers.poolmember.push(...poolMembers.map(m => ({ label: m.label, id: m.item_id })));
    layers.pool.push(...pools.map(p => ({ label: p.label, id: p.item_id })));
    layers.virtualserver.push(...virtualServers.map(v => ({ label: v.label, id: v.item_id })));

    // Virtual Address layer: real virtual-address ObjectItems plus a
    // synthesized placeholder (no backing ObjectItem, mirrors Fortigate's
    // syntheticPort) for every VS whose destination doesn't match one - so
    // every VS always has exactly one VA parent and the chain never breaks.
    // The placeholder id includes the device, the same address can be on several devices.
    const deviceKey = (devices[0]?.item_id ?? '').replace(/[^a-zA-Z0-9_-]/g, '_');
    const vaItems: F5LayerItem[] = virtualAddresses.map(va => ({ label: va.label, id: va.item_id }));
    const syntheticVaByAddress = new Map<string, F5LayerItem>();
    const vsVirtualAddress = new Map<string, F5LayerItem>();
    for (const vs of virtualServers) {
      const addr = this.extractDestinationAddress(vsDestinationProp.get(vs.item_id));
      let va = addr ? (vaByAddress.get(addr) ?? this.resolveByPath(this.stripPort(vsDestinationProp.get(vs.item_id)), vaByPath)) : undefined;
      if (!va && addr) {
        let synthetic = syntheticVaByAddress.get(addr);
        if (!synthetic) {
          synthetic = { label: addr, id: `f5_synthetic_va_${deviceKey}_${addr.replace(/[^a-zA-Z0-9_-]/g, '_')}` };
          syntheticVaByAddress.set(addr, synthetic);
          vaItems.push(synthetic);
        }
        vsVirtualAddress.set(vs.item_id, synthetic);
        continue;
      }
      if (va) vsVirtualAddress.set(vs.item_id, { label: va.label, id: va.item_id });
    }
    layers.virtualaddress.push(...vaItems);

    layers.device.push(...devices.map(d => ({ label: d.label, id: d.item_id })));

    // L2 layer: physical ports and port channels merged into ONE group type
    // (like Fortigate's "endpoint") so both can be adjacent to `device` on
    // one side and `vlan` on the other, and physical<->portchannel edges are
    // same-layer.
    layers.l2port.push(
      ...physicals.map(p => ({
        label: decoratePortLabel(p.label, Number(physicalSpeedProp.get(p.item_id)) || undefined),
        id: p.item_id,
      })),
      ...portchannels.map(pc => ({ label: `Trunk ${pc.label}`, id: pc.item_id })),
    );
    layers.vlan.push(...vlans.map(v => ({ label: v.label, id: v.item_id })));

    // Device -> Virtual Address (every VA, real or synthesized)
    for (const device of devices) {
      for (const va of vaItems) {
        builder.addConnection(
          device.item_id, va.id, 'device', 'virtualaddress',
          statusToPercent(combineHealth(healthMap.get(device.item_id), healthMap.get(va.id))),
          false,
        );
      }
    }

    // Virtual Address -> Virtual Server
    for (const vs of virtualServers) {
      const va = vsVirtualAddress.get(vs.item_id);
      if (!va) continue;
      builder.addConnection(
        va.id, vs.item_id, 'virtualaddress', 'virtualserver',
        statusToPercent(combineHealth(healthMap.get(va.id), healthMap.get(vs.item_id))),
        false,
      );
    }

    // Virtual Server -> Pool
    for (const vs of virtualServers) {
      const pool = this.resolveByPath(vsPoolProp.get(vs.item_id), poolByPath);
      if (!pool) continue;
      builder.addConnection(
        vs.item_id, pool.item_id, 'virtualserver', 'pool',
        statusToPercent(combineHealth(healthMap.get(vs.item_id), healthMap.get(pool.item_id))),
        false,
      );
    }

    // Pool -> Pool Member
    for (const member of poolMembers) {
      const pool = this.resolveByPath(memberPoolNameProp.get(member.item_id), poolByPath);
      if (!pool) continue;
      builder.addConnection(
        pool.item_id, member.item_id, 'pool', 'poolmember',
        statusToPercent(combineHealth(healthMap.get(pool.item_id), healthMap.get(member.item_id))),
        false,
      );
    }

    // Pool Member -> Node
    for (const member of poolMembers) {
      const node = this.resolveByPath(memberNodeNameProp.get(member.item_id), nodeByPath);
      if (!node) continue;
      builder.addConnection(
        member.item_id, node.item_id, 'poolmember', 'node',
        statusToPercent(combineHealth(healthMap.get(member.item_id), healthMap.get(node.item_id))),
        false,
      );
    }

    // Device -> Physical port (every port; port channels connect to the
    // device transitively through their member ports below, not directly).
    for (const device of devices) {
      for (const p of physicals) {
        builder.addConnection(
          device.item_id, p.item_id, 'device', 'l2port',
          statusToPercent(combineHealth(healthMap.get(device.item_id), healthMap.get(p.item_id))),
          false,
        );
      }
    }

    // Physical <-> Port Channel (trunk membership), same-layer edge.
    for (const p of physicals) {
      const trunkName = physicalTrunkNameProp.get(p.item_id);
      if (!trunkName) continue;
      const pc = this.resolveByLastSegment(trunkName, portchannelByName);
      if (!pc) continue;
      builder.addConnection(
        p.item_id, pc.item_id, 'l2port', 'l2port',
        statusToPercent(combineHealth(healthMap.get(p.item_id), healthMap.get(pc.item_id))),
        false,
      );
    }

    // Physical/Port Channel <-> VLAN (tagged interface membership). A VLAN's
    // tagged members can be either physical ports or port channels.
    for (const vlan of vlans) {
      const raw = vlanInterfacesProp.get(vlan.item_id);
      if (!raw) continue;
      const names = raw.split(',').map(s => s.trim()).filter(Boolean);
      for (const name of names) {
        const member = this.resolveByLastSegment(name, physicalByName) ?? this.resolveByLastSegment(name, portchannelByName);
        if (!member) continue;
        builder.addConnection(
          member.item_id, vlan.item_id, 'l2port', 'vlan',
          statusToPercent(combineHealth(healthMap.get(member.item_id), healthMap.get(vlan.item_id))),
          false,
        );
      }
    }
  }
}

type F5LayerItem = { label: string; id: string };
type F5Layers = Record<'node' | 'poolmember' | 'pool' | 'virtualserver' | 'virtualaddress' | 'device' | 'l2port' | 'vlan', F5LayerItem[]>;

/** "1.2 [10G]" - bare name if speed unknown. Mirrors FortigateTopologyBuilder's port label decoration. */
function decoratePortLabel(name: string, speedBps?: number): string {
  if (!speedBps || speedBps <= 0) return name;
  const mbps = speedBps / 1_000_000;
  const speedTxt = mbps >= 1000 ? `${mbps / 1000}G` : `${mbps}M`;
  return `${name} [${speedTxt}]`;
}

/** One flattened (Virtual Server -> Pool -> Pool Member -> Node) row for the Table tab. */
export interface F5ConnectionRow {
  virtualServerItemId: string;
  virtualServerLabel: string;
  poolItemId?: string;
  poolLabel?: string;
  poolMemberItemId?: string;
  poolMemberLabel?: string;
  nodeItemId?: string;
  nodeLabel?: string;
  edgeStatus?: Status;
}

/**
 * Combine multiple per-item health statuses into a single "worst wins"
 * status, same ranking FortigateTopologyBuilder uses for its edges:
 * error > warning > unknown > ok (`ignored`/`test` collapse to ok).
 */
function combineHealth(...statuses: Array<Status | string | undefined>): Status {
  const order: Record<string, number> = {
    [Status.ERROR]: 4,
    [Status.WARNING]: 3,
    [Status.UNKNOWN]: 2,
    [Status.OK]: 1,
    [Status.IGNORED]: 1,
    [Status.TEST]: 1,
  };
  let worst: Status = Status.OK;
  let worstRank = 0;
  for (const s of statuses) {
    if (!s) continue;
    const r = order[s as string] ?? 0;
    if (r > worstRank) { worstRank = r; worst = s as Status; }
  }
  return worst;
}

/**
 * Map a health status to the FE renderer's `percent` field (see
 * FortigateTopologyBuilder for the full rationale): ok/unknown -> 0 (green),
 * warning -> 60 (yellow), error -> 90 (red).
 */
function statusToPercent(s: Status): number {
  switch (s) {
    case Status.ERROR: return 90;
    case Status.WARNING: return 60;
    case Status.OK:
    case Status.UNKNOWN:
    case Status.IGNORED:
    case Status.TEST:
    default: return 0;
  }
}
