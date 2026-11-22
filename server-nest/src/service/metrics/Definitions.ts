import { UNIT_PREFIX } from "@const/pageResponse.constants";
import { SHORTCUT, UNIT } from "@const/subsystemMetricsResponse.constants";
import { IMetricType, IStatusDefinition } from "./Classes"
import { ITechnology, Item } from "@dto/architecture.dto";
import { ObjectItem } from "@entity/objectItem.entity";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { ClassKey } from "@const/class.constants";
import { ItemRelation } from "@entity/itemRelation.entity";
import e from "express";
import { ALERT_CONST } from "../../common/constants/alerting.constants";

export enum MetricTypeKey {
    MEMORY = 'memory',
    MEMORY_SPEED = 'memory_speed',
    CAPACITY = 'capacity',
    CAPACITY_VOLUME = 'capacity_volume',
    CPU_CORE = 'cpu_core',
    CPU_GHZ = 'cpu_ghz',
    CPU_PERCENT = 'cpu_percent',
    CPU_RPERF = 'cpu_rperf',
    CPU_CPW = 'cpu_cpw',
    IOPS = 'iops',
    LATENCY = 'latency',
    THROUGHPUT = 'throughput',
    THROUGHPUT_TOTAL = 'throughput_total',
    THROUGHPUT_LAN = 'throughput_lan',
    PACKETS_PER_SECOND = 'packets_per_second',
    PERCENT = 'percent',
    PSI_PERCENT = 'psi_percent',
    BLOCK_SIZE = 'block_size',
    SESSION = 'session',
    CONNECTIONS = 'connections',
    CONNECTIONS_PER_SECOND = 'connections_per_second',
    POWER = 'power',
    TEMPERATURE = 'temperature',
    VOLTAGE = 'voltage',
    RPM = 'rpm',
    DECIBEL_MILLIWATTS = 'decibel_milliwatts',
    JOBS = 'jobs',
    DURATION = 'duration',
    TRANSFERRED_BYTES = 'transferred_bytes',
    TRANSACTIONS = 'transactions',
    NETWORK_SPEED = 'network_speed',
    LOAD = 'load',
    FRAMES_PER_SECOND = 'frames_per_second',
    SFP_POWER = 'sfp_power',
    BB_CREDITS = 'bb_credits',
    ERRORS_PER_SECOND = 'errors_per_second',
    UTILIZATION = 'utilization',
    OPS = 'ops',
    DATA = 'data_rate',
    RATIO = 'ratio',
}

