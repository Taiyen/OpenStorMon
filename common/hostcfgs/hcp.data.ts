import { ArrayItemType, DefaultValue, EnumType, Required, Unrequired } from "@resolve/hostcfg.metadata";
import { IHostcfgDataDescription, OldRestDeviceProps, OldSnmpDeviceProps, RestDeviceProps, SnmpStorageDeviceDescription, SnmpStorageDeviceProps } from "./deviceProps";
import { SnmpAuthProto, SnmpLevel, SnmpPrivProto, SnmpVersion } from "./hostcfgData.types";

export class Tenant {
    @Required
    alias: string = undefined;
    @Required
    host: string = undefined;
    @Required
    username: string = undefined;
    @Required
    password: string = undefined;
}

export class HcpProps extends RestDeviceProps implements SnmpStorageDeviceProps {

    @Required
    @ArrayItemType(Tenant)
    tenants: Tenant[] = [];
    @Required
    snmpHost: string = undefined;
    @Required
    @DefaultValue(161)
    snmpPort: number = 161;
    @Required
    @EnumType(SnmpVersion)
    @DefaultValue(SnmpVersion.SNMPv2c)
    snmpVersion: SnmpVersion = SnmpVersion.SNMPv2c;
    @Required
    @DefaultValue("public")
    snmpCommunity: string = 'public';
    @Unrequired
    snmpSecUser: string = undefined;
    @Unrequired
    @EnumType(SnmpLevel)
    @DefaultValue(SnmpLevel.NOAUTH_NOPRIV)
    snmpSecLevel: SnmpLevel = SnmpLevel.NOAUTH_NOPRIV;
    @Unrequired
    @EnumType(SnmpPrivProto)
    @DefaultValue(SnmpPrivProto.AES)
    snmpPrivProtocol: SnmpPrivProto = SnmpPrivProto.AES;
    @Unrequired
    @EnumType(SnmpAuthProto)
    @DefaultValue(SnmpAuthProto.SHA)
    snmpAuthProtocol: SnmpAuthProto = SnmpAuthProto.SHA;
    @Unrequired
    snmpPrivPassword: string = undefined;
    @Unrequired
    snmpAuthPassword: string = undefined;
    @Unrequired
    snmpContextName: string = undefined;

}

export class HcpOldProps extends OldRestDeviceProps implements OldSnmpDeviceProps {
    "snmp-priv-protocol": string;
    "snmp-auth-pass": string;
    "snmp-version": string;
    "snmp-port": string;
    "snmp-priv-pass": string;
    "snmp-user": string;
    "snmp-host": string;
    "snmp-community": string;
    "fabric": string;
    "snmp-context": string;
    "tenant": Tenant[];
    "snmp-sec-level": string;
}

export const HcpDataDescription: IHostcfgDataDescription = {
    tenants: {
        required: true,
        type: "format[]",
        description: "Array of tenants",
        format: {
            alias: {
                required: true,
                type: "string",
            },
            host: {
                required: true,
                type: "string",
            },
            username: {
                required: true,
                type: "string",
            },
            password: {
                required: true,
                type: "string",
            }
        }
    },
    ...SnmpStorageDeviceDescription
}