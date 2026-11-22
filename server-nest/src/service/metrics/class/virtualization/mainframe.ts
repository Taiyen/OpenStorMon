import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { Color } from "@const/color.constants";
import { IVirtualizationSubsystem } from './common/types';

export const mainframe: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'IBM Z Mainframe',
  order: 9,
  subsystems: {
    cpc: {
      label: 'CPC',
      aliases: true,
      heatmap: [
        {
          label: 'CPU',
          key: 'cpc_processor_usage',
          percent: 'cpc_processor_usage'
        },
      ],
      template: {
        inheritFromSummary: true
      },
      overview: {
        variants: {
          "dpm": {
            sections: {
              configuration: {
                'System': {
                  keys: [
                    'status',
                    'machine_type',
                    'machine_model',
                    'machine_serial_number',

                    'software_model_permanent',
                    'iml_mode_uc',

                    'additional_status',

                    'msu_permanent',

                    'storage_total_installed',
                    'storage_customer_central',
                    'storage_hardware_system_area',
                  ]
                },
                'Processor': {
                  keys: [
                    'processor_count_general_purpose',
                    'processor_count_ifl',
                    'processor_count_iip',
                    'processor_count_aap',
                    'processor_count_icf',
                    'processor_count_spare',
                  ]
                },
              },
              environment: ['lpar'],
            },
            graphs: [
              {
                label: "CPC Processor Usage",
                partialMetrics: [
                  {
                    metric: 'cpc_processor_usage',
                    type: 'line',
                    color: Color.palette.redDark,
                    stacked: false
                  },
                ]
              },
              //{
              //  label: "Channel Usage %",
              //  partialMetrics: [
              //    {
              //      metric: 'channel_usage',
              //      type: 'line',
              //      color: Color.palette.redDark,
              //      stacked: false
              //    },
              //  ]
              //},
              // DEV: temporary switch for DPM
              {
                label: "Network Adapter Usage",
                partialMetrics: [
                  {
                    metric: 'network_usage',
                    type: 'line',
                    color: Color.palette.redDark,
                    stacked: false
                  },
                ]
              },
              {
                label: "Storage Adapter Usage",
                partialMetrics: [
                  {
                    metric: 'storage_usage',
                    type: 'line',
                    color: Color.palette.redDark,
                    stacked: false
                  },
                ]
              },
              {
                label: "LPAR CPU %",
                partialMetrics: [
                  {
                    metric: 'processor_usage',
                    type: 'line',
                    stacked: false
                  }
                ],
                childSubsystem: 'lpar'
              },
            ],
            configurationTable: {
              label: 'LPAR Configuration',
              subsystem: 'lpar',
              properties: [
                //'status',
                //'activation_mode',
                //'current_processing_weight',
                //'defined_capacity',
                //'storage_central_allocation_current',
                //'os_type',
                //'os_name',
                'status',
                'current_cp_processing_weight',
                'current_ifl_processing_weight',
                'initial_memory',
                'os_current_memory',
                'reserved_memory',
                'maximum_memory',
                'os_type',
                'os_name',
                'description',
              ]
            },
            performanceTable: {
              label: 'LPAR Utilization (for selected time period on the top right)',
              subsystem: 'lpar',
              metrics: [
                'processor_usage',
                'network_usage',
                'storage_usage',
                'accelerator_usage',
                'crypto_usage',
                //'cp_processor_usage',
                //'ifl_processor_usage',
                //'icf_processor_usage',
                //'iip_processor_usage',
              ]
            }
          }
        },
        sections: {
          configuration: {
            'System': {
              keys: [
                'status',
                'machine_type',
                'machine_model',
                'machine_serial_number',

                'software_model_permanent',
                'iml_mode_uc',

                'additional_status',

                'msu_permanent',

                'storage_total_installed',
                'storage_customer_central',
                'storage_hardware_system_area',
              ]
            }
          },
          environment: ['lpar'],
        },
        graphs: [
          {
            label: "CPC Processor Usage",
            partialMetrics: [
              {
                metric: 'cpc_processor_usage',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
            ]
          },
          {
            label: "Channel Usage %",
            partialMetrics: [
              {
                metric: 'channel_usage',
                type: 'line',
                color: Color.palette.redDark,
                stacked: false
              },
            ]
          },
          {
            label: "LPAR CPU %",
            partialMetrics: [
              {
                metric: 'processor_usage',
                type: 'line',
                stacked: false
              }
            ],
            childSubsystem: 'lpar'
          },
        ],
        configurationTable: {
          label: 'LPAR Configuration',
          subsystem: 'lpar',
          properties: [
            'status',
            'activation_mode',
            'current_processing_weight',
            'defined_capacity',
            'storage_central_allocation_current',
            'os_type',
            'os_name',
          ]
        },
        performanceTable: {
          label: 'LPAR Utilization (for selected time period on the top right)',
          subsystem: 'lpar',
          metrics: [
            'processor_usage',
            'cp_processor_usage',
            'ifl_processor_usage',
            'icf_processor_usage',
            'iip_processor_usage',
          ]
        }
      },
      configuration: {
        name: {
          label: "name",
        },
        status: {
          label: "Status",
        },
        iml_mode: {
          label: "IML Mode",
        },
        iml_mode_uc: {
          label: "IML Mode",
        },
        machine_type: {
          type: 'string',
          label: "Machine Type",
        },
        machine_model: {
          type: 'string',
          label: "Model",
        },
        machine_serial_number: {
          type: 'string',
          label: "Serial",
        },
        se_version: {
          label: "SE Version",
        },
        cpc_node_descriptor: {
          label: "CPC Node Descriptor",
        },
        on_off_cod_activation_date: {
          label: "On/Off COD Activation Date",
        },
        description: {
          label: "Description",
        },
        cbu_expiration_date: {
          label: "CBU Expiration Date",
        },
        class: {
          label: "Class",
        },
        last_used_activation_profile: {
          label: "Last Used Activation Profile",
        },
        does_wait_state_end_time_slice: {
          label: "Does Wait State End Time Slice",
        },
        object_id: {
          label: "Object ID",
        },
        additional_status: {
          label: "Additional Status",
        },
        object_uri: {
          label: "Object URI",
        },
        cbu_number_of_tests_left: {
          label: "CBU Number of Tests Left",
        },
        cpc_serial_number: {
          label: "CPC Serial Number",
        },
        cbu_activation_date: {
          label: "CBU Activation Date",
        },
        //parent: {
        //  label: "Parent"
        //},
        next_activation_profile_name: {
          label: "Next Activation Profile Name",
        },
        management_enablement_level: {
          label: "Management Enablement Level",
        },
        //
        // MSU + SW Model
        msu_permanent: {
          label: "MSU Permanent",
        },
        msu_permanent_plus_billable: {
          label: "MSU Permanent + Billable",
        },
        msu_permanent_plus_temporary: {
          label: "MSU Permanent + Temporary",
        },
        software_model_permanent: {
          label: "SW Model",
        },
        software_model_permanent_plus_temporary: {
          label: "software_model_permanent_plus_temporary",
        },
        software_model_permanent_plus_billable: {
          label: "software_model_permanent_plus_billable",
        },
        //
        // POWER
        cpc_power_saving_state: {
          label: "CPC Power Saving State",
        },
        cpc_power_saving: {
          label: "CPC Power Saving",
        },
        cpc_power_save_allowed: {
          label: "CPC Power Save Allowed",
        },
        cpc_power_rating: {
          label: "CPC Power Rating",
        },
        zcpc_power_rating: {
          label: "zCPC Power Rating",
        },
        zcpc_power_saving_state: {
          label: "zCPC Power Saving State",
        },
        cpc_power_cap_allowed: {
          label: "CPC Power Cap Allowed",
        },
        cpc_power_consumption: {
          ...metricTypes.power,
          label: "CPC Power Consumption",
        },
        zcpc_maximum_potential_power: {
          label: "zCPC Maximum Potential Power",
        },
        cpc_power_capping_state: {
          label: "CPC Power Capping State",
        },
        zcpc_power_capping_state: {
          label: "zCPC Power Capping State",
        },
        zcpc_power_cap_allowed: {
          label: "zCPC Power Cap Allowed",
        },
        zcpc_power_consumption: {
          ...metricTypes.power,
          label: "zCPC Power Consumption",
        },
        zcpc_power_save_allowed: {
          label: "zCPC Power Save Allowed",
        },
        zcpc_power_saving: {
          label: "zCPC Power Saving",
        },
        //
        // Environmentals
        zcpc_humidity: {
          //...metricTypes.percent,
          label: "Humidity [%]",
        },
        zcpc_heat_load: {
          ...metricTypes.power,
          label: "zCPC Heat Load",
        },
        zcpc_ambient_temperature: {
          ...metricTypes.temperature,
          label: "zCPC Ambient Temperature",
        },
        zcpc_exhaust_temperature: {
          ...metricTypes.temperature,
          label: "zCPC Exhaust Temperature",
        },
        zcpc_heat_load_forced_air: {
          ...metricTypes.power,
          label: "zCPC Heat Load Forced Air",
        },
        zcpc_heat_load_water: {
          ...metricTypes.power,
          label: "Heat Load Water",
        },
        zcpc_maximum_potential_heat_load: {
          ...metricTypes.power,
          label: "zCPC Max Potential Heat Load",
        },
        zcpc_dew_point: {
          ...metricTypes.temperature,
          label: "zCPC Dew Point",
        },
        //
        // Central Storage
        storage_customer_central: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Storage Customer Central"
        },
        storage_hardware_system_area: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Storage HSA"
        },
        storage_customer_available: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Storage Customer Available"
        },
        storage_customer_expanded: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Storage Customer Expanded"
        },
        storage_total_installed: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Storage Total Installed" //NOTE - cap
        },
        storage_customer: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Storage Customer"
        },
        //
        // PROCESSOR
        processor_count_general_purpose: {
          label: "General Purpose"
        },
        processor_count_ifl: {
          label: "IFL"
        },
        processor_count_iip: {
          label: "IIP"
        },
        processor_count_aap: {
          label: "AAP"
        },
        processor_count_icf: {
          label: "ICF"
        },
        processor_count_pending_general_purpose: {
          label: "General Purpose Pending"
        },
        processor_count_pending_aap: {
          label: "AAP Pending"
        },
        processor_count_spare: {
          label: "Spare"
        },
        processor_count_pending: {
          label: "Pending"
        },
        processor_count_pending_icf: {
          label: "ICF Pending"
        },
        processor_running_time_type: {
          label: "Processor Running Time Type"
        },
        processor_count_pending_service_assist: {
          label: "Service Assist Pending"
        },
        processor_count_service_assist: {
          label: "Service Assist"
        },
        processor_count_pending_iip: {
          label: "IIP Pending"
        },
        processor_count_defective: {
          label: "Defective"
        },
        processor_count_pending_ifl: {
          label: "IFL Pending"
        },
        processor_running_time: {
          label: "Running Time"
        },
        //
        // NETWORK
        network2_ipv4_alt_ipaddr: {
          label: "network2_ipv4_alt_ipaddr"
        },
        network1_ipv4_pri_ipaddr: {
          label: "network1_ipv4_pri_ipaddr"
        },
        lan_interface2_type: {
          label: "lan_interface2_type"
        },
        network1_ipv4_mask: {
          label: "network1_ipv4_mask"
        },
        network2_ipv4_mask: {
          label: "network2_ipv4_mask"
        },
        lan_interface1_type: {
          label: "lan_interface1_type"
        },
        network2_ipv4_pri_ipaddr: {
          label: "network2_ipv4_pri_ipaddr"
        },
        lan_interface1_address: {
          label: "lan_interface1_address"
        },
        lan_interface2_address: {
          label: "lan_interface2_address"
        },
        network1_ipv4_alt_ipaddr: {
          label: "network1_ipv4_alt_ipaddr"
        },

      },
      metrics: {
        cpc_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'cpc_processor_usage',
          longLabel: 'CPC Processor Usage',
          label: 'Processor Usage'
        },
        channel_usage: {
          ...metricTypes.percent,
          metric: 'channel_usage',
          longLabel: 'Channel Usage',
          label: 'Channel Usage'
        },
        power_consumption_watts: {
          ...metricTypes.power,
          metric: 'power_consumption_watts',
          longLabel: 'Power Consumption',
          label: 'Power Consumption'
        },
        temperature_celsius: {
          ...metricTypes.temperature,
          metric: 'temperature_celsius',
          longLabel: 'Temperature',
          label: 'Temperature'
        },
        // DPM only
        network_usage: {
          ...metricTypes.percent,
          metric: 'network_usage',
          longLabel: 'Network Adapter Usage',
          label: 'Network Adapter Usage'
        },
        storage_usage: {
          ...metricTypes.percent,
          metric: 'storage_usage',
          longLabel: 'Storage Adapter Usage',
          label: 'Storage Adapter Usage'
        },
        accelerator_usage: {
          ...metricTypes.percent,
          metric: 'accelerator_usage',
          longLabel: 'Accelerator Adapter Usage',
          label: 'Accelerator Adapter Usage'
        },
        crypto_usage: {
          ...metricTypes.percent,
          metric: 'crypto_usage',
          longLabel: 'Crypto Adapter Usage',
          label: 'Crypto Adapter Usage'
        },
        // Processor usage (processor type, shared/ded)
        cp_shared_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'cp_shared_processor_usage',
          longLabel: 'CP Shared Processor Usage',
          label: 'CP'
        },
        cp_dedicated_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'cp_dedicated_processor_usage',
          longLabel: 'CP Dedicated Processor Usage',
          label: 'CP'
        },
        ifl_shared_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'ifl_shared_processor_usage',
          longLabel: 'IFL Shared Processor Usage',
          label: 'IFL'
        },
        ifl_dedicated_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'ifl_dedicated_processor_usage',
          longLabel: 'IFL Dedicated Processor Usage',
          label: 'IFL'
        },
        icf_shared_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'icf_shared_processor_usage',
          longLabel: 'ICF Shared Processor Usage',
          label: 'ICF'
        },
        icf_dedicated_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'icf_dedicated_processor_usage',
          longLabel: 'ICF Dedicated Processor Usage',
          label: 'ICF'
        },
        iip_shared_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'iip_shared_processor_usage',
          longLabel: 'IIP Shared Processor Usage',
          label: 'IIP'
        },
        iip_dedicated_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'iip_dedicated_processor_usage',
          longLabel: 'IIP Dedicated Processor Usage',
          label: 'IIP'
        },
        aap_shared_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'aap_shared_processor_usage',
          longLabel: 'AAP Shared Processor Usage',
          label: 'AAP'
        },
        aap_dedicated_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'aap_dedicated_processor_usage',
          longLabel: 'AAP Dedicated Processor Usage',
          label: 'AAP'
        },
        // All shared/ded
        all_shared_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'all_shared_processor_usage',
          longLabel: 'All Shared Processor Usage',
          label: 'All Shared Usage'
        },
        all_dedicated_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'all_dedicated_processor_usage',
          longLabel: 'All Dedicated Processor Usage',
          label: 'All Dedicated Usage'
        },
        // All processor usage
        cp_all_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'cp_all_processor_usage',
          longLabel: 'CP All Processor Usage',
          label: 'CP'
        },
        ifl_all_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'ifl_all_processor_usage',
          longLabel: 'IFL All Processor Usage',
          label: 'IFL'
        },
        icf_all_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'icf_all_processor_usage',
          longLabel: 'ICF All Processor Usage',
          label: 'ICF'
        },
        iip_all_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'iip_all_processor_usage',
          longLabel: 'IIP All Processor Usage',
          label: 'IIP'
        },
      },
      excluded: {
        reporter: [
          'cp_shared_processor_usage',
          'cp_dedicated_processor_usage',
          'ifl_shared_processor_usage',
          'ifl_dedicated_processor_usage',
          'icf_shared_processor_usage',
          'icf_dedicated_processor_usage',
          'iip_shared_processor_usage',
          'iip_dedicated_processor_usage',
          'aap_shared_processor_usage',
          'aap_dedicated_processor_usage',

        ],
        alerting: [
          'cp_shared_processor_usage',
          'cp_dedicated_processor_usage',
          'ifl_shared_processor_usage',
          'ifl_dedicated_processor_usage',
          'icf_shared_processor_usage',
          'icf_dedicated_processor_usage',
          'iip_shared_processor_usage',
          'iip_dedicated_processor_usage',
          'aap_shared_processor_usage',
          'aap_dedicated_processor_usage',
        ],
        customGroup: [
          'cp_shared_processor_usage',
          'cp_dedicated_processor_usage',
          'ifl_shared_processor_usage',
          'ifl_dedicated_processor_usage',
          'icf_shared_processor_usage',
          'icf_dedicated_processor_usage',
          'iip_shared_processor_usage',
          'iip_dedicated_processor_usage',
          'aap_shared_processor_usage',
          'aap_dedicated_processor_usage',
        ]
      },
    },
    channel: {
      label: 'Channel',
      parent: 'cpc',
      aliases: true,
      configuration: {
      },
      metrics: {
        channel_usage: {
          ...metricTypes.percent,
          metric: 'channel_usage',
          longLabel: 'Channel Usage',
          label: 'Channel Usage'
        },
      },
      //// CPC has channel total metric
      //excludedTools: [
      //  'all'
      //],
    },
    // "hipersockets",
    // "osa",
    // "ficon",
    // "roce",
    // "crypto",
    // "accelerator",
    adapter: {
      label: 'Adapter',
      parent: 'cpc',
      aliases: true,
      configuration: {
        // shared + crypto
        object_uri: {
          label: "object_uri"
        },
        adapter_family: {
          label: "adapter_family"
        },
        class: {
          label: "class"
        },
        card_location: {
          label: "Card Location"
        },
        tke_commands_enabled: {
          label: "tke_commands_enabled"
        },
        io_domain: {
          label: "io_domain"
        },
        status: {
          label: "Status"
        },
        crypto_number: {
          label: "crypto_number"
        },
        udx_loaded: {
          label: "udx_loaded"
        },
        drawer: {
          label: "Drawer"
        },
        name: {
          label: "Name"
        },
        detected_card_type: {
          label: "Detected Card Type"
        },
        type: {
          label: "Type"
        },
        parent: {
          label: "parent"
        },
        state: {
          label: "State"
        },
        adapter_id: {
          label: "ID"
        },
        object_id: {
          label: "object_id"
        },
        description: {
          label: "Description"
        },
        crypto_type: {
          label: "Crypto Type"
        },
        physical_channel_status: {
          label: "Physical Channel Status"
        },
        port_count: {
          label: "Port Count"
        },
        used_capacity: {
          label: "Used Capacity"
        },
        allowed_capacity: {
          label: "Allowed Capacity"
        },
        // RoCE, FICON
        maximum_total_capacity: {
          label: "Max Total Capacity"
        },
        configured_capacity: {
          label: "Configured Capacity"
        },
        // OSA
        channel_path_id: {
          label: "Channel Path ID"
        },
        module_type: {
          label: "Module Type"
        },
      },
      metrics: {
        adapter_usage: {
          ...metricTypes.percent,
          metric: 'adapter_usage',
          longLabel: 'Adapter Usage',
          label: 'Adapter Usage'
        },
      },
    },
    storage_group: {
      label: 'Storage Group',
      parent: 'cpc',
      excludedTools: {
        all: true
      },
      configuration: {
        direct_connection_count: {
          label: "Direct Connection Count"
        },
        parent: {
          label: "parent"
        },
        class: {
          label: "class"
        },
        max_partitions: {
          label: "Max LPARs"
        },
        object_uri: {
          label: "object_uri"
        },
        cpc_uri: {
          label: "cpc_uri"
        },
        type: {
          label: "Type"
        },
        associated_lpar_name: {
          label: "LPAR"
        },
        associated_lpar_id: {
          label: "LPAR",
          type: 'item'
        },
        connectivity: {
          label: "Connectivity"
        },
        fulfillment_state: {
          label: "Fulfillment State"
        },
        active_max_partitions: {
          label: "Active Max Partitions"
        },
        description: {
          label: "Description"
        },
        active_connectivity: {
          label: "Active Connectivity"
        },
        name: {
          label: "name"
        },
        object_id: {
          label: "object_id"
        },
      },
    },
    storage_volume: {
      label: 'Volume',
      parent: 'cpc',
      excludedTools: {
        all: true
      },
      configuration: {
        name: {
          label: "name"
        },
        description: {
          label: "Description"
        },
        uuid: {
          label: "uuid"
        },
        associated_lpar_name: {
          label: "LPAR"
        },
        associated_lpar_id: {
          label: "LPAR",
          type: 'item'
        },
        element_id: {
          label: "element_id"
        },
        parent: {
          label: "parent"
        },
        size: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Size"
        },
        active_size: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Active Size"
        },
        class: {
          label: "class"
        },
        fulfillment_state: {
          label: "Fulfillment State"
        },
        usage: {
          label: "Usage"
        },
        element_uri: {
          label: "element_uri"
        },
      },
    },
    nic: {
      label: 'NIC',
      parent: 'lpar',
      aliases: true,
      configuration: {
        class: {
          label: "class"
        },
        function_number: {
          label: "function_number"
        },
        vlan_type: {
          label: "vlan_type"
        },
        function_range: {
          label: "function_range"
        },
        parent: {
          label: "parent"
        },
        mac_address: {
          label: "mac_address"
        },
        network_adapter_port_uri: {
          label: "network_adapter_port_uri"
        },
        ssc_ip_address: {
          label: "ssc_ip_address"
        },
        vlan_id: {
          label: "vlan_id"
        },
        ssc_ip_address_type: {
          label: "ssc_ip_address_type"
        },
        name: {
          label: "name"
        },
        description: {
          label: "description"
        },
        ssc_mask_prefix: {
          label: "ssc_mask_prefix"
        },
        type: {
          label: "type"
        },
        device_number: {
          label: "device_number"
        },
        element_id: {
          label: "element_id"
        },
        element_uri: {
          label: "element_uri"
        },
      },
      metrics: {
        bytes_per_second_sent: {
          ...metricTypes.throughput,
          metric: 'bytes_per_second_sent',
          longLabel: 'Data Out',
          label: 'Data Out'
        },
        bytes_per_second_received: {
          ...metricTypes.throughput,
          metric: 'bytes_per_second_received',
          longLabel: 'Data In',
          label: 'Data In'
        },
      },
    },
    processor: {
      label: 'Processor',
      parent: 'cpc',
      aliases: true,
      configuration: {
      },
      metrics: {
        processor_usage: {
          ...metricTypes.percent,
          metric: 'processor_usage',
          longLabel: 'Processor Usage',
          label: 'Processor Usage'
        },
        smt_usage: {
          ...metricTypes.percent,
          metric: 'smt_usage',
          longLabel: 'SMT Usage',
          label: 'SMT Usage'
        },
        thread_0_usage: {
          ...metricTypes.percent,
          metric: 'thread_0_usage',
          longLabel: 'Thread 0 Usage',
          label: 'Thread 0 Usage'
        },
        thread_1_usage: {
          ...metricTypes.percent,
          metric: 'thread_1_usage',
          longLabel: 'Thread 1 Usage',
          label: 'Thread 1 Usage'
        },
      },
      excludedTools: {
        all: true
      },
    },
    lpar: {
      label: 'LPAR',
      parent: 'cpc',
      aliases: true,
      heatmap: [
        {
          label: 'CPU',
          key: 'processor_usage',
          percent: 'processor_usage'
        },
      ],
      configuration: {
        cluster_name: {
          label: "Cluster"
        },
        current_cf_processing_weight: {
          label: "Weight"
        },
        //parent: {
        //  label: "Parent"
        //},
        status: {
          label: "Status"
        },
        initial_ziip_processing_weight: {
          label: "Initial zIIP Processing Weight"
        },
        maximum_ifl_processing_weight: {
          label: "Maximum IFL Processing Weight"
        },
        last_used_activation_profile: {
          label: "Last Used Activation Profile"
        },
        os_level: {
          label: "OS Level"
        },
        activation_mode: {
          label: "Activation Mode"
        },
        minimum_ziip_processing_weight: {
          label: "Minimum zIIP Processing Weight"
        },
        os_type: {
          label: "OS Type"
        },
        initial_aap_processing_weight: {
          label: "Initial AAP Processing Weight"
        },
        partition_identifier: {
          label: "Partition Identifier"
        },
        initial_aap_processing_weight_capped: {
          label: "Initial AAP Processing Weight Capped"
        },
        minimum_cf_processing_weight: {
          label: "Minimum CF Processing Weight"
        },
        name: {
          label: "Name"
        },
        maximum_processing_weight: {
          label: "Maximum Processing Weight"
        },
        object_uri: {
          label: "Object URI"
        },
        description: {
          label: "Description"
        },
        current_ziip_processing_weight: {
          label: "Current zIIP Processing Weight"
        },
        defined_capacity: {
          label: "Defined Capacity [MSU/hour]"
        },
        initial_ifl_processing_weight: {
          label: "Initial IFL Processing Weight"
        },
        partition_number: {
          label: "Partition Number"
        },
        initial_processing_weight: {
          label: "Initial Processing Weight"
        },
        minimum_aap_processing_weight: {
          label: "Minimum AAP Processing Weight"
        },
        minimum_ifl_processing_weight: {
          label: "Minimum IFL Processing Weight"
        },
        current_aap_processing_weight: {
          label: "Current AAP Processing Weight"
        },
        current_aap_processing_weight_capped: {
          label: "Current AAP Processing Weight Capped"
        },
        maximum_aap_processing_weight: {
          label: "Maximum AAP Processing Weight"
        },
        current_ifl_processing_weight_capped: {
          label: "Current IFL Processing Weight Capped"
        },
        next_activation_profile_name: {
          label: "Next Activation Profile Name"
        },
        additional_status: {
          label: "Additional Status"
        },
        initial_cf_processing_weight: {
          label: "Initial CF Processing Weight"
        },
        sysplex_name: {
          label: "Sysplex Name"
        },
        object_id: {
          label: "Object ID"
        },
        maximum_ziip_processing_weight: {
          label: "Maximum zIIP Processing Weight"
        },
        os_ipl_token: {
          label: "OS IPL Token"
        },
        os_name: {
          label: "OS Name"
        },
        initial_ifl_processing_weight_capped: {
          label: "Initial IFL Processing Weight Capped"
        },
        group_profile_uri: {
          label: "Group Profile URI"
        },
        initial_cf_processing_weight_capped: {
          label: "Initial CF Processing Weight Capped"
        },
        current_ifl_processing_weight: {
          label: "IFL Weight"
        },
        current_ziip_processing_weight_capped: {
          label: "Current zIIP Processing Weight Capped"
        },
        class: {
          label: "Class"
        },
        maximum_cf_processing_weight: {
          label: "Maximum CF Processing Weight"
        },
        minimum_processing_weight: {
          label: "Minimum Processing Weight"
        },
        current_processing_weight: {
          label: "Current Processing Weight"
        },
        initial_ziip_processing_weight_capped: {
          label: "Initial zIIP Processing Weight Capped"
        },
        current_cf_processing_weight_capped: {
          label: "Current CF Processing Weight Capped"
        },
        group_profile_capacity: {
          label: "Group Profile Capacity"
        },
        storage_central_allocation_current: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Central Storage Allocation"
        },

        //
        // HMC 2.15+
        //
        storage_central_allocation: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Storage Central Allocation"
        },
        number_ifl_processors: {
          label: "Number IFL Processors"
        },
        number_reserved_ziip_processors: {
          label: "Number Reserved zIIP Processors"
        },
        is_ziip_capacity_boost_active: {
          label: "Is zIIP Capacity Boost Active"
        },
        initial_cbp_processing_weight_capped: {
          label: "Initial CBP Processing Weight Capped"
        },
        current_processing_weight_capped: {
          label: "Current Processing Weight Capped"
        },
        number_general_purpose_cores: {
          label: "General Purpose [Cores]"
        },
        number_reserved_ifl_cores: {
          label: "IFL Res [Cores]"
        },
        number_reserved_ziip_cores: {
          label: "IIP Res [Cores]"
        },
        number_ifl_cores: {
          label: "IFL [Cores]"
        },
        number_reserved_icf_cores: {
          label: "ICF Res [Cores]"
        },
        number_icf_cores: {
          label: "ICF [Cores]"
        },
        number_ziip_cores: {
          label: "IIP [Cores]"
        },
        number_reserved_general_purpose_cores: {
          label: "General Purpose Res [Cores]"
        },
        last_used_load_parameter: {
          label: "Last Used Load Parameter"
        },
        last_used_logical_unit_number: {
          label: "Last Used Logical Unit Number"
        },
        maximum_vfm_storage: {
          label: "Maximum VFM Storage"
        },
        number_ziip_processors: {
          label: "IIP"
        },
        number_reserved_icf_processors: {
          label: "ICF Res"
        },
        last_used_world_wide_port_name: {
          label: "Last Used WWPN"
        },
        program_status_word_information: {
          label: "Program Status Word Information"
        },
        initial_cbp_processing_weight: {
          label: "Initial CBP Processing Weight"
        },
        maximum_cbp_processing_weight: {
          label: "Maximum CBP Processing Weight"
        },
        number_reserved_ifl_processors: {
          label: "IFL Res"
        },
        last_used_boot_record_logical_block_address: {
          label: "last_used_boot_record_logical_block_address"
        },
        last_used_disk_partition_id: {
          label: "last_used_disk_partition_id"
        },
        number_icf_processors: {
          label: "ICF",
        },
        last_used_operating_system_specific_load_parameters: {
          label: "last_used_operating_system_specific_load_parameters"
        },
        current_vfm_storage: {
          label: "current_vfm_storage"
        },
        number_reserved_general_purpose_processors: {
          label: "General Purpose Res"
        },
        initial_processing_weight_capped: {
          label: "initial_processing_weight_capped"
        },
        has_operating_system_messages: {
          label: "has_operating_system_messages"
        },
        is_secure_execution_enabled: {
          label: "is_secure_execution_enabled"
        },
        last_used_load_type: {
          label: "last_used_load_type"
        },
        storage_expanded_allocation: {
          label: "storage_expanded_allocation"
        },
        workload_manager_enabled: {
          label: "workload_manager_enabled"
        },
        minimum_cbp_processing_weight: {
          label: "minimum_cbp_processing_weight"
        },
        processor_usage: {
          label: "processor_usage"
        },
        current_cbp_processing_weight: {
          label: "current_cbp_processing_weight"
        },
        number_general_purpose_processors: {
          label: "number_general_purpose_processors"
        },
        last_used_load_address: {
          label: "last_used_load_address"
        },
        current_cbp_processing_weight_capped: {
          label: "current_cbp_processing_weight_capped"
        },
        initial_vfm_storage: {
          label: "initial_vfm_storage"
        },
        is_sub_capacity_boost_active: {
          label: "is_sub_capacity_boost_active"
        },
        has_important_unviewed_operating_system_messages: {
          label: "has_important_unviewed_operating_system_messages"
        },
        // DPM only
        initial_memory: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Initial Memory"
        },
        os_current_memory: {
          ...metricTypes.memory,
          decimal: 0,
          label: "OS Current Memory"
        },
        reserved_memory: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Reserved Memory"
        },
        maximum_memory: {
          ...metricTypes.memory,
          decimal: 0,
          label: "Max Memory"
        },
        current_cp_processing_weight: {
          label: "CP Weight"
        },
        //current_ifl_processing_weight: {
      },
      metrics: {
        processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'processor_usage',
          longLabel: 'Processor Usage',
          label: 'Processor Usage'
        },
        zvm_paging_rate: {
          ...metricTypes.cpu_percent,
          metric: 'zvm_paging_rate',
          longLabel: 'zVM Paging Rate',
          label: 'zVM Paging Rate'
        },
        cp_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'cp_processor_usage',
          longLabel: 'CP Processor Usage',
          label: 'CP Processor Usage'
        },
        ifl_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'ifl_processor_usage',
          longLabel: 'IFL Processor Usage',
          label: 'IFL Processor Usage'
        },
        icf_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'icf_processor_usage',
          longLabel: 'ICF Processor Usage',
          label: 'ICF Processor Usage'
        },
        iip_processor_usage: {
          ...metricTypes.cpu_percent,
          metric: 'iip_processor_usage',
          longLabel: 'zIIP Processor Usage',
          label: 'zIIP Processor Usage'
        },
        // DPM only
        network_usage: {
          ...metricTypes.percent,
          metric: 'network_usage',
          longLabel: 'Network Adapter Usage',
          label: 'Network Adapter Usage'
        },
        storage_usage: {
          ...metricTypes.percent,
          metric: 'storage_usage',
          longLabel: 'Storage Adapter Usage',
          label: 'Storage Adapter Usage'
        },
        accelerator_usage: {
          ...metricTypes.percent,
          metric: 'accelerator_usage',
          longLabel: 'Accelerator Adapter Usage',
          label: 'Accelerator Adapter Usage'
        },
        crypto_usage: {
          ...metricTypes.percent,
          metric: 'crypto_usage',
          longLabel: 'Crypto Adapter Usage',
          label: 'Crypto Adapter Usage'
        },
      },
    },
  },
};
