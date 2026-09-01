/**
 * Quantum Scalar API Types
 * Based on official Quantum Scalar REST API documentation
 */

/**
 * Enum resources for name-value pairs
 */
export interface QuantumScalarEnum {
  drive?: {
    element?: {
      mode?: {
        entry?: Record<string, { value: string }>;
      };
      'settings.bladeAttachedType'?: {
        entry?: Record<string, { value: string }>;
      };
    };
  };
}

/**
 * Physical Library Information
 */
export interface QuantumScalarPhysicalLibrary {
  roboticsGeneration: string;
  productId: string;
  firmwareVersion: string;
  libraryController: string;
  towerCount: string;
  assignedDriveCount: string;
  cleaningMediaCount: string;
  assignedIeSlotCount: string;
  ieSlotCount: string;
  serialNumber: string;
  mediaInStorageCount: string;
  ieAreaCount: string;
  cleaningMediaCountForConfigRecord: string;
  roboticController: string;
  name: string;
  vendorId: string;
  mode: string; // 1 (Online) or 2 (Offline)
  libraryUpTime: string;
  parkingModules: string;
  mediaInIeCount: string;
  storageSlotCount: string;
  systemMediaCount: string;
  cleaningSlotCount: string;
  mediaInDriveCount: string;
  moduleCount: string;
  state: string; // 0 (Unknown), 1 (Ready) or 2 (Not Ready)
  driveCount: string;
  assignedStorageSlotCount: string;
}

/**
 * Physical Library Status
 */
export interface QuantumScalarPhysicalLibraryStatus {
  state: string; // 0(Unknown), 1(Ready), 2(Not Ready), 3(Becoming Ready)
  mode: string; // 1(Online) 2(Offline)
  ras: {
    status: {
      group: string;
      status: string;
    };
    openedTickets: string;
  };
  partition: Array<{
    name: string;
    mode: string; // 1(Online) 2(Offline)
    type: string; // 1(Standard), 2(EDLM), 3(AMP), 4(Active Vault)
  }>;
  drive: Array<{
    logicalSerialNumber: string;
    mode: string; // 1(Online) 2(Offline)
    state: string; // 1(Varied On), 2(Varied Off) and 3(Pending/Initializing)
  }>;
  robot: Array<{
    serialNumber: string;
    location: string; // Right or Left robot
    status: string; // 0(Unknown), 1(Good/Operational), 2(Not Installed), 3(Initializing), 4(Failed), 5(N/A), 6(Active Media Present), 7(Failed Media Present), 8(Inoperable)
    state: string; // 1(Varied On), 2(Varied Off) and 3(Pending/Initializing)
  }>;
  tower: Array<{
    frameNumber: string;
    status: string; // 0(Unknown), 1(Not Present), 2(Failed), 3(Not Ready), 4(Initializing), 5(Ready/Operational)
    state: string; // 1(Varied On), 2(Varied Off) and 3(Pending/Initializing)
    mode: string; // 1(Online) 2(Offline)
  }>;
  systemStatus: string; // 0 (Unknown), 1(OK), 2 (Offline Devices), 3 (Not Ready Devices)
  saveConfigurationRequired: string;
  time: string;
  timeZoneOffset: string;
  timeSinceEPOC: string;
  snmpStarted: string;
}

/**
 * Physical Library Element
 */
export interface QuantumScalarElement {
  coordinate: {
    frame: string;
    rack: string;
    section: string;
    column: string;
    row: string;
    type: string; // "0" : "Not Applicable", "1" : "Robot", "2" : "Storage", "3" : "IE", "4" : "Drive", "5" : "Extended IE", "6" : "Cleaning"
  };
  address: string;
  status: string; // 1 (Not Installed), 2 (Accessible), 3 (Not Accessible)
  barcode: any;
  owner: string;
  configuredType: string;
  shared: string; // true/false
  ieStatus: string; // 0(None), 1(Shared), 2(System Partition)
}

/**
 * Physical Library Segment
 */
export interface QuantumScalarSegment {
  coordinate: {
    frame: string;
    rack: string;
    section: string;
    column: string;
    row: string;
    type: string;
  };
  size: string;
  owner: string; // The partition who owns the segment
  configuredType: string; // Future configuration type option to allow IE to be configured as storage
}

