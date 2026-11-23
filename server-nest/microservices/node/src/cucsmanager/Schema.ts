import * as utils from './utils';

export interface Schema {

  ciscoClass: string; // Cisco class
  subsystem: string; // XorMon subsystem
  stats?: string|string[]; // stat dns
  conf?: string[]|Record<string, string>|((data: Record<string, string>) => Record<string, any>); // keys for configuration
  perf?: string[]|Record<string, string>|((data: Record<string, string>) => Record<string, any>); // keys for performance
  perfKeys?: string[]; // for MOCK mode if perf is not an array
  label?: (data: Record<string, string>) => string; // label from all data

}

function extractWithNormalization(
  data: Record<string, string>,
  keys: string[],
  megaKeys?: string[],
  mebiKeys?: string[]
) {
  const normalize = (data, keys, multiplier) => {
    for (const key of keys ?? []) {
      const normalized = Number(ret[key]) * multiplier;
      if (Number.isNaN(normalized)) {
        continue;
      }
      ret[key] = normalized;
    }
  };

  const ret = utils.pick(data, keys);

  normalize(ret, megaKeys, 1000 * 1000);
  normalize(ret, mebiKeys, 1024 * 1024);

  return ret;
}

const equipmentItemConf = [
  "model",
  "revision",
  "serial",
  "vendor",
];

export const SCHEMA: Schema[] = [
  {
    ciscoClass: "topSystem",
    subsystem: "topsystem",
    conf: [
      "address",
      "descr",
      "ipv6Addr",
      "mode",
      "name",
      "owner",
      "site",
    ],
  },
  {
    ciscoClass: "equipmentChassis",
    subsystem: "equipmentchassis",
    stats: "stats",
    conf: [
      ...equipmentItemConf,
      "assetTag",
      "connPath",
      "fanSpeedConfigState",
      "id",
      "partNumber",
      "usrLbl",
    ],
    perf: [
      "inputPower", // watts
      "outputPower", // watts
    ],
    label: (data) => utils.getOrDefault(data, "usrLbl", `Chassis ${data.id}`),
  },
  {
    ciscoClass: "equipmentPsu",
    subsystem: "equipmentpsu",
    stats: "stats",
    conf: [
      ...equipmentItemConf,
      "Type",
      "assetTag",
      "id",
      "partNumber",
      "psuFirmwareVersion",
      "psuInputSrc",
      "psuType",
      "psuWattage",
    ],
    perf: [
      "ambientTemp", // celsius
      "input210v", // volts
      "inputPower", // watts
      "output12v", // volts
      "output3v3", // volts
      "outputCurrent", // ampers
      "outputPower", // watts
      "psuTemp1", // celsius
      "psuTemp2", // celsius
    ],
    label: (data) => `Power Supply ${data.id}`,
  },
  {
    ciscoClass: "computeBlade",
    subsystem: "computeblade",
    stats: "cpu-rt",
    conf: (data) => extractWithNormalization(
      data,
      [
        ...equipmentItemConf,
        "chassisId",
        "scaledMode",
        "slotId",
        "assetTag",
        "availableMemory",
        "connPath",
        "lowVoltageMemory",
        "managingInst",
        "memorySpeed",
        "numOf40GAdaptorsWithOldFw",
        "numOf40GAdaptorsWithUnknownFw",
        "numOfAdaptors",
        "numOfCores",
        "numOfCoresEnabled",
        "numOfCpus",
        "numOfEthHostIfs",
        "numOfFcHostIfs",
        "numOfThreads",
        "originalUuid",
        "partNumber",
        "presence",
        "serverId",
        "storageOperQualifier",
        "totalMemory",
        "usrLbl",
      ],
      [
        "memorySpeed"
      ],
      [
        "availableMemory",
        "totalMemory",
      ]
    ),
    perf: [
      "load", // cpu-rt
    ],
    label: (data) => utils.getOrDefault(data, "usrLbl", `Blade ${data.slotId}`),
  },
  {
    ciscoClass: "processorUnit",
    subsystem: "processorunit",
    stats: "env-stats",
    conf: [
      ...equipmentItemConf,
      "arch",
      "cores",
      "coresEnabled",
      "id",
      "socketDesignation",
      "speed",
      "stepping",
      "threads",
      "visibility",
    ],
    perf: [
      "inputCurrent", // ampers (1000.99 === N/A) env-stats
      "temperature", // celsius env-stats
    ],
  },
  {
    ciscoClass: "computeBoard",
    subsystem: "computeboard",
    conf: [
      ...equipmentItemConf,
      "cpuTypeDescription",
      "generation",
    ],
    stats: [
      "power-stats",
      "temp-stats",
    ],
    perf: [
      "consumedPower", // watts - power-stats
      "inputCurrent", // ampers - power-stats
      "inputVoltage", // volts - power-stats
      "fmTempSenIo", // celsius - temp-stats
      "fmTempSenRear", // celsius - temp-stats
      "fmTempSenRearL", // celsius - temp-stats
      "fmTempSenRearR", // celsius - temp-stats
    ],
  },
  {
    ciscoClass: "networkElement",
    subsystem: "networkelement",
    conf: (data) => extractWithNormalization(
      data,
      [
        ...equipmentItemConf,
        "diffMemory",
        "expectedMemory",
        "id",
        "inbandIfGw",
        "inbandIfIp",
        "inbandIfMask",
        "inbandIfVnet",
        "inventoryStatus",
        "minActiveFan",
        "oobIfGw",
        "oobIfIp",
        "oobIfMac",
        "oobIfMask",
        "totalMemory",
      ],
      [],
      [
        "diffMemory",
        "expectedMemory",
        "totalMemory",
      ]
    ),
    stats: "sysstats",
    perf: (data) => extractWithNormalization(
      data,
      [
        "load", // CPU utilization - sysstats
        "memAvailable", // MB - sysstats
        "memCached", // MB - sysstats
      ],
      [],
      [
        "memAvailable",
        "memCached",
      ]
    ),
    perfKeys: [
      "load",
      "memAvailable",
      "memCached",
    ],
    label: (data) => `Fabric Interconnect ${data.id}`,
  },
  // TODO rack-unit - temperature stats, processorunit stats (by inheritance)
];

export const SCHEMA_BY_CISCO_CLASS: Record<string, Schema> = SCHEMA.reduce(
  (acc, cur) => ({[cur.ciscoClass]: cur, ...acc}),
  {}
);