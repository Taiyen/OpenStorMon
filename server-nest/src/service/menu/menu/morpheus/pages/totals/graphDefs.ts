import { METRIC_AGGREGATE } from '@xormon/common/constants/pageResponse.constants';
import { Color } from '@const/color.constants';
import { GraphTabDef } from './MorpheusTotalsBase';

/**
 * Shared GraphTabDef factories for Morpheus Totals pages.
 *
 * Every Totals page used to define the same ~6 graphs (Memory, Memory %, CPU %, Storage,
 * Network, IOPS) inline, just parameterised by `parent` and occasionally by title or chart
 * type. This module centralises those definitions so each concrete page stays short and
 * the common graph semantics (metric names, aggregates, stack order, colors) are defined
 * in one place.
 *
 * Convention: all stacked/per-item graphs use METRIC_AGGREGATE.items so the server returns
 * one series per child UUID (legend column `label` + optional `parent`). Ceiling/total
 * lines use METRIC_AGGREGATE.sum so they appear as a single series.
 */

export type ParentRef = { label: string; subsystem: string; };

// ---------- Host graphs (subsystem = 'host') ----------

export function hostMemoryGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Memory',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'memory_used', type: 'area', stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      //{ metric: 'memory_total', type: 'line', stacked: false, order: 1, color: Color.metric.total, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

export function hostMemoryPercentGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Memory Used %',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'memory_used_percent', type: 'line', stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function hostCpuGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'CPU %',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'cpu_usage_percent', type: 'line', stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

/** Absolute CPU load in cores -- stacked area per host (sum = total cores in use across hosts). */
export function hostCpuCoresGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'CPU Cores',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'cpu_cores_used', type: 'area', stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function hostStorageGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Used',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'capacity_used', type: 'area', stacked: true, order: 0, color: Color.metric.areaPrimary, aggregate: METRIC_AGGREGATE.items },
      //{ metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.metric.total, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

export function hostStoragePercentGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Used %',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'storage_used_percent', type: 'line', stacked: false, order: 0, color: Color.metric.primary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

// Rate metrics (LAN, IO): read/write and in/out are independent flows -- never stack them
// on the same graph. Total sub-tab = cloud-wide SUM as two lines; direction sub-tabs =
// stacked area per host/VM (items aggregation).

// Morpheus LAN colors: In = blueDark, Out = redDark (same direction semantics as IO read/write).

