import assert from 'node:assert';
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { STATUS } from '@const/healthStatus.constants';
import { RedfishHandler, RedfishDataType } from "../redfishapi/RedfishHandler";
import * as utils from "../redfishapi/utils";

export interface LXCLARITYItem {
  item_id: string;
  label: string;
}

export class LXCLARITY extends RedfishHandler<RedfishDataType, LXCLARITYItem> {

  constructor(config, serviceLogger, serviceClient) {
    super(
      config,
      HwTypeKey.LXCLARITY,
      serviceLogger,
      serviceClient
    );
  }

  static transformLogs(logs) {
    for (const logName in logs) {
      const log = logs[logName];
      if (log.info === undefined) {
        log.info = {};
      }
      log.info.Name = logName;
    }
    return logs;
  }

  static getProcessorHWInvTable(data) {
    const rows = [];
    for (const d of data) {
      const row: any = {
        ...utils.pick(
          d,
          [
            "InstructionSet",
            "Manufacturer",
            "MaxSpeedMHz",
            "Model",
            "Name",
          ]
        ),
        ExternalClockMHz: d?.Oem?.Lenovo?.ExternalBusClockSpeedMHz,
        Family: d?.Oem?.Lenovo?.ProcessorFamily,
        MaxCores: d.TotalEnabledCores,
        MaxThreads: d.TotalThreads,
        PartID: d?.Oem?.Lenovo?.PartID,
        Socket: `CPU ${d.Id}`,
        Voltage: d?.Oem?.Lenovo?.Voltage,
      };
      for (const cacheInfo of d?.Oem?.Lenovo?.CacheInfo ?? []) {
        row[`${cacheInfo.CacheLevel}CacheKB`] = cacheInfo.InstalledSizeKByte;
      }
      rows.push(row);
    }
    return utils.makeHWInvTable(rows);
  }

  static getMemoryHWInvTable(data) {
    const redfish = data.memory?.Members ?? [];
    const lenovo = (data.imm_memory?.items ?? [{}])[0]?.memory ?? [];

    const joined: Record<string, any> = {};
    for (const d of [...redfish, ...lenovo]) {
      const key = d.Name ?? d.memory_name;
      if (joined[key] === undefined) {
        joined[key] = {};
      }
      Object.assign(joined[key], d);
    }

    const rows = [];
    for (const d of Object.keys(joined).map(k => joined[k])) {
      if (((d.memory_name ?? d.Name) === undefined)
          || !["Enabled", "Disabled"].includes(d.Status?.State)) {
        continue;
      }
      const row = {
        ...utils.tryExtract(
          d,
          {
            Slot: [
              ["Location", "PartLocation", "ServiceLabel"],
            ],
            Type: [
              ["memory_device_type"],
              ["MemoryDeviceType"],
            ],
            PartNumber: [
              ["memory_part_number"],
              ["PartNumber"],
            ],
            Description: [
              ["DeviceID"],
            ],
            FRUSerialNumber: [
              ["memory_serial_number"],
              ["SerialNumber"],
            ],
            MaxSpeedMTs: [
              ["Oem", "Lenovo", "MaxMemorySpeedInMhz"],
            ],
            ErrorCorrection: [
              ["ErrorCorrection"],
            ],
            FRUPartNumber: [
              ["memory_fru_part_number"],
              ["Oem", "Lenovo", "FruPartNumber"],
            ],
            Manufacturer: [
              ["memory_manufacturer"],
              ["Manufacturer"],
            ],
            ManufactureDate: [
              ["memory_manuf_date"],
              ["Oem", "Lenovo", "ManufactureDate"],
            ],
            ClockSpeedMhz: [
              ["memory_mem_speed"],
              ["OperatingSpeedMhz"],
            ],
          }
        ),
        Name: d.memory_name ?? d.Name,
        Capacity: (d.memory_capacity !== undefined)
            ? d.memory_capacity * 1024 * 1024 * 1024
            : (d.CapacityMiB) * 1024 * 1024,
        ECCBits: d.memory_ecc_bits,
      };
      if (d.memory_nominal_voltage !== undefined) {
        const getVoltage = () => {
          const o = d.memory_device_type;
          if (o === "DDR5") {
            if ((d.memory_nominal_voltage >> 4 & 15) === 0) {
              return "1.1";
            }
          } else if (o === "DDR4") {
            const _ = d.memory_nominal_voltage & 3;
            if (_ == 0) {
              return "1.5";
            }
            if (_ == 1) {
              return "1.35";
            }
            if (_ == 2) {
              return "1.25";
            }
            if (_ == 3) {
              return "1.2";
            }
          }
        };
        row.SupportedVoltage = getVoltage();
      }
      rows.push(row);
    }
    return utils.makeHWInvTable(rows);
  }

