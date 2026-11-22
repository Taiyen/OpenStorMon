import { UNIT_PREFIX } from '@const/pageResponse.constants';
import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IConfiguration } from '@metrics/Classes';
import { metricTypes } from '@metrics/Definitions';
import { IPagesDefinitions } from './types';
import { storageTabs } from './tabs';

export const storageConfigurations: IConfiguration = {
  // keys with no unit
  model: {
    label: "Model",
  },
  cert_next_expiry: {
    label: "Next Cert Expiry",
  },
  cert_expiring_soon: {
    label: "Cert Expiring (days)",
  },
  version: {
    label: "Version",
    detection: true,
  },
  apiVersion: {
    label: "API version"
  },
  cluster_name: {
    label: "Cluster name"
  },
  cluster_guid: {
    label: "Cluster GUID"
  },
  serial: {
    label: "Serial",
    type: "string"
  },
  name: {
    label: "Name"
  },
  node_name: {
    label: "Node Name"
  },
  node: {
    label: "Node"
  },
  ip_address: {
    label: "IP address",
    detection: true,
  },
  hostname: {
    label: "Hostname",
    detection: true
  },
  clusterMode: {
    label: "Cluster mode"
  },
  id: {
    label: "ID"
  },
  node_count: {
    label: "Node Count"
  },
  metadata_available: {
    label: "Metadata Available [TiB]"
  },
  metadata_used: {
    label: "Metadata Used [%]"
  },
  numOfDevices: {
    label: "Devices"
  },
  numOfMappedToAllVolumes: {
    label: "Mapped to all volumes"
  },
  numOfProtectionDomains: {
    label: "Protection domains"
  },
  numOfSdc: {
    label: "SDCs"
  },
  numOfSds: {
    label: "SDSs"
  },
  numOfSnapshots: {
    label: "Snapshots"
  },
  numOfStoragePools: {
    label: "Pools"
  },
  numOfThickBaseVolumes: {
    label: "Thick volumes"
  },
  numOfThinBaseVolumes: {
    label: "Thin volumes"
  },
  numOfUnmappedVolumes: {
    label: "Unmapped volumes"
  },
  numOfVolumes: {
    label: "Volumes"
  },
  numOfVolumesInDeletion: {
    label: "In deletion volumes"
  },
  numOfVtrees: {
    label: "Vtrees"
  },
  patches: {
    label: "Patches",
  },
  agent_version: {
    label: "Agent version",
  },
  cluster_uuid: {
    label: "Cluster UUID",
  },
  nas_uuid: {
    label: "NAS UUID",
  },
  mac_address: {
    label: "MAC Address",
  },
  operational_status: {
    label: "Operational status",
  },
  machine_name: {
    label: "Machine name",
  },
  model_name: {
    label: "Model name",
  },
  product_name: {
    label: "Product name",
  },
  performance_statistic_status: {
    label: "Performance statistic status",
  },
  performance_statistic_frequency: {
    label: "Performance statistic frequency",
  },
  last_conf_date: {
    label: "Date",
  },
  capacity_pools: {
    label: "Capacity pools",
  },
  volumes_allocated_capacity: {
    label: "Capacity allocated to volumes",
  },
  total_overallocation: {
    label: "Total overallocation",
  },
  total_mdisk_capacity: {
    label: "Total Mdisk capacity",
  },
  total_volumecopy_capacity: {
    label: "Total Volumecopy capacity",
  },
  total_free_capacity: {
    label: "Total free capacity",
  },
  total_allocated_extent_capacity: {
    label: "Total allocated extent capacity",
  },
  total_used_capacity: {
    label: "Total used capacity",
  },
  total_volume_capacity: {
    label: "Total volumes capacity",
  },
  symmetrix_id: {
    label: "Symmetrix ID",
  },
  ucode: {
    label: "ucode",
  },
  microcode: {
    label: "microcode",
  },
  wwn: {
    label: "WWN",
  },
  effective_wwn: {
    label: "Effective WWN",
  },
  wwnn: {
    label: "WWNN",
  },
  capacity_allocated_percent: {
    label: "Allocated [%]",
  },
  srp: {
    label: "SRP",
  },
  service_level: {
    label: "Service Level",
  },
  tdev_item_id: {
    label: "TDEV",
    type: 'item_id',
  },
  volume_item_id: {
    label: "Volume",
    type: 'item_id',
  },
  emulation: {
    label: "Emulation",
  },
  num_of_front_end_paths: {
    label: "Host Paths",
  },
  capacity_unreducible: {
    label: "Unreducible capacity",
    unit: UNIT.bytes,
  },
  pool_item_id: {
    label: "Pool",
    type: 'item_id',
  },
  num_of_vols: {
    label: "Number of TDEV",
  },
  slo_compliance: {
    label: "Compliance",
  },
  mediatype: {
    label: "Mediatype",
  },
  pd_name: {
    label: "Protection domain name",
  },
  array_name: {
    label: "Array name",
  },
  sw_version: {
    label: "SW Version",
  },
  node_type: {
    label: "Node Type",
  },
  disk_count: {
    label: "Disk Count",
  },
  removal_state: {
    label: "Removal State",
  },
  extended_model: {
    label: "Extended model",
  },
  grid_name: {
    label: "Grid Name",
  },
  grid_id: {
    label: "Grid ID",
  },
  ctla: {
    label: "Controller A",
  },
  ctlb: {
    label: "Controller B",
  },
  health_status: {
    label: "Health Status",
  },
  running_status: {
    label: "Running status",
  },
  sys_sw_version: {
    label: "sys-sw-version",
  },
  sys_health_state: {
    label: "sys-health-state",
  },
  sys_state: {
    label: "sys-state",
  },
  license_id: {
    label: "license-id",
  },
  // keys with unit
  memory: {
    ...metricTypes.memory,
    label: "Memory",
  },
  disk_capacity: {
    ...metricTypes.capacity,
    label: "HDD capacity",
    unit: UNIT.bytes,
  },
  flash_capacity: {
    label: "FLASH capacity",
    unit: UNIT.bytes,
  },
  capacity_allocated: {
    label: "Allocated capacity",
    unit: UNIT.bytes,
  },
  capacity_failed: {
    label: "Failed capacity",
    unit: UNIT.bytes,
  },
  capacity_total: {
    label: "Total capacity",
    unit: UNIT.bytes,
    detection: true,
    shortcut: SHORTCUT.bytes,
    defaultPrefix: UNIT_PREFIX.tebi,
    decimal: 2,
  },
  capacity_free: {
    label: "Free capacity",
    shortcut: SHORTCUT.bytes,
    defaultPrefix: UNIT_PREFIX.tebi,
    unit: UNIT.bytes,
    decimal: 2,
  },
  capacity_used: {
    label: "Used capacity",
    shortcut: SHORTCUT.bytes,
    defaultPrefix: UNIT_PREFIX.tebi,
    unit: UNIT.bytes,
    decimal: 2,
  },
  capacity_user: {
    label: "User capacity",
    unit: UNIT.bytes,
  },
  capacity_snap: {
    label: "Snap capacity",
    unit: UNIT.bytes,
  },
  capacity_admin: {
    label: "Admin capacity",
    unit: UNIT.bytes,
  },
  capacity_storage_consumed: {
    label: "Storage Consumed",
    unit: UNIT.bytes,
  },
  capacity_data_in: {
    label: "Data In",
    unit: UNIT.bytes,
  },
  capacity_data_written: {
    label: "Data Written",
    unit: UNIT.bytes,
  },
  capacity_data_reduction: {
    label: "Data Reduction",
    unit: UNIT.multiples,
  },
  capacity_logical_usage: {
    label: "Logical Usage",
    unit: UNIT.bytes,
  },
  capacity_physical_usage: {
    label: "Physical Usage",
    unit: UNIT.bytes,
  },
  capacity_node_total: {
    label: "Capacity",
    unit: UNIT.bytes,
  },
  logical_capacity_total: {
    label: "Logical Total",
    unit: UNIT.bytes,
    defaultPrefix: UNIT_PREFIX.gibi
  },
  logical_capacity_free: {
    label: "Logical Free",
    unit: UNIT.bytes,
    defaultPrefix: UNIT_PREFIX.gibi
  },
  logical_capacity_real: {
    label: "Logical Real",
    unit: UNIT.bytes,
    defaultPrefix: UNIT_PREFIX.gibi
  },
  logical_capacity_provisioned: {
    label: "Logical Provisioned",
    unit: UNIT.bytes,
    defaultPrefix: UNIT_PREFIX.gibi
  },
  logical_capacity_used: {
    label: "Logical Used",
    unit: UNIT.bytes,
    defaultPrefix: UNIT_PREFIX.gibi
  },
  logical_capacity_used_before_reduction: {
    label: "Logical Used before reduction",
    unit: UNIT.bytes,
    defaultPrefix: UNIT_PREFIX.gibi
  },
  logical_capacity_used_percent: {
    label: "Logical Used",
    shortcut: SHORTCUT.percent,
    unit: UNIT.percent,
    decimal: 0,
  },
  thin_saving_bytes: {
    label: "Thin Savings",
    unit: UNIT.bytes,
    defaultPrefix: UNIT_PREFIX.gibi
  },
  physical_capacity_used: {
    label: "Physical Used",
    unit: UNIT.bytes,
    defaultPrefix: UNIT_PREFIX.gibi
  },
  total_comp_factor: {
    type: "number",
    label: "Total",
    unit: UNIT.compression_factor,
    decimal: 0
  },
  capacity_used_percent: {
    type: "number",
    label: "Used Capacity",
    shortcut: SHORTCUT.percent,
    unit: UNIT.percent,
    decimal: 0,
  },
  os: {
    label: "OS"
  },
  downServices: {
    label: "Services Down"
  },
  upServices: {
    label: "Services UP"
  },
  e_platform: {
    label: "E-platform"
  },
  sfx_capable: {
    label: "SFX Capable"
  },
  sfx_enabled: {
    label: "SFX Enable"
  },
  bios: {
    label: "BIOS"
  },
  build_id: {
    label: "Build ID"
  },
  build_date: {
    label: "Build Date"
  },
  flavor: {
    label: "Flavor"
  },
  bmc_version: {
    label: "BMC Version"
  },
  status: {
    label: "Status",
  },
  license: {
    label: "License",
  },
  ces: {
    label: "CES",
  },
  nfs_state: {
    label: "NFS Service",
  },
  smb_state: {
    label: "SMB Service",
  },
  ces_address: {
    label: "CES Address",
  },
  ces_protocols: {
    label: "CES Protocols",
  },
  gpfsStatus: {
    label: "GPFS Status",
  },
  nsd: {
    label: "NSD",
  },
  quorum: {
    label: "Quorum",
  },
  system_status: {
    label: "System Status",
  },
  temperature: {
    label: "Temperature",
  },
  power_status: {
    label: "Power Status"
  },
  system_fan_status: {
    label: "System FAN Status",
  },
  cpu_fan_status: {
    label: "CPU FAN Status",
  },
  system_name: {
    label: "System Name"
  },
  platform_type: {
    label: "Platform Type"
  },
  system_uuid: {
    label: "System UUID"
  },
  health_state: {
    label: "Health State"
  },
  health_details: {
    label: "Health Details"
  },
  license_activation_key: {
    label: "License Activation Key"
  },
  sp: {
    label: "SP",
  },
  protocols: {
    label: "Protocols",
  },
  speed: {
    label: "Speed",
  },
  mtu_size: {
    label: "MTU Size",
  },
  configuration: {
    label: "Configuration"
  },
  product: {
    label: "Product"
  },
  system_manufacturer: {
    label: "System Manufacturer"
  },
  system_product: {
    label: "System Product"
  },
  uptime: {
    label: "Uptime"
  },
  boottime: {
    label: "Boottime"
  },
  active_pgs: {
    label: "Active PGs",
  },
  unclean_pgs: {
    label: "Unclean PGs",
  },
  inactive_pgs: {
    label: "Inactive PGs",
  },
  ceph_daemon: {
    label: "Daemon",
  },
  ceph_version: {
    label: "Version",
  },
  back_iface: {
    label: "Back Interface",
  },
  front_iface: {
    label: "Front Interface",
  },
  cluster_addr: {
    label: "Cluster Address",
  },
  public_addr: {
    label: "Public Address",
  },
  device_class: {
    label: "Device Class",
  },
  objectstore: {
    label: "Objectstore",
  },
  rank: {
    label: "Rank",
  },
  lun_id: {
    label: "Volume ID"
  },
  remote_lun_id: {
    label: "Backend Volume ID"
  },
  tier: {
    label: "Tier"
  },
  mode: {
    label: "Mode"
  },
  interface_name: {
    label: "Interface Name",
  },
  default_gateway: {
    label: "Default Gateway",
  },
  bonding_mode: {
    label: "Bonding Mode",
  },
  cable_status: {
    label: "Cable Status"
  },
  mtu: {
    label: "MTU",
  },
  type: {
    label: "Type",
  },
  path: {
    label: "Path",
  },
  enabled: {
    label: "Enabled",
  },
  led_pattern: {
    label: "LED Pattern",
  },
  slot_type: {
    label: "Slot Type",
  },
  drive_bay: {
    label: "Drive Bay",
  },
  max_drive_failures: {
    label: "Max Drive Failures",
  },
  max_drive_spares: {
    label: "Max Drive Spares",
  },
  max_node_failures: {
    label: "Max Node Failures",
  },
  remaining_drive_failures: {
    label: "Remaining Drive Failures",
  },
  remaining_node_failures: {
    label: "Remaining Node Failures",
  },
  restriper_status: {
    label: "Restriper Status",
  },
  source_volume: {
    label: "Source Volume",
  },
  source_volume_item_id: {
    label: "Source Volume",
    type: 'item',
  },
  start_time: {
    label: "Start Time",
  },
  status_reason: {
    label: "Status Reason"
  },
  group: {
    label: "Group"
  },
  tape: {
    label: "Tape"
  },
  pool: {
    label: "Pool"
  },
  modification_time: {
    label: "Modification Time"
  },
  target_volume: {
    label: "Target Volume"
  },
  transition_status: {
    label: "Transition Status"
  },
  replication_type: {
    label: "Replication Type"
  },
  copy_mode: {
    label: "Copy Mode"
  },
  consistency_group_id: {
    label: "Consistency Group ID"
  },
  journal_id: {
    label: "Journal ID"
  },
  mirror_unit: {
    label: "Mirror Unit"
  },
  queue_depth: {
    label: "Queue Depth"
  },
  count_active_paths: {
    label: "Active Paths"
  },
  volume_count: {
    label: "Volume Count"
  },
  first_volume_id: {
    label: "First Volume ID"
  },
  queue_marker: {
    label: "Queue Marker"
  },
  quorum_disk_id: {
    label: "Quorum Disk"
  },
  volume_id: {
    label: "Volume ID"
  },
  remote_storage_serial_number: {
    label: "Remote Storage SN"
  },
  remote_storage: {
    label: "Remote Storage"
  },
  resp_t_r_sla: {
    label: "Guaranteed read response (ms)"
  },
  path_group_id: {
    label: "Path Group ID"
  },
  port_type: {
    label: "Port Type"
  },
  num_of_paths: {
    label: "Number of Paths"
  },
  min_num_of_paths: {
    label: "Number of Paths (minimum)"
  },
  round_trip_time_ms: {
    label: "RRT (ms)"
  },
  remote_io_timeout_sec: {
    label: "Remote I/O Timeout (s)"
  },
  sw_compression_active: {
    label: "SW Compression"
  },
  hw_compression_active: {
    label: "HW Compression"
  },
  data_deduplication_active: {
    label: "Data Deduplication"
  },
};

