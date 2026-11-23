import { IDefaultSubsystem, ITechnologyHwType } from "../../Classes";
import { metricTypes } from "../../Definitions";

export const ibmcloud: ITechnologyHwType<IDefaultSubsystem> = {
  label: "IBM Cloud",
  order: 4,
  subsystems: {
    account: {
      label: "Account"
    },
    workspace: {
      label: "Power Workspace",
      customLinks: true,
      configuration: {
        created_at: {
          label: "Created At"
        },
        region: {
          label: "Region"
        },
        region_type: {
          label: "Region Type"
        },
        status: {
          label: "Workspace Status"
        },
        type: {
          label: "Workspace Type"
        },
      }
    },
    powerimage: {
      label: "Power Image",
      configuration: {
        architecture: {
          label: "Architecture"
        },
        container_format: {
          label: "Container Format"
        },
        disk_format: {
          label: "Disk Format"
        },
        endianness: {
          label: "Endianness"
        },
        hypervisor_type: {
          label: "Hypervisor Type"
        },
        image_type: {
          label: "Image Type"
        },
        os: {
          label: "Operating System"
        },
        state: {
          label: "Image State"
        },
        created_at: {
          label: "Created At"
        },
      }
    },
    vpc: {
      label: "Virtual Private Cloud",
      customLinks: true,
      configuration: {
        bandwith: {
          label: "Bandwith"
        },
        confidential: {
          label: "Confidential"
        },
        created_at: {
          label: "Created At"
        },
        secure_boot: {
          label: "Secure Boot"
        },
        image_id: {
          label: "image_id"
        },
        lifecycle_reasons: {
          label: "Lifecycle Reasons"
        },
        lifecycle_state: {
          label: "Lifecycle Status"
        },
        memory: {
          ...metricTypes.memory,
          label: "Memory"
        },
        profile_name: {
          label: "Profile Name"
        },
        startable: {
          label: "Startable"
        },
        status: {
          label: "Status"
        },
        status_reason: {
          label: "Status Reason"
        },
        network_bandwith: {
          label: "Network Bandwith"
        },
        volume_bandwith: {
          label: "Volume Bandwith"
        },
        vcpu_arch: {
          label: "CPU Architecture"
        },
        vcpus: {
          ...metricTypes.cpu_core,
          label: "Virtual Cores"
        },
        vcpu_manufacturer: {
          label: "CPU Manufacturer"
        },
      }
    },
    vpcimage: {
      label: "VPC Image",
      configuration: {
        minimum_provisioned_size: {
          label: "Minimum Provisioned Size"
        },
        os_name: {
          label: "OS Name"
        },
        os_arch: {
          label: "OS Architecture"
        },
        os_display_name: {
          label: "OS Display Name"
        },
        os_family: {
          label: "OS Family"
        },
        os_vendor: {
          label: "Os Vendor"
        },
        os_version: {
          label: "OS Version"
        },
        status: {
          label: "OS Status"
        },
      }
    },
    powervm: {
      label: "Power Cloud VM",
      customLinks: true,
      top: {
        'CPU': ['cpu_util'],
        'Memory': ['mem_used'],
        //'IO': ['read_iops', 'write_iops'],
        //'Data': ['read_data', 'write_data'],
        'LAN': ['send_bytes', 'received_bytes']
      },
      heatmap: [{
        label: 'CPU',
        key: 'cpu_util',
        percent: 'cpu_util'
      },
      {
        label: 'Memory',
        key: 'mem_util',
        total: 'mem_total',
        used: 'mem_used'
      }],
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            'System': { keys: ['status', 'os', 'os_type', 'proccessors', 'memory', 'disk_size'] },
          }
        },
        graphs: []
      },
      configuration: {
        status: {
          label: "Status"
        },
        virtual_cores_assigned: {
          ...metricTypes.cpu_core,
          label: "Allocated Virtual Cores",
          type: "number"
        },
        virtual_cores_max: {
          ...metricTypes.cpu_core,
          label: "Max Virtual Cores",
          type: "number"
        },
        virtual_cores_min: {
          ...metricTypes.cpu_core,
          label: "Min Virtual Cores",
          type: "number"
        },
        proccessors: {
          ...metricTypes.cpu_core,
          label: "Running Processors",
          type: "number"
        },
        max_proc: {
          ...metricTypes.cpu_core,
          label: "Max Processors",
          type: "number"
        },
        min_proc: {
          ...metricTypes.cpu_core,
          label: "Min Processors",
          type: "number"
        },
        proc_type: {
          label: "Processor Type"
        },
        memory: {
          ...metricTypes.memory,
          label: "Current Memory",
          type: "number"
        },
        min_mem: {
          ...metricTypes.memory,
          label: "Min Memory",
          type: "number"
        },
        max_mem: {
          ...metricTypes.memory,
          label: "Max Memory",
          type: "number"
        },
        os: {
          label: "Operating System"
        },
        os_type: {
          label: "OS Type"
        },
        storage_pool: {
          label: "Storage Pool"
        },
        storage_pool_affinity: {
          label: "Storage Pool Affinity"
        },
        storage_type: {
          label: "Storage Type"
        },
        sys_type: {
          label: "System type"
        },
        disk_size: {
          label: "Disk Size"
        },
        host_id: {
          label: "Host ID"
        },
        created_at: {
          label: "Created At"
        },
        image_id: {
          label: "Image ID"
        },
        migratable: {
          label: "Migratable"
        },
        networks: {
          label: "Networks"
        },
      }
    }
  }
};
