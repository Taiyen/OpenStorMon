import { Request } from 'express';
import { In } from 'typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { ItemProperty } from '@xormon/entity/itemProperty.entity';
import { HealthStatus, Status, StatusType } from '@xormon/entity/healthStatus.entity';
import { TopologyBox, TopologyItem } from '@xormon/common/pageResponse.dto';
import { TopologyBuilder } from '../../TopologyBuilder';
import { TopologyItemBuilder } from '../../TopologyItemBuilder';
import { URL } from '../../URL';

/**
 * FortiGate topology builder.
 *
 * Constructs a `TopologyBox` from FortiGate ecosystem data:
 *  - Firewalls (FortiGate boxes)
 *  - Managed FortiSwitches (linked via FortiLink: connecting_from + fgt_peer_intf_name)
 *  - FortiSwitch ISL stack links (port isl_peer_* matched to peer switch serial + port)
 *  - Managed FortiAPs (linked via connecting_intf)
 *  - HA cluster peers (linked via shared HA group_id from cmdb/system/ha)
 *  - VPN tunnels (linked via remote gateway IP, placeholder if remote not managed)
 *  - BGP/OSPF neighbors (placeholder for now -- L3 layer optional)
 *
 * Two entry points:
 *  - buildAll(request)            -- all FortiGate fleet topology
 *  - buildForDevice(deviceItemId, request) -- subgraph for a single FortiGate
 */
export class FortigateTopologyBuilder {

  /** Build topology graph for the entire FortiGate fleet. */
  static async buildAll(request: Request): Promise<TopologyBox> {
    const fortigates = await this.fetchFortigates();
    const switches = await this.fetchManagedSwitches();
    const aps = await this.fetchManagedAps();
    const tunnels = await this.fetchVpnTunnels();

    return this.assemble(request, fortigates, switches, aps, tunnels, undefined);
  }

  /**
   * Build topology graph centered on a single FortiGate device.
   * Filters managed switches / APs / tunnels to those belonging to this device.
   *
   * Accepts either:
   *  - A FortiGate device item_id -> renders the full FortiGate-centric graph.
   *  - A FortiSwitch device item_id -> resolves the parent FortiGate, renders
   *    the same FortiGate subgraph but then filters switches/aps/tunnels to
   *    just the requested switch so the user only sees the FortiGate + this
   *    one switch (APs and VPN tunnels of the parent FortiGate are hidden
   *    because they are not bound to a single switch).
   */
  static async buildForDevice(deviceItemId: string, request: Request): Promise<TopologyBox> {
    const ctx = await this.resolveDeviceContext(deviceItemId);
    if (!ctx) {
      return new TopologyBuilder().setAcl(request).build();
    }
    const fortigates = await this.fetchFortigates(ctx.fortigateItemId);
    if (fortigates.length === 0) {
      return new TopologyBuilder().setAcl(request).build();
    }

    let switches = await this.fetchManagedSwitches(ctx.fortigateItemId);
    let aps = await this.fetchManagedAps(ctx.fortigateItemId);
    let tunnels = await this.fetchVpnTunnels(ctx.fortigateItemId);

    if (ctx.focusSwitchItemId) {
      switches = switches.filter(sw => sw.item_id === ctx.focusSwitchItemId);
      aps = [];
      tunnels = [];
    }

    return this.assemble(request, fortigates, switches, aps, tunnels, ctx.fortigateItemId);
  }

  /**
   * Resolve a topology view context from a caller-supplied item_id.
   *
   * The same dispatcher key ('fortigate') serves both the FortiGate per-device
   * view and the FortiSwitch per-device view. We disambiguate by looking the
   * item up: if it is a FortiSwitch, return the parent FortiGate plus a
   * `focusSwitchItemId` for filtering. If it is a FortiGate, return as-is.
   */
  private static async resolveDeviceContext(
    itemId: string,
  ): Promise<{ fortigateItemId: string; focusSwitchItemId?: string } | undefined> {
    const repo = getDataSource().getRepository(ObjectItem);
    const item = await repo.findOne({
      where: { item_id: itemId },
      relations: { parents: { _parent: true } },
    });
    if (!item) return undefined;

    if (item.hw_type === 'fortigate' && item.subsystem === 'device') {
      return { fortigateItemId: item.item_id };
    }
    if (item.hw_type === 'fortiswitch' && item.subsystem === 'device') {
      const fgParent = (item.parents || [])
        .map(rel => rel._parent)
        .find(p => p?.hw_type === 'fortigate' && p.subsystem === 'device');
      if (!fgParent) return undefined;
      return { fortigateItemId: fgParent.item_id, focusSwitchItemId: item.item_id };
    }
    return undefined;
  }

