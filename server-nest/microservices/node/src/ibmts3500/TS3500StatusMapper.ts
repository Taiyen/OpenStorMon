/**
 * IBM TS3500 Status Mapper
 * Maps TS3500-specific status codes to human-readable status strings
 * Based on SNIA-SML and IBM TS3500 SNMP MIB specifications
 *
 * All mapping functions have safe fallbacks to prevent crashes on unknown enum values
 */

export class TS3500StatusMapper {

  /**
   * SNIA Operational Status Codes (Complete SNIA-SML specification)
   * Used for drives, FC ports, frames, changers, and other components
   *
   * Source: SNIA-SML MIB changerDevice-OperationalStatus, mediaAccessDevice-OperationalStatus
   */
  static readonly OPERATIONAL_STATUS_MAP: Record<number, string> = {
    0: 'unknown',
    1: 'other',
    2: 'ok',
    3: 'degraded',
    4: 'stressed',
    5: 'predictiveFailure',
    6: 'error',
    7: 'nonRecoverableError',
    8: 'starting',
    9: 'stopping',
    10: 'stopped',
    11: 'inService',
    12: 'noContact',
    13: 'lostCommunication',
    14: 'aborted',
    15: 'dormant',
    16: 'supportingEntityInError',
    17: 'completed',
    18: 'powerMode',
    19: 'dmtfReserved',
    32768: 'vendorReserved'
  };

  /**
   * SNIA Availability Codes (Complete SNIA-SML specification)
   * Used for changer devices and media access devices
   *
   * Source: SNIA-SML MIB changerDevice-Availability, mediaAccessDevice-Availability
   */
  static readonly AVAILABILITY_MAP: Record<number, string> = {
    1: 'other',
    2: 'unknown',
    3: 'runningFullPower',
    4: 'warning',
    5: 'inTest',
    6: 'notApplicable',
    7: 'powerOff',
    8: 'offLine',
    9: 'offDuty',
    10: 'degraded',
    11: 'notInstalled',
    12: 'installError',
    13: 'powerSaveUnknown',
    14: 'powerSaveLowPowerMode',
    15: 'powerSaveStandby',
    16: 'powerCycle',
    17: 'powerSaveWarning',
    18: 'paused',
    19: 'notReady',
    20: 'notConfigured',
    21: 'quiesced'
  };

  /**
   * SNIA Location Type Codes (Complete SNIA-SML specification)
   * Used for storage media location classification
   *
   * Source: SNIA-SML MIB storageMediaLocation-LocationType
   */
  static readonly LOCATION_TYPE_MAP: Record<number, string> = {
    0: 'unknown',
    1: 'other',
    2: 'slot',
    3: 'magazine',
    4: 'mediaAccessDevice',
    5: 'interLibraryPort',
    6: 'limitedAccessPort',
    7: 'door',
    8: 'shelf',
    9: 'vault'
  };

  /**
   * SNIA Media Type Codes (Complete SNIA-SML specification)
   * Used for physical media type classification
   *
   * Source: SNIA-SML MIB storageMediaLocation-PhysicalMedia-MediaType, storageMediaLocation-MediaTypesSupported
   */
  static readonly MEDIA_TYPE_MAP: Record<number, string> = {
    0: 'unknown',
    1: 'other',
    2: 'tape',
    3: 'qic',
    4: 'ait',
    5: 'dtf',
    6: 'dat',
    7: 'eightmmTape',
    8: 'nineteenmmTape',
    9: 'dlt',
    10: 'halfInchMO',
    11: 'cartridgeDisk',
    12: 'jazDisk',
    13: 'zipDisk',
    14: 'syQuestDisk',
    15: 'winchesterDisk',
    16: 'cdRom',
    17: 'cdRomXA',
    18: 'cdI',
    19: 'cdRecordable',
    20: 'worm',
    21: 'magnetoOptical',
    22: 'dvd',
    23: 'dvdRWPlus',
    24: 'dvdRAM',
    25: 'dvdROM',
    26: 'dvdVideo',
    27: 'divx',
    28: 'floppyDiskette',
    29: 'hardDisk',
    30: 'memoryCard',
    31: 'hardCopy',
    32: 'clikDisk',
    33: 'cdRW',
    34: 'cdDA',
    35: 'cdPlus',
    36: 'dvdRecordable',
    37: 'dvdRW',
    38: 'dvdAudio',
    39: 'dvd5',
    40: 'dvd9',
    41: 'dvd10',
    42: 'dvd18',
    43: 'moRewriteable',
    44: 'moWriteOnce',
    45: 'moLIMDOW',
    46: 'phaseChangeWO',
    47: 'phaseChangeRewriteable',
    48: 'phaseChangeDualRewriteable',
    49: 'ablativeWriteOnce',
    50: 'nearField',
    51: 'miniQic',
    52: 'travan',
    53: 'eightmmMetal',
    54: 'eightmmAdvanced',
    55: 'nctp',
    56: 'ltoUltrium',
    57: 'ltoAccelis',
    58: 'tape9Track',
    59: 'tape18Track',
    60: 'tape36Track',
    61: 'magstar3590',
    62: 'magstarMP',
    63: 'd2Tape',
    64: 'dstSmall',
    65: 'dstMedium',
    66: 'dstLarge'
  };