export const metricTypes: { [key in MetricTypeKey]: IMetricType } = {
    memory: {
        metricTypeLabel: 'Memory',
        metricType: 'memory',
        unit: UNIT.bytes,
        shortcut: SHORTCUT.bytes,
        defaultPrefix: UNIT_PREFIX.gibi,
        defaultPrecision: 0,
    },
    memory_speed: {
        metricTypeLabel: 'Memory MHz',
        metricType: 'memory_speed',
        unit: UNIT.hertz,
        shortcut: SHORTCUT.hertz,
        defaultPrefix: UNIT_PREFIX.mega,
        defaultPrecision: 1
    },
    capacity: {
        metricTypeLabel: 'Capacity',
        metricType: 'capacity',
        unit: UNIT.bytes,
        shortcut: SHORTCUT.bytes,
        defaultPrefix: UNIT_PREFIX.tebi,
        defaultPrecision: 1
    },
    capacity_volume: {
        metricTypeLabel: 'Capacity Volumes',
        metricType: 'capacity_volume',
        unit: UNIT.bytes,
        shortcut: SHORTCUT.bytes,
        defaultPrefix: UNIT_PREFIX.gibi,
        defaultPrecision: 2
    },
    cpu_core: {
        metricTypeLabel: 'CPU Cores',
        metricType: 'cpu_core',
        unitLabel: 'CPU core',
        unit: UNIT.cpu_core,
        shortcut: SHORTCUT.cpu_core,
        defaultPrecision: 1
    },
    cpu_ghz: {
        metricTypeLabel: 'CPU GHz',
        metricType: 'cpu_ghz',
        unit: UNIT.hertz,
        shortcut: SHORTCUT.hertz,
        defaultPrefix: UNIT_PREFIX.giga,
        defaultPrecision: 1
    },
    cpu_percent: {
        metricTypeLabel: 'CPU Percent',
        metricType: 'cpu_percent',
        unit: UNIT.percent,
        shortcut: SHORTCUT.percent,
        defaultPrecision: 0,
        minY: [100],
        maxY: true,
        stackable: false
    },
    cpu_rperf: {
        metricTypeLabel: 'CPU rPerf',
        metricType: 'cpu_rperf',
        unitLabel: 'CPU rPerf',
        unit: UNIT.cpu_rperf,
        shortcut: SHORTCUT.cpu_rperf,
        defaultPrecision: 1
    },
    cpu_cpw: {
        metricTypeLabel: 'CPU CPW',
        metricType: 'cpu_cpw',
        unitLabel: 'CPU CPW',
        unit: UNIT.cpu_cpw,
        shortcut: SHORTCUT.cpu_cpw,
        defaultPrecision: 1
    },
    iops: {
        metricTypeLabel: 'IOPS',
        metricType: 'iops',
        unit: UNIT.IOPS,
        unitLabel: 'IOPS',
        shortcut: SHORTCUT.IOPS,
        defaultPrecision: 0
    },
    latency: {
        metricTypeLabel: 'Latency',
        metricType: 'latency',
        unit: UNIT.millisecond,
        shortcut: SHORTCUT.millisecond,
        defaultPrecision: 2,
        stackable: false
    },
    throughput_total: {
        metricTypeLabel: 'Throughput',
        metricType: 'throughput_total',
        unit: UNIT.bytes_per_second,
        unitLabel: 'Bytes/sec',
        shortcut: SHORTCUT.bytes_per_second,
        defaultPrefix: UNIT_PREFIX.mega,
        defaultPrecision: 0
    },
    throughput: {
        metricTypeLabel: 'Throughput bytes',
        metricType: 'throughput',
        unit: UNIT.bytes_per_second,
        unitLabel: 'Bytes/sec',
        shortcut: SHORTCUT.bytes_per_second,
        defaultPrefix: UNIT_PREFIX.mega,
        defaultPrecision: 2
    },
    throughput_lan: {
        metricTypeLabel: 'Throughput bits',
        metricType: 'throughput_lan',
        unit: UNIT.bits_per_second,
        unitLabel: 'Bits/sec',
        shortcut: SHORTCUT.bits_per_second,
        defaultPrefix: UNIT_PREFIX.mega,
        defaultPrecision: 2
    },
    packets_per_second: {
        metricTypeLabel: 'Packets per second',
        metricType: 'packets_per_second',
        unit: UNIT.packets_per_second,
        unitLabel: 'Packets/sec',
        shortcut: SHORTCUT.packets_per_second,
        defaultPrecision: 0
    },
    percent: {
        metricTypeLabel: 'Percent',
        metricType: 'percent',
        unit: UNIT.percent,
        shortcut: SHORTCUT.percent,
        defaultPrecision: 0,
        minY: [100],
        stackable: false
    },
    block_size: {
        metricTypeLabel: 'Block size',
        metricType: 'block_size',
        unit: UNIT.bytes,
        shortcut: SHORTCUT.bytes,
        defaultPrefix: UNIT_PREFIX.kibi,
        defaultPrecision: 1,
        stackable: false
    },
    session: {
        metricTypeLabel: 'Sessions',
        metricType: 'sessions',
        unit: UNIT.sessions,
        shortcut: SHORTCUT.sessions,
        defaultPrecision: 0
    },
    connections: {
        metricTypeLabel: 'Connections',
        metricType: 'connections',
        unit: UNIT.connections,
        shortcut: SHORTCUT.connections,
        defaultPrecision: 0
    },
    connections_per_second: {
        metricTypeLabel: 'Connections per second',
        metricType: 'connections_per_second',
        unit: UNIT.connections_per_second,
        unitLabel: 'Connections/sec',
        shortcut: SHORTCUT.connections_per_second,
        defaultPrecision: 1
    },
    power: {
        metricTypeLabel: 'Power',
        metricType: 'power',
        unit: UNIT.watt,
        shortcut: SHORTCUT.watt,
        defaultPrefix: UNIT_PREFIX.kilo,
        defaultPrecision: 1,
    },
    temperature: {
        metricTypeLabel: 'Temperature',
        metricType: 'temperature',
        unit: UNIT.temperature,
        shortcut: SHORTCUT.temperature,
        defaultPrecision: 1,
    },
    voltage: {
        metricType: 'voltage',
        unit: UNIT.voltage,
        shortcut: SHORTCUT.voltage,
        defaultPrecision: 1,
    },
    decibel_milliwatts: {
        metricTypeLabel: 'Decibel milliwatts',
        unit: UNIT.decibel_milliwatts,
        shortcut: SHORTCUT.decibel_milliwatts,
        defaultPrecision: 0,
        stackable: false
    },
    jobs: {
        metricTypeLabel: 'Jobs',
        metricType: 'jobs',
        unit: UNIT.jobs,
        shortcut: SHORTCUT.jobs,
        defaultPrecision: 0
    },
    duration: {
        metricTypeLabel: 'Duration',
        metricType: 'duration',
        unit: UNIT.second,
        shortcut: SHORTCUT.second,
        defaultPrecision: 2
    },
    transferred_bytes: {
        metricTypeLabel: 'Transferred bytes',
        metricType: 'transferred_bytes',
        unit: UNIT.bytes,
        shortcut: SHORTCUT.bytes,
        defaultPrefix: UNIT_PREFIX.gibi,
        defaultPrecision: 2
    },
    transactions: {
        metricTypeLabel: 'Transactions',
        metricType: 'transactions',
        unit: UNIT.transactions_per_sec,
        shortcut: SHORTCUT.transactions_per_sec,
        defaultPrecision: 0
    },
    network_speed: {
        metricTypeLabel: 'Network speed',
        metricType: 'network_speed',
        unit: UNIT.bits_per_second,
        unitLabel: 'Gb/sec',
        shortcut: SHORTCUT.bits_per_second,
        defaultPrefix: UNIT_PREFIX.giga,
        defaultPrecision: 0,
    },
    load: {
        metricTypeLabel: 'Load',
        metricType: 'load',
        unit: UNIT.count,
        shortcut: SHORTCUT.count,
        defaultPrecision: 2
    },
    rpm: {
        metricTypeLabel: 'RPM',
        metricType: 'rpm',
        unit: UNIT.rpm,
        unitLabel: 'RPM',
        shortcut: SHORTCUT.rpm,
        defaultPrecision: 0
    },
    frames_per_second: {
        metricTypeLabel: 'Frames per second',
        metricType: 'frames_per_second',
        unit: UNIT.frames_per_second,
        unitLabel: 'Frames/sec',
        shortcut: SHORTCUT.frames_per_second,
        defaultPrecision: 2
    },
    sfp_power: {
        metricTypeLabel: 'SFP Power',
        metricType: 'sfp_power',
        unit: UNIT.sfp_power,
        unitLabel: 'dBm',
        shortcut: SHORTCUT.sfp_power,
        defaultPrecision: 2
    },
    bb_credits: {
        metricTypeLabel: 'BB Credits',
        metricType: 'bb_credits',
        unit: UNIT.bb_credits,
        unitLabel: 'BBCredits',
        shortcut: SHORTCUT.bb_credits,
    },
    errors_per_second: {
        metricTypeLabel: 'Errors per second',
        metricType: 'errors_per_second',
        unit: UNIT.errors_per_second,
        unitLabel: 'Errors/sec',
        shortcut: SHORTCUT.errors_per_second,
        defaultPrecision: 2
    },
    utilization: {
        metricTypeLabel: 'Utilization',
        metricType: 'percent',
        unit: UNIT.percent,
        shortcut: SHORTCUT.percent,
        unitLabel: '%',
        defaultPrecision: 2
    },
    ops: {
        metricTypeLabel: 'Operations',
        metricType: 'ops',
        unit: UNIT.OPS,
        unitLabel: 'Operation/sec',
        shortcut: SHORTCUT.OPS,
        defaultPrecision: 0
    },
    data_rate: {
        metricTypeLabel: 'Data',
        metricType: 'data_rate',
        unit: UNIT.bytes_per_second,
        unitLabel: 'Bytes/sec',
        shortcut: SHORTCUT.bytes_per_second,
        defaultPrefix: UNIT_PREFIX.mega,
        defaultPrecision: 2
    },
    psi_percent: {
        metricTypeLabel: 'Percent',
        metricType: 'percent',
        unit: UNIT.percent,
        shortcut: SHORTCUT.percent,
        defaultPrecision: 2,
        stackable: false,
        minY: [10,100],
        maxY: true,
    },
    ratio: {
        metricTypeLabel: 'Ratio',
        metricType: 'ratio',
        unit: UNIT.ratio,
        shortcut: SHORTCUT.ratio,
        defaultPrecision: 2,
    }
}