  protected customizeSchema(schema) {
    const transformifyLogs = (subsystem) => {
      const ss = schema.get(subsystem);
      const logs = ss.extensions.find((ext) => (ext.key === "logs"));
      const saveFn = logs.fn;
      logs.fn = async (client, url) => LXCLARITY.transformLogs(await saveFn(client, url));
    };
    transformifyLogs("manager");
    transformifyLogs("system");

    const hwinvSurpress = ["memory", "processor"];
    hwinvSurpress.forEach((subsystem) => schema.get(subsystem).conf.add((data) => ({hwinv: {}})));

    const temperature = schema.get("temperature");
    temperature.filter = (t) => ["CPU", "Intake", "Board"].includes(t.PhysicalContext ?? t.Context);

    const system = schema.get("system");
    system.extensions = [
      ...system.extensions,
      {
        key: "memory",
        url: "Memory/",
      },
      {
        key: "imm_memory",
        fn: async (client, data) => await client.tryGetData("/api/dataset/imm_memory"),
      },
    ];
    system.conf.add((data) => ({
      hwinv: {
        Processors: LXCLARITY.getProcessorHWInvTable(data?.processors?.Members ?? []),
        Memory: LXCLARITY.getMemoryHWInvTable(data),
      },
    }));

    const chassis = schema.get("chassis");
    chassis.extensions = [
      ...chassis.extensions,
      {
        link: ["system", "Oem", "Lenovo", "Metrics"],
        key: "metrics",
      }
    ];
    const getUtilization = (data) => {
      const table = {
        "IOSubsystemPerformance": "io",
        "MemorySubsystemPerformance": "mem",
        "SystemPerformance": "sys",
        "CPUSubsystemPerformance": "cpu",
      };
      const findLatest = (metricValues) => {
        const first = metricValues[0]
        const last = metricValues[metricValues.length - 1];
        const firstTimestamp = new Date(first.TimestampWithTZ ?? first.Timestamp);
        const lastTimestamp = new Date(last.TimestampWithTZ ?? last.Timestamp);
        return (firstTimestamp > lastTimestamp)
            ? first
            : last;
      };
      const ret = {};
      for (const metric of data.metrics?.Members ?? []) {
        if (Object.keys(ret).length === Object.keys(table).length) {
          break;
        }
        if (!Object.keys(table).includes(metric.ContainerName)) {
          continue;
        }
        ret[table[metric.ContainerName]] = findLatest(metric.Container).MetricValue;
      }
      return ret;
    };
    chassis.perf.add(getUtilization);
    chassis.conf.add((data) => ({
      _utilization: (Object.keys(getUtilization(data)).length > 0),
    }));

    // chassis.extensions = [
    //   ...chassis.extensions,
    //   {
    //     key: "telemetry",
    //     fn: async (client, data) => {
    //       const urls = {
    //         cpu: "/redfish/v1/TelemetryService/MetricReports/CPUUtilizationStats/",
    //         mem: "/redfish/v1/TelemetryService/MetricReports/MemoryUtilizationStats/",
    //       };
    //       const ret = {};
    //       for (const metric in urls) {
    //         const url = urls[metric];
    //         ret[metric] = await client.tryGetData(url);
    //       }
    //       return ret;
    //     },
    //   },
    // ];

    // const getTelemetryPerfFn = (metric) => {
    //   return (data) => {
    //     const ret = {
    //       timestamps: {}
    //     };
    //     for (const metricValue of data.MetricValues) {
    //       const timestamp = Math.floor(new Date(metricValue.Timestamp).valueOf() / 1000);
    //       const value = metricValue.MetricValue;
    //       ret.timestamps[timestamp] = {
    //         [metric]: value,
    //       };
    //     }
    //     return ret;
    //   };
    // };

    // const cputelemetry = {
    //   subsystem: "cputelemetry",
    //   url: "/redfish/v1/TelemetryService/MetricReports/CPUUtilizationStats/",
    //   perf: getTelemetryPerfFn("cpu"),
    // };
    // schema.add(cputelemetry);

    // const memtelemetry = {
    //   subsystem: "memtelemetry",
    //   url: "/redfish/v1/TelemetryService/MetricReports/MemoryUtilizationStats/",
    //   perf: getTelemetryPerfFn("mem"),
    // };
    // schema.add(memtelemetry);

    return schema;
  }

}