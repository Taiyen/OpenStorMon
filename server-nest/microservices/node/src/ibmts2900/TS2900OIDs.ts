/**
 * IBM TS2900 SNMP OID Definitions
 * Based on IBM 3572-TL MIB (TS2900 Tape Library)
 * Base OID: 1.3.6.1.4.1.2.6.219
 */

export class TS2900OIDs {
  // Base OID for IBM 3572-TL (TS2900)
  static readonly BASE = '1.3.6.1.4.1.2.6.219';

  // Device Information OIDs (.2.1.1.x.0)
  static readonly DEVICE_REVISION = `${TS2900OIDs.BASE}.2.5.0`;           // MIB revision
  static readonly DEVICE_UNIT_NUMBER = `${TS2900OIDs.BASE}.2.1.1.1.0`;   // Unit number
  static readonly DEVICE_UNIT_TIME = `${TS2900OIDs.BASE}.2.1.1.2.0`;     // Unit time
  static readonly DEVICE_SYSTEM_NAME = `${TS2900OIDs.BASE}.2.1.1.3.0`;   // System name
  static readonly DEVICE_UNIT_NAME = `${TS2900OIDs.BASE}.2.1.1.6.0`;     // Unit name
  static readonly DEVICE_SERIAL = `${TS2900OIDs.BASE}.2.1.1.7.0`;        // Serial number
  static readonly DEVICE_FIRMWARE = `${TS2900OIDs.BASE}.2.1.1.8.0`;      // Firmware revision
  static readonly DEVICE_BUS_INFO = `${TS2900OIDs.BASE}.2.1.1.9.0`;      // Bus info
  static readonly DEVICE_SCSI_ID = `${TS2900OIDs.BASE}.2.1.1.10.0`;      // SCSI ID

  // Controller Status Table OIDs (.2.2.1.1.x.1)
  static readonly CONTROLLER_TABLE = `${TS2900OIDs.BASE}.2.2.1`;
  static readonly CONTROLLER_POWER_STATUS = `${TS2900OIDs.BASE}.2.2.1.1.2.1`;   // Power status
  static readonly CONTROLLER_MAGAZINE_STATE = `${TS2900OIDs.BASE}.2.2.1.1.3.1`; // Magazine state
  static readonly CONTROLLER_MAGAZINE_STATUS = `${TS2900OIDs.BASE}.2.2.1.1.4.1`; // Magazine status
  static readonly CONTROLLER_IE_STATE = `${TS2900OIDs.BASE}.2.2.1.1.5.1`;       // IE state
  static readonly CONTROLLER_ROBOT_STATUS = `${TS2900OIDs.BASE}.2.2.1.1.6.1`;   // Robot status
  static readonly CONTROLLER_STATE = `${TS2900OIDs.BASE}.2.2.1.1.7.1`;          // Controller state
  static readonly CONTROLLER_STATUS = `${TS2900OIDs.BASE}.2.2.1.1.8.1`;         // Controller status

  // Drive Info Table OIDs (.2.1.2)
  static readonly DRIVE_INFO_TABLE = `${TS2900OIDs.BASE}.2.1.2`;

  // Drive Status Table OIDs (.2.2.2.1.x)
  static readonly DRIVE_STATUS_TABLE = `${TS2900OIDs.BASE}.2.2.2`;
  static readonly DRIVE_STATE = `${TS2900OIDs.BASE}.2.2.2.1.2`;    // Drive state (index needed)
  static readonly DRIVE_STATUS = `${TS2900OIDs.BASE}.2.2.2.1.3`;   // Drive status (index needed)

  // Slot Information OIDs (.2.1.3.x)
  static readonly SLOT_MAX_USER_SLOTS = `${TS2900OIDs.BASE}.2.1.3.1.0`;  // Max user slots
  static readonly SLOT_MAX_MAGAZINES = `${TS2900OIDs.BASE}.2.1.3.2.0`;   // Max magazines
  static readonly SLOT_IE_SLOT_NUMBER = `${TS2900OIDs.BASE}.2.1.3.3.0`;  // IE slot number

  // Slot Table OIDs (.2.1.3.4.1.x)
  static readonly SLOT_TABLE = `${TS2900OIDs.BASE}.2.1.3.4`;
  static readonly SLOT_TYPE = `${TS2900OIDs.BASE}.2.1.3.4.1.2`;      // Slot type table (1=user, 4=drive)
  static readonly SLOT_BARCODE = `${TS2900OIDs.BASE}.2.1.3.4.1.3`;   // Slot barcode table

  // Event Log OIDs (.2.3.1.x)
  static readonly EVENT_TABLE = `${TS2900OIDs.BASE}.2.3.1`;
  static readonly EVENT_UNIT_ID = `${TS2900OIDs.BASE}.2.3.1.2`;      // Event unit IDs
  static readonly EVENT_ID = `${TS2900OIDs.BASE}.2.3.1.3`;           // Event IDs
  static readonly EVENT_TIME = `${TS2900OIDs.BASE}.2.3.1.4`;         // Event times
  static readonly EVENT_TYPE = `${TS2900OIDs.BASE}.2.3.1.5`;         // Event types
  static readonly EVENT_DESCRIPTION = `${TS2900OIDs.BASE}.2.3.1.6`;  // Event descriptions

  // Trap Configuration OIDs (.2.4.x)
  static readonly TRAP_MAX_CLIENTS = `${TS2900OIDs.BASE}.2.4.1.0`;   // Max trap clients
  static readonly TRAP_CURRENT_COUNT = `${TS2900OIDs.BASE}.2.4.2.0`; // Current trap count
  static readonly TRAP_CLIENT_TABLE = `${TS2900OIDs.BASE}.2.4.4`;    // Trap client table

  // Standard SNMP System OIDs (for basic info)
  static readonly SYSTEM_DESCRIPTION = '1.3.6.1.2.1.1.1.0';   // sysDescr
  static readonly SYSTEM_UPTIME = '1.3.6.1.2.1.1.3.0';        // sysUpTime
  static readonly SYSTEM_CONTACT = '1.3.6.1.2.1.1.4.0';       // sysContact
  static readonly SYSTEM_NAME = '1.3.6.1.2.1.1.5.0';          // sysName
  static readonly SYSTEM_LOCATION = '1.3.6.1.2.1.1.6.0';      // sysLocation

  /**
   * Get drive state OID for specific index
   */
  static getDriveStateOID(index: number): string {
    return `${TS2900OIDs.DRIVE_STATE}.${index}`;
  }

  /**
   * Get drive status OID for specific index
   */
  static getDriveStatusOID(index: number): string {
    return `${TS2900OIDs.DRIVE_STATUS}.${index}`;
  }

  /**
   * Get slot type OID for specific index
   */
  static getSlotTypeOID(index: number): string {
    return `${TS2900OIDs.SLOT_TYPE}.${index}`;
  }

  /**
   * Get slot barcode OID for specific index
   */
  static getSlotBarcodeOID(index: number): string {
    return `${TS2900OIDs.SLOT_BARCODE}.${index}`;
  }
}

