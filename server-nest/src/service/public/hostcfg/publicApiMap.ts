import 'reflect-metadata';
import * as data from "./publicApiHostcfgData";
import { vendorsBackup, vendorsLan, vendorsSan, vendorsServerSP, vendorsStorage, vendorsTape } from "@const/vendors.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { getDefaultValue, getEnumValues, getType, isRequired, getArrayItemType, enumTypeMetadataKey, descriptionMetadataKey, getDescription } from "@resolve/hostcfg.metadata";
import { AbstractDBProps, AuthBaseProps, BaseDeviceProps, ExtensiveSshDeviceProps, ProtoRestDeviceProps, RestDeviceProps, ServerSPDeviceProps, SnmpDeviceProps, SnmpNetworkDeviceProps, SnmpStorageDeviceProps, TokenRestDeviceProps, TruenasProps, TwoNodeRestDeviceProps, UniCliDeviceProps } from "@common/hostcfgs/deviceProps";
import { HostcfgDefinition, TypeInfo } from "@dto/hostCfgResponse.dto";

export type HwTypeVendorMap = {
    [key in HwTypeKey]?: {
        vendors: {
            [key: string]: {
                label: string
            }
        },
        labels: {
            [key: string]: string
        }
    }
}

export function createVendorMapFromObject(): HwTypeVendorMap {

    const map: HwTypeVendorMap = {};
    const classes = [vendorsLan, vendorsSan, vendorsStorage, vendorsBackup, vendorsTape, vendorsServerSP];

    for (const _class of classes) {
        for (const [vendorKey, vendor] of Object.entries(_class)) {
            for (const [deviceKey, deviceType] of (Object.entries(vendor.devices))) {
                if (!(deviceType.hwType in map)) {
                    map[deviceType.hwType] = {
                        vendors: {
                            [vendor.label]: { label: vendorKey }
                        },
                        labels: {
                            [vendor.label + " " + deviceType.label]: vendorKey + "__" + deviceKey
                        }
                    }
                } else {
                    map[deviceType.hwType].vendors[vendor.label] = { label: vendorKey };
                    map[deviceType.hwType].labels[deviceType.label] = vendorKey + "__" + deviceKey;
                }
            }
        }
    }
    return map;
}

export function getVendorKeys(): string[] {
    const classes = [vendorsLan, vendorsSan, vendorsStorage, vendorsBackup, vendorsTape, vendorsServerSP];
    const vendors = [];
    for (const _class of classes) {
        for (const [vendorKey, vendor] of Object.entries(_class)) {
            vendors.push(vendorKey);
        }
    }
    return vendors;
}

export function getVendorDevice(_vendor: string): string[] {
    const classes = [vendorsLan, vendorsSan, vendorsStorage, vendorsBackup, vendorsTape, vendorsServerSP];
    const vendorDevices = [];
    let found = false;
    for (const _class of classes) {
        for (const [vendorKey, vendor] of Object.entries(_class)) {
            if (vendorKey === _vendor) {
                for (const [deviceKey, deviceType] of (Object.entries(vendor.devices))) {
                    vendorDevices.push(deviceKey)
                }
                found = true;
                break;
            }
        }
        if (found) break;
    }
    return vendorDevices;
}