  /**
   * SNIA Media Access Device Object Type (Complete SNIA-SML specification)
   * Used for device type classification
   *
   * Source: SNIA-SML MIB mediaAccessDeviceObjectType
   */
  static readonly DEVICE_OBJECT_TYPE_MAP: Record<number, string> = {
    0: 'unknown',
    1: 'wormDrive',
    2: 'magnetoOpticalDrive',
    3: 'tapeDrive',
    4: 'dvdDrive',
    5: 'cdromDrive'
  };

  /**
   * SNIA SubChassis Package Type (Complete SNIA-SML specification)
   * Used for frame/chassis type classification
   *
   * Source: SNIA-SML MIB subChassis-PackageType
   */
  static readonly PACKAGE_TYPE_MAP: Record<number, string> = {
    0: 'unknown',
    17: 'mainSystemChassis',
    18: 'expansionChassis',
    19: 'subChassis',
    32769: 'serviceBay'
  };

  /**
   * SNIA Security Breach Codes (Complete SNIA-SML specification)
   * Used for chassis security breach detection
   *
   * Source: SNIA-SML MIB chassis-SecurityBreach, subChassis-SecurityBreach
   */
  static readonly SECURITY_BREACH_MAP: Record<number, string> = {
    1: 'unknown',
    2: 'other',
    3: 'noBreach',
    4: 'breachAttempted',
    5: 'breachSuccessful'
  };

  /**
   * IBM FC Port Signal State Codes (IBM-specific)
   * Used for drive FC port connection state (IBM .257 MIB)
   *
   * Source: IBM Automation Query MIB (.257) DRIVE_PORT0_STATE, DRIVE_PORT1_STATE
   */
  static readonly PORT_STATE_MAP: Record<number, string> = {
    1: 'noLight',
    2: 'lightDetected',
    3: 'unknown'
  };

  /**
   * IBM FC Port Topology Codes (IBM-specific)
   * Used for FC port topology type (IBM .257 MIB)
   *
   * Source: IBM Automation Query MIB (.257) DRIVE_PORT0_TOPOLOGY_ACTUAL, DRIVE_PORT1_TOPOLOGY_ACTUAL
   */
  static readonly PORT_TOPOLOGY_MAP: Record<number, string> = {
    1: 'L',
    2: 'N',
    3: 'unknown',
    4: 'notApplicable'
  };

  /**
   * IBM Power Supply Status Codes (IBM-specific)
   * Used for frame power supply status (IBM .257 MIB)
   *
   * Source: IBM Automation Query MIB (.257) FRAME_PS1_STATUS, FRAME_PS2_STATUS
   * INTEGER { notInstalled(1), ok(2), notOk(3) }
   */
  static readonly POWER_SUPPLY_STATUS_MAP: Record<number, string> = {
    1: 'notInstalled',
    2: 'ok',
    3: 'notOk'
  };

  // =====================================================
  // Mapping Functions (with safe fallbacks)
  // =====================================================