/**
 * Partition Information
 */
export interface QuantumScalarPartition {
  id: string; // Used internally
  name: string; // The name 'System' (case-insensitive) cannot be used on I3/i6/i6H, it is a reserved word
  serialNumber: string;
  type: string; // 1(Standard), 2(EDLM) Not supported on i3, 3(AMP) Not supported on i3/i6/i6H, 4(Active Vault), 6(Linear Tape File System (LTFS)) Only supported on i3/i6/i6H
  driveDomainType: string; // 0(Unknown), 3(LTO2), 4(LTO3), 5(LTO4), 6(LTO5), 7(LTO6), 8(LTO7), 9(LTO8), 10(LTO9), 99(None), 554(Mixed)
  mode: string; // 1(Online), 2(Offline)
  state: string; // 0(Unknown), 1(Ready), 2(Not Ready), 3(Becoming Ready) ; added in version 760 (i6000)
  storageSlotCount: string;
  driveCount: string;
  ieSlotCount: string; // Not supported on I3/i6/i6H
  xieSlotCount: string; // Not supported on I3/i6/i6H
  ampExtensionsCount: string; // Not supported on I3/i6/i6H
  mediaCount: string;
  sharedIEMediaCount: string; // I3/i6/i6H only, media in an IE slot marked 'awaiting assignment' when the library is in automatic assignment mode
  barcodeReporting: string; // 1(Prefix / Media ID first), 2(Suffix / Media ID last), 3(Disabled / Standard), 4(Pass Through / Extended), 5(Standard 6; i3/i6/i6H only), 6(Plus 6; i3/i6/i6H only)
  mediaTypeChecking: string; // 1(Not Required), 2(Disabled), 3(Required) Added in version 785(i6000)
  vendorId: string; // 0(ADIC), 1(Quantum)
  productId: string; // 1((ADIC) Scalar 24), 2((ADIC) Scalar 100), 3((ADIC) Scalar 1000), 4((ADIC) Scalar 10k), 5((ADIC/Quantum) Scalar i500), 6((ADIC/Quantum) Scalar i2000), 7((ADIC/Quantum) Scalar i6000), 8((ADIC/Quantum) Scalar i40-i80), 9((Quantum) Scalar i3-i6)
  controlPathProvider: string; // 0(None), 1(Drive), 2(Management Control Blade)
  policySettings: {
    driveFirmwareLevelingEnabled: string;
    driveCleaningEnabled: string;
    driveSpoofingEnabled: string;
    encryptionEnabled: string;
    activeVaultEnabled: string;
    autoImportEnabled: string;
    autoExportEnabled: string;
    edlmEnabled: string;
  };
}

/**
 * Drive Information
 */