const hwTypeDataMap: { [key in HwTypeKey]?: any } = {
    [HwTypeKey.VMWARE]: data.VmwareProps,
    [HwTypeKey.PROXMOX]: data.ProxmoxProps,
    [HwTypeKey.NUTANIX]: data.NutanixProps,
    [HwTypeKey.POWER]: data.PowerProps,
    [HwTypeKey.OVIRT]: data.OvirtProps,
    [HwTypeKey.XENSERVER]: data.XenserverProps,
    //[HwTypeKey.LINUX]: null,
    //[HwTypeKey.WINDOWS]: null,
    //[HwTypeKey.SOLARIS]: null,
    [HwTypeKey.ORACLEVM]: AuthBaseProps,
    [HwTypeKey.FUSIONCOMPUTE]: data.FusioncomputeProps,
    [HwTypeKey.MORPHEUS]: data.MorpheusProps,

    // Database
    [HwTypeKey.POSTGRES]: AbstractDBProps,
    [HwTypeKey.SQLSERVER]: AbstractDBProps,
    [HwTypeKey.ORACLEDB]: data.OracledbProps,
    //[HwTypeKey.TIMESCALEDB]: 'timescaledb',
    [HwTypeKey.DB2]: AbstractDBProps,

    // Storage
    [HwTypeKey._3PAR]: data.Par3Props,
    [HwTypeKey.COMPELLENT]: data.CompellentDeviceProps,
    [HwTypeKey.DATADOMAIN]: ExtensiveSshDeviceProps,
    [HwTypeKey.DOTHILL]: data.DothillProps,
    [HwTypeKey.ESERIES]: RestDeviceProps,
    [HwTypeKey.IBMCOSS]: RestDeviceProps,
    [HwTypeKey.ISILON]: RestDeviceProps,
    [HwTypeKey.POWERFLEX]: RestDeviceProps,
    [HwTypeKey.RUBRIK]: data.RubrikProps,
    [HwTypeKey.STOREONCE]: ProtoRestDeviceProps,
    [HwTypeKey.SWIZ]: data.SwizProps,
    [HwTypeKey.QNAP]: data.QnapProps,
    [HwTypeKey.ORACLEZFS]: TwoNodeRestDeviceProps,
    [HwTypeKey.COHESITY]: RestDeviceProps,
    [HwTypeKey.VMAX]: data.VmaxProps,
    [HwTypeKey.GPFS]: data.GpfsProps,
    [HwTypeKey.NETBACKUP]: TokenRestDeviceProps,
    [HwTypeKey.COMMVAULT]: data.CommvaultProps,
    [HwTypeKey.MACROSAN]: data.MacrosanProps,
    [HwTypeKey.CEPH]: data.CephProps,
    [HwTypeKey.CLOUDIAN]: data.CloudianProps,
    [HwTypeKey.DATACORE]: data.DatacoreProps,
    [HwTypeKey.DS5K]: RestDeviceProps,
    [HwTypeKey.DS8K]: data.Ds8kProps,
    [HwTypeKey.ECS]: data.EcsProps,
    [HwTypeKey.ETERNUS]: data.EternusProps,
    [HwTypeKey.FALCONSTOR]: data.FalconstorProps,
    [HwTypeKey.TRUENAS]: TruenasProps,
    [HwTypeKey.TRUENAS_SCALE]: data.TruenascaleProps,
    [HwTypeKey.HCP]: data.HcpProps,
    [HwTypeKey.HNAS]: SnmpStorageDeviceProps,
    [HwTypeKey.HUS]: BaseDeviceProps,
    [HwTypeKey.INFINIBOX]: RestDeviceProps,
    [HwTypeKey.NETAPP]: RestDeviceProps,
    [HwTypeKey.NIMBLE]: data.NimbleProps,
    [HwTypeKey.PURE]: RestDeviceProps,
    [HwTypeKey.PUREBLADE]: TokenRestDeviceProps,
    [HwTypeKey.QUMULO]: TokenRestDeviceProps,
    [HwTypeKey.RAIDIX]: data.RaidixProps,
    [HwTypeKey.SOLIDFIRE]: RestDeviceProps,
    [HwTypeKey.STOREVIRTUAL]: ExtensiveSshDeviceProps,
    [HwTypeKey.SYNOLOGY]: SnmpStorageDeviceProps,
    [HwTypeKey.VNX]: data.VnxProps,
    [HwTypeKey.VNXE]: UniCliDeviceProps,
    [HwTypeKey.VNXF]: ExtensiveSshDeviceProps,
    [HwTypeKey.VPLEX]: data.VplexProps,
    [HwTypeKey.VSPG]: data.VspgProps,
    [HwTypeKey.UNITY]: UniCliDeviceProps,
    [HwTypeKey.XIV]: data.XivProps,
    [HwTypeKey.XTREMIO]: data.XtremioProps,
    [HwTypeKey.STORAGEGRID]: RestDeviceProps,
    [HwTypeKey.POWERSTORE]: RestDeviceProps,
    [HwTypeKey.DDNINTELLIFLASH]: data.DdnintelliflashProps,
    [HwTypeKey.OCEANSTOR]: data.OceanstorProps,
    [HwTypeKey.OCEANSTORPACIFIC]: data.OceanstorProps,
    [HwTypeKey.OCEANSTORPACIFICNAS]: data.OceanstorProps,
    [HwTypeKey.OCEANSTORNAS]: data.OceanstorProps,

    // Backup
    [HwTypeKey.VEEAM]: data.VeeamProps,
    [HwTypeKey.VEEAMBR]: data.VeeamBRProps,
    [HwTypeKey.IBMTSM]: data.IbmtsmProps,

    // Tape
    [HwTypeKey.IBMTS2900]: data.TS2900Props,
    [HwTypeKey.IBMTS3500]: data.TS3500Props,
    [HwTypeKey.IBMTS4300]: data.TS4300Props,
    [HwTypeKey.IBMTS4500]: data.TS4500Props,
    [HwTypeKey.QUANTUMSCALAR]: data.QuantumScalarProps,

    // Server SP
    [HwTypeKey.HPEILO]: data.HPEiLOProps,
    [HwTypeKey.HPEONEVIEW]: data.HPEOneViewDeviceProps,
    [HwTypeKey.DIDRAC]: ServerSPDeviceProps,
    [HwTypeKey.DELLOME]: data.DellOmeDeviceProps,
    [HwTypeKey.LXCLARITY]: ServerSPDeviceProps,
    [HwTypeKey.SUPERMICRO]: ServerSPDeviceProps,
    [HwTypeKey.CUCSMANAGER]: ServerSPDeviceProps,

    // San
    [HwTypeKey.SANBRCD]: SnmpNetworkDeviceProps,
    [HwTypeKey.SANCISCO]: SnmpDeviceProps,

    // LAN
    [HwTypeKey.LANCISCO]: SnmpDeviceProps,
    [HwTypeKey.LANOTHERS]: SnmpDeviceProps,
    [HwTypeKey.FORTIGATE]: data.FortigateProps,
    [HwTypeKey.PALOALTO]: data.PaloAltoProps,
    [HwTypeKey.F5LOADBALANCER]: data.F5loadbalancerProps,
    [HwTypeKey.JUNIPER]: data.JuniperProps,
    [HwTypeKey.FIREWALLCISCO]: SnmpDeviceProps,

    // Container
    [HwTypeKey.KUBERNETES]: data.KubernetesProps,
    [HwTypeKey.OPENSHIFT]: data.OpenshiftProps,
    [HwTypeKey.TANZU]: data.TanzuProps,

    // Cloud
    [HwTypeKey.AZURE]: data.AzureProps,
    [HwTypeKey.AWS]: data.AwsProps,
    [HwTypeKey.GCLOUD]: data.GcloudProps,

    // Tape
    [HwTypeKey.CYBERNETICSVTL]: data.CyberneticsVtlProps
}