  /**
   * Map SNIA operational status code to string
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapOperationalStatus(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.OPERATIONAL_STATUS_MAP[code] || 'unknown';
  }

  /**
   * Map SNIA availability code to string
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapAvailability(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.AVAILABILITY_MAP[code] || 'unknown';
  }

  /**
   * Map SNIA location type code to string
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapLocationType(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.LOCATION_TYPE_MAP[code] || 'unknown';
  }

  /**
   * Map SNIA media type code to string
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapMediaType(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.MEDIA_TYPE_MAP[code] || 'unknown';
  }

  /**
   * Map SNIA device object type code to string
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapDeviceObjectType(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.DEVICE_OBJECT_TYPE_MAP[code] || 'unknown';
  }

  /**
   * Map SNIA package type code to string (chassis/frame type)
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapPackageType(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.PACKAGE_TYPE_MAP[code] || 'unknown';
  }

  /**
   * Map SNIA security breach code to string
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapSecurityBreach(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.SECURITY_BREACH_MAP[code] || 'unknown';
  }

  /**
   * Map IBM port state code to string
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapPortState(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.PORT_STATE_MAP[code] || 'unknown';
  }

  /**
   * Map IBM port topology code to string
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapPortTopology(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.PORT_TOPOLOGY_MAP[code] || 'unknown';
  }

  /**
   * Map IBM power supply status code to string
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapPowerSupplyStatus(code: number | null | undefined): string {
    if (code == null) return 'unknown';
    return this.POWER_SUPPLY_STATUS_MAP[code] || 'unknown';
  }

  /**
   * Map chassis health code to string (uses SNIA operational status)
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapChassisHealth(code: number | null | undefined): string {
    return this.mapOperationalStatus(code);
  }

  /**
   * Map drive health code to string (uses SNIA operational status)
   * Safe fallback: returns 'unknown' for unmapped codes
   */
  static mapDriveHealth(code: number | null | undefined): string {
    return this.mapOperationalStatus(code);
  }

  /**
   * Calculate overall library status from all components
   * Uses SNIA operational status codes with priority:
   * 6,7=error > 3,4,5=degraded/warning > 2=ok > 0,1=unknown
   *
   * NOTE: Power supply statuses are tracked separately but DO NOT affect overall library health
   *
   * @param data Object containing frames, drives, and logicalLibraries arrays
   * @returns Status code: 6 (error), 3 (degraded), 2 (ok), or 0 (unknown)
   */
  static calculateLibraryStatus(data: { frames: any[]; drives: any[]; logicalLibraries: any[]; }): number {
    let hasError = false;
    let hasDegraded = false;
    let hasOk = false;

    // Check frame statuses (SNIA operational status)
    for (const frame of data.frames || []) {
      const status = frame.operationalStatusRaw ?? 2;
      if (status >= 6) hasError = true; // error, nonRecoverableError
      else if (status >= 3 && status <= 5) hasDegraded = true; // degraded, stressed, predictiveFailure
      else if (status === 2) hasOk = true; // ok

      // NOTE: Power supply statuses (ps1StatusRaw, ps2StatusRaw) are NOT included in overall library health
      // They are tracked independently as separate health status items
    }

    // Check drive statuses (SNIA operational status)
    for (const drive of data.drives || []) {
      const status = drive.healthStatusRaw ?? 2;
      if (status >= 6) hasError = true; // error, nonRecoverableError
      else if (status >= 3 && status <= 5) hasDegraded = true; // degraded, stressed, predictiveFailure
      else if (status === 2) hasOk = true; // ok
    }

    // Check logical library statuses (SNIA operational status)
    // In TS3500: changerDevice = logical library (partition), NOT physical robot
    // The operational status includes medium changer health
    for (const logicalLib of data.logicalLibraries || []) {
      const status = logicalLib.operationalStatusRaw ?? 2;
      if (status >= 6) hasError = true; // error, nonRecoverableError
      else if (status >= 3 && status <= 5) hasDegraded = true; // degraded, stressed, predictiveFailure
      else if (status === 2) hasOk = true; // ok
    }

    // Return overall status based on priority
    if (hasError) return 6; // error
    if (hasDegraded) return 3; // degraded
    if (hasOk) return 2; // ok
    return 0; // unknown (no data)
  }

  /**
   * Check if operational status indicates a problem
   * SNIA codes: 0=unknown, 1=other, 2=ok, 3+=problematic
   */
  static isProblematic(statusCode: number | null | undefined): boolean {
    if (statusCode == null) return false;
    return statusCode >= 3; // degraded, stressed, predictiveFailure, error, etc.
  }

  /**
   * Get severity level from SNIA operational status code
   * Returns: 'ok', 'warning', 'error', 'critical', 'unknown'
   */
  static getSeverity(statusCode: number | null | undefined): string {
    if (statusCode == null) return 'unknown';

    if (statusCode === 2) return 'ok';
    if (statusCode === 3 || statusCode === 4) return 'warning'; // degraded, stressed
    if (statusCode === 5 || statusCode === 6) return 'error'; // predictiveFailure, error
    if (statusCode === 7) return 'critical'; // nonRecoverableError
    return 'unknown';
  }