export const rootSubsystems = {
    [HwTypeKey.POWER]: 'server',
    [HwTypeKey.MAINFRAME]: 'cpc',
    [HwTypeKey.PROXMOX]: 'cluster',
    [HwTypeKey.NUTANIX]: 'cluster',
    [HwTypeKey.VMWARE]: 'vcenter',
    [HwTypeKey.WINDOWS]: 'domain',
    [HwTypeKey.ORACLEVM]: 'server',
    [HwTypeKey.LINUX]: 'server',
    [HwTypeKey.DOCKER]: 'host',
    [HwTypeKey.KUBERNETES]: 'cluster',
    [HwTypeKey.OPENSHIFT]: 'cluster',
    [HwTypeKey.AS400]: 'server',
    [HwTypeKey.OVIRT]: 'datacenter',
    [HwTypeKey.SOLARIS]: 'cdom',
    [HwTypeKey.IBMTSM]: 'device',
    [HwTypeKey.DB2]: 'dbfolder',
    [HwTypeKey.ORACLEDB]: 'odbfolder',
    [HwTypeKey.SQLSERVER]: 'sqlsfolder',
    [HwTypeKey.POSTGRES]: 'dbfolders',
    [HwTypeKey.XENSERVER]: 'pool',
    [HwTypeKey.MORPHEUS]: 'device',
    [HwTypeKey.MONGODB]: 'cluster',
}