export function hostLanTotalGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Total',
    subsystem: 'host',
    label: 'Total',
    parent,
    metrics: [
      { metric: 'received', type: 'line', stacked: false, order: -1, color: Color.metric.network.throughput.read, aggregate: METRIC_AGGREGATE.sum },
      { metric: 'transmitted', type: 'line', stacked: false, order: 1, color: Color.metric.network.throughput.write, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

export function hostLanInGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'In',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'received', type: 'area', stacked: true, order: 0, color: Color.metric.areaSecondary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function hostLanOutGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Out',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'transmitted', type: 'area', stacked: true, order: 0, color: Color.metric.areaPrimary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function hostIoTotalGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Total',
    subsystem: 'host',
    label: 'Total',
    parent,
    metrics: [
      { metric: 'read_iops', type: 'line', stacked: false, order: 0, color: Color.metric.iops.read, aggregate: METRIC_AGGREGATE.sum },
      { metric: 'write_iops', type: 'line', stacked: false, order: 1, color: Color.metric.iops.write, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

export function hostIoReadGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Read',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'read_iops', type: 'area', stacked: true, order: 0, color: Color.metric.areaSecondary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function hostIoWriteGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Write',
    subsystem: 'host',
    label: 'Host',
    parent,
    metrics: [
      { metric: 'write_iops', type: 'area', stacked: true, order: 0, color: Color.metric.areaPrimary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

// ---------- Cluster inventory graphs (subsystem = 'cluster') ----------

/** Stacked VM count per cluster -- inventory trend when VMs are provisioned or removed. */
export function clusterVmCountGraph(): GraphTabDef {
  return {
    title: 'Per Cluster',
    subsystem: 'cluster',
    label: 'Cluster',
    metrics: [
      { metric: 'vm_count', type: 'area', stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

/** Stacked running VM count per cluster -- gap vs vm_count signals stopped VMs. */
export function clusterRunningVmCountGraph(): GraphTabDef {
  return {
    title: 'Running',
    subsystem: 'cluster',
    label: 'Cluster',
    metrics: [
      { metric: 'running_vm_count', type: 'area', stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

/** Single-cluster VM inventory: total vs running (gap = stopped VMs). */
export function clusterVmInventoryGraph(): GraphTabDef {
  return {
    title: 'VMs',
    subsystem: 'cluster',
    label: 'Cluster',
    metrics: [
      { metric: 'vm_count', type: 'line', stacked: false, order: 0, color: Color.metric.secondary },
      { metric: 'running_vm_count', type: 'line', stacked: false, order: 1, color: Color.metric.tertiary },
    ],
  };
}

// ---------- VM graphs (subsystem = 'vm') ----------

export function vmMemoryGraph(parent?: ParentRef, title = 'Memory'): GraphTabDef {
  return {
    title,
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'memory_used', type: 'area', stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
      //{ metric: 'memory_total', type: 'line', stacked: false, order: 1, color: Color.metric.total, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

export function vmMemoryPercentGraph(parent?: ParentRef, title = 'Memory Used %'): GraphTabDef {
  return {
    title,
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'memory_used_percent', type: 'line', stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function vmCpuGraph(parent?: ParentRef, title = 'CPU %'): GraphTabDef {
  return {
    title,
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'cpu_usage_percent', type: 'line', stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

/** VM-side counterpart of hostCpuCoresGraph -- stacked area per VM. */
export function vmCpuCoresGraph(parent?: ParentRef, title = 'CPU Cores'): GraphTabDef {
  return {
    title,
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'cpu_cores_used', type: 'area', stacked: true, order: 0, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function vmStorageGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Used',
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'capacity_used', type: 'area', stacked: true, order: 0, color: Color.metric.areaPrimary, aggregate: METRIC_AGGREGATE.items },
      //{ metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.metric.total, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

export function vmStoragePercentGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Used %',
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'capacity_used_percent', type: 'line', stacked: false, order: 0, color: Color.metric.primary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

/**
 * VM LAN / IO graphs -- same Total + direction sub-tab split as host rate metrics.
 */
export function vmLanTotalGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Total',
    subsystem: 'vm',
    label: 'Total',
    parent,
    metrics: [
      { metric: 'received', type: 'line', stacked: false, order: -1, color: Color.metric.network.throughput.read, aggregate: METRIC_AGGREGATE.sum },
      { metric: 'transmitted', type: 'line', stacked: false, order: 1, color: Color.metric.network.throughput.write, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

export function vmLanInGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'In',
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'received', type: 'area', stacked: true, order: 0, color: Color.metric.areaSecondary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function vmLanOutGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Out',
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'transmitted', type: 'area', stacked: true, order: 0, color: Color.metric.areaPrimary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function vmIoTotalGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Total',
    subsystem: 'vm',
    label: 'Total',
    parent,
    metrics: [
      { metric: 'read_iops', type: 'line', stacked: false, order: 0, color: Color.metric.iops.read, aggregate: METRIC_AGGREGATE.sum },
      { metric: 'write_iops', type: 'line', stacked: false, order: 1, color: Color.metric.iops.write, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

export function vmIoReadGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Read',
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'read_iops', type: 'area', stacked: true, order: 0, color: Color.metric.areaSecondary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

export function vmIoWriteGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Write',
    subsystem: 'vm',
    label: 'VM',
    parent,
    metrics: [
      { metric: 'write_iops', type: 'area', stacked: true, order: 0, color: Color.metric.areaPrimary, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

// ---------- Datastore graphs (subsystem = 'datastore') ----------

/**
 * Datastore capacity (Free) graph. Stacks per-datastore `capacity_free` (green) and draws a
 * per-sum `capacity_total` ceiling line. Matches the Morpheus "Storage Capacity" widget.
 * Used as the "Free" sub-tab on Storage Totals pages.
 */
export function datastoreCapacityFreeGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Free',
    subsystem: 'datastore',
    label: 'Datastore',
    parent,
    metrics: [
      { metric: 'capacity_free', type: 'area', stacked: true, order: 0, color: Color.metric.areaTertiary, aggregate: METRIC_AGGREGATE.items },
      //{ metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.metric.total, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

/**
 * Datastore capacity (Used) graph. Stacks per-datastore `capacity_used` (red) under a
 * per-sum `capacity_total` ceiling line. Symmetric counterpart to the Free graph.
 */
export function datastoreCapacityUsedGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Used',
    subsystem: 'datastore',
    label: 'Datastore',
    parent,
    metrics: [
      { metric: 'capacity_used', type: 'area', stacked: true, order: 0, color: Color.metric.areaPrimary, aggregate: METRIC_AGGREGATE.items },
      //{ metric: 'capacity_total', type: 'line', stacked: false, order: 1, color: Color.metric.total, aggregate: METRIC_AGGREGATE.sum },
    ],
  };
}

/**
 * Datastore Used % graph. One line per datastore (aggregate: items). Totals aggregate
 * falls back to avg in MorpheusTotalsBase.aggregateForTotalsMetric via the `_percent` suffix.
 */
export function datastoreCapacityUsedPercentGraph(parent?: ParentRef): GraphTabDef {
  return {
    title: 'Used %',
    subsystem: 'datastore',
    label: 'Datastore',
    parent,
    metrics: [
      { metric: 'capacity_used_percent', type: 'line', stacked: false, order: 0, aggregate: METRIC_AGGREGATE.items },
    ],
  };
}

// ---------- Shared configuration property sets ----------

export const HOST_CONFIG_PROPERTIES = [
  'hostname', 'ip_address', 'os_type', 'max_cores', 'max_memory', 'power_state', 'agent_installed',
];

export const VM_CONFIG_PROPERTIES = [
  'name', 'instance_type', 'status', 'plan', 'cloud_name', 'cluster_name', 'host_name', 'max_cores', 'max_memory',
];

export const DATASTORE_CONFIG_PROPERTIES = [
  'name', 'external_path', 'storage_size', 'free_space', 'used_space',
  'type', 'type_code', 'status', 'online', 'active', 'allow_provision', 'zone_name',
];

export const VOLUME_CONFIG_PROPERTIES = [
  'name', 'pool_name', 'datastore_name', 'type', 'category', 'device_name', 'status', 'zone_name',
];

export const CLUSTER_CONFIG_PROPERTIES = [
  'name', 'type', 'status', 'layout', 'zone_name',
];

export const INSTANCE_CONFIG_PROPERTIES = [
  'name', 'display_name', 'status', 'environment', 'plan', 'group_name', 'cloud_name', 'cluster_name',
  'host_name', 'max_cores', 'max_memory',
];

// ---------- Full configuration property sets (top-level Configuration page) ----------
// The narrow *_CONFIG_PROPERTIES above are used by Totals pages (per-cluster Hosts / VMs /
// Storage tables). The page-level Configuration view (MorpheusConfigurationPage) needs a much
// richer cross-section, hence the separate *_FULL_CONFIG_PROPERTIES arrays below. Empty
// columns are removed at render time via ConfigurationTable.setFilterEmpty(), so future keys
// can be added here even before processors emit them.

// Appliance: identity and static sizing only. Live CPU / memory / storage utilization
// (cpu_load, system_load, system_memory_*, swap_percent, storage_*) is collected by
// ApplianceProcessor for the Appliance page graphs and Health Status, not Configuration.
export const APPLIANCE_FULL_CONFIG_PROPERTIES = [
  // Identity
  'build_version', 'appliance_url',
  // Sizing (static limits / counts, not live utilization %)
  'processor_count', 'max_cpu', 'max_cores', 'filesystem_count',
];

export const CLUSTER_FULL_CONFIG_PROPERTIES = [
  'name', 'type', 'status', 'status_message', 'layout', 'cluster_type_code',
  'visibility', 'managed', 'provision_complete', 'inventory_level',
  'cloud_type', 'zone_name',
  'tenant_name', 'owner_name', 'created_by',
  'servers_count',
  'last_sync', 'last_updated', 'date_created',
  'description',
];

export const HOST_FULL_CONFIG_PROPERTIES = [
  // Identity
  'name', 'hostname', 'status', 'status_message', 'server_type', 'plan',
  'maintenance_mode', 'power_state', 'agent_installed', 'agent_version',
  // OS
  'os_type', 'platform', 'platform_version',
  // Network
  'ip_address', 'external_ip', 'internal_ip',
  // Sizing
  'max_cores', 'max_sockets', 'cores_per_socket', 'max_memory', 'max_storage',
  // Hardware
  'vendor', 'hardware_model', 'cpu_model', 'cpu_frequency',
  // Boot security
  'uefi', 'secure_boot', 'tpm',
  // Hierarchy / tenancy
  'tenant_name', 'owner_name', 'cloud_name', 'cluster_name',
  // Lifecycle
  'last_agent_update', 'status_date', 'date_created', 'last_updated',
];

export const VM_FULL_CONFIG_PROPERTIES = [
  // Identity
  'name', 'display_name', 'instance_name', 'instance_type',
  'external_id', 'hostname',
  // Status / power
  'status', 'status_message', 'power_state',
  // Network
  'ip_address', 'internal_ip', 'mac_address',
  // Agent
  'agent_installed', 'agent_version', 'tools_status',
  // OS
  'os_type', 'platform', 'platform_version',
  // Sizing
  'max_cores', 'cores_per_socket', 'max_memory', 'max_storage',
  // Hierarchy / tenancy
  'plan', 'group_name', 'cloud_name', 'cluster_name', 'host_name',
  'tenant_name', 'owner_name',
  // Lifecycle
  'date_created', 'last_updated',
];

export const DATASTORE_FULL_CONFIG_PROPERTIES = [
  // Identity + ops-critical path/capacity first (visible without horizontal scroll)
  'name', 'external_path',
  'storage_size', 'free_space', 'used_space',
  // Type: name + technical code (datastore_type removed -- duplicate of type)
  'type', 'type_code',
  // Health / availability
  'status', 'status_message', 'online', 'active',
  'zone_name', 'locations_count',
  // Provisioning / policy flags (secondary detail)
  'allow_provision', 'allow_read', 'allow_write',
  'visibility', 'default_store', 'drs_enabled',
  // Internal Morpheus refs (no UUID -- not useful in the UI table)
  'external_id', 'ref_type', 'ref_id',
];

export const CLOUD_FULL_CONFIG_PROPERTIES = [
  // Identity (Name is the first "Cloud" label column -- omit duplicate name property)
  'code', 'zone_type', 'enabled',
  'region_code', 'visibility', 'location', 'domain_name',
  'external_id',
  // Counters
  'server_count_all', 'server_count_host', 'server_count_hypervisor',
  'server_count_vm', 'server_count_baremetal', 'server_count_container_host',
  'server_count_unmanaged',
  // Lifecycle / sync
  'status', 'status_message', 'status_date',
  'last_sync', 'last_sync_duration', 'next_run_date',
  // Costing
  'cost_status', 'cost_status_date', 'cost_last_sync', 'costing_mode',
  // Policy
  'inventory_level', 'agent_mode', 'security_mode',
  'auto_recover_power_state', 'scale_priority',
  // Tenancy
  'tenant_name', 'owner_name',
  // Timestamps
  'date_created', 'last_updated',
];

// Cluster-level volumes (item_id without _vm_volume_).
export const VOLUME_FULL_CONFIG_PROPERTIES = [
  // Storage placement -- ops-critical, shown first after the Volume / parent columns
  'pool_name', 'datastore_name',
  // Identity (Volume label column replaces name; display_name / volume_name may differ)
  'display_name', 'volume_name', 'volume_type', 'device_name', 'mount_path', 'type', 'category',
  'zone_name',
  // State
  'status', 'status_message',
  'active', 'online', 'read_only', 'removable', 'is_multi_attach',
  'root_volume', 'resizeable',
  // Sizing / IO
  'max_storage', 'used_storage', 'configurable_iops', 'max_iops',
  // Source / profile
  'source', 'storage_profile', 'storage_server',
  'external_id',
  'disk_type', 'disk_mode',
  'unit_number', 'wwn', 'fiber_wwn',
  // Kubernetes
  'namespace', 'claim_name',
  // Hierarchy / tenancy (internal refs at the end; no UUID source_id)
  'ref_type', 'ref_id',
  'tenant_name', 'owner_name',
];

// VM volumes (item_id contains _vm_volume_) - reuses the keys VmProcessor currently emits.
export const VM_VOLUME_FULL_CONFIG_PROPERTIES = [
  'name', 'pool_name', 'datastore_name', 'type', 'status', 'mount_path', 'zone_name',
];

// Logical networks (item_id contains _network_, not _host_interface_).
export const NETWORK_FULL_CONFIG_PROPERTIES = [
  // Identity (Network label column replaces name; no internal UUID columns)
  'display_name', 'type', 'category',
  'visibility', 'status', 'active',
  'external_id', 'external_type',
  // IPv4
  'cidr', 'netmask', 'gateway', 'subnet_address',
  'dns_primary', 'dns_secondary', 'dhcp_server',
  'ipv4_enabled',
  // IPv6
  'cidr_ipv6', 'netmask_ipv6', 'gateway_ipv6',
  'dns_primary_ipv6', 'dns_secondary_ipv6', 'dhcp_server_ipv6',
  'ipv6_enabled',
  // DHCP / mask
  'dhcp_ip', 'prefix_length', 'broadcast',
  // Switching
  'bridge_name', 'bridge_interface', 'interface_name', 'vswitch_name',
  'vlan_id', 'switch_id', 'fabric_id',
  // Pools / zoning
  'pool_name', 'pool_ipv6_name', 'zone_pool', 'cloud_name', 'availability_zone',
  // Policy
  'network_role', 'network_proxy', 'network_domain',
  'tftp_server', 'boot_file',
  'enable_admin', 'default_network', 'assign_public_ip',
  'allow_static_override', 'appliance_url_proxy_bypass',
  // Counters
  'tenant_count', 'subnet_count',
  // Tenancy
  'tenant_name', 'owner_name',
];

// Host network interfaces (item_id contains _host_interface_) - reuses NetworkProcessor
// host-interface emit keys.
export const INTERFACE_FULL_CONFIG_PROPERTIES = [
  'name', 'ip_address', 'mac_address', 'public_ip_address',
  'network_name', 'type', 'primary_interface', 'active',
];
