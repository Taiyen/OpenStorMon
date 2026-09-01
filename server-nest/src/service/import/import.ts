import { WriteStream, createWriteStream, existsSync, mkdirSync, readFileSync } from "fs";
import { resolve } from "path";
import { spawnSync } from "child_process";
import { HostCfg } from "../../entity/hostcfg.entity";
import { getDataSource } from "../../config/dataSource";
import { In, Repository } from "typeorm";
import { Microservice } from "../microservices/Microservice";
import * as rl from "readline";
import { MetricsTableService } from "../metrics/metricsTable.service";
import { unlink } from "fs/promises";
import { ImportAuth, ImportResult } from "@xormon/common/import.dto";
import { HttpStatus } from "@nestjs/common";
import { XormonException } from "@xormon/exception/xormon.exception";
import * as https from "https";
import * as http from "http";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Vendor } from "@xormon/entity/vendor.entity";
import { createHash } from "@xormon/util/crypto";
import { AbstractDBProps, AbstractOldDBProps, AuthBaseProps, BaseDeviceProps, ExtensiveSshDeviceProps, OldApiAuthDeviceProps, OldDeviceProps, OldRestDeviceProps, OldSnmpDeviceProps, OldSshDeviceProps, OldUniCliDeviceProps, OldVmProps, PortBaseDeviceProps, ProtoPortBaseDevice, ProtoRestDeviceProps, RestDeviceProps, SnmpDeviceProps, SnmpNetworkDeviceProps, SnmpStorageDeviceProps, SshDeviceProps, TokenRestDeviceProps, TokenRestDevicePropsOld, TwoNodeRestDeviceProps, TwoNodeRestDevicePropsOld, UniCliDeviceProps } from "@xormon/common/hostcfgs/deviceProps";
import { EcsProps, EcsPropsOld, OldVdc, Vdc } from "@xormon/common/hostcfgs/ecs.data";
import { DothillOldProps, DothillProps } from "@xormon/common/hostcfgs/dothill.data";
import { HcpOldProps, HcpProps } from "@xormon/common/hostcfgs/hcp.data";
import { DatacoreProps, DatacorePropsOld } from "@xormon/common/hostcfgs/datacore.data";
import { CompellentDeviceProps } from "@xormon/common/hostcfgs/compellent.data";
import { VmaxProps, VmaxPropsOld } from "@xormon/common/hostcfgs/vmax.data";
import { VplexProps, VplexPropsOld } from "@xormon/common/hostcfgs/vplex.data";
import { XtremioProps, XtremioPropsOld } from "@xormon/common/hostcfgs/xtremio.data";
import { FalconstorProps, FalconstorPropsOld } from "@xormon/common/hostcfgs/falconstor.data";
import { RubrikProps, RubrikPropsOld } from "@xormon/common/hostcfgs/rubrik.data";
import { GpfsProps, GpfsPropsOld } from "@xormon/common/hostcfgs/gpfs.data";
import { InfiniguardProps, InfiniguardPropsOld } from "@xormon/common/hostcfgs/infiniguard.data";
import { AzureProps, AzurePropsOld } from "@xormon/common/hostcfgs/azure.data";
import { AwsProps, AwsPropsOld } from "@xormon/common/hostcfgs/aws.data";
import { KubernetesProps, KubernetesPropsOld } from "@xormon/common/hostcfgs/kubernetes.data";
import { DataGuardOld, HostService, OldSp, SnmpAuthProto, SnmpLevel, SnmpPrivProto, SnmpVersion, Sp } from "@xormon/common/hostcfgs/hostcfgData.types";
import { OracledbProps, OracledbPropsOld } from "@xormon/common/hostcfgs/oracledb.data";
import { CephProps, CephPropsOld } from "@xormon/common/hostcfgs/ceph.data";
import { NutanixProps } from "@xormon/common/hostcfgs/nutanix.data";
import { EternusProps, EternusPropsOld } from "@xormon/common/hostcfgs/eternus.data";
import { GCloudCredentials, GcloudProps, GcloudPropsOld } from "@xormon/common/hostcfgs/gcloud.data";
import { OraclevmProps, OraclevmPropsOld } from "@xormon/common/hostcfgs/oraclevm.data";
import { PowerProps, PowerPropsOld } from "@xormon/common/hostcfgs/power.data";
import { ProxmoxProps } from "@xormon/common/hostcfgs/proxmox.data";
import { VmwareProps } from "@xormon/common/hostcfgs/vmware.data";
import { VnxProps, VnxPropsOld } from "@xormon/common/hostcfgs/vnx.data";
import { Par3Props, Par3PropsOld, Par3OldRadio, Par3Radio } from "@xormon/common/hostcfgs/3par.data";
import { Ds8kProps, Ds8kPropsOld } from "@xormon/common/hostcfgs/ds8k.data";
import { FusioncomputeProps, FusioncomputePropsOld } from "@xormon/common/hostcfgs/fusioncompute.data";
import { MacrosanProps, MacroSANOldProps } from "@xormon/common/hostcfgs/macrosan.data";
import { NimbleProps, NimblePropsOld } from "@xormon/common/hostcfgs/nimble.data";
import { OpenshiftProps, OpenshiftPropsOld } from "@xormon/common/hostcfgs/openshift.data";
import { RaidixProps, RaidixPropsOld } from "@xormon/common/hostcfgs/raidix.data";
import { XenserverProps, XenserverPropsOld } from "@xormon/common/hostcfgs/xenserver.data";
import { XivProps, XivPropsOld } from "@xormon/common/hostcfgs/xiv.data";
import { QnapProps, QnapPropsOld } from "@xormon/common/hostcfgs/qnap.data";
import { SwizProps, SwizPropsOld } from "@xormon/common/hostcfgs/swiz.data";
import { VspgProps, VspgPropsOld } from "@xormon/common/hostcfgs/vspg.data";
import { HwTypeKey } from "@xormon/common/constants/hwTypeKey.constants";
import { RequestBuilder, RequestMethod } from "@xormon/request/request.builder";
import { PROTO as PROTOCOL } from "@xormon/common/hostcfgs/hostcfgData.types"
import { CMCProps, CMCPropsOld } from "@xormon/common/hostcfgs/cmc.data";


type ResolvedVendorModel = { vendor_key: string; model_key: string; device: string; };

type VendorEntry = {
    vendor_key: string;
    modelsByKey: Map<string, string>;
    modelsByLabel: Map<string, string>;
    modelsByHwType: Map<string, string>;
};

class VendorLookup {
    private vendors = new Map<string, VendorEntry>();
    private firstModelByHwType = new Map<string, { vendor_key: string; model_key: string; }>();

    static async load(): Promise<VendorLookup> {
        const lookup = new VendorLookup();
        const vendors = await getDataSource().getRepository(Vendor).find({ relations: { models: true } });
        for (const v of vendors) {
            const entry: VendorEntry = {
                vendor_key: v.vendor_key,
                modelsByKey: new Map(),
                modelsByLabel: new Map(),
                modelsByHwType: new Map(),
            };
            for (const m of v.models ?? []) {
                entry.modelsByKey.set(m.model_key, m.model_key);
                entry.modelsByLabel.set(VendorLookup.normalize(m.label), m.model_key);
                if (m.hw_type) {
                    if (!entry.modelsByHwType.has(m.hw_type)) {
                        entry.modelsByHwType.set(m.hw_type, m.model_key);
                    }
                    if (!lookup.firstModelByHwType.has(m.hw_type)) {
                        lookup.firstModelByHwType.set(m.hw_type, { vendor_key: v.vendor_key, model_key: m.model_key });
                    }
                }
            }
            lookup.vendors.set(v.vendor_key, entry);
            lookup.vendors.set(VendorLookup.normalize(v.label), entry);
        }
        return lookup;
    }

    private static normalize(s: string): string {
        return s.toUpperCase().replaceAll(/[ -]/g, '_');
    }

    resolve(vendorRaw: string | undefined, deviceRaw: string | undefined, hwType: string | undefined): ResolvedVendorModel | null {
        if (vendorRaw) {
            const vendorKey = VendorLookup.normalize(vendorRaw);
            const entry = this.vendors.get(vendorKey);
            if (entry) {
                if (deviceRaw) {
                    const modelKey = VendorLookup.normalize(deviceRaw);
                    const m = entry.modelsByKey.get(modelKey) ?? entry.modelsByLabel.get(modelKey);
                    if (m) {
                        return { vendor_key: entry.vendor_key, model_key: m, device: `${entry.vendor_key}__${m}` };
                    }
                }
                if (hwType) {
                    const m = entry.modelsByHwType.get(hwType);
                    if (m) {
                        return { vendor_key: entry.vendor_key, model_key: m, device: `${entry.vendor_key}__${m}` };
                    }
                }
            }
        }
        if (hwType) {
            const fallback = this.firstModelByHwType.get(hwType);
            if (fallback) {
                return { vendor_key: fallback.vendor_key, model_key: fallback.model_key, device: `${fallback.vendor_key}__${fallback.model_key}` };
            }
        }
        return null;
    }
}

let currentLookup: VendorLookup | null = null;

const vendorMap = {
    "Dell EMC²": "DELL_EMC",
    "Synology": "SYNOLOGY",
    "QNAP Systems": "QNAP_SYSTEMS",
    "Brocade": "BROADCOM",
    "iXsystems": "IXSYSTEMS",
}

const deviceMap = {
    "CLARiiON CX4": "CLARION",
    "Elastic Cloud Storage": "ELASTIC",
    "PowerVault MD3000": "POWERVAULT_MD3K",
    "SC Series (Compellent)": "SCS_COMPELLENT",
    "VNX for file (Celerra)": "VNX_CELERRA",
    "Cloud Object Storage System": "COSS",
    "DS3000/4000/5000 & DSC3700": "DS_3_4_5_DSC_37",
    "DS8000": "DS8K",
    "FlashSystem A9000": "FS_A9K",
    "FlashSystem V9000/V8400": "FS_V9K",
    "FlashSystem 900/840": "FS_900",
    "FlashSystem 9100": "FS_9100",
    "FlashSystem 9000, 7000, 5000": "FS_9K_7K_5K", //WHAT IS THIS ?
    "FlashSystem 5/7/9XXX": "FS_5K_7K_9K",
    "Spectrum Accelerate (XIV)": "SPECTRUM_ACCELERATE",
    "Spectrum Virtualize (SVC)": "SPECTRUM_VIRTUALIZE",
    "VSP 5000": "VSP_5K",
    "LeftHand": "LEFT_HAND",
    "MSA P2000": "MSA_P2K",
    "StoreOnce": "STORE_ONCE",
    "StoreVirtual": "STORE_VIRTUAL",
    "3PAR": "PAR3",
    "OceanStor": "OCEAN_STOR",
    "Storage S Series (S2200/S3200)": "STORAGE_S_SERIES",
    "Storage V Series (V5030/V3700)": "STORAGE_V_SERIES",
    "ThinkSystem DE series": "TS_DE_SERIES",
    "ThinkSystem DS series": "TS_DS_SERIES",
    "E/EF series": "EF_SERIES",
    "SolidFire": "SOLID_FIRE",
    "StorageGrid": "STORAGE_GRID",
    "FlasArray": "FLASH_ARRAY",
    "FlashBlade": "FLASH_BLADE",
    "Infinibox": "INFINI_BOX",
    "InfiniGuard": "INFINI_GUARD",
    "FreeNas": "FREE_NAS",
}


