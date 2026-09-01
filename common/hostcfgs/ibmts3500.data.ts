import { SnmpStorageDeviceProps, SnmpStorageDeviceDescription, IHostcfgDataDescription } from "./deviceProps";

/**
 * IBM TS3500 uses standard SNMP properties
 * Extends SnmpStorageDeviceProps for SNMP v2c communication
 * Supports TS3k and TS3500 series tape libraries
 */
export class TS3500Props extends SnmpStorageDeviceProps {
}

export const TS3500DataDescription: IHostcfgDataDescription = {
  ...SnmpStorageDeviceDescription
};