function isPrimitive(type: any): boolean {
    return [String, Number, Boolean, Symbol, BigInt].includes(type);
}

function isEnum(type: any, property: string): boolean {
    return Reflect.hasMetadata(enumTypeMetadataKey, type, property);
}

function hasDescription(type: any, property: string): boolean {
    return Reflect.hasMetadata(descriptionMetadataKey, type, property);
}

export function getClassMetadata(target: any): HostcfgDefinition {
    const metadata: Record<string, any> = {};
    const instance = new target(); // Instantiate the class to access properties

    Object.keys(instance).forEach(property => {
        const type = getType(target.prototype, property);
        const isPropRequired = isRequired(target.prototype, property);
        const defaultValue = getDefaultValue(target.prototype, property);
        const description = hasDescription(target.prototype, property) ? getDescription(target.prototype, property) : null;

        let typeInfo: TypeInfo = { type: type.name.toLowerCase(), required: isPropRequired};
        if(defaultValue){
            typeInfo.defaultValue = defaultValue;
        }
        if (description) {
            typeInfo.description = description;
        }
        if (type === Array) {
            const itemType = getArrayItemType(target.prototype, property);
            if (itemType) {
                typeInfo.type = 'array';
                typeInfo.arrayItemType = itemType.name.toLowerCase();

                if (isPrimitive(itemType)) {
                    typeInfo.arrayItemType = itemType.name.toLowerCase();
                } else if (isEnum(itemType, property)) {
                    typeInfo.arrayItemType = 'enum';
                    typeInfo.arrayItemValues = getEnumValues(target.prototype, property);
                } else if (typeof itemType === 'function') {
                    typeInfo.arrayItemType = 'class';
                    typeInfo.arrayItemProperties = getClassMetadata(itemType);
                }
            }
        } else if (isEnum(target.prototype, property)) {
            typeInfo.type = 'enum';
            typeInfo.possibleValues = getEnumValues(target.prototype, property);
        } else if (isPrimitive(type)) {
            typeInfo.type = type.name.toLowerCase();
        } else if (typeof type === 'function') {
            typeInfo.type = 'class';
            typeInfo.properties = getClassMetadata(type);
        }

        metadata[property] = typeInfo;
    });

    return metadata;
}