type Vendors = Record<string, Record<string, string>>;

const sanVendors: Vendors = {
    "BROADCOM": {
        "BROCADE": "BROADCOM__BROCADE"
    },
    "CISCO": {
        "CISCO": "CISCO__CISCO"
    }
};

const lanVendors: Vendors = {
    "CISCO": {
        "CISCO_LAN__CISCO": "CISCO_LAN__CISCO"
    },
    "NON_CISCO": {
        "OTHERS_LAN__OTHER": "OTHERS_LAN__OTHER"
    }
};

const storageVendors: Vendors = {
    "DELL_EMC": {
        "CLARION": "DELL_EMC__CLARION",
        "DATADOMAIN": "DELL_EMC__DATADOMAIN",
        "ELASTIC": "DELL_EMC__ELASTIC",
        "EQUALOGIC": "DELL_EMC__EQUALOGIC",
        "ISILON": "DELL_EMC__ISILON",
        "POWERFLEX": "DELL_EMC__POWERFLEX",
        "POWERMAX": "DELL_EMC__POWERMAX",
        "POWERSCALE": "DELL_EMC__POWERSCALE",
        "POWERSTORE": "DELL_EMC__POWERSTORE",
        "POWERVAULT_MD3K": "DELL_EMC__POWERVAULT_MD3K",
        "POWERVAULT_ME4": "DELL_EMC__POWERVAULT_ME4",
        "SCS_COMPELLENT": "DELL_EMC__SCS_COMPELLENT",
        "UNITY": "DELL_EMC__UNITY",
        "VMAX": "DELL_EMC__VMAX",
        "VNX_BLOCK": "DELL_EMC__VNX_BLOCK",
        "VNXE": "DELL_EMC__VNXE",
        "VNX_CELERRA": "DELL_EMC__VNX_CELERRA",
        "VPLEX": "DELL_EMC__VPLEX",
        "XTREMIO": "DELL_EMC__XTREMIO"
    },
    "IBM": {
        "COSS": "IBM__COSS",
        "DS_3_4_5_DSC_37": "IBM__DS_3_4_5_DSC_37",
        "DS8K": "IBM__DS8K",
        "FS_A9K": "IBM__FS_A9K",
        "FS_V9K": "IBM__FS_V9K",
        "FS_900": "IBM__FS_900",
        "FS_9100": "IBM__FS_9100",
        "SPECTRUM_ACCELERATE": "IBM__SPECTRUM_ACCELERATE",
        "SPECTRUM_VIRTUALIZE": "IBM__SPECTRUM_VIRTUALIZE",
        "STORWIZE_FAMILY": "IBM__STORWIZE_FAMILY",
        "SPECTRUM_SCALE": "IBM__SPECTRUM_SCALE",
        "FS_5K_7K_9K": 'IBM__FS_5K_7K_9K',
        "FS_9K_7K_5K": 'IBM__FS_9K_7K_5K'
    },
    "HITACHI": {
        "ASM": "HITACHI__ASM",
        "HCP": "HITACHI__HCP",
        "HNAS": "HITACHI__HNAS",
        "HUS": "HITACHI__HUS",
        "HUS_VM": "HITACHI__HUS_VM",
        "VSP_E": "HITACHI__VSP_E",
        "VSP_F": "HITACHI__VSP_F",
        "VSP_G": "HITACHI__VSP_G",
        "VSP": "HITACHI__VSP",
        "VSP_5K": "HITACHI__VSP_5K"
    },
    "HPE": {
        "LEFT_HAND": "HPE__LEFT_HAND",
        "MSA_P2K": "HPE__MSA_P2K",
        "NIMBLE": "HPE__NIMBLE",
        "PRIMERA": "HPE__PRIMERA",
        "STORE_ONCE": "HPE__STORE_ONCE",
        "STORE_VIRTUAL": "HPE__STORE_VIRTUAL",
        "XP7": "HPE__XP7",
        "PAR3": "HPE__PAR3",
    },
    "NETAPP": {
        "EF_SERIES": "NETAPP__EF_SERIES",
        "FAS_CDOT": "NETAPP__FAS_CDOT",
        "FAS_CDOT_(REST_API)": "NETAPP__FAS_CDOT",
        "SOLID_FIRE": "NETAPP__SOLID_FIRE",
        "STORAGE_GRID": "NETAPP__STORAGE_GRID",
        "E/EF_SERIES": "NETAPP__EF_SERIES",
        "ASA_A_SERIES": "NETAPP__ASA_ASERIES",
    },
    "LENOVO": {
        "STORAGE_S_SERIES": "LENOVO__STORAGE_S_SERIES",
        "STORAGE_V_SERIES": "LENOVO__STORAGE_V_SERIES",
        "TS_DE_SERIES": "LENOVO__TS_DE_SERIES",
        "TS_DS_SERIES": "LENOVO__TS_DS_SERIES"
    },
    "PROMISE_TECHNO": {
        "VTRAK": "PROMISE_TECHNO__VTRAK"
    },
    "PURE_STORAGE": {
        "FLASH_ARRAY": "PURE_STORAGE__FLASH_ARRAY",
        "FLASH_BLADE": "PURE_STORAGE__FLASH_BLADE",
        "FLASHARRAY": "PURE_STORAGE__FLASH_ARRAY",
        "FLASHBLADE": "PURE_STORAGE__FLASH_BLADE"
    },
    "HUAWEI": {
        "DORADO": "HUAWEI__DORADO",
        "OCEAN_STOR": "HUAWEI__OCEAN_STOR",
        "OCEAN_DISK": "HUAWEI__OCEAN_DISK",
        "OCEAN_PROTECT": "HUAWEI__OCEAN_PROTECT"
    },
    "INFINIDAT": {
        "INFINI_BOX": "INFINIDAT__INFINI_BOX",
        "INFINI_GUARD": "INFINIDAT__INFINI_GUARD"
    },
    "CEPH": {
        "CEPH": "CEPH__CEPH"
    },
    "DATA_CORE": {
        "SAN_SYMPHONY": "DATA_CORE__SAN_SYMPHONY"
    },
    "DOTHILL": {
        "ASSURED_SAN": "DOTHILL__ASSURED_SAN"
    },
    "FALCON_STOR": {
        "FREE_STOR": "FALCON_STOR__FREE_STOR"
    },
    "FUJITSU": {
        "ETERNUM": "FUJITSU__ETERNUM"
    },
    "INSPUR": {
        "AS_55_53_26_22": "INSPUR__AS_55_53_26_22"
    },
    "IXSYSTEMS": {
        "TRUE_NAS": "IXSYSTEMS__FREE_NAS",
        "FreeNas": "IXSYSTEMS__FREE_NAS",
        "FREE_NAS": "IXSYSTEMS__FREE_NAS"
    },
    "MACRO_SAN": {
        "MACRO_SAN": "MACRO_SAN__MACRO_SAN"
    },
    "MACROSAN": {
        "MACROSAN": "MACRO_SAN__MACRO_SAN"
    },
    "ORACLE": {
        "ZFS": "ORACLE__ZFS"
    },
    "QNAP_SYSTEMS": {
        "QNAP": "QNAP_SYSTEMS__QNAP"
    },
    "QUANTUM": {
        "STOR_NEXT": "QUANTUM__STOR_NEXT"
    },
    "QUMULO": {
        "QUMULO": "QUMULO__QUMULO"
    },
    "RUBRIK": {
        "RUBRIK_CDM": "RUBRIK__RUBRIK_CDM"
    },
    "SYNOLOGY": {
        "SYNOLOGY": "SYNOLOGY__SYNOLOGY"
    },
    "SYNOLOGY_INC.": {
        "SYNOLOGY_INC.": "SYNOLOGY__SYNOLOGY"
    },
    "VERITAS": {
        "NET_BACKUP": "COHESITY__NET_BACKUP"
    },
    "COHESITY": {
        "DATAPROTECT": "COHESITY__DATAPROTECT",
        "NET_BACKUP": "COHESITY__NET_BACKUP"
    }
}

interface IConstructor<T> {
    new(...args: any[]): T;
}

abstract class AbstractDataTransformer<P extends BaseDeviceProps = BaseDeviceProps, T extends OldDeviceProps = OldDeviceProps> {

    protected transformBasicProps(data: T, type: IConstructor<P>): P {
        let newData = new type();

        for (const key of Object.keys(newData)) {
            if (data[key] !== undefined) {
                if (key === 'port') newData[key] = parseInt(data[key]);
                if (passKeys.includes(key)) {
                    newData[key] = reveal(data[key]);
                }
                else {
                    newData[key] = data[key]
                }
            }
        }
        if ((data as any).hw_type !== undefined && (newData as any).hw_type === undefined) {
            (newData as any).hw_type = (data as any).hw_type;
        }
        if (data.devicealias) {
            newData["alias"] = data.devicealias;
        }
        if (data.hostalias) {
            newData["alias"] = data.hostalias;
        }
        return this.postTransform(newData);
    }