  /**
   * Flatten the same source data used by `buildForDevice` into row tuples
   * suitable for a `Table` rendering. Returned rows describe every edge
   * the topology graph would draw, but in tabular form -- one row per
   * (FortiGate iface) -> (managed endpoint) connection. Used by the
   * `FortigateTopologyPage` "Table" tab on the per-device topology page.
   *
   * Columns:
   *   0 Local Interface  (FG iface name, drill-down to the iface page)
   *   1 IP               (iface IP, plain text)
   *   2 Speed            (e.g. "10G", "1G", "" when unknown)
   *   3 Local Status     (UP / DOWN / WARNING / -- for synthetic anchors)
   *   4 Type             (Switch / AccessPoint / VPN)
   *   5 Connected To     (endpoint name, drill-down to endpoint page)
   *   6 Remote Port      (e.g. "port49", "uplink", "tunnel_to-brno")
   *   7 Edge Status      (worst-of(local, endpoint), drives edge colour)
   */
  static async buildConnectionRowsForDevice(
    deviceItemId: string,
  ): Promise<FortigateConnectionRow[]> {
    // Accept both FortiGate and FortiSwitch item_ids; FortiSwitch context
    // narrows the row set to just that switch and hides AP / VPN rows.
    const ctx = await this.resolveDeviceContext(deviceItemId);
    if (!ctx) return [];

    const fortigates = await this.fetchFortigates(ctx.fortigateItemId);
    if (fortigates.length === 0) return [];
    const fg = fortigates[0];

    let switches = await this.fetchManagedSwitches(ctx.fortigateItemId);
    let aps = await this.fetchManagedAps(ctx.fortigateItemId);
    let tunnels = await this.fetchVpnTunnels(ctx.fortigateItemId);

    if (ctx.focusSwitchItemId) {
      switches = switches.filter(sw => sw.item_id === ctx.focusSwitchItemId);
      aps = [];
      tunnels = [];
    }

    // Same batched health lookup the builder runs internally; we duplicate
    // it here instead of refactoring assemble() because the table needs
    // per-row status independently of edge construction.
    const healthIds: string[] = [fg.item_id];
    for (const i of fg.interfaces) healthIds.push(i.item_id);
    for (const sw of switches) {
      healthIds.push(sw.item_id);
      for (const p of sw.ports) healthIds.push(p.item_id);
    }
    for (const ap of aps) healthIds.push(ap.item_id);
    for (const t of tunnels) healthIds.push(t.item_id);
    const healthMap = await this.loadHealthMap(healthIds);

    // Index FG ifaces case-sensitively + lowercased (mirrors assemble()).
    const ifaceByName = new Map<string, FortigateNode['interfaces'][number]>();
    const ifaceByNameLower = new Map<string, FortigateNode['interfaces'][number]>();
    for (const iface of fg.interfaces) {
      ifaceByName.set(iface.name, iface);
      ifaceByNameLower.set(iface.name.toLowerCase(), iface);
    }
    const lookupIface = (name: string) =>
      ifaceByName.get(name) ?? ifaceByNameLower.get(name.toLowerCase());

    const rows: FortigateConnectionRow[] = [];

    // FortiSwitch rows
    for (const sw of switches) {
      const flPort = sw.ports.find(p => p.fortilink_port);
      const ifaceName = sw.fortigate_uplink_iface || flPort?.fortigate_uplink_port || '';
      const real = ifaceName ? lookupIface(ifaceName) : undefined;
      const localStatus = real
        ? healthMap.get(real.item_id) ?? ifaceStatusFromString(real.operational_status)
        : undefined;
      const remoteStatus = healthMap.get(sw.item_id);
      const portStatus = flPort
        ? healthMap.get(flPort.item_id) ?? ifaceStatusFromString(flPort.operational_status)
        : undefined;
      const edgeStatus = combineHealth(localStatus, remoteStatus, portStatus);

      rows.push({
        localIfaceLabel: real?.name || ifaceName || '(unknown)',
        localIfaceItemId: real?.item_id,
        localIfaceSubsystem: real?.subsystem,
        localIfaceHwType: 'fortigate',
        localIp: real?.ip || '',
        localSpeedBps: real?.speed_bps || flPort?.speed_bps || 0,
        localStatus,
        remoteType: 'Switch',
        remoteLabel: sw.label,
        remoteItemId: sw.item_id,
        remoteSubsystem: 'device',
        remoteHwType: 'fortiswitch',
        remotePortLabel: flPort ? (flPort.label.split('.').pop() || flPort.label) : 'fortilink',
        remotePortItemId: flPort?.item_id,
        remotePortSubsystem: 'physical',
        remotePortHwType: 'fortiswitch',
        edgeStatus,
      });
    }

    // FortiAP rows
    for (const ap of aps) {
      const ifaceName = ap.fortigate_uplink_iface || '';
      const real = ifaceName ? lookupIface(ifaceName) : undefined;
      const localStatus = real
        ? healthMap.get(real.item_id) ?? ifaceStatusFromString(real.operational_status)
        : undefined;
      const remoteStatus = healthMap.get(ap.item_id);
      const edgeStatus = combineHealth(localStatus, remoteStatus);

      rows.push({
        localIfaceLabel: real?.name || ifaceName || '(unknown)',
        localIfaceItemId: real?.item_id,
        localIfaceSubsystem: real?.subsystem,
        localIfaceHwType: 'fortigate',
        localIp: real?.ip || '',
        localSpeedBps: real?.speed_bps || 0,
        localStatus,
        remoteType: 'AccessPoint',
        remoteLabel: ap.label,
        remoteItemId: ap.item_id,
        remoteSubsystem: 'managedap',
        remoteHwType: 'fortigate',
        remotePortLabel: 'uplink',
        edgeStatus,
      });
    }

    // VPN tunnel rows. Local-side iface is unknown without phase-1 metadata
    // (see star-topology-roadmap 2.6) -- show "(any WAN)" as a placeholder.
    for (const t of tunnels) {
      const remoteStatus = healthMap.get(t.item_id);
      const fgStatus = healthMap.get(fg.item_id);
      const edgeStatus = combineHealth(fgStatus, remoteStatus);

      rows.push({
        localIfaceLabel: '(any WAN)',
        localIfaceHwType: 'fortigate',
        localIp: '',
        localSpeedBps: 0,
        localStatus: undefined,
        remoteType: 'VPN',
        remoteLabel: t.remote_gateway
          ? `${t.name || t.label} (${t.remote_gateway})`
          : (t.name || t.label),
        remoteItemId: t.item_id,
        remoteSubsystem: 'vpntunnel',
        remoteHwType: 'fortigate',
        remotePortLabel: 'tunnel',
        edgeStatus,
      });
    }

    for (const sw of switches) {
      for (const p of sw.ports) {
        if (!p.isl_peer_device) continue;
        const peer = resolveIslPeerSwitch(switches, p.isl_peer_device);
        if (!peer) continue;
        const peerPort = resolveIslPeerPort(peer, p.isl_peer_port);
        const localLabel = p.port_name || p.label.split('.').pop() || p.label;
        const remoteLabel = peerPort
          ? (peerPort.port_name || peerPort.label.split('.').pop() || peerPort.label)
          : (p.isl_peer_port || 'peer');
        const localStatus = healthMap.get(p.item_id) ?? ifaceStatusFromString(p.operational_status);
        const remoteStatus = peerPort
          ? healthMap.get(peerPort.item_id) ?? ifaceStatusFromString(peerPort.operational_status)
          : healthMap.get(peer.item_id);
        const edgeStatus = combineHealth(localStatus, remoteStatus);

        rows.push({
          localIfaceLabel: `${sw.label}.${localLabel}`,
          localIfaceItemId: p.item_id,
          localIfaceSubsystem: 'physical',
          localIfaceHwType: 'fortiswitch',
          localIp: '',
          localSpeedBps: p.speed_bps,
          localStatus,
          remoteType: 'Switch',
          remoteLabel: peer.label,
          remoteItemId: peer.item_id,
          remoteSubsystem: 'device',
          remoteHwType: 'fortiswitch',
          remotePortLabel: remoteLabel,
          remotePortItemId: peerPort?.item_id,
          remotePortSubsystem: 'physical',
          remotePortHwType: 'fortiswitch',
          edgeStatus,
        });
      }
    }

    return rows;
  }

  // -------------------- Data fetch helpers --------------------