export const isRootSubsystem = (hwType: string, subsystem: string): boolean => {
    if (subsystem === 'device') {
        return true;
    }
    return rootSubsystems[hwType] && rootSubsystems[hwType] === subsystem;
}

export const findRootSubsystem = (_class: string, hwType: string): string | null => {
    if ([ClassKey.STORAGE, ClassKey.SAN, ClassKey.LAN, ClassKey.SERVERSP, ClassKey.TAPE].includes(_class as ClassKey)) {
        return 'device';
    } else {
        if (Object.values(HwTypeKey).includes(hwType as HwTypeKey)) {
            return rootSubsystems[hwType];
        } else {
            return null;
        }
    }
}

export const findStatusSubsystem = (_class?: string, hwType?: string): string | null => {
    const found = getStatusDefinitions(_class, hwType)

    return found ? found[hwType].explicit : null;
}

export const findStatusSubsystemsPerHwtype = (_class?: string, hwType?: string): { [hwType: string]: string[] } => {
    let statusDefinitions = getStatusDefinitions(_class, hwType);

    let statusSubsystems: { [hwType: string]: string[] } = {};
    for (const hwtype of Object.keys(statusDefinitions)) {
        if (statusDefinitions[hwtype].explicit) {
            statusSubsystems[hwtype] = statusDefinitions[hwtype].calculated && statusDefinitions[hwtype].calculated.length ? [statusDefinitions[hwtype].explicit, ...statusDefinitions[hwtype].calculated] : [statusDefinitions[hwtype].explicit];
        }
    }

    return statusSubsystems;
}