    private postTransform(data: P): P {

        if (vendorMap[data.vendor]) {
            data.vendor = vendorMap[data.vendor];
        }

        if (data["port"]) {
            data["port"] = parseInt(data['port']);
        }
        if (data["api_port"]) {
            data["api_port"] = parseInt(data['api_port']);
        }
        const hwType: string | undefined = data["hw_type"];

        if (data.device && data.vendor) {
            const oldDeviceName = data.device;
            const device = data.device.toUpperCase().replaceAll(/[ -]/gi, "_");
            const vendor = data.vendor.toUpperCase().replaceAll(/[ -]/gi, "_");

            const resolved = currentLookup?.resolve(
                data.vendor,
                deviceMap[oldDeviceName] ?? data.device,
                hwType,
            );

            if (resolved) {
                data.device = resolved.device;
                (data as any).vendor_key = resolved.vendor_key;
                (data as any).model_key = resolved.model_key;
            } else if (sanVendors[vendor] && data.device !== "Cisco LAN switch" && !data["hw_type"]?.toLowerCase().includes("lan")) {
                data.device = vendor + "__" + Object.keys(sanVendors[vendor])[0];
            }
            else if (storageVendors[vendor]) {
                let devices = Object.keys(storageVendors[vendor]);
                if (devices.length === 1) {
                    data.device = storageVendors[vendor][devices[0]];
                } else if (storageVendors[vendor][device]) {
                    data.device = storageVendors[vendor][device];
                } else if (deviceMap[oldDeviceName]) {
                    data.device = storageVendors[vendor][deviceMap[oldDeviceName]];
                } else {
                    data.device = vendor + "__" + device;
                }
            } else if (lanVendors[vendor]) {
                data.device = Object.keys(lanVendors[vendor])[0];
            } else {
                data.device = "REMOVE";
            }
        } else if (hwType) {
            // Vendor/device aren't carried on the source record (typical for LPAR/server platforms).
            // We still know the hw_type, so resolve to the first vendor model that owns it.
            const resolved = currentLookup?.resolve(undefined, undefined, hwType);
            if (resolved) {
                (data as any).vendor_key = resolved.vendor_key;
                (data as any).model_key = resolved.model_key;
            }
        }
        delete data.hw_type;
        return data;
    }

    abstract transformData(data: T, type: IConstructor<P>): P;

    public transform(data: T, type: IConstructor<P> = null): P {
        let newData: P = {} as P;
        try {
            newData = this.transformData(data, type);
        } catch (error) {
            console.error("Error transforming data: ", error);
            return newData;
        }

        for (const key of Object.keys(newData)) {
            if (newData[key] === undefined || newData[key] === '' || newData[key] === null) {
                delete newData[key];
            }
        }

        if (newData["node1Host"] && newData["host"] instanceof Array) {
            delete newData["host"];
        }

        if ((newData["node1Host"] || newData["svpHost"]) && newData["apiHost"]) {
            delete newData["apiHost"];
        }

        return newData;
    }
}

class BasicDeviceTransformer extends AbstractDataTransformer {
    transformData(data: OldDeviceProps, type: IConstructor<BaseDeviceProps>): BaseDeviceProps {
        return super.transformBasicProps(data, type);
    }
}

class SnmpDeviceTransformer<P extends SnmpDeviceProps = SnmpDeviceProps, T extends OldSnmpDeviceProps = OldSnmpDeviceProps> extends AbstractDataTransformer<P, T> {

    transformData(data: T, type: IConstructor<P>): P {
        let newData = super.transformBasicProps(data, type);

        newData.snmpAuthPassword = reveal(data["snmp-auth-pass"]);
        newData.snmpAuthProtocol = data["snmp-auth-protocol"] as SnmpAuthProto;
        newData.snmpCommunity = data["snmp-community"] === "" ? "public" : data["snmp-community"];
        newData.snmpHost = data["snmp-host"];
        newData.snmpPrivPassword = reveal(data["snmp-priv-pass"]);
        newData.snmpPrivProtocol = data["snmp-priv-protocol"] as SnmpPrivProto;
        newData.snmpSecUser = data["snmp-user"];
        newData.snmpVersion = data["snmp-version"] as SnmpVersion;
        newData.snmpSecLevel = data["snmp-sec-level"] as SnmpLevel;


        if (data["snmp-port"]) {
            newData.snmpPort = parseInt(data["snmp-port"]);
        }

        return newData;
    }
}

class SnmpNetworkDeviceTransformer extends SnmpDeviceTransformer<SnmpNetworkDeviceProps, OldSnmpDeviceProps> {
    transformData(data: OldSnmpDeviceProps, type: IConstructor<SnmpNetworkDeviceProps>): SnmpNetworkDeviceProps {
        let newData = super.transformData(data, type);

        if (newData.snmpVersion === "3") {
            newData.snmpSecUser = data["snmp-community"] === "" ? "snmpuser1" : data["snmp-community"];
        }

        return newData;
    }

    async addFabric(data: OldSnmpDeviceProps, type: IConstructor<SnmpNetworkDeviceProps>) {

        let newData = this.transformData(data, type);

        if (data["fabric"]) {
            const objectItemsRepository = await getDataSource().getRepository(ObjectItem);

            const check = await objectItemsRepository.findOneBy({
                hw_type: 'sanbrcd',
                subsystem: 'fabric',
                label: data["fabric"]
            });

            if (!check) {
                const newFabric = await objectItemsRepository.save({
                    hw_type: 'sanbrcd',
                    subsystem: 'fabric',
                    label: data["fabric"],
                    item_id: createHash('md5').update(data["fabric"]).digest("hex"),
                    object_id: "sanbrcd"
                });
                newData.fabric_id = newFabric.item_id;
                newData.fabric_label = data["fabric"];
            } else {
                newData.fabric_id = check.item_id;
                newData.fabric_label = data["fabric"];
            }
        }

        return newData;
    }

}

class SnmpStorageDeviceTransformer extends SnmpDeviceTransformer<SnmpStorageDeviceProps, OldSnmpDeviceProps> {
    transformData(data: OldSnmpDeviceProps, type: IConstructor<SnmpStorageDeviceProps>): SnmpStorageDeviceProps {
        let newData = super.transformData(data, type);
        if (data["snmp-context"]) {
            newData.snmpContextName = data["snmp-context"];
        }
        return newData;
    }
}

class UniCliDeviceTransformer extends AbstractDataTransformer<UniCliDeviceProps, OldUniCliDeviceProps> {
    transformData(data: OldUniCliDeviceProps, type: IConstructor<UniCliDeviceProps>): UniCliDeviceProps {
        let newData = super.transformBasicProps(data, type);

        newData.password = reveal(data["api-password"]);
        newData.username = data["api-user"];

        return newData;
    }
}


class ECSTransformer extends AbstractDataTransformer<EcsProps, EcsPropsOld> {
    transformData(data: EcsPropsOld, type: IConstructor<EcsProps>): EcsProps {
        let newData = super.transformBasicProps(data, type);
        newData.vdc = data.vdc.map(v => { let ported = OldVdc.portVdc(v); return { ...ported, password: reveal(ported.password) } });
        return newData;
    }
}


class DothillTransformer extends AbstractDataTransformer<DothillProps, DothillOldProps> {

    transformData(data: DothillOldProps, type: IConstructor<DothillProps>): DothillProps {
        let newData = super.transformBasicProps(data, type);

        newData.password = reveal(data["api-password"]);
        newData.username = data["api-user"];
        newData.node1Host = data.host1;
        newData.node2Host = data.host2;

        if (data.radio && parseInt(data.radio) === 0) {
            newData.interface = 'SMI';
        } else {
            newData.interface = 'WBI';
        }

        return newData;
    }

}

class RestDeviceTransformer<P extends RestDeviceProps = RestDeviceProps, T extends OldRestDeviceProps = OldRestDeviceProps> extends AbstractDataTransformer<P, T> {
    transformData(data: T, type: IConstructor<P> = null): P {
        let newData: P = super.transformBasicProps(data, type);

        if (data["api-password2"] && data["api-user2"]) {
            newData.apiPassword = reveal(data["api-password2"]);
            newData.apiUsername = data["api-user2"];
        } else {
            newData.apiPassword = reveal(data["api-password"]);
            newData.apiUsername = data["api-user"];
        }

        newData.apiPort = parseInt(data["api-port"]);
        newData.apiHost = data.host ? data.host : ""

        return newData;
    }

}

class HcpDeviceTransformer extends RestDeviceTransformer<HcpProps, HcpOldProps> {
    transformData(data: HcpOldProps, type?: IConstructor<HcpProps>): HcpProps {
        let newData = super.transformData(data, type);

        newData.snmpAuthPassword = reveal(data["snmp-auth-pass"]);
        newData.snmpAuthProtocol = data["snmp-priv-protocol"] as SnmpAuthProto;
        newData.snmpCommunity = data["snmp-community"];
        newData.snmpHost = data["snmp-host"];
        newData.snmpPrivPassword = reveal(data["snmp-priv-pass"]);
        newData.snmpPrivProtocol = data["snmp-priv-protocol"] as SnmpPrivProto;
        newData.snmpSecUser = data["snmp-user"];
        newData.snmpVersion = data["snmp-version"] as SnmpVersion;

        if (data["snmp-port"]) {
            newData.snmpPort = parseInt(data["snmp-port"]);
        }

        newData.tenants = data.tenant;
        newData.snmpContextName = data["snmp-context"];

        return newData;
    }
}

class SshDeviceTransformer<P extends ExtensiveSshDeviceProps = ExtensiveSshDeviceProps, T extends OldSshDeviceProps = OldSshDeviceProps> extends AbstractDataTransformer<P, T> {
    transformData(data: T, type: IConstructor<P>): P {
        let newData = super.transformBasicProps(data, type);

        newData.sshPort = data["ssh-port"] ? parseInt(data["ssh-port"] + '') : 22;
        newData.sshHost = data.host;
        newData.sshUsername = data["ssh-user"];
        newData.sshKeyFile = data["ssh-key-id"];
        newData.sshPassword = data["ssh-password"] ? reveal(data["ssh-password"]) : "";
        if (data["ssh-password-enable"]) {
        } else {
            newData.isKeyFile = true;
        }
        return newData;
    }

    public transform(data: T, type?: IConstructor<P>): P {
        let newData = super.transform(data, type);

        if (newData.sshKeyFile === undefined) {
            newData.sshKeyFile = "";
        }

        return newData;
    }
}
class SWIZDeviceTransformer extends SshDeviceTransformer<SwizProps, SwizPropsOld> {