  /** Load FortiGate device items + their interface children + relevant properties. */
  private static async fetchFortigates(filterItemId?: string): Promise<FortigateNode[]> {
    const repo = getDataSource().getRepository(ObjectItem);
    const where: any = { hw_type: 'fortigate', subsystem: 'device' };
    if (filterItemId) where.item_id = filterItemId;

    const devices = await repo.find({
      where,
      relations: { children: { _child: true } },
    });

    if (devices.length === 0) return [];

    // Load device-level properties (host IP, serial) plus iface-level
    // metadata (IP, speed, link state) in two batched queries -- one per
    // logical scope. The iface-level batch only runs if at least one device
    // has iface children, so empty FortiGate fleet stays free of round-trip.
    const propRepo = getDataSource().getRepository(ItemProperty);
    const devicePropRows = await propRepo.find({
      where: {
        item_id: In(devices.map(d => d.item_id)),
        property_name: In(['host', 'ip_address', 'serial', 'model', 'version']),
      },
    });
    const devicePropsByItem = groupBy(devicePropRows, p => p.item_id);

    // Collect all iface child item_ids upfront for the second batch.
    const ifaceItemIds: string[] = [];
    for (const dev of devices) {
      for (const rel of dev.children || []) {
        const child = rel._child;
        if (!child || child.deletedAt) continue;
        if (['physical', 'vlan', 'portchannel', 'tunnel'].includes(child.subsystem)) {
          ifaceItemIds.push(child.item_id);
        }
      }
    }

    const ifacePropRows = ifaceItemIds.length > 0
      ? await propRepo.find({
          where: {
            item_id: In(ifaceItemIds),
            // `speed` is in bits-per-second (InterfaceProcessor multiplies
            // FortiOS Mbps by 1_000_000 before writing). `operational_status`
            // is the human-readable link state ("up" / "down").
            property_name: In(['ip_address', 'speed', 'operational_status', 'is_aggregate_member']),
          },
        })
      : [];
    const ifacePropsByItem = groupBy(ifacePropRows, p => p.item_id);

    const out: FortigateNode[] = [];
    for (const dev of devices) {
      const props = devicePropsByItem.get(dev.item_id) || [];
      const hostIp = props.find(p => p.property_name === 'host')?.property_value
                  || props.find(p => p.property_name === 'ip_address')?.property_value
                  || '';
      const serial = props.find(p => p.property_name === 'serial')?.property_value || '';
      const interfaces: FortigateNode['interfaces'] = [];
      for (const rel of dev.children || []) {
        const child = rel._child;
        if (!child || child.deletedAt) continue;
        if (['physical', 'vlan', 'portchannel', 'tunnel'].includes(child.subsystem)) {
          const ifProps = ifacePropsByItem.get(child.item_id) || [];
          if (ifProps.find(p => p.property_name === 'is_aggregate_member')?.property_value === '1') {
            continue;
          }
          interfaces.push({
            item_id: child.item_id,
            label: child.label,
            // object_id stores the FortiOS interface name (e.g. "port1",
            // "fortilink", "vlan10"). Fall back to label for legacy rows.
            name: (child as any).object_id || child.label,
            subsystem: child.subsystem,
            ip: ifProps.find(p => p.property_name === 'ip_address')?.property_value || '',
            speed_bps: Number(ifProps.find(p => p.property_name === 'speed')?.property_value) || 0,
            operational_status: ifProps.find(p => p.property_name === 'operational_status')?.property_value || '',
          });
        }
      }
      out.push({
        item_id: dev.item_id,
        label: dev.label,
        host: hostIp,
        serial,
        interfaces,
      });
    }
    return out;
  }

  /** Load managed switches with parent reference + FortiLink properties. */
  private static async fetchManagedSwitches(parentDeviceId?: string): Promise<SwitchNode[]> {
    const repo = getDataSource().getRepository(ObjectItem);
    // Post-migration: FortiSwitches own hw_type='fortiswitch', subsystem='device'.
    const baseWhere: any = { hw_type: 'fortiswitch', subsystem: 'device' };
    const switches = await repo.find({
      where: baseWhere,
      relations: { parents: { _parent: true }, children: { _child: true } },
    });

    // Parent FortiGate lookup is disambiguated by hw_type='fortigate' to
    // avoid mis-matching the synthetic shared-parent links some processors
    // may emit.
    const filtered = parentDeviceId
      ? switches.filter(sw =>
          (sw.parents || []).some(p =>
            p._parent?.item_id === parentDeviceId && p._parent?.hw_type === 'fortigate',
          ),
        )
      : switches;

    if (filtered.length === 0) return [];

    const propRepo = getDataSource().getRepository(ItemProperty);
    const swProps = await propRepo.find({
      where: {
        item_id: In(filtered.map(s => s.item_id)),
        property_name: In(['fortigate_uplink_ip', 'fortigate_uplink_iface', 'connecting_from', 'serial']),
      },
    });
    const swPropsByItem = groupBy(swProps, p => p.item_id);

    // Collect all port item_ids to load their topology props in batch.
    // Switch ports now live under subsystem='physical' (hw_type fortiswitch).
    const portIds: string[] = [];
    for (const sw of filtered) {
      for (const rel of sw.children || []) {
        if (rel._child && !rel._child.deletedAt && rel._child.subsystem === 'physical') {
          portIds.push(rel._child.item_id);
        }
      }
    }
    const portProps = portIds.length > 0
      ? await propRepo.find({
          where: {
            item_id: In(portIds),
            property_name: In([
              'fortilink_port',
              'fortigate_uplink_port',
              'speed',
              'operational_status',
              'port_name',
              'isl_peer_device',
              'isl_peer_port',
              'isl_trunk_name',
            ]),
          },
        })
      : [];
    const portPropsByItem = groupBy(portProps, p => p.item_id);

    const out: SwitchNode[] = [];
    for (const sw of filtered) {
      const props = swPropsByItem.get(sw.item_id) || [];
      const fortigateUplinkIp =
        props.find(p => p.property_name === 'fortigate_uplink_ip')?.property_value
        || props.find(p => p.property_name === 'connecting_from')?.property_value
        || '';
      const fortigateUplinkIface = props.find(p => p.property_name === 'fortigate_uplink_iface')?.property_value || '';
      const serial = props.find(p => p.property_name === 'serial')?.property_value || '';

      const ports: SwitchPortNode[] = [];
      for (const rel of sw.children || []) {
        const child = rel._child;
        if (!child || child.deletedAt || child.subsystem !== 'physical') continue;
        const pp = portPropsByItem.get(child.item_id) || [];
        ports.push({
          item_id: child.item_id,
          label: child.label,
          port_name: pp.find(p => p.property_name === 'port_name')?.property_value || '',
          fortilink_port: pp.find(p => p.property_name === 'fortilink_port')?.property_value === '1',
          fortigate_uplink_port: pp.find(p => p.property_name === 'fortigate_uplink_port')?.property_value || '',
          speed_bps: Number(pp.find(p => p.property_name === 'speed')?.property_value) || 0,
          operational_status: pp.find(p => p.property_name === 'operational_status')?.property_value || '',
          isl_peer_device: pp.find(p => p.property_name === 'isl_peer_device')?.property_value || '',
          isl_peer_port: pp.find(p => p.property_name === 'isl_peer_port')?.property_value || '',
          isl_trunk_name: pp.find(p => p.property_name === 'isl_trunk_name')?.property_value || '',
        });
      }

      // Pick the FortiGate device parent specifically — other parents in
      // the chain (e.g. shared root anchors) must be ignored to keep the
      // per-FortiGate filtering correct.
      const parentId = (sw.parents || []).find(p =>
        p._parent?.hw_type === 'fortigate' && p._parent?.subsystem === 'device',
      )?._parent?.item_id;
      out.push({
        item_id: sw.item_id,
        label: sw.label,
        serial,
        parent_device_id: parentId,
        fortigate_uplink_ip: fortigateUplinkIp,
        fortigate_uplink_iface: fortigateUplinkIface,
        ports,
      });
    }
    return out;
  }

