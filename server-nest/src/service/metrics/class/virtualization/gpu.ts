import { UNIT } from "@const/subsystemMetricsResponse.constants";
import { ITechnologyHwType } from '../../Classes';
import { metricTypes } from '../../Definitions';
import { Color } from "@const/color.constants";
import { IVirtualizationSubsystem } from './common/types';

export const gpu: ITechnologyHwType<IVirtualizationSubsystem> = {
  label: 'Linux GPU',
  order: 56,
  subsystems: {
    gpu: {
      label: "GPU",
      configuration: {
        architecture: {
          label: "Architecture",
          type: "string",
        },
        brand: {
          label: "Brand",
          type: "string",
        },
        bus_type: {
          label: "Bus Type",
          type: "string",
        },
        cuda_capability_major: {
          label: "CUDA Capability Major",
          type: "number",
        },
        cuda_capability_minor: {
          label: "CUDA Capability Minor",
          type: "number",
        },
        cuda_driver_version: {
          label: "CUDA Driver Version",
          type: "string",
        },
        driver_version: {
          label: "Driver Version",
          type: "string",
        },
        pcie_link_gen: {
          label: "PCIe Link Gen",
          type: "number",
        },
        pcie_link_width: {
          label: "PCIe Link Width",
          type: "number",
        },
        pcie_link_speed: {
          label: "PCIe Link Speed",
          type: "number",
        },
        operation_mode: {
          label: "Operation Mode",
          type: "string",
        },
        cuda_cores: {
          label: "CUDA Cores",
          type: "number",
        },
        num_fans: {
          label: "Number of Fans",
          type: "number",
        },
        power_source: {
          label: "Power Source",
          type: "string",
        },
        serial: {
          label: "Serial",
          type: "string",
        },
        temperature_threshold: {
          label: "Temperature Threshold",
          type: "string",
        },
        vbios_version: {
          label: "VBIOS Version",
          type: "string",
        }
      },
      metrics: {
        fan_speed: {
          metric: "fan_speed",
          label: "Fan Speed",
          unit: UNIT.percent,
          shortcut: "FS"
        },
        encoder_utilization: {
          metric: "encoder_utilization",
          label: "Encoder Utilization",
          unit: UNIT.percent,
          shortcut: "EU"
        },
        decoder_utilization: {
          metric: "decoder_utilization",
          label: "Decoder Utilization",
          unit: UNIT.percent,
          shortcut: "DU"
        },
        memory_total: {
          ...metricTypes.memory,
          metric: "memory_total",
          label: "Memory Total",
        },
        memory_free: {
          ...metricTypes.memory,
          metric: "memory_free",
          label: "Memory Free",
        },
        memory_used: {
          ...metricTypes.memory,
          metric: "memory_used",
          label: "Memory Used",
        },
        memory_reserved: {
          ...metricTypes.memory,
          metric: "memory_reserved",
          label: "Memory Reserved",
        },
        gpu_util: {
          ...metricTypes.percent,
          metric: "gpu_util",
          label: "GPU Utilization",
        },
        memory_util_gpu: {
          ...metricTypes.percent,
          metric: "memory_util_gpu",
          label: "Memory Utilization",
        },
        memory_activity: {
          ...metricTypes.percent,
          metric: "memory_activity",
          label: "Memory Activity",
        },
        temperature: {
          ...metricTypes.temperature,
          metric: "temperature",
          label: "Temperature",
        },
        power_usage: {
          ...metricTypes.power,
          metric: "power_usage",
          label: "Power Usage",
        },
        power_usage_cap: {
          ...metricTypes.power,
          metric: "power_usage_cap",
          label: "Power Cap",
        },
        pcie_linkgen: {
          metric: "pcie_linkgen",
          label: "PCIe Link Gen",
          unit: UNIT.count,
          shortcut: "PCIE_LG"
        },
        pcie_linkwidth: {
          metric: "pcie_linkwidth",
          label: "PCIe Link Width",
          unit: UNIT.count,
          shortcut: "PCIE_LW"
        },
        graphics_clock: {
          metric: "graphics_clock",
          label: "Graphics Clock",
          unit: UNIT.hertz,
          shortcut: "GC"
        },
        sm_clock: {
          metric: "sm_clock",
          label: "SM Clock",
          unit: UNIT.hertz,
          shortcut: "SMC"
        },
        memory_clock: {
          metric: "memory_clock",
          label: "Memory Clock",
          unit: UNIT.hertz,
          shortcut: "MC"
        },
        pcie_rx: {
          metric: "pcie_rx",
          label: "PCIe RX",
          unit: UNIT.megabytes_per_second,
          shortcut: "PCIE_RX"
        },
        pcie_tx: {
          metric: "pcie_tx",
          label: "PCIe TX",
          unit: UNIT.megabytes_per_second,
          shortcut: "PCIE_TX"
        }
      },
      heatmap: [
        {
          label: "GPU Utilization",
          key: "gpu_util",
          percent: "gpu_util",
        },
        {
          label: "Memory Utilization",
          key: "memory_util_gpu",
          percent: "memory_util_gpu",
        },
      ],
      top: {
        'GPU Utilization': ['gpu_util'],
        'GPU Memory': ['memory_util_gpu'],
      },
      template: {
        inheritFromSummary: true
      },
      overview: {
        sections: {
          configuration: {
            GPU: {
              keys: [
                "architecture",
                "brand",
                "driver_version",
                "cuda_driver_version",
                "cuda_cores",
                "operation_mode",
              ],
            },
          },
          healthStatus: true,
          tags: true,
        },
        graphs: [
          {
            label: "GPU [%]",
            partialMetrics: [
              {
                metric: "gpu_util",
                type: "line",
                stacked: false,
                color: Color.metric.primary,
              },
            ],
          },
          {
            label: "Memory [%]",
            partialMetrics: [
              {
                metric: "memory_util_gpu",
                type: "line",
                stacked: false,
                color: Color.metric.primary,
              },
            ],
          },
          {
            label: "Memory",
            partialMetrics: [
              {
                metric: "memory_total",
                type: "line",
                stacked: false,
                color: Color.metric.memory.total,
                order: 0,
              },
              {
                metric: "memory_used",
                type: "area",
                stacked: true,
                color: Color.metric.memory.used,
                order: 1,
              },
              {
                metric: "memory_reserved",
                type: "area",
                stacked: true,
                color: Color.metric.memory.reserved,
                order: 2,
              },
              {
                metric: "memory_free",
                type: "area",
                stacked: true,
                color: Color.metric.memory.free,
                order: 3,
              },
            ],
          },
          {
            label: "Power",
            partialMetrics: [
              {
                metric: "power_usage",
                type: "area",
                stacked: false,
                color: Color.palette.red,
                order: 0,
              },
              {
                metric: "power_usage_cap",
                type: "line",
                stacked: false,
                color: Color.palette.black,
                order: 1,
              },
            ],
          },
          {
            label: "Temperature",
            partialMetrics: [
              {
                metric: "temperature",
                type: "line",
                stacked: false,
                color: Color.metric.primary,
              },
            ],
          },
        ],
      },
    },
    process: {
      label: "GPU Process",
      configuration: {

      },
      metrics: {
      },
    }
  }
};