export const getStatusDefinitions = (incClass?: string, incHwType?: string): { [hwtype: string]: IStatusDefinition } => {
    let statusDefinitions: { [hwtype: string]: IStatusDefinition } = {};
    let _ClassesDef = getClassDefinitions();

    let classArray: string[] = Object.keys(_ClassesDef);

    //cherry pick a class
    if (incClass) {
        classArray = [incClass.charAt(0).toUpperCase() + incClass.slice(1)];
    }

    for (const _class of classArray) {
        let hwTypesDef: ITechnology = _ClassesDef[_class]['technology'];

        //cherry pick a hwType
        if (incHwType) {
            if (!_ClassesDef[_class]['technology'][incHwType]) {
                continue;
            }
            hwTypesDef = {};
            hwTypesDef[incHwType] = _ClassesDef[_class]['technology'][incHwType];
        }

        for (const hwType in hwTypesDef) {
            let definition: IStatusDefinition = {
                explicit: undefined,
                calculated: undefined,
            };
            //specified statuses
            if (hwTypesDef[hwType].status) {
                definition = hwTypesDef[hwType].status;
            }

            //not specified statuses
            if (!definition.explicit) {
                if (['Storage', 'San;', 'Lan', 'Backup'].includes(_class)) {
                    definition.explicit = 'device';
                } else {
                    definition.explicit = rootSubsystems[hwType] ? rootSubsystems[hwType] : null;
                }
            }
            if (definition.calculated) {
                definition.calculated = definition.calculated;
            }
            statusDefinitions[hwType] = definition;
        }
        //no need to loop through the rest of the classes if hwtype found
        if (incHwType) {
            break;
        }
    }

    return statusDefinitions;
}

export const getPingableDefinitions = (incClass?: string): { hwtypes: string[], classes: string[] } => {
    let pingable: { hwtypes: string[], classes: string[] } = {
        classes: [ALERT_CONST.CIP_CLASS],
        hwtypes: [ALERT_CONST.CIP_HW_TYPE],
    };
    let _ClassesDef = getClassDefinitions();

    let classArray: string[] = Object.keys(_ClassesDef);

    if (incClass) {
        classArray = [incClass.charAt(0).toUpperCase() + incClass.slice(1)];
    }

    for (const _class of classArray) {
        if (_class == ClassKey.STORAGE) {
            continue;
        }
        let hwTypesDef: ITechnology = _ClassesDef[_class]['technology'];

        for (const hwType in hwTypesDef) {
            if ('subsystems' in hwTypesDef[hwType] && Object.keys(hwTypesDef[hwType].subsystems).find(subsys => hwTypesDef[hwType].subsystems[subsys]['pingable'] == true)) {
                if (!pingable.classes.includes(_class.toLowerCase())) {
                    pingable.classes.push(_class.toLowerCase());
                }
                pingable.hwtypes.push(hwType);
            }
        }
    }
    return pingable;
}

//when used like this, debugger doesn't yell at me
export const getClassDefinitions = () => {
    const Cloud = require('./class/Cloud');
    const Container = require('./class/Container');
    const Database = require('./class/Database');
    const San = require('./class/San');
    const Lan = require('./class/Lan');
    const Storage = require('./class/Storage');
    const Virtualization = require('./class/Virtualization');
    const Backup = require('./class/Backup');
    const ServerSP = require('./class/ServerSP');
    const Tape = require('./class/Tape');

    return { ...Cloud, ...Container, ...Database, ...San, ...Lan, ...Storage, ...Virtualization, ...Backup, ...ServerSP, ...Tape }
}

export const getMandatoryProperties = (incClass?: string): Record<string, Record<string, string[]>> => {
    const classDefs = getClassDefinitions();
    const result: Record<string, Record<string, string[]>> = {};
    for (const className of Object.keys(classDefs)) {
        const classKey = className.toLowerCase();
        if (incClass && incClass.toLowerCase() !== classKey) continue;
        const def = classDefs[className];
        if (def.mandatoryPropertiesBySubsystem) {
            result[classKey] = def.mandatoryPropertiesBySubsystem;
        }
    }
    return result;
}

