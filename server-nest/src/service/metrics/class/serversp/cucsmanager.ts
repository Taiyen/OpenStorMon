import { IDefaultSubsystem, ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';

export const cucsmanager: ITechnologyHwType<IDefaultSubsystem> = {
  label: 'Cisco UCS Manager',
  status: {
    explicit: "device",
  },
  order: 1,
  subsystems: {
    topsystem: {
      label: "Device",
      configuration: {
        host: {
          label: "Host",
        },
        ipv6Addr: {
          label: "IPv6 Address",
          detection: true
        },
        descr: {
          label: "Description",
        },
        name: {
          label: "Name",
        },
        mode: {
          label: "Mode",
        },
        site: {
          label: "Site",
        },
        owner: {
          label: "Owner",
        },
        address: {
          label: "IP Address",
          detection: true
        },
      },
    },
    computeblade: {
      label: 'Blade',
      configuration: {
        availableMemory: {
          ...metricTypes.memory,
          label: "Available Memory",
          detection: true
        },
        numOfCores: {
          label: "Cores",
          detection: true
        },
        numOfCoresEnabled: {
          label: "Enabled Cores",
          detection: true
        },
        numOfCpus: {
          label: "CPUs",
          detection: true
        },
        numOfThreads: {
          label: "Threads",
        },
        totalMemory: {
          ...metricTypes.memory,
          label: "Total Memory",
          detection: true
        },
        scaledMode: {
          label: "Scaled Mode",
          detection: true
        },
        slotId: {
          label: "Slot",
          detection: true
        },
        assetTag: {
          label: "Asset Tag"
        },
        connPath: {
          label: "Connection Path",
        },
        lowVoltageMemory: {
          ...metricTypes.memory,
          label: "Low Voltage Memory",
        },
        managingInst: {
          label: "Managing Instance",
        },
        memorySpeed: {
          ...metricTypes.memory_speed,
          label: "Memory Speed",
        },
        numOfAdaptors: {
          label: "Adaptors",
          detection: true
        },
        numOfEthHostIfs: {
          label: "Ethernet Interfaces",
          detection: true
        },
        numOfFcHostIfs: {
          label: "Fibre Channel Interfaces",
          detection: true
        },
        partNumber: {
          label: "Part Number",
        },
        presence: {
          label: "Presence",
        },
      },
      metrics: {
        load: {
          ...metricTypes.cpu_percent,
          metric: "load",
          longLabel: "CPU Usage",
          label: "CPU",
        },
      },
    },
    equipmentchassis: {
      label: 'Chassis',
      configuration: {
        model: {
          label: "Model",
        },
        revision: {
          label: "Revision",
        },
        serial: {
          label: "Serial Number",
        },
        vendor: {
          label: "Vendor",
        },
        assetTag: {
          label: "Asset Tag",
        },
        connPath: {
          label: "Connection Path",
        },
        fanSpeedConfigState: {
          label: "Fan Speed Configuration"
        },
        partNumber: {
          label: "Part Number",
        },
      },
      metrics: {
        inputPower: {
          ...metricTypes.power,
          metric: 'inputPower',
          longLabel: 'Power Input',
          label: 'Input',
          defaultPrecision: 2,
        },
        outputPower: {
          ...metricTypes.power,
          metric: 'outputPower',
          longLabel: 'Power Output',
          label: 'Output',
          defaultPrecision: 2,
        },
      },
    },
    equipmentpsu: {
      label: 'Power Supply',
      configuration: {
        model: {
          label: "Model",
        },
        revision: {
          label: "Revision",
        },
        serial: {
          label: "Serial Number",
        },
        vendor: {
          label: "Vendor",
        },
        assetTag: {
          label: "Asset Tag",
        },
        partNumber: {
          label: "Part Number",
        },
        psuFirmwareVersion: {
          label: "Firmware",
        },
        psuInputSrc: {
          label: "Input",
        },
        psuType: {
          label: "Type",
        },
        psuWattage: {
          ...metricTypes.power,
          label: "Capacity",
        },
      },
      metrics: {
        inputPower: {
          ...metricTypes.power,
          metric: 'inputPower',
          longLabel: 'Power Input',
          label: 'Input',
          defaultPrecision: 2,
        },
        outputPower: {
          ...metricTypes.power,
          metric: 'outputPower',
          longLabel: 'Power Output',
          label: 'Output',
          defaultPrecision: 2,
        },
        ambientTemp: {
          ...metricTypes.temperature,
          metric: 'ambientTemp',
          longLabel: 'Ambient Temperature',
          label: 'Ambient',
          defaultPrecision: 0,
        },
        psuTemp1: {
          ...metricTypes.temperature,
          metric: 'psuTemp1',
          longLabel: 'PSU Temperature 1',
          label: 'PSU 1',
          defaultPrecision: 0,
        },
        psuTemp2: {
          ...metricTypes.temperature,
          metric: 'psuTemp2',
          longLabel: 'PSU Temperature 2',
          label: 'PSU 2',
          defaultPrecision: 0,
        },
      },
    },
    networkelement: {
      label: "Switch",
      configuration: {
        model: {
          label: "Model",
        },
        revision: {
          label: "Revision",
          detection: true
        },
        serial: {
          label: "Serial Number",
        },
        vendor: {
          label: "Vendor",
        },
        diffMemory: {
          ...metricTypes.memory,
          label: "Diff Memory"
        },
        expectedMemory: {
          ...metricTypes.memory,
          label: "Expected Memory"
        },
        inbandIfGw: {
          label: "IB Management Gateway",
        },
        inbandIfIp: {
          label: "IB Management IP",
        },
        inbandIfMask: {
          label: "IB Management Mask",
        },
        inbandIfVnet: {
          label: "IB Management VLAN",
        },
        inventoryStatus: {
          label: "Inventory Status"
        },
        minActiveFan: {
          label: "Min Active Fan"
        },
        oobIfGw: {
          label: "OB Management Gateway",
        },
        oobIfIp: {
          label: "OB Management IP",
        },
        oobIfMac: {
          label: "OB Management MAC",
        },
        oobIfMask: {
          label: "OB Management Mask",
        },
        totalMemory: {
          ...metricTypes.memory,
          label: "Total Memory",
        },
      },
      metrics: {
        load: {
          ...metricTypes.cpu_percent,
          metric: "load",
          longLabel: "CPU Usage",
          label: "CPU",
        },
        memAvailable: {
          ...metricTypes.memory,
          metric: "memAvailable",
          longLabel: 'Available Memory',
          label: 'Available',
        },
        memCached: {
          ...metricTypes.memory,
          metric: "memCached",
          longLabel: 'Cached Memory',
          label: 'Cached',
        },
      },
    },
  },
};