export function getHwTypeByVendorDevice(device: string): [HostcfgDefinition | Record<string, HostcfgDefinition>, string] {
    const vendorMap = createVendorMapFromObject();

    for (const hwType in vendorMap) {
        if (vendorMap[hwType].labels) {
            for (const label in vendorMap[hwType].labels) {
                if (vendorMap[hwType].labels[label].includes(device)) {
                    return [describeMetaData(hwType as HwTypeKey), hwType];
                }
            }
        }
    }
}

export function describeMetaData(hwType?: HwTypeKey): HostcfgDefinition | Record<string, HostcfgDefinition> {

    const vendorMap = createVendorMapFromObject();
    if (hwType) {
        if (hwTypeDataMap[hwType]) {
            let cfgDescription = getClassMetadata(hwTypeDataMap[hwType]);
            delete cfgDescription.vendor;
            delete cfgDescription.updated;
            delete cfgDescription.created;
            delete cfgDescription.disabled;
            delete cfgDescription.radio;
            delete cfgDescription.sourceAddress;
            delete cfgDescription.licType;
            // internal BaseDeviceProps.type, keep it when the technology declares its own (oracledb, nutanix, gcloud)
            if (!cfgDescription.type?.required) {
                delete cfgDescription.type;
            }

            if (vendorMap[hwType]) {
                cfgDescription.device = {
                    ...cfgDescription.device,
                    possibleValues: Object.values(vendorMap[hwType].labels)
                }
            } else {
                delete cfgDescription.device;
            }

            return cfgDescription;

        } else {
            return null;
        }
    } else {
        let map: Record<string, HostcfgDefinition> = {};
        for (const [key, data] of Object.entries(hwTypeDataMap)) {
            let newData = getClassMetadata(data);
            map[key] = {
                ...newData,
                device: {
                    ...newData.device,
                    possibleValues: vendorMap[key] ? Object.values(vendorMap[key].labels) : null
                }
            }
            delete map[key].vendor;
            delete map[key].updated;
            delete map[key].created;
            delete map[key].disabled;
            delete map[key].radio;
            delete map[key].sourceAddress;
            delete map[key].licType;
            if (!map[key].type?.required) {
                delete map[key].type;
            }
            if (map[key].device && map[key].device.possibleValues === null) {
                delete map[key].device;
            }
        }
        return map;
    }
}
