/**
 * IBM TS3500 SNMP OID Definitions
 * Based on IBM TS3500 and SNIA-SML MIBs
 *
 * Primary MIB bases:
 * 1. IBM Automation Query (.257): Primary source for drives, frames, library config
 * 2. SNIA-SML Standard (.14851): Standard health status, chassis, media locations, FC ports
 * 
 * Deprecated:
 * - IBM Proprietary MIB (.182): May be empty on some devices, DO NOT USE
 */

export class TS3500OIDs {
  // =====================================================
  // IBM Proprietary MIB (.182) - DEPRECATED
  // DO NOT USE - This table is often empty on TS3500 devices
  // Use IBM Automation MIB (.257) instead
  // =====================================================
  // Kept for reference only - removed from bulk walk operations

  // =====================================================
  // IBM Automation Query MIB (.257.1) - PRIMARY SOURCE
  // =====================================================
  static readonly IBM_AUTO_BASE = '1.3.6.1.4.1.2.6.257.1';

  // Library Configuration Scalars (.2.1.1.X.0)
  static readonly LIB_FRAMES = `${TS3500OIDs.IBM_AUTO_BASE}.2.1.1.1.0`;        // Number of frames (chassis)
  static readonly LIB_LOGICAL_LIBS = `${TS3500OIDs.IBM_AUTO_BASE}.2.1.1.2.0`;  // Number of logical libraries
  static readonly LIB_COLUMNS = `${TS3500OIDs.IBM_AUTO_BASE}.2.1.1.3.0`;       // Number of storage slots
  static readonly LIB_DRIVES = `${TS3500OIDs.IBM_AUTO_BASE}.2.1.1.4.0`;        // Number of drive SLOTS (capacity, not installed)
  static readonly LIB_IE_STATIONS = `${TS3500OIDs.IBM_AUTO_BASE}.2.1.1.5.0`;   // Number of Import/Export Elements
  static readonly LIB_VIO_ENABLED = `${TS3500OIDs.IBM_AUTO_BASE}.2.1.1.6.0`;   // Virtual IO enabled
  static readonly LIB_ENCRYPTION = `${TS3500OIDs.IBM_AUTO_BASE}.2.1.1.7.0`;    // LTO Encryption licensed
  static readonly LIB_PATH_FAILOVER = `${TS3500OIDs.IBM_AUTO_BASE}.2.1.1.8.0`; // Path Failover licensed

  // Chassis/Frame Extended Configuration Table (.3.2.1.X.{idx}) - Frame/Chassis data
  // NOTE: These are FRAME/CHASSIS configuration data, NOT FC ports!
  static readonly FRAME_EXTENDED_TABLE = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1`;
  static readonly FRAME_EXTENDED_INDEX = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.1`;   // chassis-Index
  static readonly FRAME_TYPE = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.2`;             // chassis-Type (1=lto, 2=jaguar)
  static readonly FRAME_PS1_STATUS = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.3`;       // chassis-PS1Status
  static readonly FRAME_PS2_STATUS = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.4`;       // chassis-PS2Status
  static readonly FRAME_NUM_DRIVES = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.5`;       // chassis-NumberofInstalledDrives
  static readonly FRAME_IO_TYPE = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.6`;          // chassis-IOType
  static readonly FRAME_IO_LOCATIONS = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.7`;     // chassis-NumofIOLocations
  static readonly FRAME_LICENSED_CAP = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.8`;     // chassis-LicensedCap
  static readonly FRAME_SERIAL = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.9`;           // chassis-SerialNumber
  static readonly FRAME_GROUP_WWNN = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.10`;      // chassis-GroupWWNN (Frame identifier, NOT FC port!)
  static readonly FRAME_MAX_AVAIL_CAP = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.11`;   // chassis-MaxAvailCap
  static readonly FRAME_PORTA_ETH_ENABLED = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.12`; // Ethernet Port A Enabled
  static readonly FRAME_PORTA_ETH_IP = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.13`;    // Ethernet Port A IP
  static readonly FRAME_PORTA_ETH_GW = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.14`;    // Ethernet Port A Gateway
  static readonly FRAME_PORTA_ETH_MASK = `${TS3500OIDs.IBM_AUTO_BASE}.3.2.1.15`;  // Ethernet Port A Netmask

  // Frame/Chassis Basic Table (.4.2.1.X.{idx})
  // NOTE: MIB group name is "logicallibraryGroup" but actual data contains frame/chassis configuration
  // This table contains basic frame info (name, slot ranges) - for extended info use FRAME_EXTENDED_TABLE (.3.2.1)
  static readonly FRAME_TABLE = `${TS3500OIDs.IBM_AUTO_BASE}.4.2.1`;
  static readonly FRAME_INDEX = `${TS3500OIDs.IBM_AUTO_BASE}.4.2.1.1`;         // Frame index
  static readonly FRAME_SLOT_START = `${TS3500OIDs.IBM_AUTO_BASE}.4.2.1.6`;    // Slot range start
  static readonly FRAME_SLOT_END = `${TS3500OIDs.IBM_AUTO_BASE}.4.2.1.7`;      // Slot range end
  static readonly FRAME_PS1_STATUS_BASIC = `${TS3500OIDs.IBM_AUTO_BASE}.4.2.1.8`;    // Power supply 1 status (from basic table)
  static readonly FRAME_PS2_STATUS_BASIC = `${TS3500OIDs.IBM_AUTO_BASE}.4.2.1.9`;    // Power supply 2 status (from basic table)
  static readonly FRAME_NAME = `${TS3500OIDs.IBM_AUTO_BASE}.4.2.1.13`;         // Frame name

  // Drive Configuration Table (.5.2.1.X.{idx}) - PRIMARY SOURCE for drive data
  // This table contains ALL drive configuration including FC ports
  // WARNING: Extended FC port data (.19-.26 including WWPNs) may not exist on 3592 enterprise drives!
  // Fallback strategy: If extended data missing, use basic data only
  static readonly DRIVE_CONFIG_TABLE = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1`;
  static readonly DRIVE_INDEX = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.1`;               // Drive Table Index

  // Basic Drive Properties (always available on all drive types)
  static readonly DRIVE_FRAME_IDX = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.2`;           // Drive Frame Index
  static readonly DRIVE_COLUMN_IDX = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.3`;          // Drive Column Index
  static readonly DRIVE_ROW_IDX = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.4`;             // Drive Row Index
  static readonly DRIVE_LOGICAL_LIB = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.5`;         // Drive Logical Library
  static readonly DRIVE_VEA = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.6`;                 // Drive Virtual Element Address
  static readonly DRIVE_INSTALLED = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.7`;           // Drive Installed (1=true, 2=false)
  static readonly DRIVE_IS_CONTROL_PATH = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.8`;     // Is Control Path Drive (1=true, 2=false)
  static readonly DRIVE_TYPE = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.9`;                // Drive Type (1=lto, 2=jaguar/3592)
  static readonly DRIVE_GENERATION = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.10`;         // Drive Generation

