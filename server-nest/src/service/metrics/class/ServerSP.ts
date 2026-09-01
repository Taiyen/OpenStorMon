import { SHORTCUT, UNIT } from "@xormon/common/constants/subsystemMetricsResponse.constants";
import { IClassCMDBConfiguration, IDefaultSubsystem, ITechnology } from '../Classes';
import { MetricGranularity } from "@xormon/common/constants/metricGranularity.constants";
import { metricTypes } from '../Definitions';
import { UNIT_PREFIX } from "@xormon/common/constants/pageResponse.constants";
import { Color } from "@const/color.constants";

export class Serversp {
  static label: string = "Server SP";
  static order: number = 1;
  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  static cmdbConfiguration: IClassCMDBConfiguration = {
    excludedSubsystems: ["fan", "temperature"],
    parentSubsystem: ["device"]
  }

  static excludedSubsystemsForSearch: string[] = [
    "manager",
    "temperature",
    "fan",
    "powersupply",
    "fibrechannel",
    "networkadapter",
    // "chassis",
    "storage",
    "memory",
    "processor",
    "system",
    // "device",
    "mgmt",
    "pcidevice",
    "group",
  ]

  static redfishSubsystems:  Record<string, IDefaultSubsystem> = {
    device: {
      label: 'Device',
      healthStatus: true,
      excludedTools: {
        alerting: true
      },
      customLinks: true,
      overview: {
        sections: {
          configuration: {
            "Service Processor": {
              keys: [
              "host",
              "ip_address",
              "model",
              "serialnumber",
              "processorfamily",
              "processorcount",
              "biosversion",
              "sku",
              "totalsystemmemory",
              "license",
              "firmware",
              ]
            },
          },
          healthStatus: true,
        },
        configurationTable: {
          label: "Chassis",
          subsystem: "chassis",
          properties: [
            "chassistype",
            "manufacturer",
            "model",
            "sku",
            "powercapacitywatts",
            "serialnumber",
          ],
        },
        graphs: [
          {
            label: "CPU Physical",
            partialMetrics: [
              {
                metric: 'cpu',
                type: 'line',
                stacked: false,
              },
            ],
            childSubsystem: 'chassis',
          },
          {
            label: "IO Bus", // lol
            partialMetrics: [
              {
                metric: 'io',
                type: 'line',
                stacked: false,
              },
            ],
            childSubsystem: 'chassis',
          },
          {
            label: "Memory Bus", // lol
            partialMetrics: [
              {
                metric: 'mem',
                type: 'line',
                stacked: false,
              },
            ],
            childSubsystem: 'chassis',
          },
          {
            label: "Average Power Consumption",
            partialMetrics: [
              {
                metric: 'average_consumed_watts',
                type: 'line',
                stacked: false,
              },
            ],
            childSubsystem: 'chassis',
          },
          {
            label: 'Temperatures',
            partialMetrics: [
              {
                metric: 'reading_celsius',
                type: 'line',
                stacked: false,
              },
            ],
            childSubsystem: 'temperature',
            parent: {
              label: "Chassis",
              subsystem: "chassis",
            },
          },
          {
            label: 'Average Power Output', // lol
            partialMetrics: [
              {
                metric: 'average_power_output_watts',
                type: 'area',
                stacked: true,
              },
            ],
            childSubsystem: 'powersupply',
            parent: {
              label: "Chassis",
              subsystem: "chassis",
            },
          },
        ],
      },
      configuration: {
        host: {
          label: "URL",
        },
        model: {
          label: 'Model'
        },
        serialnumber: {
          label: 'Serial Number'
        },
        processorfamily: {
          label: 'Processor Family'
        },
        processorcount: {
          label: 'Processor Count',
          wrappedLabel: 'Processor\nCount'
        },
        biosversion: {
          label: 'BIOS Version'
        },
        sku: {
          label: 'SKU'
        },
        totalsystemmemory: {
          ...metricTypes.memory,
          label: 'Total System Memory',
          wrappedLabel: 'Total\nSystem\nMemory\n'
        },
        license: {
          label: 'License'
        },
        ip_address: {
          label: "IP Address",
        },
        firmware: {
          label: 'Firmware'
        },
      },
    },
    system: {
      label: 'System',
      excludedTools: {
        alerting: true
      },
      configuration: {
        model: {
          label: 'Model'
        },
        serialnumber: {
          label: 'Serial Number'
        },
        processorfamily: {
          label: 'Processor Family'
        },
        processorcount: {
          label: 'Processor Count',
          wrappedLabel: 'Processor\nCount'
        },
        hostname: {
          label: 'Host Name'
        },
        biosversion: {
          label: 'BIOS Version'
        },
        sku: {
          label: 'SKU'
        },
        totalsystemmemory: {
          ...metricTypes.memory,
          label: 'Total System Memory',
          wrappedLabel: 'Total\nSystem\nMemory\n'
        }
      }
    },
    manager: {
      label: 'Manager',
      configuration: {
        license: {
          label: 'License'
        },
        ip_address: {
          label: "IP Address",
        },
        firmware: {
          label: 'Firmware'
        }
      },
      excludedTools: {
        alerting: true
      }
    },
    chassis: {
      label: 'Chassis',
      overview: {
        sections: {
          configuration: {
            "Chassis": {
              keys: [
                "chassistype",
                "manufacturer",
                "model",
                "sku",
                "powercapacitywatts",
                "serialnumber",
              ],
            },
            "Service Processor": {
              keys: [
                "host",
              ],
            },
          },
          healthStatus: true,
        },
        simpleGraphs: [
          {
            label: "CPU Physical",
            metric: "cpu",
          },
          {
            label: "IO Bus", // lol
            metric: "io",
          },
          {
            label: "Memory Bus", // lol
            metric: "mem",
          },
          {
            label: "Average Power Consumption",
            metric: "average_consumed_watts",
          },
        ],
        graphs: [
          {
            label: 'Temperatures',
            partialMetrics: [
              {
                metric: 'reading_celsius',
                type: 'line',
                stacked: false,
              },
            ],
            childSubsystem: 'temperature',
          },
          {
            label: 'Average Power Output', // lol
            partialMetrics: [
              {
                metric: 'average_power_output_watts',
                type: 'area',
                stacked: true,
              },
            ],
            childSubsystem: 'powersupply',
          },
        ],
      },
      configuration: {
        host: {
          label: "URL"
        },
        chassistype: {
          label: "Chassis Type"
        },
        manufacturer: {
          label: "Manufacturer"
        },
        model: {
          label: "Model"
        },
        sku: {
          label: "SKU"
        },
        powercapacitywatts: {
          ...metricTypes.power,
          label: "Power Capacity"
        },
        serialnumber: {
          label: "Serial Number"
        }
      },
      metrics: {
        average_consumed_watts: {
          ...metricTypes.power,
          metric: 'average_consumed_watts',
          longLabel: 'Avg Power Consumption',
          label: 'Avg Consumption',
          defaultPrecision: 2
        },
        max_consumed_watts: {
          ...metricTypes.power,
          metric: 'max_consumed_watts',
          longLabel: 'Max Power Consumption',
          label: 'Max Consumption',
          defaultPrecision: 2
        },
        cpu: {
          ...metricTypes.cpu_percent,
          metric: "cpu",
          longLabel: "CPU Physical Usage",
          label: "CPU Physical",
        },
        io: {
          ...metricTypes.percent,
          metric: "io",
          longLabel: "IO Bus Usage", // lol
          label: "IO Bus",
        },
        mem: {
          ...metricTypes.percent,
          metric: "mem",
          longLabel: "Memory Bus Usage", // lol
          label: "Memory Bus",
        },
      }
    },
    powersupply: {
      label: 'Power Supply',
      configuration: {},
      metrics: {
        average_power_output_watts: {
          ...metricTypes.power,
          metric: 'average_power_output_watts',
          longLabel: 'Avg Power Output',
          label: 'Avg Output',
          defaultPrecision: 2
        },
        max_power_output_watts: {
          ...metricTypes.power,
          metric: 'max_power_output_watts',
          longLabel: 'Max Power Output',
          label: 'Max Output',
          defaultPrecision: 2
        }
      },
      excluded: {
        alerting: ["max_power_output_watts"]
      }
    },
    fan: {
      label: 'Fan',
      configuration: {},
      excludedTools: {
        alerting: true
      },
    },
    temperature: {
      label: 'Temperature',
      configuration: {},
      metrics: {
        reading_celsius: {
          ...metricTypes.temperature,
          metric: 'reading_celsius',
          longLabel: 'Temperature',
          label: 'Temperature',
          defaultPrecision: 0
        }
      }
    },
    fibrechannel: {
      label: 'Fibre Channel',
      configuration: {
        wwn: {
          label: 'WWN'
        },
      },
      excludedTools: {
        alerting: true
      }
    },
  };
  static technology: ITechnology<IDefaultSubsystem> = {
    didrac: {
      label: 'Dell iDRAC',
      status: {
        explicit: "device",
        calculated: ["chasis", "system", "manager"],
      },
      order: 1,
      subsystems: Serversp.redfishSubsystems,
    },
    hpeilo: {
      label: 'HPE iLO',
      status: {
        explicit: "device",
        calculated: ["chasis", "system", "manager"],
      },
      order: 2,
      subsystems: Serversp.redfishSubsystems,
    },
    lxclarity: {
      label: 'Lenovo XClarity',
      status: {
        explicit: "device",
        calculated: ["chasis", "system", "manager"],
      },
      order: 3,
      subsystems: Serversp.redfishSubsystems,
    },
    hpeoneview: {
      label: 'HPE OneView',
      status: {
        explicit: "mgmt",
        calculated: ["chasis", "system", "manager"],
      },
      order: 4,
      subsystems: (() => {
        const ret = JSON.parse(JSON.stringify(Serversp.redfishSubsystems));
        const toExclude = [
          "IO Bus",
          "Memory Bus",
          "Average Power Output",
        ];
        ret.device.overview.graphs = ret.device.overview.graphs.filter((x) => !toExclude.includes(x.label));
        ret.chassis.overview.simpleGraphs = ret.chassis.overview.simpleGraphs.filter((x) => !toExclude.includes(x.label));
        ret.chassis.overview.graphs = ret.chassis.overview.graphs.filter((x) => !toExclude.includes(x.label));
        ret.device.overview.configurationTable.properties.splice(ret.device.overview.configurationTable.properties.indexOf("manufacturer"), 1);
        ret.device.configuration.host.label = "OneView URL";
        ret.chassis.configuration.host.label = "OneView URL";
        ret.chassis.configuration.ip_address = {
          label: "IP Address",
        };
        ret.chassis.overview.sections.configuration["Service Processor"].keys.push("ip_address");
        return ret;
      })(),
    },
  }
}