    transformData(data: SwizPropsOld, type: IConstructor<SwizProps>): SwizProps {
        let newData = super.transformData(data, type);

        delete newData.sshHost;

        // if(data.tierprice_currency){
        //     newData.currency = data.tierprice_currency;
        // }
        // else{
        //     newData.currency = "USD";
        // }
        // if(data.tierprice_tier0 && data.tierprice_tier0.length > 0){
        //     newData.tier0 = parseInt(data.tierprice_tier0);
        // }
        // if(data["tierprice_tier0-nl"] && data["tierprice_tier0-nl"].length > 0){
        //     newData.tier1 = parseInt(data["tierprice_tier0-nl"]);
        // }
        // if(data["tierprice_tier0-scm"] && data["tierprice_tier0-scm"].length > 0){
        //     newData.tierSCM = parseInt(data["tierprice_tier0-scm"]);
        // }
        // if(data.tierprice_tier1 && data.tierprice_tier1.length > 0){
        //     newData.enterpriseDisk = parseInt(data.tierprice_tier1);
        // }
        // if(data.tierprice_tier2 && data.tierprice_tier2.length > 0){
        //     newData.nearlineDisk = parseInt(data.tierprice_tier2);
        // }
        if (data["sample-rate"] && data["sample-rate"].length > 0) {
            newData.sampleRate = parseInt(data["sample-rate"]);
        }

        return newData;
    }

}

class QnapTransformer extends SshDeviceTransformer<QnapProps, QnapPropsOld> {
    transformData(data: QnapPropsOld, type: IConstructor<QnapProps>): QnapProps {
        let newData = super.transformData(data, type);
        newData.qnapName = data["array-name"];
        return newData;
    }
}

class VSPGDataTransformer extends RestDeviceTransformer<VspgProps, VspgPropsOld> {
    transformData(data: VspgPropsOld, type?: IConstructor<VspgProps>): VspgProps {
        let newData: VspgProps = super.transformData(data, type);
        newData.node1Host = data["snmp-host"];
        newData.node2Host = data["host-node"];
        newData.svpHost = data.host;

        // if(data.tierprice_currency){
        //     newData.currency = data.tierprice_currency;
        // }
        // else{
        //     newData.currency = "USD";
        // }
        // if(data.tierprice_fmd_ssd && data.tierprice_fmd_ssd.length > 0){
        //     newData.tierFmd = parseInt(data.tierprice_fmd_ssd);
        // }
        // if(data.tierprice_ssd && data.tierprice_ssd.length > 0){
        //     newData.tierSsd = parseInt(data.tierprice_ssd);
        // }
        // if(data.tierprice_sas_10k && data.tierprice_sas_10k.length > 0){
        //     newData.tierSas10 = parseInt(data.tierprice_sas_10k);
        // }
        // if(data.tierprice_sas_15k && data.tierprice_sas_15k.length > 0){
        //     newData.tierSas15 = parseInt(data.tierprice_sas_15k);
        // }
        // if(data.tierprice_sas_nl && data.tierprice_sas_nl.length > 0){
        //     newData.tierFmd = parseInt(data.tierprice_sas_nl);
        // }

        return newData;
    }
}

class DataCoreTransformer extends RestDeviceTransformer<DatacoreProps, DatacorePropsOld> {

    transformData(data: DatacorePropsOld, type?: IConstructor<DatacoreProps>): DatacoreProps {
        let newData: DatacoreProps = super.transformBasicProps(data, type);
        newData.nodeHost = data.host1;
        newData.proxyHost = data.host2;
        return newData;
    }
}

class CompellentTransformer extends RestDeviceTransformer<CompellentDeviceProps, OldRestDeviceProps> {
    transformData(data: OldRestDeviceProps, type?: IConstructor<CompellentDeviceProps>): CompellentDeviceProps {
        let newData = super.transformData(data, type);
        if (data.devicealias) {
            newData.storageName = data.devicealias;
        }
        else if (data.hostalias) {
            newData.storageName = data.hostalias;
        }
        return newData;
    }
}

class VmaxTransformer extends RestDeviceTransformer<VmaxProps, VmaxPropsOld> {
    transformData(data: VmaxPropsOld, type?: IConstructor<VmaxProps>): VmaxProps {
        let newData = super.transformData(data, type);
        newData.symmetrix = data["symmetrix-id"];
        return newData
    }
}

class VplexTransformer extends RestDeviceTransformer<VplexProps, VplexPropsOld> {
    transformData(data: VplexPropsOld, type?: IConstructor<VplexProps>): VplexProps {
        let newData = super.transformData(data, type);
        newData.sshHost = data.host1;
        newData.cluster = data["cluster-name"];
        if (data.host2) {
            newData.apiHost = data.host2;
            newData.isApi = true;
        }
        return newData;
    }
}

class XtremTransformer extends RestDeviceTransformer<XtremioProps, XtremioPropsOld> {
    transformData(data: XtremioPropsOld, type?: IConstructor<XtremioProps>): XtremioProps {
        let newData = super.transformData(data, type);
        newData.cluster = data["cluster-name"];
        return newData;
    }
}

class FalconStorTransformer extends RestDeviceTransformer<FalconstorProps, FalconstorPropsOld> {
    transformData(data: FalconstorPropsOld, type?: IConstructor<FalconstorProps>): FalconstorProps {
        let newData = super.transformData(data, type);
        if (data.domains) {
            newData.domains = data.domains.split(';').slice(0, -1);
        } else if (data.domain) {
            newData.domains = [data.domain];
        }
        return newData;
    }
}

class TokenRestTransformer<P extends TokenRestDeviceProps = TokenRestDeviceProps, T extends TokenRestDevicePropsOld = TokenRestDevicePropsOld> extends RestDeviceTransformer<P, T> {
    transformData(data: T, type?: IConstructor<P>): P {
        let newData = super.transformData(data, type);
        if (data["api-token"] && data["api-token"].length > 0) {
            newData.apiToken = data["api-token"];
        }
        newData.isToken = data.auth_token ? true : false;
        return newData;
    }
}

class RubrikDeviceTransformer extends TokenRestTransformer<RubrikProps, RubrikPropsOld> {
    transformData(data: RubrikPropsOld, type?: IConstructor<RubrikProps>): RubrikProps {
        let newData = super.transformData(data, type);

        newData.apiHost1 = data.host1 ? data.host1 : "";
        newData.apiHost2 = data.host2 ? data.host2 : "";
        newData.apiHost3 = data.host3 ? data.host3 : "";

        delete newData.apiHost;
        delete data.host;

        return newData;
    }
}

class TwoNodesTransformer<P extends TwoNodeRestDeviceProps = TwoNodeRestDeviceProps, T extends TwoNodeRestDevicePropsOld = TwoNodeRestDevicePropsOld> extends RestDeviceTransformer<TwoNodeRestDeviceProps, TwoNodeRestDevicePropsOld> {
    transformData(data: TwoNodeRestDevicePropsOld, type?: IConstructor<TwoNodeRestDeviceProps>): TwoNodeRestDeviceProps {
        let newData = super.transformData(data, type);
        newData.node1Host = data.host1;
        newData.node2Host = data.host2;
        return newData;
    }
}

class GPFSTransformer extends RestDeviceTransformer<GpfsProps, GpfsPropsOld> {
    transformData(data: GpfsPropsOld, type?: IConstructor<GpfsProps>): GpfsProps {
        let newData = super.transformData(data, type);
        newData.nodes = data.mgr;
        return newData;
    }
}
class InfiniGuardTransofrmer extends RestDeviceTransformer<InfiniguardProps, InfiniguardPropsOld> {
    transformData(data: InfiniguardPropsOld, type?: IConstructor<InfiniguardProps>): InfiniguardProps {
        let newData = super.transformData(data, type);
        newData.systemName = data["system-name"];
        return newData;
    }
}

class AzureTransformer extends AbstractDataTransformer<AzureProps, AzurePropsOld> {

    transformData(data: AzurePropsOld): AzureProps {
        let newData: AzureProps = super.transformBasicProps(data, AzureProps);
        newData.apiPort = data.api_port;
        return newData;
    }

}

class AmazonTransformer extends AbstractDataTransformer<AwsProps, AwsPropsOld> {

    transformData(data: AwsPropsOld): AwsProps {
        let newData: AwsProps = super.transformBasicProps(data, AwsProps);
        newData.port = data.api_port;
        return newData;
    }
}

class KubernetesTransformer extends AbstractDataTransformer<KubernetesProps, KubernetesPropsOld> {

    protected transformBasicProps(data: KubernetesPropsOld, type: IConstructor<KubernetesProps>): KubernetesProps {
        return super.transformBasicProps(data, type);
    }

    transformData(data: KubernetesPropsOld): KubernetesProps {
        let newData: KubernetesProps = this.transformBasicProps(data, KubernetesProps);
        newData.namespacesAvailable = data.available_namespaces;
        newData.namespacesSelected = data.namespaces;
        newData.skipContainer = data.container;
        return newData;
    }

}

class AbstractDBTransformer<P extends AbstractDBProps = AbstractDBProps, T extends AbstractOldDBProps = AbstractOldDBProps> extends AbstractDataTransformer<P, T> {

    transformData(data: T, type: IConstructor<P> = null): P {
        let newData: P = super.transformBasicProps(data, type);
        return newData;
    }
}

class OracleDBTransformer extends AbstractDBTransformer<OracledbProps, OracledbPropsOld> {

    transformData(data: OracledbPropsOld): OracledbProps {
        let newData: OracledbProps = super.transformData(data, OracledbProps);

        newData.type = data.type.split("_").join("");

        if (newData.type.toLowerCase() === "rac") {
            if (data.hosts) {
                const service = data.services && data.services.length && typeof data.services[0] === "string" ? data.services[0] : data.instance ? data.instance : "";
                newData.hosts = data.hosts
                    ? data.hosts.map((host) => new HostService(host, service, null))
                    : [new HostService()]
            }
        } else if (newData.type === "Multitenant") {
            newData.hosts = [new HostService(
                data.host,
                data.instance,
                data.services as unknown as string[]
            )];
        } else {
            if (data.hosts) {
                //RAC MULTI ---> první servica je servica, zbytek v poli jsou PDB SERVICES, proto slice(1)
                newData.hosts = data.hosts
                    ? data.hosts.map((host, idx) => data.services && data.services.length && data.services[idx] && data.services[idx].length ? new HostService(host, data.services[idx][0], data.services[idx].slice(1)) : new HostService(host, data.instance))
                    : [new HostService()]
            } else {
                newData.hosts = [
                    new HostService(
                        data.host,
                        data.instance,
                        data.services && data.services.length ? data.services[0].slice(1) : [data.instance]
                    )
                ];
            }
        }


        if (data.dataguard) {
            newData.dataguard = data.dataguard.map(dg => DataGuardOld.getAsHostService(dg));
        }

        newData.licType = data.type.toLowerCase().includes("rac") ? "RAC" : "nonRAC";

        return newData;
    }

}

class ApiPortTransformer<P extends PortBaseDeviceProps = PortBaseDeviceProps, T extends OldDeviceProps = OldDeviceProps> extends AbstractDataTransformer<P, T> {