  /** Load managed APs with parent reference + uplink-iface property. */
  private static async fetchManagedAps(parentDeviceId?: string): Promise<ApNode[]> {
    const repo = getDataSource().getRepository(ObjectItem);
    const baseWhere: any = { hw_type: 'fortigate', subsystem: 'managedap' };
    const aps = await repo.find({
      where: baseWhere,
      relations: { parents: { _parent: true } },
    });

    const filtered = parentDeviceId
      ? aps.filter(ap => (ap.parents || []).some(p => p._parent?.item_id === parentDeviceId))
      : aps;

    if (filtered.length === 0) return [];

    const propRepo = getDataSource().getRepository(ItemProperty);
    const apProps = await propRepo.find({
      where: {
        item_id: In(filtered.map(a => a.item_id)),
        property_name: In(['fortigate_uplink_iface', 'serial']),
      },
    });
    const apPropsByItem = groupBy(apProps, p => p.item_id);

    const out: ApNode[] = [];
    for (const ap of filtered) {
      const props = apPropsByItem.get(ap.item_id) || [];
      const parentId = (ap.parents || []).find(p => p._parent?.subsystem === 'device')?._parent?.item_id;
      out.push({
        item_id: ap.item_id,
        label: ap.label,
        serial: props.find(p => p.property_name === 'serial')?.property_value || '',
        parent_device_id: parentId,
        fortigate_uplink_iface: props.find(p => p.property_name === 'fortigate_uplink_iface')?.property_value || '',
      });
    }
    return out;
  }

  /** Load IPsec VPN tunnels (subsystem=vpntunnel) with their device parent and remote gateway. */
  private static async fetchVpnTunnels(parentDeviceId?: string): Promise<TunnelNode[]> {
    const repo = getDataSource().getRepository(ObjectItem);
    const baseWhere: any = { hw_type: 'fortigate', subsystem: 'vpntunnel' };
    const tunnels = await repo.find({
      where: baseWhere,
      relations: { parents: { _parent: true } },
    });

    // Filter out SSL VPN sessions (item_id contains "_vpntunnel_ssl_") -- focus on IPsec.
    const ipsecOnly = tunnels.filter(t => !t.item_id.includes('_vpntunnel_ssl_'));

    const filtered = parentDeviceId
      ? ipsecOnly.filter(t => (t.parents || []).some(p => p._parent?.item_id === parentDeviceId))
      : ipsecOnly;

    if (filtered.length === 0) return [];

    const propRepo = getDataSource().getRepository(ItemProperty);
    const props = await propRepo.find({
      where: {
        item_id: In(filtered.map(t => t.item_id)),
        property_name: In(['remote_gateway', 'name', 'type']),
      },
    });
    const byItem = groupBy(props, p => p.item_id);

    const out: TunnelNode[] = [];
    for (const t of filtered) {
      const p = byItem.get(t.item_id) || [];
      const parentId = (t.parents || []).find(rel => rel._parent?.subsystem === 'device')?._parent?.item_id;
      out.push({
        item_id: t.item_id,
        label: t.label,
        parent_device_id: parentId,
        remote_gateway: p.find(x => x.property_name === 'remote_gateway')?.property_value || '',
        name: p.find(x => x.property_name === 'name')?.property_value || '',
      });
    }
    return out;
  }

  // -------------------- Topology assembly --------------------

  /**
   * Build a non-leaf topology item with one or more leaf port children. Each
   * port child carries a `wwn` that connections may reference. Pattern follows
   * the LAN topology (`Topology.lan` in Topology.ts): parent device with
   * `children` array of port items where the FE renderer expects
   * `'wwn' in obj.children[0]`.
   *
   * `ports` array: each entry becomes a child item. Empty array is rejected
   * by `TopologyItemBuilder.validate()` for non-leaf items, so callers must
   * pass at least one port (synthetic or real).
   */
  private static buildDeviceItem(
    label: string,
    itemId: string,
    ports: Array<{ id: string; label: string; url?: string }>,
    options: { url?: string; childrenLabel?: string } = {},
  ): TopologyItem {
    const builder = new TopologyItemBuilder(label, itemId);
    for (const p of ports) {
      const childBuilder = new TopologyItemBuilder(p.label, p.id, true).withWwn(p.id);
      if (p.url) childBuilder.withUrl(p.url);
      builder.addChild(childBuilder.build());
    }
    if (options.url) builder.withUrl(options.url);
    if (options.childrenLabel) builder.withChildrenLabel(options.childrenLabel);
    return builder.build();
  }

  /** Synthetic single-port child fallback for devices without real port info. */
  private static syntheticPort(itemId: string, label: string = 'port') {
    return { id: itemId + '_p', label };
  }

  /**
   * Load device-level health_status rows for every item in the topology in
   * a single batched query. Returns a `Map<item_id, Status>`; missing rows
   * surface as `undefined` and are treated as "unknown" by `combineHealth`.
   *
   * The lookup is intentionally limited to `type = HEALTH` -- we do not want
   * `data` / `connection` / `ping` rows leaking into the visual edge state.
   */
  private static async loadHealthMap(itemIds: string[]): Promise<Map<string, Status>> {
    if (itemIds.length === 0) return new Map();
    const rows = await getDataSource().getRepository(HealthStatus).find({
      where: {
        item_id: In(itemIds),
        type: StatusType.HEALTH,
      },
    });
    return new Map(rows.map(r => [r.item_id, r.status]));
  }