  // Basic FC Port Properties (always available on all drive types)
  static readonly DRIVE_PORT0_ID = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.11`;           // Port 0 ID
  static readonly DRIVE_PORT1_ID = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.12`;           // Port 1 ID
  static readonly DRIVE_PORT0_STATE = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.13`;        // Port 0 Signal State (1=nolight, 2=lightdetected, 3=unknown)
  static readonly DRIVE_PORT1_STATE = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.14`;        // Port 1 Signal State
  static readonly DRIVE_PORT0_SPEED_SET = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.15`;    // Port 0 Set Speed (configured)
  static readonly DRIVE_PORT1_SPEED_SET = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.16`;    // Port 1 Set Speed
  static readonly DRIVE_PORT0_TOPOLOGY_SET = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.17`; // Port 0 Set Topology (configured)
  static readonly DRIVE_PORT1_TOPOLOGY_SET = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.18`; // Port 1 Set Topology

  // Extended FC Port Properties (may NOT exist on 3592 drives - use fallback)
  static readonly DRIVE_PORT0_SPEED_ACTUAL = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.19`; // Port 0 Actual Speed (actual operating)
  static readonly DRIVE_PORT1_SPEED_ACTUAL = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.20`; // Port 1 Actual Speed
  static readonly DRIVE_PORT0_TOPOLOGY_ACTUAL = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.21`; // Port 0 Actual Topology (1=L, 2=N, 3=unknown, 4=notApplicable)
  static readonly DRIVE_PORT1_TOPOLOGY_ACTUAL = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.22`; // Port 1 Actual Topology
  static readonly DRIVE_REVISION_LEVEL = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.23`;     // Drive Revision Level
  static readonly DRIVE_PORT0_WWPN = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.24`;         // Port 0 WWPN (may not exist on 3592)
  static readonly DRIVE_PORT1_WWPN = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.25`;         // Port 1 WWPN (may not exist on 3592)
  static readonly DRIVE_WWN = `${TS3500OIDs.IBM_AUTO_BASE}.5.2.1.26`;                // Drive WWN (may not exist on 3592)

  // =====================================================
  // SNIA-SML Standard MIB (.14851.3.1) - Health Status & Standard Data
  // =====================================================
  static readonly SNIA_BASE = '1.3.6.1.4.1.14851.3.1';

  // Product Group (.3) - Library Product Information
  static readonly PRODUCT_NAME = `${TS3500OIDs.SNIA_BASE}.3.1`;                // Product name
  static readonly PRODUCT_ID = `${TS3500OIDs.SNIA_BASE}.3.2`;                  // Product identifying number (serial)
  static readonly PRODUCT_VENDOR = `${TS3500OIDs.SNIA_BASE}.3.3`;              // Vendor name
  static readonly PRODUCT_VERSION = `${TS3500OIDs.SNIA_BASE}.3.4`;             // Product version
  static readonly PRODUCT_ELEMENT_NAME = `${TS3500OIDs.SNIA_BASE}.3.5`;        // Product element name

  // Chassis Group (.4) - Main Chassis Information
  static readonly CHASSIS_MANUFACTURER = `${TS3500OIDs.SNIA_BASE}.4.1`;        // Chassis manufacturer
  static readonly CHASSIS_MODEL = `${TS3500OIDs.SNIA_BASE}.4.2`;               // Chassis model
  static readonly CHASSIS_SERIAL = `${TS3500OIDs.SNIA_BASE}.4.3`;              // Chassis serial number
  static readonly CHASSIS_LOCK_PRESENT = `${TS3500OIDs.SNIA_BASE}.4.4`;        // Lock present (0=unknown, 1=true, 2=false)
  static readonly CHASSIS_SECURITY_BREACH = `${TS3500OIDs.SNIA_BASE}.4.5`;     // Security breach status
  static readonly CHASSIS_IS_LOCKED = `${TS3500OIDs.SNIA_BASE}.4.6`;           // Chassis is locked
  static readonly CHASSIS_TAG = `${TS3500OIDs.SNIA_BASE}.4.7`;                 // Chassis tag
  static readonly CHASSIS_ELEMENT_NAME = `${TS3500OIDs.SNIA_BASE}.4.8`;        // Chassis element name
  static readonly NUM_SUB_CHASSIS = `${TS3500OIDs.SNIA_BASE}.4.9`;             // Number of sub-chassis (frames)

  // SubChassis Table (.4.10.1.X.{idx}) - Individual Frames
  static readonly SUB_CHASSIS_TABLE = `${TS3500OIDs.SNIA_BASE}.4.10.1`;
  static readonly SUB_CHASSIS_INDEX = `${TS3500OIDs.SNIA_BASE}.4.10.1.1`;      // SubChassis index
  static readonly SUB_CHASSIS_MANUFACTURER = `${TS3500OIDs.SNIA_BASE}.4.10.1.2`; // SubChassis manufacturer
  static readonly SUB_CHASSIS_MODEL = `${TS3500OIDs.SNIA_BASE}.4.10.1.3`;      // SubChassis model
  static readonly SUB_CHASSIS_SERIAL = `${TS3500OIDs.SNIA_BASE}.4.10.1.4`;     // SubChassis serial number
  static readonly SUB_CHASSIS_LOCK_PRESENT = `${TS3500OIDs.SNIA_BASE}.4.10.1.5`; // Lock present
  static readonly SUB_CHASSIS_SECURITY_BREACH = `${TS3500OIDs.SNIA_BASE}.4.10.1.6`; // Security breach
  static readonly SUB_CHASSIS_IS_LOCKED = `${TS3500OIDs.SNIA_BASE}.4.10.1.7`;  // Is locked
  static readonly SUB_CHASSIS_TAG = `${TS3500OIDs.SNIA_BASE}.4.10.1.8`;        // SubChassis tag
  static readonly SUB_CHASSIS_ELEMENT_NAME = `${TS3500OIDs.SNIA_BASE}.4.10.1.9`; // Element name
  static readonly SUB_CHASSIS_OPER_STATUS = `${TS3500OIDs.SNIA_BASE}.4.10.1.10`; // Operational status
  static readonly SUB_CHASSIS_PACKAGE_TYPE = `${TS3500OIDs.SNIA_BASE}.4.10.1.11`; // Package type

  // Media Access Device Group (.6) - Tape Drives
  static readonly NUM_MEDIA_ACCESS_DEVICES = `${TS3500OIDs.SNIA_BASE}.6.1.0`;  // Number of media access devices (scalar, needs .0)

  // Media Access Device Table (.6.2.1.X.{idx})
  static readonly MEDIA_ACCESS_DEVICE_TABLE = `${TS3500OIDs.SNIA_BASE}.6.2.1`;
  static readonly MEDIA_ACCESS_DEVICE_INDEX = `${TS3500OIDs.SNIA_BASE}.6.2.1.1`; // Device index
  static readonly MEDIA_ACCESS_DEVICE_OBJECT_TYPE = `${TS3500OIDs.SNIA_BASE}.6.2.1.2`; // Object type (3=tapeDrive)
  static readonly MEDIA_ACCESS_DEVICE_AVAILABILITY = `${TS3500OIDs.SNIA_BASE}.6.2.1.5`; // Availability status
  static readonly MEDIA_ACCESS_DEVICE_NEEDS_CLEANING = `${TS3500OIDs.SNIA_BASE}.6.2.1.6`; // Needs cleaning
  static readonly MEDIA_ACCESS_DEVICE_MOUNT_COUNT = `${TS3500OIDs.SNIA_BASE}.6.2.1.7`; // Mount count
  static readonly MEDIA_ACCESS_DEVICE_ID = `${TS3500OIDs.SNIA_BASE}.6.2.1.8`;  // Device ID
  static readonly MEDIA_ACCESS_DEVICE_POWER_ON_HOURS = `${TS3500OIDs.SNIA_BASE}.6.2.1.9`; // Power on hours
  static readonly MEDIA_ACCESS_DEVICE_TOTAL_POWER_ON_HOURS = `${TS3500OIDs.SNIA_BASE}.6.2.1.10`; // Total power on hours
  static readonly MEDIA_ACCESS_DEVICE_OPER_STATUS = `${TS3500OIDs.SNIA_BASE}.6.2.1.11`; // Operational status
  static readonly MEDIA_ACCESS_DEVICE_STORAGE_LOC_IDX = `${TS3500OIDs.SNIA_BASE}.6.2.1.12`; // Storage location index
  static readonly MEDIA_ACCESS_DEVICE_SOFTWARE_ELEMENT_IDX = `${TS3500OIDs.SNIA_BASE}.6.2.1.13`; // Software element index

  // Changer Device Group (.11) - Logical Libraries (Partitions)
  // IMPORTANT: In TS3500 SNMP/SNIA terminology:
  // - changerDevice = Logical Library (partition) with allocated resources
  // - NOT a physical medium changer/robot (those are internal, not exposed via SNMP)
  // - Each changerDevice represents a partition with allocated drives and slots
  // - Operational status includes medium changer (robot) health for that partition
  static readonly NUM_CHANGERS = `${TS3500OIDs.SNIA_BASE}.11.1.0`;             // Number of logical libraries (partitions) (scalar, needs .0)

  // Changer Device Table (.11.2.1.X.{idx})
  static readonly CHANGER_TABLE = `${TS3500OIDs.SNIA_BASE}.11.2.1`;
  static readonly CHANGER_INDEX = `${TS3500OIDs.SNIA_BASE}.11.2.1.1`;          // Logical library index
  static readonly CHANGER_DEVICE_ID = `${TS3500OIDs.SNIA_BASE}.11.2.1.2`;      // DeviceID (WWNN)
  static readonly CHANGER_MEDIA_FLIP = `${TS3500OIDs.SNIA_BASE}.11.2.1.3`;     // MediaFlipSupported (1=true, 2=false)
  static readonly CHANGER_ELEMENT_NAME = `${TS3500OIDs.SNIA_BASE}.11.2.1.4`;   // Element name
  static readonly CHANGER_CAPTION = `${TS3500OIDs.SNIA_BASE}.11.2.1.5`;        // Caption (short name)
  static readonly CHANGER_DESCRIPTION = `${TS3500OIDs.SNIA_BASE}.11.2.1.6`;    // Description (includes resource allocation)
  static readonly CHANGER_AVAILABILITY = `${TS3500OIDs.SNIA_BASE}.11.2.1.8`;   // Availability status
  static readonly CHANGER_OPER_STATUS = `${TS3500OIDs.SNIA_BASE}.11.2.1.9`;    // Operational status (includes medium changer health)
  static readonly CHANGER_STORAGE_LOC_IDX = `${TS3500OIDs.SNIA_BASE}.11.2.1.10`; // Storage location index

  // Storage Media Location Group (.13) - Physical Locations (Slots, Drives, I/E Ports)
  static readonly NUM_STORAGE_LOCATIONS = `${TS3500OIDs.SNIA_BASE}.13.1.0`;    // Number of storage media locations (scalar, needs .0)
  static readonly NUM_PHYSICAL_MEDIAS = `${TS3500OIDs.SNIA_BASE}.13.2.0`;      // Number of physical medias (scalar, needs .0)

  // Storage Media Location Table (.13.3.1.X.{idx})
  static readonly LOCATION_TABLE = `${TS3500OIDs.SNIA_BASE}.13.3.1`;
  static readonly LOC_INDEX = `${TS3500OIDs.SNIA_BASE}.13.3.1.1`;              // Location index
  static readonly LOC_TAG = `${TS3500OIDs.SNIA_BASE}.13.3.1.2`;                // Location tag
  static readonly LOC_TYPE = `${TS3500OIDs.SNIA_BASE}.13.3.1.3`;               // Location type
  static readonly LOC_COORDINATES = `${TS3500OIDs.SNIA_BASE}.13.3.1.4`;        // Location coordinates
  static readonly LOC_MEDIA_TYPES_SUPPORTED = `${TS3500OIDs.SNIA_BASE}.13.3.1.5`; // Supported media types
  static readonly LOC_MEDIA_CAPACITY = `${TS3500OIDs.SNIA_BASE}.13.3.1.6`;     // Media capacity
  static readonly LOC_CHANGER_DEVICE_IDX = `${TS3500OIDs.SNIA_BASE}.13.3.1.7`; // Associated changer device index
  static readonly LOC_MEDIA_PRESENT = `${TS3500OIDs.SNIA_BASE}.13.3.1.10`;     // Physical media present (1=yes, 2=no)
  static readonly LOC_MEDIA_REMOVABLE = `${TS3500OIDs.SNIA_BASE}.13.3.1.11`;   // Media removable
  static readonly LOC_MEDIA_REPLACEABLE = `${TS3500OIDs.SNIA_BASE}.13.3.1.12`; // Media replaceable
  static readonly LOC_MEDIA_HOT_SWAPPABLE = `${TS3500OIDs.SNIA_BASE}.13.3.1.13`; // Media hot swappable
  static readonly LOC_MEDIA_CAPACITY_BYTES = `${TS3500OIDs.SNIA_BASE}.13.3.1.14`; // Media capacity (bytes)
  static readonly LOC_MEDIA_TYPE = `${TS3500OIDs.SNIA_BASE}.13.3.1.15`;        // Physical media type
  static readonly LOC_MEDIA_DESCRIPTION = `${TS3500OIDs.SNIA_BASE}.13.3.1.16`; // Media description
  static readonly LOC_MEDIA_CLEANER = `${TS3500OIDs.SNIA_BASE}.13.3.1.17`;     // Cleaner media
  static readonly LOC_MEDIA_DUAL_SIDED = `${TS3500OIDs.SNIA_BASE}.13.3.1.18`;  // Dual sided media
  static readonly LOC_BARCODE = `${TS3500OIDs.SNIA_BASE}.13.3.1.19`;           // Physical media barcode
  static readonly LOC_MEDIA_TAG = `${TS3500OIDs.SNIA_BASE}.13.3.1.20`;         // Media tag

  // FC Port Group (.15) - Fibre Channel Ports
  static readonly NUM_FC_PORTS = `${TS3500OIDs.SNIA_BASE}.15.1.0`;             // Number of FC ports (scalar, needs .0)

  // FC Port Table (.15.2.1.X.{idx})
  static readonly FC_PORT_TABLE = `${TS3500OIDs.SNIA_BASE}.15.2.1`;
  static readonly FC_PORT_INDEX = `${TS3500OIDs.SNIA_BASE}.15.2.1.1`;          // FC port index
  static readonly FC_PORT_DEVICE_ID = `${TS3500OIDs.SNIA_BASE}.15.2.1.2`;      // FC port device ID
  static readonly FC_PORT_ELEMENT_NAME = `${TS3500OIDs.SNIA_BASE}.15.2.1.3`;   // FC port element name
  static readonly FC_PORT_CAPTION = `${TS3500OIDs.SNIA_BASE}.15.2.1.4`;        // FC port caption
  static readonly FC_PORT_DESCRIPTION = `${TS3500OIDs.SNIA_BASE}.15.2.1.5`;    // FC port description
  static readonly FC_PORT_OPER_STATUS = `${TS3500OIDs.SNIA_BASE}.15.2.1.6`;    // FC port operational status
  static readonly FC_PORT_PERMANENT_ADDRESS = `${TS3500OIDs.SNIA_BASE}.15.2.1.7`; // WWPN (permanent address)
  static readonly FC_PORT_SCSI_PROTOCOL_CONTROLLER_IDX = `${TS3500OIDs.SNIA_BASE}.15.2.1.8`; // SCSI protocol controller index

  // Legacy aliases for backward compatibility
  static readonly DRIVE_ACCESSIBILITY_SNIA = TS3500OIDs.LOC_MEDIA_PRESENT;     // Drive accessibility = media present
  static readonly DRIVE_HEALTH = TS3500OIDs.MEDIA_ACCESS_DEVICE_OPER_STATUS;   // Drive health = device operational status
  static readonly CHASSIS_HEALTH = TS3500OIDs.SUB_CHASSIS_OPER_STATUS;         // Chassis health = subChassis operational status
  // NOTE: "ROBOT_HEALTH" is misleading - changerDevice operational status includes medium changer health
  // but represents the logical library partition, not a standalone robot object
  static readonly ROBOT_HEALTH = TS3500OIDs.CHANGER_OPER_STATUS;               // Changer operational status (includes medium changer health)

  // =====================================================
  // Standard SNMP System OIDs
  // =====================================================
  static readonly SYSTEM_DESCRIPTION = '1.3.6.1.2.1.1.1.0';   // sysDescr
  static readonly SYSTEM_OBJECT_ID = '1.3.6.1.2.1.1.2.0';     // sysObjectID
  static readonly SYSTEM_UPTIME = '1.3.6.1.2.1.1.3.0';        // sysUpTime
  static readonly SYSTEM_CONTACT = '1.3.6.1.2.1.1.4.0';       // sysContact
  static readonly SYSTEM_NAME = '1.3.6.1.2.1.1.5.0';          // sysName
  static readonly SYSTEM_LOCATION = '1.3.6.1.2.1.1.6.0';      // sysLocation

  // =====================================================
  // Helper Functions
  // =====================================================

  /**
   * Get OID with index for table access
   * @param baseOID Base OID string
   * @param index Index number
   * @returns Full OID with index appended
   */
  static getIndexedOID(baseOID: string, index: number): string {
    return `${baseOID}.${index}`;
  }

  /**
   * Parse SNMP table index from OID
   * @param oid Full OID string
   * @returns Index number or null if parse failed
   */
  static parseTableIndex(oid: string): number | null {
    const parts = oid.split('.');
    const lastPart = parts[parts.length - 1];
    const index = parseInt(lastPart, 10);
    return isNaN(index) ? null : index;
  }

  /**
   * Get all OIDs for bulk walk operations
   * Returns recommended OIDs for comprehensive TS3500 monitoring
   */
  static getBulkWalkOIDs(): Array<{ name: string; oid: string; description: string; }> {
    return [
      // IBM Automation Query MIB (.257) - Primary source
      { name: 'IBM_LIB_CONFIG', oid: `${TS3500OIDs.IBM_AUTO_BASE}.2`, description: 'Library configuration scalars' },
      { name: 'IBM_FRAME_EXTENDED', oid: TS3500OIDs.FRAME_EXTENDED_TABLE, description: 'Frame extended config (may not be available on all devices)' },
      { name: 'IBM_FRAMES', oid: `${TS3500OIDs.IBM_AUTO_BASE}.4`, description: 'Frames/chassis basic table (always available)' },
      { name: 'IBM_DRIVE_CONFIG', oid: TS3500OIDs.DRIVE_CONFIG_TABLE, description: 'Drive config table (extended FC port data may not exist on 3592)' },

      // SNIA-SML MIB (.14851) - Health status and standard data
      { name: 'SNIA_PRODUCT', oid: `${TS3500OIDs.SNIA_BASE}.3`, description: 'Product information' },
      { name: 'SNIA_CHASSIS', oid: `${TS3500OIDs.SNIA_BASE}.4`, description: 'Chassis information' },
      { name: 'SNIA_SUB_CHASSIS', oid: TS3500OIDs.SUB_CHASSIS_TABLE, description: 'SubChassis table (frames)' },
      { name: 'SNIA_MEDIA_ACCESS_DEVICES', oid: TS3500OIDs.MEDIA_ACCESS_DEVICE_TABLE, description: 'Media access devices (drives)' },
      { name: 'SNIA_CHANGERS', oid: TS3500OIDs.CHANGER_TABLE, description: 'Changer devices (logical libraries/partitions)' },
      { name: 'SNIA_LOCATIONS', oid: TS3500OIDs.LOCATION_TABLE, description: 'Storage media locations (slots, drives, I/E ports)' },
      { name: 'SNIA_FC_PORTS', oid: TS3500OIDs.FC_PORT_TABLE, description: 'FC ports' },
    ];
  }

  /**
   * Get all scalar OIDs for individual queries
   * Returns scalar (single value) OIDs for library configuration
   */
  static getScalarOIDs(): Array<{ name: string; oid: string; description: string; }> {
    return [
      // IBM Automation Query MIB (.257) scalars
      { name: 'LIB_FRAMES', oid: TS3500OIDs.LIB_FRAMES, description: 'Number of frames (chassis)' },
      { name: 'LIB_LOGICAL_LIBS', oid: TS3500OIDs.LIB_LOGICAL_LIBS, description: 'Number of logical libraries' },
      { name: 'LIB_COLUMNS', oid: TS3500OIDs.LIB_COLUMNS, description: 'Number of storage slots' },
      { name: 'LIB_DRIVES', oid: TS3500OIDs.LIB_DRIVES, description: 'Number of drive SLOTS (capacity, not installed)' },
      { name: 'LIB_IE_STATIONS', oid: TS3500OIDs.LIB_IE_STATIONS, description: 'Number of Import/Export stations' },
      { name: 'LIB_VIO_ENABLED', oid: TS3500OIDs.LIB_VIO_ENABLED, description: 'Virtual IO enabled (1=yes, 2=no)' },
      { name: 'LIB_ENCRYPTION', oid: TS3500OIDs.LIB_ENCRYPTION, description: 'LTO Encryption licensed (1=yes, 2=no)' },
      { name: 'LIB_PATH_FAILOVER', oid: TS3500OIDs.LIB_PATH_FAILOVER, description: 'Path Failover licensed (1=yes, 2=no)' },

      // SNIA-SML MIB (.14851) scalars
      { name: 'NUM_SUB_CHASSIS', oid: TS3500OIDs.NUM_SUB_CHASSIS, description: 'Number of sub-chassis (frames)' },
      { name: 'NUM_MEDIA_ACCESS_DEVICES', oid: TS3500OIDs.NUM_MEDIA_ACCESS_DEVICES, description: 'Number of media access devices (drives)' },
      { name: 'NUM_CHANGERS', oid: TS3500OIDs.NUM_CHANGERS, description: 'Number of changer devices (logical libraries/partitions)' },
      { name: 'NUM_STORAGE_LOCATIONS', oid: TS3500OIDs.NUM_STORAGE_LOCATIONS, description: 'Number of storage media locations (slots, drives, I/E ports)' },
      { name: 'NUM_PHYSICAL_MEDIAS', oid: TS3500OIDs.NUM_PHYSICAL_MEDIAS, description: 'Number of physical medias (cartridges)' },
      { name: 'NUM_FC_PORTS', oid: TS3500OIDs.NUM_FC_PORTS, description: 'Number of FC ports' },
    ];
  }

  /**
   * Get OID mapping for easy reference
   * Returns a map of friendly names to OID strings
   */
  static getOIDMap(): Record<string, string> {
    return {
      // Standard SNMP System
      'sysDescr': TS3500OIDs.SYSTEM_DESCRIPTION,
      'sysName': TS3500OIDs.SYSTEM_NAME,
      'sysLocation': TS3500OIDs.SYSTEM_LOCATION,

      // IBM Library Configuration (.257)
      'libFrames': TS3500OIDs.LIB_FRAMES,
      'libLogicalLibs': TS3500OIDs.LIB_LOGICAL_LIBS,
      'libColumns': TS3500OIDs.LIB_COLUMNS,
      'libDriveSlots': TS3500OIDs.LIB_DRIVES,
      'libIEStations': TS3500OIDs.LIB_IE_STATIONS,
      'libVIOEnabled': TS3500OIDs.LIB_VIO_ENABLED,
      'libEncryption': TS3500OIDs.LIB_ENCRYPTION,
      'libPathFailover': TS3500OIDs.LIB_PATH_FAILOVER,

      // IBM Frames (.257)
      'frameTable': TS3500OIDs.FRAME_TABLE,
      'frameExtendedTable': TS3500OIDs.FRAME_EXTENDED_TABLE,
      'frameName': TS3500OIDs.FRAME_NAME,
      'frameSlotStart': TS3500OIDs.FRAME_SLOT_START,
      'frameSlotEnd': TS3500OIDs.FRAME_SLOT_END,

      // IBM Drives (.257) - Drive Config Table
      'driveConfigTable': TS3500OIDs.DRIVE_CONFIG_TABLE,
      'driveIndex': TS3500OIDs.DRIVE_INDEX,
      'driveFrameIdx': TS3500OIDs.DRIVE_FRAME_IDX,
      'driveInstalled': TS3500OIDs.DRIVE_INSTALLED,
      'driveType': TS3500OIDs.DRIVE_TYPE,
      'driveGeneration': TS3500OIDs.DRIVE_GENERATION,
      'drivePort0State': TS3500OIDs.DRIVE_PORT0_STATE,
      'drivePort1State': TS3500OIDs.DRIVE_PORT1_STATE,
      'drivePort0WWPN': TS3500OIDs.DRIVE_PORT0_WWPN,
      'drivePort1WWPN': TS3500OIDs.DRIVE_PORT1_WWPN,
      'driveWWN': TS3500OIDs.DRIVE_WWN,

      // SNIA Product Info (.14851.3)
      'productName': TS3500OIDs.PRODUCT_NAME,
      'productVendor': TS3500OIDs.PRODUCT_VENDOR,
      'productVersion': TS3500OIDs.PRODUCT_VERSION,

      // SNIA Chassis (.14851.4)
      'chassisManufacturer': TS3500OIDs.CHASSIS_MANUFACTURER,
      'chassisModel': TS3500OIDs.CHASSIS_MODEL,
      'chassisSerial': TS3500OIDs.CHASSIS_SERIAL,
      'numSubChassis': TS3500OIDs.NUM_SUB_CHASSIS,
      'subChassisTable': TS3500OIDs.SUB_CHASSIS_TABLE,
      'subChassisOperStatus': TS3500OIDs.SUB_CHASSIS_OPER_STATUS,

      // SNIA Media Access Devices (.14851.6)
      'numMediaAccessDevices': TS3500OIDs.NUM_MEDIA_ACCESS_DEVICES,
      'mediaAccessDeviceTable': TS3500OIDs.MEDIA_ACCESS_DEVICE_TABLE,
      'mediaAccessDeviceOperStatus': TS3500OIDs.MEDIA_ACCESS_DEVICE_OPER_STATUS,
      'mediaAccessDeviceNeedsCleaning': TS3500OIDs.MEDIA_ACCESS_DEVICE_NEEDS_CLEANING,

      // SNIA Changers (.14851.11) - Logical Libraries
      'numChangers': TS3500OIDs.NUM_CHANGERS,
      'changerTable': TS3500OIDs.CHANGER_TABLE,
      'changerDeviceId': TS3500OIDs.CHANGER_DEVICE_ID,
      'changerCaption': TS3500OIDs.CHANGER_CAPTION,
      'changerOperStatus': TS3500OIDs.CHANGER_OPER_STATUS,

      // SNIA Storage Locations (.14851.13)
      'numStorageLocations': TS3500OIDs.NUM_STORAGE_LOCATIONS,
      'locationTable': TS3500OIDs.LOCATION_TABLE,
      'locationTag': TS3500OIDs.LOC_TAG,
      'locationType': TS3500OIDs.LOC_TYPE,
      'mediaPresent': TS3500OIDs.LOC_MEDIA_PRESENT,
      'mediaBarcode': TS3500OIDs.LOC_BARCODE,

      // SNIA FC Ports (.14851.15)
      'numFCPorts': TS3500OIDs.NUM_FC_PORTS,
      'fcPortTable': TS3500OIDs.FC_PORT_TABLE,
      'fcPortOperStatus': TS3500OIDs.FC_PORT_OPER_STATUS,
      'fcPortWWPN': TS3500OIDs.FC_PORT_PERMANENT_ADDRESS,
    };
  }
}

/**
 * Usage examples:
 *
 * // Get library configuration (IBM .257)
 * const frames = await snmpGet(TS3500OIDs.LIB_FRAMES);
 * const driveSlots = await snmpGet(TS3500OIDs.LIB_DRIVES);
 *
 * // Walk drive configuration table (IBM .257 - primary source)
 * const drives = await snmpWalk(TS3500OIDs.DRIVE_INDEX);
 *
 * // Get specific drive info (IBM .257)
 * const drive1Installed = await snmpGet(TS3500OIDs.getIndexedOID(TS3500OIDs.DRIVE_INSTALLED, 1)); // 1=true, 2=false
 * const drive1Type = await snmpGet(TS3500OIDs.getIndexedOID(TS3500OIDs.DRIVE_TYPE, 1)); // 1=lto, 2=jaguar
 * const drive1WWN = await snmpGet(TS3500OIDs.getIndexedOID(TS3500OIDs.DRIVE_WWN, 1)); // May not exist on 3592
 *
 * // Get drive FC port info (IBM .257)
 * const drive1Port0State = await snmpGet(TS3500OIDs.getIndexedOID(TS3500OIDs.DRIVE_PORT0_STATE, 1));
 * const drive1Port0WWPN = await snmpGet(TS3500OIDs.getIndexedOID(TS3500OIDs.DRIVE_PORT0_WWPN, 1)); // May not exist on 3592
 *
 * // Get health status (SNIA .14851)
 * const chassis1Health = await snmpGet(TS3500OIDs.getIndexedOID(TS3500OIDs.SUB_CHASSIS_OPER_STATUS, 1));
 * const drive1Health = await snmpGet(TS3500OIDs.getIndexedOID(TS3500OIDs.MEDIA_ACCESS_DEVICE_OPER_STATUS, 1));
 * const drive1MediaLoaded = await snmpGet(TS3500OIDs.getIndexedOID(TS3500OIDs.LOC_MEDIA_PRESENT, 1)); // 1=yes, 2=no
 *
 * // Get SNIA product info
 * const productName = await snmpGet(TS3500OIDs.PRODUCT_NAME);
 * const productVendor = await snmpGet(TS3500OIDs.PRODUCT_VENDOR);
 *
 * // Get all bulk walk OIDs
 * const bulkOIDs = TS3500OIDs.getBulkWalkOIDs();
 * for (const {name, oid, description} of bulkOIDs) {
 *   console.log(`Walking ${name}: ${oid} - ${description}`);
 *   const result = await snmpBulkWalk(oid);
 * }
 *
 * // Get OID by friendly name
 * const oidMap = TS3500OIDs.getOIDMap();
 * const framesOID = oidMap['libFrames']; // '1.3.6.1.4.1.2.6.257.1.2.1.1.1.0'
 * const driveHealthOID = oidMap['mediaAccessDeviceOperStatus']; // '1.3.6.1.4.1.14851.3.1.6.2.1.11'
 */