interface ICleanUpPerSubsystem {
    [hwtype: string]: {
        [subsystem: string]: number;
    };
}
export const getCustomCleanup = (incClass?: string, incHwType?: string): ICleanUpPerSubsystem => {
    let customCleanup: ICleanUpPerSubsystem = {};
    let _ClassesDef = getClassDefinitions();

    let classArray: string[] = Object.keys(_ClassesDef);

    //cherry pick a class
    if (incClass) {
        classArray = [incClass.charAt(0).toUpperCase() + incClass.slice(1)];
    }

    for (const _class of classArray) {
        let hwTypesDef: ITechnology = _ClassesDef[_class]['technology'];

        //cherry pick a hwType
        if (incHwType) {
            if (!_ClassesDef[_class]['technology'][incHwType]) {
                continue;
            }
            hwTypesDef = {};
            hwTypesDef[incHwType] = _ClassesDef[_class]['technology'][incHwType];
        }

        for (const hwType in hwTypesDef) {

            if ('subsystems' in hwTypesDef[hwType]) {
                for (const subsystem in hwTypesDef[hwType].subsystems) {
                    console.log(subsystem);
                    if (hwTypesDef[hwType].subsystems[subsystem]['cleanup']) {
                        if (!customCleanup[hwType]) {
                            customCleanup[hwType] = {};
                        }
                        customCleanup[hwType][subsystem] = hwTypesDef[hwType].subsystems[subsystem]['cleanup'];
                    }
                }
            }
            //no need to loop through the rest of the classes if hwtype found
            if (incHwType) {
                break;
            }
        }
    }
    return customCleanup;
};
interface ICleanUPByInterval {
    [interval: number]: {
        subsystems: string[];
        hwtypes: string[];
    };
}
export const getCustomCleanupByInterval = (incClass?: string, incHwType?: string): ICleanUPByInterval => {
    let customCleanup: ICleanUPByInterval = {};
    let _ClassesDef = getClassDefinitions();

    let classArray: string[] = Object.keys(_ClassesDef);

    //cherry pick a class
    if (incClass) {
        classArray = [incClass.charAt(0).toUpperCase() + incClass.slice(1)];
    }

    for (const _class of classArray) {
        let hwTypesDef: ITechnology = _ClassesDef[_class]['technology'];

        //cherry pick a hwType
        if (incHwType) {
            if (!_ClassesDef[_class]['technology'][incHwType]) {
                continue;
            }
            hwTypesDef = {};
            hwTypesDef[incHwType] = _ClassesDef[_class]['technology'][incHwType];
        }

        for (const hwType in hwTypesDef) {

            if ('subsystems' in hwTypesDef[hwType]) {
                for (const subsystem in hwTypesDef[hwType].subsystems) {
                    if (hwTypesDef[hwType].subsystems[subsystem]['cleanup']) {
                        const interval = hwTypesDef[hwType].subsystems[subsystem]['cleanup'];
                        if (!customCleanup[interval]) {
                            customCleanup[interval] = { hwtypes: [], subsystems: [] };
                        } else if (!customCleanup[interval].hwtypes) {
                            customCleanup[interval].hwtypes = [];
                        } else if (!customCleanup[interval].subsystems) {
                            customCleanup[interval].subsystems = [];
                        }
                        if (!customCleanup[interval].hwtypes.includes(hwType)) {
                            customCleanup[interval].hwtypes.push(hwType);
                        }
                        if (!customCleanup[interval].subsystems.includes(subsystem)) {
                            customCleanup[interval].subsystems.push(subsystem);
                        }
                    }
                }
            }
            //no need to loop through the rest of the classes if hwtype found
            if (incHwType) {
                break;
            }
        }
    }
    return customCleanup;
}


