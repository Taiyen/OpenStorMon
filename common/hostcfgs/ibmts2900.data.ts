import { SnmpStorageDeviceProps, SnmpStorageDeviceDescription, IHostcfgDataDescription } from "./deviceProps";

/**
 * IBM TS2900 uses standard SNMP properties
 * Extends SnmpStorageDeviceProps for SNMP v2c communication
 */
export class TS2900Props extends SnmpStorageDeviceProps {
}

export const TS2900DataDescription: IHostcfgDataDescription = {
  ...SnmpStorageDeviceDescription
};