export interface QuantumScalarDrive {
  physicalSerialNumber: string;
  logicalSerialNumber: string;
  address: string; // WWPN
  coordinate: {
    frame: string;
    rack: string;
    section: string;
    column: string;
    row: string;
    type: string;
  };
  elementAddress: string; // Logical element address
  firmwareVersion: string;
  type: {
    domainType: string; // 0(Unknown), 3(LTO2), 4(LTO3), 5(LTO4), 6(LTO5), 7(LT06), 8(LTO7), 9(LTO8), 10(LTO9), 554(Mixed Types)
    vendor: string; // UNKNOWN, IBM or HP
    productId: string; // Ultrium 6-SCSI
    sledType: string; // 0(Unknown), 1(Standard), 2(EDLM)
    interface: string; // 0(Unknown), 1(SCSI), 2(Fibre), 3(SAS), 4(SMF Added in version 275(i3/i6/i6H))
    formFactor: string; // UNKNOWN, FH or HH
  };
  mode: string; // 1(Online), 2(Offline)
  state: string; // 1(Varied On), 2(Varied Off), 3(Pending Status Change)
  status: string; // 0(Unknown), 1(Good/Operational), 2(Failed), 3(Degraded), 4(Not Installed), 5(Initializing), 6(Not Ready), 7(Firmware Updating) i6000 only, added in 765(i6000)
  cleaningStatus: string; // bit map; 0 (cleaning not needed); bit values: 1(cleaning recommended, clean periodic), 2(cleaning required, clean now), 4(cleaning recommended, error-code based), 8(cleaning advised, determined by log page 3E) Supported by i6000 only, added in version 800
  owner: string; // Owning partition or NULL
  settings: {
    controlPath: {
      primary: string;
      type: string; // 1(None), 2(Standard/CP), 3(Basic/CPF), 4(Advanced/ACPF), 5(Multi Control Path), 6(Advanced Control Path IBM)
      subType: string; // 1(None), 2(Active), 3(Standby)
    };
    dataPath: string; // 1(Standard), 2(Basic), 3(Advanced), 4(MultiPath)
    encryption: {
      method: string; // 0(None), 1(AME) Application-Managed, 2(LME) Library-Managed, 4(SME) System-Managed
      fips: string;
    };
    ipAddress: string;
    bladeCoordinate: {
      frame: string;
      rack: string;
      section: string;
      column: string;
      row: string;
      type: string;
    };
    bladeAttachedType: string; // 0(None), 1(FC IO Blade) (i6000 only), 2(EEB) (i6000 only), 4(NAS/LTFS Blade) (i3/i6/i6H only), 5(Windows Blade) (i3/i6/i6H only), 6 EMB (i6000 only)
    license: string; // 7(EKM), 11(SNW – i6000 Path Failover/native Storage Networking), 15(Path Failover - i3/i6/i6H), 16(Advance Path Failover - i3/i6/i6H), 17(SKM – i3/i6/i6H)
  };
  barcode: string; // media barcode if drive is loaded
  mediaHomeCoordinate: string; // The slot's SCSI source/home coordinate
  sledSerialNumber: string;
  sledBootFirmwareVersion: string;
  sledAppFirmwareVersion: string;
  portCount: string;
  fipsCapable: string; // Can drive provide FIPS functionality (Added in version 760(i6000))
  driveNumber: string; // Consecutive, top-down drive index within library (version 230(i3/i6/i6H))
}

/**
 * Drive Port Information
 */
export interface QuantumScalarDrivePort {
  serialNumber: string; // The drives logical serial number
  physicalSerialNumber: string; // The drive's physical serial number
  ports: Array<{
    id: string; // Port 1, Port A, Left, Right …
    type: string; // 1(SCSI), 2(Fibre), 3(SAS)
    address: string; // WWPN
    topology: {
      actual: string; // -1 and 0 (N/A), 1(Loop Preferred "LN"), 2(P2P/Fabric "N"), 3(Loop "L"), 4(P2P/Fabric preferred "NL", only supported on i3/i6/i6H)
      requested: string;
    };
    loopId: string;
    speed: {
      actual: string; // -1(N/A), 1(1Gb/s), 2(2Gb/s), 4(4Gb/s), 8(8Gb/s)
      requested: string;
    };
    loop: {
      actual: string; // This will report 0-126. On the i6000 0 and 126 indicates soft (which is equivalent to auto), on i3/i6/i6H, 126 indicates soft. On i6000 we report -1 if we cannot determine the ID
      requested: string; // For i6000 0 and 126 indicate soft and for i3/i6/i6H, 126 indicates soft. All other values indicate hard (user set) loop IDs. On i6000 we report -1 if we cannot determine the ID.
    };
    status: string; // 0(N/A), 1(Down), 2(Active), 4(Passive)
  }>;
}

/**
 * Drive Activity Statistics
 */
export interface QuantumScalarDriveActivityStatistics {
  hourOfDay: string; // 23 hours ago
  mbRead: string;
  mbWritten: string;
  mountCount: string;
}

/**
 * Drive Activity Statistics List
 */
export interface QuantumScalarDriveActivityStatisticsList {
  driveActivityStatistics: QuantumScalarDriveActivityStatistics[];
}

/**
 * Drive Cleaning Record
 */
export interface QuantumScalarDriveCleaning {
  dateTime: string;
  barcode: string;
  mediaCoordinate: {
    frame: string;
    rack: string;
    section: string;
    column: string;
    row: string;
    type: string;
  };
  driveSerialNumber: string;
  driveCoordinate: {
    frame: string;
    rack: string;
    section: string;
    column: string;
    row: string;
    type: string;
  };
  status: string; // Result of the cleaning operation
  cleaningType: string; // Manual or Automatic
  expired: string; // Is the cleaning media expired
  useCount: string; // How many times this media was used to clean a drive
}