  private static async assemble(
    request: Request,
    fortigates: FortigateNode[],
    switches: SwitchNode[],
    aps: ApNode[],
    tunnels: TunnelNode[],
    focusDeviceId: string | undefined,
  ): Promise<TopologyBox> {
    const builder = new TopologyBuilder()
      .setAcl(request)
      .setLimit(150);

    // ---- Batched health_status lookup ----
    // Aggregate all relevant item_ids (devices + iface children + switch
    // ports) into a single SQL query. Edge percent is derived from these
    // statuses by `statusToPercent` after `combineHealth(src, dst)`.
    const healthIds: string[] = [];
    for (const fg of fortigates) {
      healthIds.push(fg.item_id);
      for (const i of fg.interfaces) healthIds.push(i.item_id);
    }
    for (const sw of switches) {
      healthIds.push(sw.item_id);
      for (const p of sw.ports) healthIds.push(p.item_id);
    }
    for (const ap of aps) healthIds.push(ap.item_id);
    for (const t of tunnels) healthIds.push(t.item_id);
    const healthMap = await this.loadHealthMap(healthIds);

    // Use real interface / port item_ids as wwns where possible -- they are
    // guaranteed unique by the hostcfgId UUID prefix. Edges then attach to
    // specific ports on both sides (FortiGate iface <-> FortiSwitch port,
    // FortiGate iface -> FortiAP uplink, FortiGate WAN -> VPN remote).
    //
    // Vendor serial / placeholder fields are NOT used as wwn (could collide
    // for refurbished HW or simulator quirks).

    // ---- Resolve FortiGate-by-host map (for VPN remote-IP matching) ----
    const fgByHost = new Map<string, FortigateNode>();
    for (const fg of fortigates) if (fg.host) fgByHost.set(fg.host, fg);

    // ---- Index FortiGate interfaces by FortiOS name per FG ----
    // Indexed twice: case-sensitive (primary) AND lowercased (fallback). The
    // platform's `configuration.controller.ts` overwrites `object_id` with
    // hw_type, so we cannot rely on `object_id` and use the visible label
    // (mostly identical to the FortiOS interface name). Some interfaces have
    // alias-style labels in parentheses, e.g. "(mgmt)" -- those will not
    // match the bare name "mgmt" exactly. Case-insensitive fallback handles
    // simulator quirks like AP returning "Management" while the FortiGate
    // exposes the interface as "mgmt".
    const fgIfaceByName = new Map<string, Map<string, FortigateNode['interfaces'][number]>>();
    const fgIfaceByNameLower = new Map<string, Map<string, FortigateNode['interfaces'][number]>>();
    for (const fg of fortigates) {
      const m = new Map<string, FortigateNode['interfaces'][number]>();
      const ml = new Map<string, FortigateNode['interfaces'][number]>();
      for (const iface of fg.interfaces) {
        m.set(iface.name, iface);
        ml.set(iface.name.toLowerCase(), iface);
      }
      fgIfaceByName.set(fg.item_id, m);
      fgIfaceByNameLower.set(fg.item_id, ml);
    }
    const lookupFgIface = (fgId: string, name: string) =>
      fgIfaceByName.get(fgId)?.get(name)
      ?? fgIfaceByNameLower.get(fgId)?.get(name.toLowerCase());

    // ---- URL helpers ----
    // FortiGate interfaces map to physical / vlan / portchannel / tunnel pages
    // depending on subsystem. URL.generate() returns null for subsystems with
    // no drill-down (e.g. managedswitchport via withoutUrl), and the resulting
    // null short-circuits in `buildDeviceItem` (the optional `url` field is
    // simply not set on the child, leaving it non-clickable).
    const ifaceUrl = (iface: FortigateNode['interfaces'][number]): string | undefined =>
      URL.generate('fortigate', iface.subsystem, iface.item_id) || undefined;
    // FortiSwitch ports now live under hw_type 'fortiswitch', subsystem 'physical'.
    // The legacy fortigate.managedswitchport URL.generate() entry remains in
    // place (still mapped to withoutUrl=true for back-compat) but the active
    // path is the new one.
    const switchPortUrl = (portItemId: string): string | undefined =>
      URL.generate('fortiswitch', 'physical', portItemId) || undefined;

    // ---- Pass 1: resolve all edges to (anchor_wwn, child_wwn) tuples ----
    // We collect edges first so we know which FortiGate interfaces and
    // FortiSwitch ports are actually USED in the topology -- only those get
    // shown as port children (LAN-style filter, see Topology.ts:3793-3801).
    interface ResolvedEdge {
      fgItemId: string;
      srcPortId: string;     // wwn of the child on the source side
      dstPortId: string;     // wwn of the child on the endpoint side
      /** Source layer type (`firewall`, or `switch` for ISL links). */
      srcType: string;
      /** Endpoint layer type (`switch` / `accesspoint` / `vpn-endpoint`). */
      dstType: string;
      text: string;
      /** 0 = green, 60 = warn, 90 = error. See `statusToPercent`. */
      percent: number;
    }
    const edges: ResolvedEdge[] = [];

    /**
     * Resolve "what status to use for the FortiGate-side port-level child"
     * for an edge. Falls back from iface-level health (`health_status` row
     * for the iface item_id) to iface vendor-string status
     * (`operational_status` property) to undefined (anchor is synthetic, no
     * health data). Used by edge construction below.
     */
    const fgAnchorHealth = (fgId: string, ifaceName: string): Status | undefined => {
      const real = lookupFgIface(fgId, ifaceName);
      if (!real) return undefined;
      return healthMap.get(real.item_id) ?? ifaceStatusFromString(real.operational_status);
    };

    // Per-FG: real iface ports (item_id -> {id, label}) used in edges
    const fgPorts = new Map<string, Map<string, { id: string; label: string; url?: string }>>();
    const ensureFgPorts = (fgId: string) => {
      if (!fgPorts.has(fgId)) fgPorts.set(fgId, new Map());
      return fgPorts.get(fgId);
    };
    // Per-FG: synthetic "miscellaneous" port id (used for VPN edges where the
    // local FortiGate WAN iface isn't tracked through phase-2 metadata).
    const fgMiscPortId = (fgId: string) => `${fgId}_p_misc`;
    const fgNeedsMisc = new Set<string>();

    // Per-Switch: which port to expose as the FortiLink uplink child
    const switchFlPort = new Map<string, { id: string; label: string; url?: string }>();
    // All switch port children to render (FortiLink + ISL); keyed by switch item_id.
    const switchDisplayPorts = new Map<string, Map<string, { id: string; label: string; url?: string }>>();
    const registerSwitchPort = (
      swId: string,
      port: SwitchPortNode,
    ): { id: string; label: string; url?: string } => {
      if (!switchDisplayPorts.has(swId)) switchDisplayPorts.set(swId, new Map());
      const bucket = switchDisplayPorts.get(swId);
      const shortLabel = port.port_name || port.label.split('.').pop() || port.label;
      const decorated = decoratePortLabel(shortLabel, undefined, port.speed_bps);
      const entry = {
        id: port.item_id,
        label: decorated,
        url: switchPortUrl(port.item_id),
      };
      bucket.set(port.item_id, entry);
      return entry;
    };

    // -- FortiGate-side anchor resolver ------------------------------------
    // Returns { id, label } for the FortiGate-side child to attach an edge
    // to, given a desired interface name (e.g. "fortilink", "internal3",
    // "Management"). Resolution priority:
    //   1) Exact match against indexed FortiGate interface items (drill-down
    //      URL, real item_id used as wwn).
    //   2) Case-insensitive match (handles simulator quirks).
    //   3) Synthetic port labelled with the requested name -- deduplicated
    //      per-FG so 3 APs sharing the same "Management" iface do not spawn
    //      3 synthetic children. Item items still missing get a sensible
    //      label so the UI does not fall back to the un-labelled "_misc"
    //      anchor.
    // When the caller has no name at all, returns the misc anchor (used for
    // VPN edges where local-side iface is unknown).
    const resolveFgAnchor = (
      fgId: string,
      ifaceName: string,
    ): { id: string; label: string } => {
      if (!ifaceName) {
        fgNeedsMisc.add(fgId);
        return { id: fgMiscPortId(fgId), label: 'misc' };
      }
      const real = lookupFgIface(fgId, ifaceName);
      if (real) {
        // Decorate port child label with IP and link speed so the FortiGate
        // box reads "port1 (10.0.0.1) [10G]" instead of just "port1". Both
        // decorations are optional and skipped silently when the underlying
        // property is missing.
        const decoratedLabel = decoratePortLabel(real.name, real.ip, real.speed_bps);
        ensureFgPorts(fgId).set(real.item_id, {
          id: real.item_id,
          label: decoratedLabel,
          url: ifaceUrl(real),
        });
        return { id: real.item_id, label: decoratedLabel };
      }
      // Synthetic anchor keyed by ifaceName (lowercased) to dedupe across
      // multiple edges (e.g. several APs reporting the same uplink iface).
      const key = `synth:${ifaceName.toLowerCase()}`;
      const existing = ensureFgPorts(fgId).get(key);
      if (existing) return { id: existing.id, label: existing.label };
      const synthId = `${fgId}_p_iface_${ifaceName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
      ensureFgPorts(fgId).set(key, { id: synthId, label: ifaceName });
      return { id: synthId, label: ifaceName };
    };

    // Resolve FortiLink edges (FortiGate iface <-> FortiSwitch FortiLink port)
    for (const sw of switches) {
      let fg: FortigateNode | undefined =
        sw.parent_device_id ? fortigates.find(f => f.item_id === sw.parent_device_id) : undefined;
      if (!fg && sw.fortigate_uplink_ip) fg = fgByHost.get(sw.fortigate_uplink_ip);
      if (!fg) continue;

      const flPort = sw.ports.find(p => p.fortilink_port);
      const ifaceName = sw.fortigate_uplink_iface || flPort?.fortigate_uplink_port || '';
      const fgAnchor = resolveFgAnchor(fg.item_id, ifaceName);
      const fgAnchorId = fgAnchor.id;
      const fgAnchorLabel = fgAnchor.label;

      // Determine switch-side anchor: real FortiLink port if known, else
      // synthetic. We use a labelled synthetic ("fortilink") so the UI shows
      // a meaningful port name even when the FortiOS API does not expose a
      // per-port `fortilink_port` flag (older FortiOS versions, or when
      // `fortigate_uplink_port` property has not yet been written by the
      // managed-switch-port processor).
      let swAnchorId: string;
      let swAnchorLabel: string;
      if (flPort) {
        const registered = registerSwitchPort(sw.item_id, flPort);
        swAnchorId = registered.id;
        swAnchorLabel = registered.label;
        switchFlPort.set(sw.item_id, registered);
      } else {
        const synth = this.syntheticPort(sw.item_id, 'fortilink');
        swAnchorId = synth.id;
        swAnchorLabel = 'fortilink';
        switchFlPort.set(sw.item_id, synth);
      }

      // Edge label: bare directional indicator (e.g. "port1<->port49"). The
      // speed badge is now part of the port child's own label, so omit the
      // duplicate from the edge text to keep the SVG readable.
      const text = fgAnchorLabel && swAnchorLabel
        ? `${fgAnchorLabel}<->${swAnchorLabel}`
        : (fgAnchorLabel || swAnchorLabel || 'FortiLink');

      // Edge health = worst of (FortiGate iface, FortiSwitch device, switch
      // FortiLink port). FortiOS does not expose a single end-to-end status
      // for the FortiLink, so we synthesise it from the constituent items.
      const fgHealth = fgAnchorHealth(fg.item_id, ifaceName);
      const swHealth = healthMap.get(sw.item_id);
      const portHealth = flPort
        ? healthMap.get(flPort.item_id) ?? ifaceStatusFromString(flPort.operational_status)
        : undefined;
      const edgeStatus = combineHealth(fgHealth, swHealth, portHealth);

      edges.push({
        fgItemId: fg.item_id,
        srcPortId: fgAnchorId,
        dstPortId: swAnchorId,
        srcType: 'firewall',
        dstType: 'switch',
        text,
        percent: statusToPercent(edgeStatus),
      });
    }

    // FortiSwitch ISL / stack links (switch port <-> switch port, same layer).
    const islEdgeKeys = new Set<string>();
    for (const sw of switches) {
      for (const p of sw.ports) {
        if (!p.isl_peer_device) continue;
        const peerSw = resolveIslPeerSwitch(switches, p.isl_peer_device);
        if (!peerSw || peerSw.item_id === sw.item_id) continue;
        const peerPort = resolveIslPeerPort(peerSw, p.isl_peer_port);
        const local = registerSwitchPort(sw.item_id, p);
        let remote: { id: string; label: string; url?: string };
        if (peerPort) {
          remote = registerSwitchPort(peerSw.item_id, peerPort);
        } else {
          remote = this.syntheticPort(peerSw.item_id, p.isl_peer_port || 'isl');
          if (!switchDisplayPorts.has(peerSw.item_id)) switchDisplayPorts.set(peerSw.item_id, new Map());
          switchDisplayPorts.get(peerSw.item_id).set(remote.id, remote);
        }
        const edgeKey = [local.id, remote.id].sort().join('|');
        if (islEdgeKeys.has(edgeKey)) continue;
        islEdgeKeys.add(edgeKey);

        const localHealth = healthMap.get(p.item_id) ?? ifaceStatusFromString(p.operational_status);
        const remoteHealth = peerPort
          ? healthMap.get(peerPort.item_id) ?? ifaceStatusFromString(peerPort.operational_status)
          : healthMap.get(peerSw.item_id);
        const islStatus = combineHealth(localHealth, remoteHealth);
        const islText = p.isl_trunk_name
          ? `${local.label}<->${remote.label} (${p.isl_trunk_name})`
          : `${local.label}<->${remote.label}`;

        edges.push({
          fgItemId: sw.parent_device_id || fortigates[0]?.item_id || sw.item_id,
          srcPortId: local.id,
          dstPortId: remote.id,
          srcType: 'switch',
          dstType: 'switch',
          text: islText,
          percent: statusToPercent(islStatus),
        });
      }
    }

    // Resolve FortiAP edges (FortiGate iface -> FortiAP uplink)
    // Each AP exposes a single synthetic uplink child (FortiOS API does not
    // give us a port-level identifier on the AP side -- AP just has its
    // wireless radios + the management uplink).
    const apSynthetic = new Map<string, { id: string; label: string }>();
    for (const ap of aps) {
      const fg = ap.parent_device_id ? fortigates.find(f => f.item_id === ap.parent_device_id) : undefined;
      if (!fg) continue;

      const ifaceName = ap.fortigate_uplink_iface || '';
      const fgAnchor = resolveFgAnchor(fg.item_id, ifaceName);
      const fgAnchorId = fgAnchor.id;
      const fgAnchorLabel = fgAnchor.label;

      const apPort = this.syntheticPort(ap.item_id, 'uplink');
      apSynthetic.set(ap.item_id, apPort);

      const fgHealth = fgAnchorHealth(fg.item_id, ifaceName);
      const apHealth = healthMap.get(ap.item_id);
      const edgeStatus = combineHealth(fgHealth, apHealth);

      edges.push({
        fgItemId: fg.item_id,
        srcPortId: fgAnchorId,
        dstPortId: apPort.id,
        srcType: 'firewall',
        dstType: 'accesspoint',
        text: fgAnchorLabel ? `via ${fgAnchorLabel}` : 'FortiAP',
        percent: statusToPercent(edgeStatus),
      });
    }

    // Resolve VPN edges (FortiGate -> remote unmanaged endpoint).
    // We do not currently parse phase-2 metadata to find the local WAN iface,
    // so VPN edges always attach to the FortiGate's synthetic "_misc" anchor.
    // Managed-to-managed tunnels are skipped (would require same-layer
    // firewall<->firewall edge -- chain renderer does not support that).
    const remoteEndpoints: Array<{ id: string; label: string; portId: string; portLabel: string }> = [];
    for (const t of tunnels) {
      const localFg = t.parent_device_id ? fortigates.find(f => f.item_id === t.parent_device_id) : undefined;
      if (!localFg) continue;
      if (!t.remote_gateway) continue;
      if (fgByHost.has(t.remote_gateway)) continue; // managed-managed: skip

      const id = `remote_vpn_${t.remote_gateway}`;
      let endpoint = remoteEndpoints.find(r => r.id === id);
      if (!endpoint) {
        endpoint = {
          id,
          label: `Remote (${t.remote_gateway})`,
          portId: `${id}_p`,
          portLabel: 'tunnel',
        };
        remoteEndpoints.push(endpoint);
      }

      fgNeedsMisc.add(localFg.item_id);

      // VPN tunnel health is the source of truth for "is this tunnel up?".
      // Phase-2 status drives the `health_status` row written by
      // VpnTunnelProcessor; we surface it directly on the edge.
      const tunHealth = healthMap.get(t.item_id);
      const fgHealth = healthMap.get(localFg.item_id);
      const edgeStatus = combineHealth(fgHealth, tunHealth);

      edges.push({
        fgItemId: localFg.item_id,
        srcPortId: fgMiscPortId(localFg.item_id),
        dstPortId: endpoint.portId,
        srcType: 'firewall',
        dstType: 'vpn-endpoint',
        text: `VPN ${t.name || t.label}`,
        percent: statusToPercent(edgeStatus),
      });
    }

    // ---- Pass 2: build TopologyItems with the ports we discovered ----

    // FortiGate items: real iface children + optional synthetic _misc anchor.
    // If a FortiGate has zero edges we still emit a synthetic single port so
    // the renderer can place the standalone box.
    const fgItems = fortigates.map(fg => {
      const portsMap = fgPorts.get(fg.item_id);
      const ports: Array<{ id: string; label: string; url?: string }> = [];
      if (portsMap) {
        for (const p of portsMap.values()) ports.push(p);
      }
      if (fgNeedsMisc.has(fg.item_id)) {
        ports.push({ id: fgMiscPortId(fg.item_id), label: 'misc' });
      }
      if (ports.length === 0) {
        ports.push(this.syntheticPort(fg.item_id));
      }
      // Decorate the device label with management IP so the FortiGate box
      // reads "core-fw01.praha (10.0.0.1)" without forcing the user to
      // open the Configuration tab to find it.
      const deviceLabel = fg.host ? `${fg.label} (${fg.host})` : fg.label;
      return this.buildDeviceItem(
        deviceLabel,
        fg.item_id,
        ports,
        {
          url: URL.generate('fortigate', 'device', fg.item_id) || undefined,
          childrenLabel: 'Interface',
        },
      );
    });
    builder.addGroup('FortiGate', 'firewall', fgItems);

    // ---- Endpoint layer (single merged `endpoint` group) ----
    // The FE processApiData renderer derives a linear chain from `groups` and
    // only draws edges between adjacent layers (it ignores the backend
    // `order`). A FortiGate is hub-and-spoke (firewall -> switch / AP / VPN),
    // so all endpoint types must live in ONE `endpoint` layer adjacent to the
    // firewall -- otherwise firewall<->AP / firewall<->VPN become non-adjacent
    // (when a `switch` column sits between them) and the renderer throws.
    // See plan 13-Topology-plan.md "Lessons learned #5".
    const endpointItems: TopologyItem[] = [];

    for (const sw of switches) {
      const flPort = switchFlPort.get(sw.item_id) || this.syntheticPort(sw.item_id);
      const displayMap = switchDisplayPorts.get(sw.item_id);
      const ports = displayMap && displayMap.size > 0
        ? Array.from(displayMap.values())
        : [flPort];
      // `fortigate_uplink_ip` stores the switch `connecting_from` address.
      const swLabel = sw.fortigate_uplink_ip
        ? `FortiSwitch ${sw.label} (${sw.fortigate_uplink_ip})`
        : `FortiSwitch ${sw.label}`;
      endpointItems.push(this.buildDeviceItem(
        swLabel,
        sw.item_id,
        ports,
        {
          // Switch is now its own top-level device (hw_type=fortiswitch,
          // subsystem=device).
          url: URL.generate('fortiswitch', 'device', sw.item_id) || undefined,
          childrenLabel: 'Port',
        },
      ));
    }

    for (const ap of aps) {
      const apPort = apSynthetic.get(ap.item_id) || this.syntheticPort(ap.item_id);
      endpointItems.push(this.buildDeviceItem(
        `FortiAP ${ap.label}`,
        ap.item_id,
        [apPort],
        {
          url: URL.generate('fortigate', 'managedap', ap.item_id) || undefined,
          childrenLabel: 'Uplink',
        },
      ));
    }

    for (const r of remoteEndpoints) {
      endpointItems.push(this.buildDeviceItem(
        `VPN ${r.label}`,
        r.id,
        [{ id: r.portId, label: r.portLabel }],
        { childrenLabel: 'Tunnel' },
      ));
    }

    if (endpointItems.length > 0) {
      builder.addGroup('Connected', 'endpoint', endpointItems);
    }

    // ---- Pass 3: emit edges ----
    // Collapse every edge into the 2-layer chain model: FortiGate edges are
    // `firewall` -> `endpoint`; FortiSwitch ISL links stay inside the
    // `endpoint` layer (`endpoint` <-> `endpoint`). Dedup against the
    // (srcPortId, dstPortId, srcType, dstType) tuple -- one IPsec tunnel can
    // produce multiple phase-2 selector items.
    //
    // `isWwn = true` is required for the FE renderer to colour the edge
    // according to `percent` (see EdgesWrapper.tsx `getEdgeColor`). With
    // `isWwn = false` the renderer always returns the neutral noWwn colour
    // and ignores the percent field, defeating the health-status mapping.
    const islPortIds = new Set<string>();
    for (const sw of switches) {
      for (const p of sw.ports) {
        if (p.isl_peer_device) islPortIds.add(p.item_id);
      }
    }
    const edgeKeys = new Set<string>();
    for (const e of edges) {
      const isIsl = islPortIds.has(e.srcPortId) && islPortIds.has(e.dstPortId);
      const srcType = isIsl ? 'endpoint' : 'firewall';
      const dstType = 'endpoint';
      const key = `${e.srcPortId}|${e.dstPortId}|${srcType}|${dstType}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      builder.addConnection(
        e.srcPortId,
        e.dstPortId,
        srcType,
        dstType,
        e.percent,
        true,
        e.text,
      );
    }

    // ---- Layer order ----
    // Exactly 2 chain layers so all star edges originating at the FortiGate
    // satisfy the "adjacent layers only" rule of the FE processApiData renderer
    // (ui-react/src/boxParts/topology/store/slice/topology.ts).
    const orderRows: string[][] = [['firewall']];
    if (endpointItems.length > 0) orderRows.push(['endpoint']);
    builder.setOrder(orderRows);

    // Named "Star" layout (default) shown alongside the auto-generated
    // Overview / All connections layouts.
    builder.setLayouts(
      [{ label: 'Star', default: true, excludeTypes: [] }],
      { overview: true, all: true },
    );

    return builder.build(false /* non-strict */, true /* autoFilter */);
  }
}