    transformData(data: T, type: IConstructor<P> = null): P {
        let newData: P = super.transformBasicProps(data, type);
        if (data.api_port) {
            newData.port = parseInt('' + data.api_port);
        } else if (data["api-port"]) {
            newData.port = parseInt('' + data["api-port"]);
        }
        return newData;
    }

}

class CephDeviceTransformer extends ApiPortTransformer<CephProps, CephPropsOld> {
    transformData(data: CephPropsOld, type?: IConstructor<CephProps>): CephProps {
        let newData = super.transformData(data, type);

        newData.cephs = data.mgr;

        return newData;
    }
}


class ProtoApiTransformer<P extends ProtoPortBaseDevice = ProtoPortBaseDevice, T extends OldDeviceProps = OldDeviceProps> extends ApiPortTransformer<P, T> {
    transformData(data: T, type?: IConstructor<P>): P {
        let newData: P = super.transformData(data, type);
        if (data.proto !== undefined) newData.protocol = data.proto;
        else newData.protocol = data['protocol'];
        return newData;
    }
}

class NutanixTransformer extends ProtoApiTransformer<NutanixProps, OldDeviceProps> {
    transformData(data: OldDeviceProps): NutanixProps {
        return super.transformData(data, NutanixProps);
    }
}

class OracleVMTransformer extends ApiPortTransformer<OraclevmProps, OraclevmPropsOld> {
    transformData(data: OraclevmPropsOld): OraclevmProps {
        return super.transformData(data, OraclevmProps);
    }
}

class CMCTransformer extends ProtoApiTransformer<CMCProps, CMCPropsOld> {
    transformData(data: CMCPropsOld, type?: IConstructor<CMCProps>): CMCProps {
        let newData = super.transformData(data, type);

        newData.clientID = data.username;
        newData.proxyUrl = data.proxy_url;
        newData.protocol = data.proto;
        newData.secret = data.password;
        newData.licType = "CMC";
        newData.type = "CMC";

        return newData;
    }
}


class PowerTransformer extends ProtoApiTransformer<PowerProps, PowerPropsOld> {
    transformData(data: PowerPropsOld, type?: IConstructor<PowerProps>): PowerProps {
        let newData = super.transformData(data, type);
        if (data.auth_ssh) {
            newData.disabled = true;
        }
        return newData;
    }
}

class VNXTransformer extends AbstractDataTransformer<VnxProps, VnxPropsOld> {
    transformData(data: VnxPropsOld, type: IConstructor<VnxProps>): VnxProps {
        let newData = super.transformBasicProps(data, type);

        newData.spaHost = data.host1;
        newData.spbHost = data.host2;

        return newData;
    }
}

class EternusDeviceTransformer extends AbstractDataTransformer<EternusProps, EternusPropsOld> {
    transformData(data: EternusPropsOld, type: IConstructor<EternusProps>): EternusProps {
        let newData = super.transformBasicProps(data, type);

        newData.sshUsername = data["ssh-user"];
        newData.node1Host = data.host1;
        newData.node2Host = data.host2;

        return newData;
    }
}


class FusionComputeDeviceTransformer extends ProtoApiTransformer<FusioncomputeProps, FusioncomputePropsOld> {
    transformData(data: FusioncomputePropsOld, type?: IConstructor<FusioncomputeProps>): FusioncomputeProps {
        let newData = super.transformBasicProps(data, type);
        newData.userType = parseInt(data.usertype);
        return newData;
    }
}

class DS8KDeviceTransformer extends AbstractDataTransformer<Ds8kProps, Ds8kPropsOld> {

    transformData(data: Ds8kPropsOld, type: IConstructor<Ds8kProps>): Ds8kProps {
        let newData = super.transformBasicProps(data, type);

        newData.hmc1 = data.host1;
        newData.hmc2 = data.host2;

        if (data["dscli-path"]) {
            newData.dscliPath = data["dscli-path"];
        }

        return newData;
    }

}

class XIVDeviceTransformer extends AbstractDataTransformer<XivProps, XivPropsOld> {
    transformData(data: XivPropsOld, type: IConstructor<XivProps>): XivProps {
        let newData = super.transformBasicProps(data, type);

        newData.storageUsername = data["api-user"];
        newData.password = reveal(data["api-password"])

        return newData;
    }
}

class MacroSANTransformer extends AbstractDataTransformer<MacrosanProps, MacroSANOldProps> {
    transformData(data: MacroSANOldProps, type: IConstructor<MacrosanProps>): MacrosanProps {
        let newData = super.transformBasicProps(data, type);

        if (!data.sp || data.sp.length === 0) {
            let sp = new Sp();
            sp.host = data.host;
            sp.ftpPassword = reveal(data["ftp-password"]);
            sp.ftpPath = data["ftp-path"];
            sp.ftpUsername = data["ftp-user"];
            sp.sshPassword = reveal(data["ssh-password"]);
            sp.sshPort = data["ssh-port"] ? parseInt(data["ssh-port"] + '') : 22;;
            sp.sshUsername = data["ssh-user"];
        }
        else {
            newData.sps = data.sp.map(sp => {
                let d = OldSp.portSp(sp); return {
                    ...d,
                    ftpPassword: reveal(d.ftpPassword),
                    sshPassword: reveal(d.sshPassword)
                }
            });
        }

        return newData;
    }
}

class XenserverTransformer extends ProtoApiTransformer<XenserverProps> {
    transformData(data: XenserverPropsOld, type?: IConstructor<XenserverProps>): XenserverProps {
        let newData = super.transformData(data, type);

        delete newData.port;
        newData.apiPort = parseInt(data.api_port + "");
        /* newData.sshPort = parseInt(data.ssh_port + "");
        newData.sshKeyFile = data.ssh_key_id; */

        return newData;
    }
}

class Par3DeviceTransform extends AbstractDataTransformer<Par3Props, Par3PropsOld> {
    transformData(data: Par3PropsOld, type: IConstructor<Par3Props>): Par3Props {
        let newData = super.transformBasicProps(data, type);

        if (data.radio) {
            switch (data.radio) {
                case Par3OldRadio.CLI: newData.cliApiSshRadio = Par3Radio.CLI;
                    break;
                case Par3OldRadio.SSH: newData.cliApiSshRadio = Par3Radio.SSH;
                    break;
                case Par3OldRadio.REST: newData.cliApiSshRadio = Par3Radio.WSAPI;
                    break;
            }
        } else if (data.auth_ssh) {
            newData.cliApiSshRadio = Par3Radio.SSH;
        } else if (data.auth_api) {
            newData.cliApiSshRadio = Par3Radio.WSAPI;
        } else {
            newData.cliApiSshRadio = Par3Radio.CLI;
        }

        if (data.api_port) {
            newData.apiPort = parseInt(data.api_port + "");
        }
        if (data["ssh-port"]) {
            newData.sshPort = parseInt(data["ssh-port"]);
        }

        newData.sshKeyFile = data["ssh-key-id"];
        newData.sshUsername = data["ssh-user"];
        newData.apiUsername = data["api-user"];
        newData.apiPassword = data["api-password"] ? reveal(data["api-password"]) : "";
        newData.cliDir = data["clidir-gui"];
        newData.cliPassword = data["api-password"] ? reveal(data["api-password"]) : "";
        newData.cliUsername = data["api-user"];

        return newData;
    }
}


class NimbleDeviceTransformer extends SshDeviceTransformer<NimbleProps, NimblePropsOld> {
    transformData(data: NimblePropsOld, type: IConstructor<NimbleProps>): NimbleProps {
        let newData = super.transformData(data, type);
        newData.arrayName = data["array-name"];
        return newData
    }
}

class GCloudDeviceTransformer extends AbstractDataTransformer<GcloudProps, GcloudPropsOld> {
    transformData(data: GcloudPropsOld, type: IConstructor<GcloudProps>): GcloudProps {
        let newData = super.transformBasicProps(data, type);

        newData.credentials = data.credentials instanceof Array ? data.credentials : [data.credentials];

        return newData;
    }
}

class OpenShiftTransformer extends AbstractDataTransformer<OpenshiftProps, OpenshiftPropsOld> {
    transformData(data: OpenshiftPropsOld, type: IConstructor<OpenshiftProps>): OpenshiftProps {
        let newData = super.transformBasicProps(data, type);

        newData.token = data.token;
        newData.protocol = data.protocol ? data.protocol : data.proto;
        newData.projectsAvailable = data.available_namespaces;
        newData.projectsSelected = data.namespaces;
        newData.skipContainer = data.container;

        return newData;
    }
}

class RaidixTransformer extends AbstractDataTransformer<RaidixProps, RaidixPropsOld> {
    transformData(data: RaidixPropsOld, type: IConstructor<RaidixProps>): RaidixProps {
        let newData = super.transformBasicProps(data, type);

        newData.sshPassword = reveal(data["ssh-password"]);
        if (data["ssh-port1"]) newData.sshPort1 = parseInt(data["ssh-port1"]);
        if (data["ssh-port2"]) newData.sshPort2 = parseInt(data["ssh-port2"]);
        if (data["ssh-host1"]) newData.host1 = data["ssh-host1"];
        if (data["ssh-host2"]) newData.host2 = data["ssh-host2"];
        if (data["ssh-key-id"]) newData.sshKeyId = data["ssh-key-id"];
        if (data["ssh-user1"]) newData.sshUser1 = data["ssh-user1"];
        if (data["ssh-user2"]) newData.sshUser2 = data["ssh-user2"];

        return newData;
    }
}

class TransformOtherDevices extends AbstractDataTransformer {
    transformData(data: OldDeviceProps, type: IConstructor<BaseDeviceProps>): BaseDeviceProps {
        let newData = super.transformBasicProps(data, type);

        for (const key of Object.keys(data)) {
            if (!bannedWords.includes(key)) {
                let newKey = renamePropertyName(renamePropertyName(key, "-"), "_");
                newData[newKey] = data[key];
            }
        }

        return newData;
    }
}

type TransformArray = [AbstractDataTransformer, typeof BaseDeviceProps, typeof OldDeviceProps];
type ClassMap = Record<string, null | TransformArray>