export const storagePages: IPagesDefinitions = {
  totals: {
    data: {
      label: 'Data',
      tabs: {
        total: storageTabs.totals.data.sum_data,
        aggregated: storageTabs.totals.data.aggregated,
        read: storageTabs.totals.data.read,
        write: storageTabs.totals.data.write,
      }
    },
    io: {
      label: 'IO',
      tabs: {
        total: storageTabs.totals.io.sum_io,
        aggregated: storageTabs.totals.io.aggregated,
        read: storageTabs.totals.io.read,
        write: storageTabs.totals.io.write,
      },
    },
    resp_t: {
      label: 'Latency',
      tabs: {
        total: storageTabs.totals.resp_t.total,
        read: storageTabs.totals.resp_t.read,
        write: storageTabs.totals.resp_t.write,
      },
    },
    block_size: {
      label: 'Block Size',
      tabs: {
        total: storageTabs.totals.block_size.total,
        read: storageTabs.totals.block_size.read,
        write: storageTabs.totals.block_size.write,
      },
    },
    ops: {
      label: 'OPS',
      tabs: {
        total: storageTabs.totals.ops.sum_ops,
        aggregated: storageTabs.totals.ops.aggregated,
        read: storageTabs.totals.ops.read,
        write: storageTabs.totals.ops.write,
      },
    },
  }
};

export const storageDefaultConfiguration: IConfiguration = {
  model: storageConfigurations.model,
  version: storageConfigurations.version,
  serial: storageConfigurations.serial,
  ip_address: storageConfigurations.ip_address,
};

export const storageDefaultPoolConfiguration: IConfiguration = {
  capacity_total: storageConfigurations.capacity_total,
  capacity_used: storageConfigurations.capacity_used,
  capacity_free: storageConfigurations.capacity_free,
};