// -------------------- Internal types --------------------

interface FortigateNode {
  item_id: string;
  label: string;
  host: string;        // device IP (used to match VPN remote_gateway)
  serial: string;
  interfaces: Array<{
    item_id: string;
    label: string;
    name: string;
    subsystem: string;
    /** Interface IP address (e.g. "10.0.0.1"). Empty string when unset. */
    ip: string;
    /** Speed in bits-per-second (`InterfaceProcessor` writes Mbps * 1_000_000). 0 = unknown. */
    speed_bps: number;
    /** Vendor link state ("up" / "down" / ""). Empty when unset. */
    operational_status: string;
  }>;
}

interface SwitchPortNode {
  item_id: string;
  label: string;
  /** FortiOS interface name (e.g. "port24"). */
  port_name: string;
  fortilink_port: boolean;
  fortigate_uplink_port: string;
  speed_bps: number;
  /** Vendor link state ("up" / "down" / ""). Empty when unset. */
  operational_status: string;
  isl_peer_device: string;
  isl_peer_port: string;
  isl_trunk_name: string;
}

interface SwitchNode {
  item_id: string;
  label: string;
  serial: string;
  parent_device_id?: string;
  fortigate_uplink_ip: string;
  fortigate_uplink_iface: string;
  ports: SwitchPortNode[];
}