const protoApiAuthOld: TransformArray = [new ProtoApiTransformer, AuthBaseProps, OldDeviceProps];
const transformAdbAdbOld: TransformArray = [new AbstractDBTransformer, AbstractDBProps, AbstractOldDBProps];
const transformRest: TransformArray = [new RestDeviceTransformer, RestDeviceProps, OldRestDeviceProps];
const transformTokenRest: TransformArray = [new TokenRestTransformer, TokenRestDeviceProps, TokenRestDevicePropsOld]
const transformSnmpOnly: TransformArray = [new SnmpDeviceTransformer, SnmpDeviceProps, OldSnmpDeviceProps];
const transformSnmpFabric: TransformArray = [new SnmpNetworkDeviceTransformer, SnmpNetworkDeviceProps, OldSnmpDeviceProps];
const transformSnmpStorage: TransformArray = [new SnmpStorageDeviceTransformer, SnmpStorageDeviceProps, OldSnmpDeviceProps];
const twoNodesRestTransformer: TransformArray = [new TwoNodesTransformer, TwoNodeRestDeviceProps, TwoNodeRestDevicePropsOld]
const transformProtoRest: TransformArray = [new RestDeviceTransformer, ProtoRestDeviceProps, OldRestDeviceProps];
const transformBasic: TransformArray = [new BasicDeviceTransformer, BaseDeviceProps, OldDeviceProps];
const transformSSH: TransformArray = [new SshDeviceTransformer, ExtensiveSshDeviceProps, OldSshDeviceProps];
const transformUniCli: TransformArray = [new UniCliDeviceTransformer, UniCliDeviceProps, OldUniCliDeviceProps];

const hwTypeClassMap: ClassMap = {
    [HwTypeKey.VMWARE]: [new ProtoApiTransformer, VmwareProps, OldVmProps],
    [HwTypeKey.PROXMOX]: [new ProtoApiTransformer, ProxmoxProps, OldVmProps],
    [HwTypeKey.NUTANIX]: [new NutanixTransformer, NutanixProps, OldDeviceProps],
    [HwTypeKey.POWER]: [new PowerTransformer, PowerProps, PowerPropsOld],
    [HwTypeKey.OVIRT]: protoApiAuthOld,
    [HwTypeKey.XENSERVER]: [ new XenserverTransformer, XenserverProps, XenserverPropsOld],
    //[HwTypeKey.LINUX]: null,
    //[HwTypeKey.WINDOWS]: null,
    //[HwTypeKey.SOLARIS]: null,
    [HwTypeKey.ORACLEVM]: protoApiAuthOld,
    [HwTypeKey.FUSIONCOMPUTE]: [new FusionComputeDeviceTransformer, FusioncomputeProps, FusioncomputePropsOld],

    // Database
    [HwTypeKey.POSTGRES]: transformAdbAdbOld,
    [HwTypeKey.SQLSERVER]: transformAdbAdbOld,
    [HwTypeKey.ORACLEDB]: [new OracleDBTransformer, OracledbProps, OracledbPropsOld],
    //[HwTypeKey.TIMESCALEDB]: 'timescaledb',
    [HwTypeKey.DB2]: transformAdbAdbOld,

    // Storage
    [HwTypeKey._3PAR]: [new Par3DeviceTransform, Par3Props, Par3PropsOld],
    [HwTypeKey.COMPELLENT]: [new CompellentTransformer, CompellentDeviceProps, OldRestDeviceProps],
    [HwTypeKey.DATADOMAIN]: transformSSH,
    [HwTypeKey.DOTHILL]: [new DothillTransformer, DothillProps, DothillOldProps],
    [HwTypeKey.ESERIES]: transformRest,
    [HwTypeKey.IBMCOSS]: transformRest,
    [HwTypeKey.ISILON]: transformRest,
    [HwTypeKey.POWERFLEX]: transformRest,
    [HwTypeKey.RUBRIK]: [new RubrikDeviceTransformer, RubrikProps, RubrikPropsOld],
    [HwTypeKey.STOREONCE]: transformProtoRest,
    [HwTypeKey.SWIZ]: [new SWIZDeviceTransformer, SwizProps, SwizPropsOld],
    [HwTypeKey.QNAP]: [new QnapTransformer, QnapProps, QnapPropsOld],
    [HwTypeKey.ORACLEZFS]: twoNodesRestTransformer,
    [HwTypeKey.COHESITY]: transformRest,
    [HwTypeKey.VMAX]: [new VmaxTransformer, VmaxProps, VmaxPropsOld],
    [HwTypeKey.GPFS]: [new GPFSTransformer, GpfsProps, GpfsPropsOld],
    [HwTypeKey.NETBACKUP]: transformTokenRest,
    [HwTypeKey.COMMVAULT]: transformBasic,
    [HwTypeKey.MACROSAN]: [new MacroSANTransformer, MacrosanProps, MacroSANOldProps],
    [HwTypeKey.CEPH]: [new CephDeviceTransformer, CephProps, CephPropsOld],
    [HwTypeKey.DATACORE]: [new DataCoreTransformer, DatacoreProps, DatacorePropsOld],
    [HwTypeKey.DS5K]: transformRest,
    [HwTypeKey.DS8K]: [new DS8KDeviceTransformer, Ds8kProps, Ds8kPropsOld],
    [HwTypeKey.ECS]: [new ECSTransformer, EcsProps, EcsPropsOld],
    [HwTypeKey.ETERNUS]: [new EternusDeviceTransformer, EternusProps, EternusPropsOld],
    [HwTypeKey.FALCONSTOR]: [new FalconStorTransformer, FalconstorProps, FalconstorPropsOld],
    [HwTypeKey.TRUENAS]: transformProtoRest,
    [HwTypeKey.HCP]: [new HcpDeviceTransformer, HcpProps, HcpOldProps],
    [HwTypeKey.HNAS]: transformSnmpStorage,
    [HwTypeKey.HUS]: transformBasic,
    [HwTypeKey.INFINIBOX]: transformRest,
    [HwTypeKey.NETAPP]: transformRest,
    [HwTypeKey.NIMBLE]: [new NimbleDeviceTransformer, NimbleProps, NimblePropsOld],
    [HwTypeKey.OCEANSTOR]: twoNodesRestTransformer,
    [HwTypeKey.PURE]: transformRest,
    [HwTypeKey.PUREBLADE]: transformTokenRest,
    [HwTypeKey.QUMULO]: transformTokenRest,
    [HwTypeKey.RAIDIX]: [new RaidixTransformer, RaidixProps, RaidixPropsOld],
    [HwTypeKey.SOLIDFIRE]: transformRest,
    [HwTypeKey.STOREVIRTUAL]: transformSSH,
    [HwTypeKey.SYNOLOGY]: transformSnmpStorage,
    [HwTypeKey.VNX]: [new VNXTransformer, VnxProps, VnxPropsOld],
    [HwTypeKey.VNXE]: transformUniCli,
    [HwTypeKey.VNXF]: transformSSH,
    [HwTypeKey.VPLEX]: [new VplexTransformer, VplexProps, VplexPropsOld],
    [HwTypeKey.VSPG]: [new VSPGDataTransformer, VspgProps, VspgPropsOld],
    [HwTypeKey.UNITY]: transformUniCli,
    [HwTypeKey.XIV]: [new XIVDeviceTransformer, XivProps, XivPropsOld],
    [HwTypeKey.XTREMIO]: [new XtremTransformer, XtremioProps, XtremioPropsOld],
    [HwTypeKey.STORAGEGRID]: transformRest,
    [HwTypeKey.POWERSTORE]: transformRest,

    // San
    [HwTypeKey.SANBRCD]: transformSnmpFabric,
    [HwTypeKey.SANCISCO]: transformSnmpOnly,

    // LAN
    [HwTypeKey.LANCISCO]: transformSnmpOnly,
    [HwTypeKey.LANOTHERS]: transformSnmpOnly,

    // Container
    [HwTypeKey.KUBERNETES]: [new KubernetesTransformer, KubernetesProps, KubernetesPropsOld],
    [HwTypeKey.OPENSHIFT]: [new OpenShiftTransformer, OpenshiftProps, OpenshiftPropsOld],

    // Cloud
    [HwTypeKey.AZURE]: [new AzureTransformer, AzureProps, AzurePropsOld],
    [HwTypeKey.AWS]: [new AmazonTransformer, AwsProps, AwsPropsOld],
    [HwTypeKey.GCLOUD]: [new GCloudDeviceTransformer, GcloudProps, GcloudPropsOld]
}

const hwTypeMap = {
    BRCD: "sanbrcd",
    "SAN-BRCD": "sanbrcd",
    CISCO: "sancisco",
    "SAN-CISCO": "sancisco",
    "Hyper-V": "windows",
    "IBM Power Systems": "power",
    "ibm power systems": "power",
    "IBM Power CMC": "power",
    "ibm power cmc": "power",
    "postgresql": "postgres",
    "PostgreSQL": "postgres",
    "rhv (ovirt)": "ovirt",
    "RHV (oVirt)": "ovirt",
    "ontaprapi": "netapp",
    "ONTAPRAPI": "netapp",
    "DS5K": "eseries",
    "ds5k": "eseries",
    "LAN-CISCO": "lancisco",
    "lan-cisco": "lancisco",
    "LAN-NON-CISCO": "lanothers",
    "lan-non-cisco": "lanothers"
}

const bannedWords = ["hwtype", "uuid", "devicealias"];
const passKeys = ['password', 'Password', 'apiPassword', 'snmpPrivPassword', 'snmpAuthPassword', 'sshPassword', 'cliPassword', 'ftpPassword', 'api-password', 'aws_secret_access_key'];
const renameKeyBlackList = ['backup_host', 'use_whitelist'];

function renamePropertyName(propertyName: string, separator = "-") {
    return renameKeyBlackList.includes(propertyName) ? propertyName : propertyName.split(separator).map((str, idx) => idx !== 0 ? str[0].toUpperCase() + str.substring(1) : str).join("")
};

/*class DataImportFetcher{

    private getUrl(auth: SystemAuth){
        return `http://${auth.ip}/${auth.type}2rrd-cgi/${(auth.type === 'stor' ? 'devices' : 'hosts')}.sh?cmd=json`;
    }

    async fetchDataJSON(auth: SystemAuth){
        const response = await fetch(this.getUrl(auth),{
            method: 'GET',
            headers: {
                'Authorization': `Basic ${btoa(`${auth.username}:${auth.password}`)}`
            }
        });
        if(response.ok){
            return await response.json();
        }else{

            const text = await response.text();
            let errorMsgStart = text.search("<title>");
            if(errorMsgStart === -1){
                return {
                    error: true,
                    message: "Unknown error"
                };
            }

            const errorMsgEnd = text.search("</title>");
            if(errorMsgEnd === -1){
                return {
                    error: true,
                    message: "Unknown error"
                };
            }
            return {
                error: true,
                message:  text.substring(errorMsgStart + 7, errorMsgEnd) + ", The supplied credentials are most likely wrong"
            };
        }
    }
}*/

