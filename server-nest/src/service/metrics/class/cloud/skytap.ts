import { IDefaultSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";

export const skytap: ITechnologyHwType<IDefaultSubsystem> = {
  label: "KCU (Skytap)",
  order: 6,
  subsystems: {
    environment: {
      label: "Environment",
      configuration: {
        description: {
          label: "Description"
        },
        runstate: {
          label: "Run State"
        },
        rate_limited: {
          label: "Rate Limited"
        },
        last_run: {
          label: "Last Run"
        },
        suspend_on_idle: {
          label: "Suspend on Idle"
        },
        suspend_at_time: {
          label: "Suspend at Time"
        },
        vm_count: {
          label: "VM Count"
        },
        licensed_vm_count: {
          label: "Licensed VM Count"
        },
        storage: {
          label: "Storage"
        },
        network_count: {
          label: "Network Count"
        },
        multi_attach_storage_groups_count: {
          label: "Multi-Attach Storage Groups Count"
        },
        multi_attach_storage: {
          label: "Multi-Attach Storage"
        },
        created_at: {
          label: "Created At"
        },
        region: {
          label: "Region"
        },
        region_backend: {
          label: "Region Backend"
        },
        svms: {
          label: "SVMs"
        },
        can_save_as_template: {
          label: "Can Save as Template"
        },
        can_copy: {
          label: "Can Copy"
        },
        can_delete: {
          label: "Can Delete"
        },
        can_change_state: {
          label: "Can Change State"
        },
        can_share: {
          label: "Can Share"
        },
        can_edit: {
          label: "Can Edit"
        },
        label_count: {
          label: "Label Count"
        },
        label_category_count: {
          label: "Label Category Count"
        },
        can_tag: {
          label: "Can Tag"
        },
        can_change_owner: {
          label: "Can Change Owner"
        },
        tag_list: {
          label: "Tag List"
        },
        container_hosts_count: {
          label: "Container Hosts Count"
        },
        svms_by_architecture: {
          label: "SVMs by Architecture"
        },
        all_vms_support_suspend: {
          label: "All VMs Support Suspend"
        },
        shutdown_on_idle: {
          label: "Shutdown on Idle"
        },
        shutdown_at_time: {
          label: "Shutdown at Time"
        },
        environment_locked: {
          label: "Environment Locked"
        },
        can_lock: {
          label: "Can Lock"
        },
        environment_lock: {
          label: "Environment Lock"
        }
      }
    },
    vm: {
      label: "Virtual Machine",
      heatmap: [{
        label: "CPU",
        key: "cpu_util",
        percent: "cpu_util"
      }, {
        label: "Memory",
        key: "mem_util",
        total: "mem_total",
        used: "mem_used"
      }],
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['guestOs', 'guestOS_version', 'cpus', 'memory'] },
            'Network': { keys: ['ip_address'] }
          }
        },
        graphs: []
      },
      configuration: {
        runstate: {
          label: "Run State"
        },
        rate_limited: {
          label: "Rate Limited"
        },
        policy_cpus_max: {
          label: "Policy CPUs Max"
        },
        policy_cpus_min: {
          label: "Policy CPUs Min"
        },
        policy_memory_max: {
          label: "Policy Memory Max",
          ...metricTypes.memory
        },
        policy_memory_min: {
          label: "Policy Memory Min",
          ...metricTypes.memory
        },
        policy_entitled_capacity_max: {
          label: "Policy Entitled Capacity Max"
        },
        policy_entitled_capacity_min: {
          label: "Policy Entitled Capacity Min"
        },
        cpus: {
          label: "CPUs"
        },
        settings_cpus_current: {
          label: "Current CPU Settings"
        },
        settings_memory_current: {
          label: "Current Memory Settings",
          ...metricTypes.memory
        },
        settings_memory_max: {
          label: "Max Memory Settings",
          ...metricTypes.memory
        },
        settings_memory_min: {
          label: "Min Memory Settings",
          ...metricTypes.memory
        },
        live_hardware_updates_enabled: {
          label: "Live Hardware Updates Enabled"
        },
        entitled_capacity_current: {
          label: "Current Entitled Capacity Settings"
        },
        entitled_capacity_max: {
          label: "Max Entitled Capacity Settings"
        },
        entitled_capacity_min: {
          label: "Min Entitled Capacity Settings"
        },
        supports_multicore: {
          label: "Supports Multicore"
        },
        cpus_per_socket: {
          label: "CPUs per Socket"
        },
        memory: {
          label: "Memory",
          ...metricTypes.memory
        },
        min_memory: {
          label: "Min Memory",
          ...metricTypes.memory
        },
        max_memory: {
          label: "Max Memory",
          ...metricTypes.memory
        },
        svms: {
          label: "SVMs"
        },
        guestOS: {
          label: "Guest OS"
        },
        max_cpus: {
          label: "Max CPUs"
        },
        vnc_keymap: {
          label: "VNC Keymap"
        },
        uuid: {
          label: "UUID"
        },
        disks: {
          label: "Disks"
        },
        disk_mapping_ids: {
          label: "Disk Mapping IDs"
        },
        disk_attachments: {
          label: "Disk Attachments"
        },
        storage: {
          label: "Storage"
        },
        upgradable: {
          label: "Upgradable"
        },
        time_sync_enabled: {
          label: "Time Sync Enabled"
        },
        rtc_start_time: {
          label: "RTC Start Time"
        },
        copy_paste_enabled: {
          label: "Copy Paste Enabled"
        },
        nested_virtualization: {
          label: "Nested Virtualization"
        },
        architecture: {
          label: "Architecture"
        },
        boot_option: {
          label: "Boot Option"
        },
        entitled_capacity: {
          label: "Entitled Capacity"
        },
        min_entitled_capacity: {
          label: "Min Entitled Capacity"
        },
        max_entitled_capacity: {
          label: "Max Entitled Capacity"
        },
        guestOS_version: {
          label: "Guest OS Version"
        },
        power_cpu_sharing_mode: {
          label: "Power CPU Sharing Mode"
        },
        pinning_type: {
          label: "Pinning Type"
        },
        power_machine_type: {
          label: "Power Machine Type"
        },
        power_model_number: {
          label: "Power Model Number"
        },
        power_serial_number: {
          label: "Power Serial Number"
        },
        asset_id: {
          label: "Asset ID"
        },
        hardware_version: {
          label: "Hardware Version"
        },
        max_hardware_version: {
          label: "Max Hardware Version"
        },
        interfaces: {
          label: "Interfaces"
        },
        license_types: {
          label: "License Types"
        },
        desktop_resizable: {
          label: "Desktop Resizable"
        },
        local_mouse_cursor: {
          label: "Local Mouse Cursor"
        },
        maintenance_lock_engaged: {
          label: "Maintenance Lock Engaged"
        },
        region_backend: {
          label: "Region Backend"
        },
        created_at: {
          label: "Created At"
        },
        supports_suspend: {
          label: "Supports Suspend"
        },
        can_change_object_state: {
          label: "Can Change Object State"
        },
        containers: {
          label: "Containers"
        },
        environment_locked: {
          label: "Environment Locked"
        },
        ip_address: {
          label: "IP Address"
        },
      }
    },
  }
};