interface ApNode {
  item_id: string;
  label: string;
  serial: string;
  parent_device_id?: string;
  fortigate_uplink_iface: string;
}

interface TunnelNode {
  item_id: string;
  label: string;
  parent_device_id?: string;
  remote_gateway: string;
  name: string;
}

/**
 * Row shape returned by `buildConnectionRowsForDevice`. Page layer wraps
 * each row into `Table` cells. Status fields use `Status` enum (or
 * `undefined` when no health data available) so the page can choose its
 * own UP / DOWN / -- text mapping.
 */
export interface FortigateConnectionRow {
  /** FortiOS interface name on the FortiGate side (e.g. "port1"). */
  localIfaceLabel: string;
  /** item_id of the iface object (drill-down target). undefined for synthetic anchors. */
  localIfaceItemId?: string;
  /** "physical" | "vlan" | "portchannel" | "tunnel" | "port" -- needed for URL.generate. */
  localIfaceSubsystem?: string;
  /**
   * hw_type that owns the local iface — "fortigate" for FG-side interfaces,
   * "fortiswitch" for FortiSwitch ISL-source ports. Used by the table
   * renderer to pick the right per-device URL.
   */
  localIfaceHwType?: string;
  /** Iface IP, empty string when unknown. */
  localIp: string;
  /** Speed in bits-per-second, 0 when unknown. */
  localSpeedBps: number;
  /** Health status of the FG iface (or undefined when no row + no vendor string). */
  localStatus?: Status;
  /** Endpoint kind: "Switch" / "AccessPoint" / "VPN". */
  remoteType: 'Switch' | 'AccessPoint' | 'VPN';
  /** Endpoint display label. */
  remoteLabel: string;
  /** item_id of the endpoint device. */
  remoteItemId: string;
  /** Subsystem for the endpoint URL ("device" for fortiswitch / "managedap" / "vpntunnel"). */
  remoteSubsystem: string;
  /**
   * hw_type that owns the remote endpoint — "fortiswitch" for switches,
   * "fortigate" for APs and tunnels.
   */
  remoteHwType?: string;
  /** Port-level label on the endpoint side (e.g. "port49", "uplink", "tunnel"). */
  remotePortLabel: string;
  /** item_id of the remote port (only for switch ports). */
  remotePortItemId?: string;
  /** Subsystem for the remote port URL ("physical" for fortiswitch). */
  remotePortSubsystem?: string;
  /**
   * hw_type that owns the remote port — "fortiswitch" for switch ports.
   */
  remotePortHwType?: string;
  /** Worst-of(local, remote, port) -- determines the topology edge colour. */
  edgeStatus: Status;
}