/**
 * Drive Utilization Record
 */
export interface QuantumScalarDriveUtilization {
  coordinate: {
    frame: string;
    rack: string;
    section: string;
    column: string;
    row: string;
    type: string;
  };
  driveSerialNumber: string; // the drive's physical serial number
  driveLogicalSerialNumber: string; // drive's logical serial number
  partition: string; // partition name
  mountTime: string;
  unmountTime: string;
  mbRead: string;
  mbWrite: string;
  barcode: string;
}

/**
 * Media Information
 */
export interface QuantumScalarMedia {
  barcode: string;
  mediaType: string; // 2(LTO1), 3(LTO2), 4(LTO3), 5(LTO4), 6(LTO5), 7(LTO6), 8(LTO7), 9(LTO8), 10(LTO9), 20(Cleaning)
  cartridgeType: string; // 0(Data), 1(Cleaning), 2(FUP), 3(Diagnostic) This element is not supported on the i6000
  currentOwner: string;
  previousOwner: string;
  encryption: string; // Unknown, Encrypted, Not Encrypted
  coordinate: {
    frame: string;
    rack: string;
    section: string;
    column: string;
    row: string;
    type: string;
  };
  shared: string; // true/false - Deprecated, use ieStatus element instead.
  ieStatus: string; // 0(None), 1(Shared), 2(System Partition) This element is not supported on the i6000
  elementAddress: string; // The SCSI logical element address of where the media is located
  accessible: string; // Is the media currently accessible for robotic access). Added in versions 751(i6000) and 166(i3/i6/i6H).
  isWorm: string; // Indication whether media is WORM
  accessStatus: string; // Accessibility status, 0(Accessible), 1(Loaded in unavailable drive) 2(Loaded in unavailable robot), 3(Ejected for i3/i6/i6H, Open IE for i6000), 4(Sequestered for i3/i6/i6H), 5(Logically Blocked) added in version 275(i3/i6/i6H), 6 (Varied Off Tower, Drive, or Robot), 7 (Defective Element)
}

/**
 * Media Usage Information
 */
export interface QuantumScalarMediaUsage {
  updated: string;
  barcode: string;
  serialNumber: string; // Media serial number
  manufacturer: string;
  type: string;
  manufacturerDate: string;
  threadCount: string;
  MBread: string;
  MBwrite: string;
  recoveredReadErrors: string;
  recoveredWriteErrors: string;
  unRecoveredReadErrors: string;
  unRecoveredWriteErrors: string;
  beginPasses: string; // How often the drive moved the tape past the beginning (LP3) of the tape. Added in versions 785(i6000) , 270(i3/i6/i6H)
  middlePasses: string; // How often the drive moved the tape past the middle of the tape. Added in versions 785(i6000), 270(i3/i6/i6H)
  encrypted: string; // The media encryption state of true or false
  edlmScanDate: string; // The date the media was last tested by an EDLM scan. Added in version 760(i6000)
  edlmScanType: string; // The EDLM scan type "Quick", "Normal", "Full". Added in version 760(i6000)
  edlmScanResult: string; // The EDLM scan result "Not Completed", "Good", "Untested", "Suspect", "Failed" Added in version 760(i6000)
}

/**
 * Blade Information
 */
export interface QuantumScalarBlade {
  coordinate: {
    frame: string;
    rack: string;
    section: string;
    column: string;
    row: string;
    type: string;
  };
  name: string;
  type: string; // 1(FC IO Blade), 2(EEB), 3(MCB), 4(LTFS Blade), 5(Windows Blade), 6 (EMB)
  firmwareVersion: string;
  serialNumber: string;
}

/**
 * Partition Utilization Report
 */
export interface QuantumScalarPartitionUtilization {
  serialNumber: string;
  date: string;
  highWaterMarks: Array<{
    dwm: string; // Drive Water Mark
    swm: string; // Slot Water Mark
    mwm: string; // Media Water Mark
    pn: string; // Partition Name
  }>;
  partitionActivity: Array<{
    date: string;
    partitionName: string;
    dwm: string;
    swm: string;
    mwm: string;
    action: string; // Create, Delete, Rename, etc.
  }>;
}