  /**
   * Get human-readable description for SNIA operational status
   */
  static getDescription(statusCode: number | null | undefined): string {
    const status = this.mapOperationalStatus(statusCode);
    const descriptions: Record<string, string> = {
      'ok': 'Component is operating normally',
      'degraded': 'Component is degraded but operational',
      'stressed': 'Component is under stress',
      'predictiveFailure': 'Component is predicting failure',
      'error': 'Component has errors',
      'nonRecoverableError': 'Component has non-recoverable errors',
      'stopped': 'Component is stopped',
      'starting': 'Component is starting',
      'stopping': 'Component is stopping',
      'inService': 'Component is in service',
      'noContact': 'Component is not in contact',
      'lostCommunication': 'Component has lost communication',
      'aborted': 'Component has aborted',
      'dormant': 'Component is dormant',
      'supportingEntityInError': 'Component has supporting entity in error',
      'completed': 'Component has completed',
      'powerMode': 'Component is in power mode',
      'dmtfReserved': 'Component is reserved for DMTF',
    };
    return descriptions[status] || 'Component status is unknown';
  }

  /**
   * Map SNIA boolean-like SNMP value to string
   * SNIA convention: 0=unknown, 1=true, 2=false
   * Used for: mediaRemovable, mediaReplaceable, mediaHotSwappable, mediaCleaner, mediaDualSided
   */
  static mapSnmpBoolean(code: number | null | undefined): string {
    if (code === 1) return 'yes';
    if (code === 2) return 'no';
    return 'unknown';
  }

  // =====================================================
  // Health Status normalization for database compatibility
  // =====================================================

  /**
   * Normalize any SNIA/internal status string to valid database Health Status enum value.
   * The database only accepts: 'ok', 'warning', 'error', 'unknown'
   *
   * Mapping:
   *   ok                             -> ok
   *   degraded, stressed, warning,
   *     predictiveFailure, stopped,
   *     stopping, inService, paused  -> warning
   *   error, nonRecoverableError,
   *     aborted, lostCommunication,
   *     noContact, supportingEntity.. -> error
   *   everything else                -> unknown
   */
  static normalizeForHealthStatus(status: string | null | undefined): string {
    if (!status) return 'unknown';

    const normalized = status.toLowerCase().trim();

    // Direct match
    if (normalized === 'ok') return 'ok';
    if (normalized === 'warning') return 'warning';
    if (normalized === 'error') return 'error';
    if (normalized === 'unknown') return 'unknown';

    // Warning-level statuses
    const warningStatuses = [
      'degraded', 'stressed', 'predictivefailure', 'stopped',
      'stopping', 'inservice', 'paused', 'notready', 'notconfigured',
      'poweroff', 'offline', 'offduty', 'powermode',
      'powersaveunknown', 'powersavelowpowermode', 'powersavestandby',
      'powersavewarning', 'powercycle', 'quiesced'
    ];

    // Error-level statuses
    const errorStatuses = [
      'nonrecoverableerror', 'aborted', 'lostcommunication',
      'nocontact', 'supportingentityinerror', 'installerror', 'failed',
      'notok'
    ];

    // Unknown-level statuses (not present/installed)
    const unknownStatuses = [
      'notinstalled', 'notpresent'
    ];

    if (unknownStatuses.includes(normalized)) return 'unknown';
    if (warningStatuses.includes(normalized)) return 'warning';
    if (errorStatuses.includes(normalized)) return 'error';

    // Starting/completing/other are informational -> ok
    if (normalized === 'starting' || normalized === 'completed' ||
      normalized === 'runningfullpower') return 'ok';

    return 'unknown';
  }

  // =====================================================
  // Instance methods for BaseCollector compatibility
  // =====================================================

  /**
   * Map library status (accepts string or number)
   * Safe fallback: returns input string or 'unknown' for unmapped codes
   */
  mapLibraryStatus(status: string | number | null | undefined): string {
    if (typeof status === 'number') {
      return TS3500StatusMapper.mapOperationalStatus(status);
    }
    return status || 'unknown';
  }

  /**
   * Map drive status (accepts string or number)
   * Safe fallback: returns input string or 'unknown' for unmapped codes
   */
  mapDriveStatus(status: string | number | null | undefined): string {
    if (typeof status === 'number') {
      return TS3500StatusMapper.mapOperationalStatus(status);
    }
    return status || 'unknown';
  }

  /**
   * Map FC port status (accepts string or number)
   * Safe fallback: returns input string or 'unknown' for unmapped codes
   */
  mapFcPortStatus(status: string | number | null | undefined): string {
    if (typeof status === 'number') {
      return TS3500StatusMapper.mapOperationalStatus(status);
    }
    return status || 'unknown';
  }
}