type ImportAuthFile = ImportAuth & { path?: string };

export class DeviceImporter {
    metricsTableService: MetricsTableService;
    hwTypes: Array<string>;
    hostCfgRepository: Repository<HostCfg>;
    lparType: ImportAuthFile;
    storType: ImportAuthFile;
    doStor: boolean = false;
    doLpar: boolean = false;
    decoder: ConfigurationDownloadDecoder;
    unsupportedDevices?: HostCfg[] = [];
    alreadyExistingConfiguration?: HostCfg[] = [];
    insertedDevices?: HostCfg[] = [];
    devicesToSave: HostCfg[] = [];


    async init(metricsTableService: MetricsTableService) {
        this.metricsTableService = metricsTableService;
        this.hwTypes = Microservice.list().map(m => m.microservice);
        this.hostCfgRepository = getDataSource().getRepository(HostCfg);
    }

    private logInformation(unsupportedHwTypes: Array<HostCfg>, existingCfgs: Array<HostCfg>, inserted: Array<HostCfg>): Set<string> {

        if (unsupportedHwTypes && unsupportedHwTypes.length > 0) {
            console.log("=============================================================================");
            console.log("UNSUPPORTED DEVICES")
            unsupportedHwTypes.forEach(device => {
                console.log(
                    "Label: ", device.label, ", ",
                    "Device: ", device.data.device, ", ",
                    "Vendor: ", device.data.vendor, ", ",
                    "HwType: ", device.hw_type
                );
            })
            console.log("=============================================================================");
        }

        if (existingCfgs && existingCfgs.length > 0) {
            console.log("=============================================================================");
            console.log("ALREADY IMPORTED DEVICES")
            existingCfgs.forEach(device => {
                console.log(
                    "Label: ", device.label, ", ",
                    "Device: ", device.data.device, ", ",
                    "Vendor: ", device.data.vendor, ", ",
                    "HwType: ", device.hw_type
                );
            })
            console.log("=============================================================================");
        }

        let hwTypes: Set<string> = new Set<string>();

        if (inserted && inserted.length > 0) {
            console.log("=============================================================================");
            console.log("NEW IMPORTED DEVICES")
            inserted.forEach(device => {
                console.log(
                    "Label: ", device.label, ", ",
                    "Device: ", device.data.device, ", ",
                    "Vendor: ", device.data.vendor, ", ",
                    "HwType: ", device.hw_type
                );
                hwTypes.add(device.hw_type);
            })
            console.log("=============================================================================");
        }
        return hwTypes;
    }

    private async importByType(type: ImportAuthFile): Promise<void> {

        try {
            const typeData = await this.decoder.decodeFile(type.path);
            if (!typeData.error) {
                let filteredItemsHwType: Array<HostCfg> = [];
                let filteredItemsExistsId: Array<HostCfg> = [];
                let devices = (await this.parseByType(typeData, type.type)).filter((device) => {
                    let inHwTypes = this.hwTypes.includes(device.hw_type);
                    if (!inHwTypes) filteredItemsHwType.push(device);
                    if (device.data.device && device.data.device === "REMOVE") {
                        filteredItemsHwType.push(device);
                        return false;
                    }
                    return inHwTypes;
                });
                let ids = (await this.hostCfgRepository.find(
                    {
                        where: {
                            hostcfg_id: In(devices.map(device => device.hostcfg_id)),
                        }
                    }
                )).map(device => device.hostcfg_id);
                let labels = (await this.hostCfgRepository.find({
                    where: {
                        label: In(devices.map(d => d.label))
                    }
                })).map(d => d.label);
                devices = devices.filter(device => {
                    let exists = !ids.includes(device.hostcfg_id)
                    if (!exists) filteredItemsExistsId.push(device);
                    return exists;
                });

                devices = devices.filter(device => {
                    let exists = !labels.includes(device.label)
                    if (!exists) filteredItemsExistsId.push(device);
                    return exists;
                });
                //nejspíš jen inframon problém s duplicitními uuid
                let uuidExists: Record<string, boolean> = {};
                devices = devices.filter((device) => {
                    if (uuidExists[device.hostcfg_id]) return false;
                    uuidExists[device.hostcfg_id] = true;
                    return true;
                });
                this.devicesToSave.push(...devices);
                this.unsupportedDevices.push(...filteredItemsHwType);
                this.alreadyExistingConfiguration.push(...filteredItemsExistsId);

            } else {
                console.error(typeData.message);
            }
        }
        catch (error) {
            console.error(error);
            if (error.statusCode === HttpStatus.UNAUTHORIZED || error.status === HttpStatus.UNAUTHORIZED) {
                throw new XormonException(
                    error.response.error + " " + type.type,
                    HttpStatus.I_AM_A_TEAPOT
                );
            }

            if (error.status === HttpStatus.NOT_FOUND || error.statusCode === HttpStatus.NOT_FOUND) {
                throw new XormonException(
                    error.response.error + " " + type.type,
                    HttpStatus.NOT_FOUND
                );
            }

            if (error.message.includes("URL")) {
                throw new XormonException(
                    "Invalid URL " + type.type,
                    HttpStatus.BAD_REQUEST
                );
            }

            if (error.statusCode === 408 || error.status === 408) {
                throw new XormonException(
                    error.response.error + " " + type.type,
                    HttpStatus.REQUEST_TIMEOUT
                );
            }

            if (error.message.includes("Bad session key")) {
                throw new XormonException(
                    "Bad session key " + type.type,
                    HttpStatus.NOT_ACCEPTABLE
                );
            }

            throw new XormonException(
                error.response.error + " " + type.type,
                HttpStatus.INTERNAL_SERVER_ERROR
            );
        }
    };

    private async parseByType(data: any, type: string) {
        const devices: Array<HostCfg> = []
        const obj = type === "stor" ? data.class : data.platforms;
        if (type === "stor") {
            for (const key of Object.keys(obj)) {
                devices.push(...await this.goThroughAliases(obj[key].alias, key));
            }
        } else {
            for (const key of Object.keys(obj)) {
                devices.push(... await this.goThroughAliases(obj[key].aliases, "servers", key));
            }
        }
        return devices;
    };

    private async goThroughAliases(aliases: Array<any>, _class: string, hw_type: string | null = null, vendor: string | null = null): Promise<Array<HostCfg>> {
        const devices: Array<HostCfg> = []
        for (const alias of Object.keys(aliases)) {

            const currentDevice = aliases[alias];
            const newHostCfg = new HostCfg();
            newHostCfg.hostcfg_id = currentDevice["uuid"];

            if (hw_type) {
                newHostCfg.hw_type = hwTypeMap[hw_type] ? hwTypeMap[hw_type] : hw_type.toLowerCase();
            } else {
                newHostCfg.hw_type = hwTypeMap[currentDevice["hwtype"]] ? hwTypeMap[currentDevice["hwtype"]] : currentDevice["hwtype"].toLowerCase();
            }

            newHostCfg.label = alias;
            newHostCfg.data = await this.transformByHwType(currentDevice, newHostCfg.hw_type);
            if (hw_type) {
                newHostCfg.data.device = hw_type;
                newHostCfg.data.vendor = hw_type;
            }
            if (newHostCfg.data.vendor_key) {
                newHostCfg.vendor_key = newHostCfg.data.vendor_key;
                delete newHostCfg.data.vendor_key;
            }
            if (newHostCfg.data.model_key) {
                newHostCfg.model_key = newHostCfg.data.model_key;
                delete newHostCfg.data.model_key;
            }
            newHostCfg.disabled = newHostCfg.data.disabled;
            delete newHostCfg.data.disabled;
            devices.push(newHostCfg)
        }
        return devices;
    }

    private async transformByHwType(data: OldDeviceProps, hwType: string) {
        data["hw_type"] = hwType;
        if (hwTypeClassMap[hwType]) {
            let [transformer, props, oldProps] = hwTypeClassMap[hwType];
            if (hwType === HwTypeKey.POWER && "proxy_url" in data) {
                transformer = new CMCTransformer();
                props = CMCProps;
                oldProps = CMCPropsOld;
            }
            if (transformer instanceof SnmpNetworkDeviceTransformer) {
                return await transformer.addFabric(<OldSnmpDeviceProps>data, <IConstructor<SnmpNetworkDeviceProps>>props);
            }
            return transformer.transform(data, props);
        } else {
            return new TransformOtherDevices().transform(data, BaseDeviceProps);
        }
    }

    private async importRemoteDevices() {
        currentLookup = await VendorLookup.load();
        try {
            if (this.doLpar) {
                this.decoder = new ConfigurationDownloadDecoder(
                    this.lparType.url,
                    this.lparType.username,
                    this.lparType.password,
                    this.lparType.passphrase,
                    "lpar",
                    this.lparType.fileName
                );
                await this.importByType(this.lparType);
            }

            if (this.doStor) {
                this.decoder = new ConfigurationDownloadDecoder(
                    this.storType.url,
                    this.storType.username,
                    this.storType.password,
                    this.storType.passphrase,
                    "stor",
                    this.storType.fileName
                );
                await this.importByType(this.storType);
            }

            if (this.devicesToSave.length) {
                try {
                    for (const device of this.devicesToSave) {
                        if (device.data["radio"]) {
                            if (device.data["radio"].includes("cli")) {
                                device.disabled = true;
                            }
                        }
                        await this.hostCfgRepository.save(device);
                    }

                    this.insertedDevices.push(...this.devicesToSave);
                    let hwTypes = this.logInformation(this.unsupportedDevices, this.alreadyExistingConfiguration, this.insertedDevices);

                    for (const hwType of hwTypes.values()) {
                        await Microservice.checkAndStart(hwType);
                    }
                    this.metricsTableService.generate();
                } catch (error) {
                    console.log(error);
                }
            }
        } finally {
            currentLookup = null;
        }
    }

    async startFromREST(lparAuth: ImportAuth, storAuth: ImportAuth): Promise<ImportResult> {
        if (lparAuth) {
            this.lparType = lparAuth;
            this.doLpar = true;
        }

        if (storAuth) {
            this.storType = storAuth;
            this.doStor = true;
        }

        await this.importRemoteDevices();

        return {
            unsupportedDevices: this.unsupportedDevices,
            alreadyExistingConfiguration: this.alreadyExistingConfiguration,
            insertedDevices: this.insertedDevices,
        };
    }