export const addRootParent = (items: Array<Item & any>) => {
    for (const item of items) {
        // storage or san
        if (item.parents && item.parents.find(parent => parent.subsystem === 'device')) {
            item.root_parent = item.parents.find(parent => parent.subsystem === 'device');
        }
        else if (item.parents && item.hw_type === "power" && (item.subsystem !== rootSubsystems[item.hw_type] || item.subsystem !== "cmc")) {
            item.root_parent = item.parents.find(parent => parent.subsystem === rootSubsystems[item.hw_type] || parent.subsystem === "cmc");
        }
        // other
        else if (item.parents && rootSubsystems[item.hw_type] && item.subsystem !== rootSubsystems[item.hw_type]) {
            const rootParent = item.parents.find(parent => parent.subsystem === rootSubsystems[item.hw_type]);
            if (rootParent) {
                item.root_parent = rootParent;
            }
        }
    }
    return items;
}

export type RootParents = { [item_id: string]: ObjectItem; };

export const getParentPerItem = (items: ObjectItem[]): RootParents => {
    const parentPerItem = {};
    for (const item of items) {
        const parents = (item.parents ?? []).map(relation => relation._parent).filter(Boolean);
        let rootParent: ObjectItem | undefined;
        // storage or san
        if (parents.find(parent => parent.subsystem === 'device')) {
            rootParent = parents.find(parent => parent.subsystem === 'device');
        }
        else if (item.hw_type === "power" && (item.subsystem !== rootSubsystems[item.hw_type] || item.subsystem !== "cmc")) {
            rootParent = parents.find(parent => parent.subsystem === rootSubsystems[item.hw_type] || parent.subsystem === "cmc");
        }
        // other
        else if (rootSubsystems[item.hw_type] && item.subsystem !== rootSubsystems[item.hw_type]) {
            rootParent = parents.find(parent => parent.subsystem === rootSubsystems[item.hw_type]);
        }
        if (rootParent) {
            parentPerItem[item.item_id] = rootParent;
        }
    }
    return parentPerItem;
}

export const ObjectItemToArchItem = (items: ObjectItem[], search?: boolean): Item[] => {
    return items.map(item => {
        if (!item) {
            return null;
        }
        const result: Item = {
            item_id: item.item_id,
            label: item.label,
            subsystem: item.subsystem,
            hw_type: item.hw_type,
            _hw_type: {
                label: item.hw_type_entity ? item.hw_type_entity.label : undefined
            },
            class: item.hw_type_entity ? item.hw_type_entity.class : undefined,
            parents: hasParents(item.parents)
                ? ObjectItemToArchItem(item.parents.filter(parent => parent._parent !== null && parent._parent !== undefined).map(parent => parent._parent))
                : undefined,
            deleted: item.deletedAt !== undefined
                ? item.deletedAt !== null
                : undefined
        };
        if (search) {
            const healthItem = item.health_status.find(statusItem => statusItem.type === 'health');
            result.health_status = healthItem ? healthItem.status : null;
            result.properties = {
                mac_addresses: Array.from(new Set(item.properties
                    .filter(item => item.property_name === 'mac_address')
                    .map(item => item.property_value))),
                ip_addresses: Array.from(new Set(item._ips
                    .map(item => item.ip))),
                lun_id: item.properties
                    .filter(item => item.property_name === 'lun_id')
                    .map(item => item.property_value),
                wwn: item.mappings
                    .map(item => item.wwn),
                health_status: healthItem ? healthItem.status : null,
                host_wwns: item.mappings
                    .filter(item => item.target === true)
                    .map(item => item.wwn),
                power_state: item.subsystem === 'vm'
                    ? item.properties.find(item => item.property_name === 'power_state')?.property_value ?? ''
                    : ''
            };
            result.tags_labels = item.tag_value_items?.map(item => item.tagValue.value === 'self' ? item.tagValue.tagLabel.label : `${item.tagValue.tagLabel.label}:${item.tagValue.value}`);
            result.custom_links = (item.custom_links ?? []).map((link) => ({
                id: link.id,
                item_id: link.item_id,
                hostcfg_id: link.hostcfg_id,
                label: link.label,
                url: link.url,
                color: link.color,
                newTab: link.newTab,
            }));
        }

        return result;
    }).filter(item => item !== null);
}

const hasParents = (relations: ItemRelation[]): boolean => {
    return relations && relations.length && relations[0]._parent !== null && relations[0]._parent !== undefined
}