// -------------------- Helpers --------------------

/** Match ISL peer by switch serial, name, or label (FortiOS may send any of them). */
function resolveIslPeerSwitch(switches: SwitchNode[], peerKey: string): SwitchNode | undefined {
  const key = peerKey.trim();
  if (!key) return undefined;
  const keyLower = key.toLowerCase();
  return switches.find(sw =>
    sw.serial === key
    || sw.label === key
    || sw.serial.toLowerCase() === keyLower
    || sw.label.toLowerCase() === keyLower,
  );
}

/** Resolve peer port by FortiOS interface name on the peer switch. */
function resolveIslPeerPort(sw: SwitchNode, peerPortName: string): SwitchPortNode | undefined {
  const name = peerPortName.trim();
  if (!name) return undefined;
  const nameLower = name.toLowerCase();
  return sw.ports.find(p => {
    const pn = p.port_name || p.label.split('.').pop() || p.label;
    return pn === name || pn.toLowerCase() === nameLower;
  });
}

function groupBy<T, K>(arr: T[], keyFn: (item: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const item of arr) {
    const key = keyFn(item);
    const list = out.get(key);
    if (list) list.push(item); else out.set(key, [item]);
  }
  return out;
}

/**
 * Format a port / interface name with its IP address and link speed in a
 * compact single-line label: `name (ip) [speed]`. Each decoration is added
 * only when the underlying datum is present, so unknown IP / unknown speed
 * collapses gracefully back to bare name.
 *
 * Speed formatting follows the SI convention used elsewhere in the UI:
 *   1000 Mbps -> "1G", 10000 Mbps -> "10G", 100 Mbps -> "100M".
 */
function decoratePortLabel(name: string, ip?: string, speedBps?: number): string {
  const parts: string[] = [name || ''];
  if (ip) parts.push(`(${ip})`);
  if (speedBps && speedBps > 0) {
    const m = speedBps / 1_000_000;
    const speedTxt = m >= 1000 ? `${m / 1000}G` : `${m}M`;
    parts.push(`[${speedTxt}]`);
  }
  return parts.filter(Boolean).join(' ');
}

/**
 * Combine multiple per-item health statuses into a single "worst wins"
 * status. Used when an edge connects two items (FortiGate iface ->
 * FortiSwitch port): the colour reflects the unhealthier side. Ranking:
 *   error  > warning  > unknown  > ok
 * `unknown` ranks above `ok` so a partial-data edge stays cautious instead
 * of falsely showing green; `ignored` / `test` collapse to ok.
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
 * Map a health status to the FE renderer's `percent` field. The renderer
 * (`getEdgeColor` in EdgesWrapper.tsx) uses `percent >= 80 -> red,
 * >= 50 -> yellow, < 50 -> green`. We invert health into utilization so the
 * worst state lights up red:
 *   ok      -> 0   (green)
 *   warning -> 60  (yellow)
 *   error   -> 90  (red)
 *   unknown -> 0   (green / "assume healthy" -- choosing grey via null
 *                   would gray-out edges for any FortiGate that has not
 *                   yet had a fetch cycle, which is the more confusing UX).
 */
function statusToPercent(s: Status): number {
  switch (s) {
    case Status.ERROR: return 90;
    case Status.WARNING: return 60;
    case Status.OK: return 0;
    case Status.UNKNOWN:
    case Status.IGNORED:
    case Status.TEST:
    default: return 0;
  }
}

/**
 * Vendor-string-status -> `Status` enum mapping for properties. Property
 * values come straight from FortiOS ("up" / "down") whereas health_status
 * rows already use the enum, so we centralise the conversion.
 */
function ifaceStatusFromString(s: string | undefined): Status | undefined {
  if (!s) return undefined;
  const v = s.toLowerCase();
  if (v === 'up') return Status.OK;
  if (v === 'down') return Status.ERROR;
  return undefined;
}