    async startFromUploadedFiles(lparPath?: string, lpar_passphrase?: string, storPath?: string, stor_passphrase?: string): Promise<ImportResult> {
        if (lparPath) {
            this.lparType = {
                url: "",
                username: "",
                password: "",
                passphrase: lpar_passphrase,
                type: "lpar",
                fileName: lparPath,
                path: lparPath
            }
            this.doLpar = true;
        }

        if (storPath) {
            this.storType = {
                url: "",
                username: "",
                password: "",
                passphrase: stor_passphrase,
                type: "stor",
                fileName: storPath,
                path: storPath
            }
            this.doStor = true;
        }

        await this.importRemoteDevices();

        return {
            unsupportedDevices: this.unsupportedDevices,
            alreadyExistingConfiguration: this.alreadyExistingConfiguration,
            insertedDevices: this.insertedDevices,
        };
    }

    //depreceated
    async gatherAuth(type: "stor" | "lpar", rl: rl.Interface): Promise<ImportAuth> {

        const url: string = await new Promise(resolve => {
            rl.question(`Type the url adress where your file is located\n`, resolve);
        });

        const username: string = await new Promise(resolve => {
            rl.question(`Type the username of your ${type}2rrd account\n`, resolve);
        });

        const password: string = await new Promise(resolve => {
            rl.question(`Type the password of your ${type}2rrd account\n`, resolve);
        });

        const passphrase: string = await new Promise(resolve => {
            rl.question(`Type the passphrase you used to encrypt your ${type}2rrd configuration file\n`, resolve);
        });

        return {
            url: url,
            username: username,
            password: password,
            type: type,
            passphrase: passphrase,
            fileName: ""
        };
    }

    async gatherInformation() {

        let rlInterface = rl.createInterface({ input: process.stdin, output: process.stdout });

        const typeChoice: string = (<string>await new Promise(resolve => {
            rlInterface.question("Do you want to import devices from both LPAR2RRD and STOR2RRD or only from one?: [BOTH / LPAR / STOR]\n", resolve)
        })).toUpperCase();

        if (typeChoice !== "STOR" && typeChoice !== "LPAR" && typeChoice !== "BOTH") {
            console.log(`Your choice [ ${typeChoice} ] is not one of the valid choices: [BOTH / LPAR / STOR]`);
            console.log("Exiting import");
            return;
        }

        if (typeChoice === "STOR" || typeChoice === "BOTH") {
            this.storType = await this.gatherAuth("stor", rlInterface);
            this.doStor = true;
        }

        if (typeChoice === "LPAR" || typeChoice === "BOTH") {
            this.lparType = await this.gatherAuth("lpar", rlInterface);
            this.doLpar = true;
        }

        await this.importRemoteDevices();
    }
}

function decodeChars(inBytes, inIndex, outBytes, outIndex) {

    let c1 = inBytes[inIndex].charCodeAt(0);
    let c2 = inBytes[inIndex + 1].charCodeAt(0);
    let c3 = inBytes[inIndex + 2].charCodeAt(0);
    let c4 = inBytes[inIndex + 3].charCodeAt(0);

    let b1 = (c1 - 32 & 0x3F) << 2 | (c2 - 32 & 0x3F) >> 4;
    let b2 = (c2 - 32 & 0x3F) << 4 | (c3 - 32 & 0x3F) >> 2;
    let b3 = (c3 - 32 & 0x3F) << 6 | c4 - 32 & 0x3F;

    outBytes[outIndex] = String.fromCharCode(b1 & 0xFF);
    if (b2 & 0xFF) {
        outBytes[outIndex + 1] = String.fromCharCode(b2 & 0xFF);
    }
    if (b3 & 0xFF) {
        outBytes[outIndex + 2] = String.fromCharCode(b3 & 0xFF);
    }
}

function reveal(inString: string) {
    if (typeof inString === "boolean" && inString === true) return "!EXISTS!";
    if (!inString || inString === "null") {
        return "";
    }
    let outString = Buffer.from(inString, "base64").toString();
    let stop = false;
    let inIndex = 0;
    let outIndex = 0;
    let totalLen = 0;

    let inBytes = outString.split("");
    let buffLen = inBytes.length;
    let outBytes = new Array(buffLen);

    do {
        if (inIndex < buffLen) {
            let n = inBytes[inIndex].charCodeAt(0) - 32 & 0x3F;

            ++inIndex;

            if (n > 45) {
                throw 'Invalid Data';
            }

            if (n < 45) {
                stop = true;
            }

            totalLen += n;

            while (n > 0) {
                decodeChars(inBytes, inIndex, outBytes, outIndex);
                outIndex += 3;
                inIndex += 4;
                n -= 3;
            }

            ++inIndex;
        } else {
            stop = true;
        }
    } while (!stop);

    return outBytes.join("").trim();
}

/*const importer = new DeviceImporter();
importer.init().then(() => {
    importer.gatherInformation().then(() => exit());
})*/

type PROTO = "http" | "https" | "unknown";

export class ConfigurationDownloadDecoder {

    static TMP_PATH = resolve("./files/tmp");

    private decodedFilePath: string = "";
    private encodedFilePath: string = "";
    private proto: PROTO;
    private fileType: string = "gpg";

    constructor(
        private url: string,
        private username: string,
        private password: string,
        private passphrase: string,
        private type: string,
        private fileName: string
    ) {

        this.passphrase = this.sanitizeForShell(passphrase);
        this.type = this.sanitizeForShell(type);
        this.proto = this.parseUrl();
        this.fileType = fileName.split(".").at(-1);

        if (!existsSync(ConfigurationDownloadDecoder.TMP_PATH)) {
            mkdirSync(ConfigurationDownloadDecoder.TMP_PATH, { recursive: true });
        }
    }

    private sanitizeForShell(input: string) {
        return input.replace(/[^a-zA-Z0-9_\-\.]/g, ''); // Whitelist safe chars only
    }

    private isUrlHttp(): boolean {
        return this.url.slice(0, 4) === "http";
    }

    private parseUrl(): PROTO {
        let proto: PROTO = "unknown";
        if (this.isUrlHttp()) {
            proto = this.url[4] === "s" ? "https" : "http";
        }

        let urlArray = this.url.split("/?");
        this.url = urlArray[0];
        this.url = this.url[this.url.length - 1] === "/" ? this.url + this.fileName : this.url + "/" + this.fileName;
        return proto;
    }

    private async get(stream: WriteStream, proto: PROTO) {
        const fullURL = this.proto !== "unknown" ? this.url : `${proto}://${this.url}`;

        return (await new RequestBuilder<any, any>((proto === "unknown" || proto === "http" ? "http" : "https") as PROTOCOL, fullURL, RequestMethod.GET)
            .addAgent()
            .setHeaders({ Authorization: "Basic " + btoa(`${this.username}:${this.password}`) })
            .setStream(stream)
            .setRequestTimeout(10000)
            .processRequest()).statusCode;
    }

    private async httpsOrHttp(): Promise<number> {

        const stream = createWriteStream(ConfigurationDownloadDecoder.TMP_PATH + `/${this.type}_01.${this.fileType}`);
        try {
            if (this.proto === "http") {
                throw new Error("http one");
            }
            const ret = await this.get(stream, "https");
            if (!stream.closed) {
                stream.close();
            }
            return ret;
        } catch (error) {
            let err;
            if (error.statusCode) {
                err = error.statusCode;
            } else {
                err = error;
            }
            try {
                if (this.proto !== "http") {
                    console.log(err);
                    console.error("Failed import when using https. Status code: " + err);
                    throw err;
                }
                if (!stream.closed) {
                    stream.close();
                }
                this.cleanUp();
                const newStream = createWriteStream(ConfigurationDownloadDecoder.TMP_PATH + `/${this.type}_01.${this.fileType}`);
                const ret = await this.get(newStream, "http");
                if (!newStream.closed) {
                    newStream.close();
                }
                return ret;
            } catch (err) {
                let secErr;
                if (err.statusCode) {
                    secErr = err.statusCode;
                } else {
                    secErr = err;
                }
                console.error("Failed import when using " + this.proto + ". Status code: " + secErr);
                if (secErr === HttpStatus.NOT_FOUND) {
                    throw new XormonException(
                        "Wrong url address for configuration file or file was already deleted",
                        HttpStatus.NOT_FOUND
                    );
                }
                if (secErr === HttpStatus.UNAUTHORIZED) {
                    throw new XormonException(
                        "Wrong credentials",
                        HttpStatus.UNAUTHORIZED
                    );
                }
                if (secErr === HttpStatus.REQUEST_TIMEOUT) {
                    throw new XormonException(
                        "Connection timed out",
                        HttpStatus.REQUEST_TIMEOUT
                    );
                }

                throw new XormonException(
                    secErr,
                    HttpStatus.INTERNAL_SERVER_ERROR
                );
            }
        }

    }

    private async downloadFile() {

        const status = await this.httpsOrHttp();

        if (status === HttpStatus.NOT_FOUND) {
            throw new XormonException(
                "Wrong url address for configuration file or file was already deleted",
                HttpStatus.NOT_FOUND
            );
        }
        else if (status === HttpStatus.UNAUTHORIZED) {
            throw new XormonException(
                "Wrong credentials",
                HttpStatus.UNAUTHORIZED
            );
        }
        else if (status === HttpStatus.REQUEST_TIMEOUT) {
            throw new XormonException(
                "Request timed out",
                HttpStatus.UNAUTHORIZED
            );
        } else if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
            throw new XormonException(
                "Server error",
                HttpStatus.UNAUTHORIZED
            );
        }


        return ConfigurationDownloadDecoder.TMP_PATH + `/${this.type}_01.${this.fileType}`;
    }

    async cleanUp() {
        if (existsSync(this.encodedFilePath)) {
            await unlink(this.encodedFilePath);
        }
        if (existsSync(this.decodedFilePath)) {
            await unlink(this.decodedFilePath);
        }
    }

    async decodeFile(filePath?: string) {

        filePath = filePath ? filePath : await this.downloadFile();
        if (this.fileType === "gpg") {
            spawnSync(`gpg --passphrase-fd 0 --batch --ignore-mdc-error -d -o ${ConfigurationDownloadDecoder.TMP_PATH}/${this.type}.json ${filePath}`, {
                input: this.passphrase,
                encoding: 'utf-8',
                shell: true
            });
            this.encodedFilePath = filePath;
            this.decodedFilePath = `${ConfigurationDownloadDecoder.TMP_PATH}/${this.type}.json`;
        }
        else {
            this.decodedFilePath = filePath;
        }

        let configurationsJSON = JSON.parse(readFileSync(this.decodedFilePath).toString());
        await this.cleanUp();

        return configurationsJSON;
    }

}
