import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { IDefaultSubsystem } from '@metrics/Classes';
import { metricTypes } from '@metrics/Definitions';
import { UNIT_PREFIX } from "@const/pageResponse.constants";

export const serverspRedfishSubsystems: Record<string, IDefaultSubsystem> = {
  device: {
    label: 'Device',
    aliases: true,
    healthStatus: true,
    excludedTools: {
      customGroup: true,
      alerting: true
    },
    customLinks: true,
    template: {
      inheritFromSummary: true
    },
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
          label: "Power Consumption",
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
          label: 'Power Output',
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
        wrappedLabel: 'Memory\n'
      },
      license: {
        label: 'License'
      },
      ip_address: {
        label: "IP Address",
        detection: true
      },
      firmware: {
        label: 'Firmware',
        detection: true
      },
    },
  },
  system: {
    label: 'System',
    excludedTools: {
      alerting: true,
      customGroup: true,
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
        label: 'Host Name',
        detection: true
      },
      biosversion: {
        label: 'BIOS Version',
        detection: true
      },
      sku: {
        label: 'SKU'
      },
      totalsystemmemory: {
        ...metricTypes.memory,
        label: 'Total System Memory',
        wrappedLabel: 'Memory\n',
        detection: true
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
        detection: true
      },
      firmware: {
        label: 'Firmware',
        detection: true
      }
    },
    excludedTools: {
      customGroup: true,
      alerting: true
    }
  },
  chassis: {
    label: 'Chassis',
    template: {
      inheritFromSummary: true
    },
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
          label: "Power Consumption",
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
          label: 'Power Output',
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
        longLabel: 'Power Consumption',
        label: 'Consumption',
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
    parent: "chassis",
    configuration: {},
    metrics: {
      average_power_output_watts: {
        ...metricTypes.power,
        metric: 'average_power_output_watts',
        longLabel: 'Power Output',
        label: 'Output',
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
      customGroup: true,
      alerting: true
    },
    parent: "chassis",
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
    },
    parent: "chassis",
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
  drives: {
    label: 'Drives',
    configuration: {
      id: {
        label: 'Id',
        hide: true,
      },
      indicatorled: {
        label: 'Indicator LED',
        hide: true,
      },
      capacitybytes: {
        label: 'Capacity',
        unit: UNIT.bytes,
        defaultPrefix: UNIT_PREFIX.gibi,
        decimal: 0,
      },
      blocksizebytes: {
        label: 'Block Size',
        unit: UNIT.bytes,
        decimal: 0,
      },
      capablespeedgbs: {
        label: 'Speed',
        number: true,
        unit: UNIT.bits_per_second,
        defaultPrefix: UNIT_PREFIX.giga,
        valueMultiplier: 1000000000,
        decimal: 0,
      },
    },
  },
  memory: {
    label: 'Memory',
    excludedTools: {
      alerting: true,
      customGroup: true,
    },
    configuration: {
      id: {
        label: 'Id',
        hide: true,
      },
      buswidthbits: {
        label: 'Bus Width',
        hide: true,
      },
      datawidthbits: {
        label: 'Data Width',
        hide: true,
      },
      description: {
        label: 'Description',
        hide: true,
      },
      devicelocator: {
        label: 'Device Locator',
        hide: true,
      },
      capacitymib: {
        label: 'Capacity',
        unit: UNIT.bytes,
        defaultPrefix: UNIT_PREFIX.gibi,
        decimal: 0,
        valueMultiplier: 1024 * 1024,
      },
    },
  },
};
