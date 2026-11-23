import { IDefaultSubsystem, ITechnology } from '../Classes';
import { MetricGranularity } from "@const/metricGranularity.constants";
import { HwTypeKey } from "@const/hwTypeKey.constants";
import { TapeGlobalOverviewColumn, TapeGlobalConfigurationSource } from './tape/common/types';
import { ibmts4300 } from './tape/ibmts4300';
import { ibmts4500 } from './tape/ibmts4500';
import { quantumscalar } from './tape/quantumscalar';
import { ibmts3500 } from './tape/ibmts3500';
import { ibmts2900 } from './tape/ibmts2900';
import { cyberneticsvtl } from './tape/cyberneticsvtl';

export * from './tape/common/types';

export class Tape {

  static label: string = "Tape";

  static order: number = 9;

  static defaultGranularity = MetricGranularity.FIVE_MINUTES;

  // Get all supported hw types from Tape technology config
  static get supportedHwTypes(): HwTypeKey[] {
    return Object.keys(this.technology) as HwTypeKey[];
  }

  /** Unified columns for the global Tape > Configuration overview page */
  static globalOverview: { columns: TapeGlobalOverviewColumn[] } = {
    columns: [
      { key: 'device', label: 'Device', sources: ['deviceLabel'], link: true },
      { key: 'type', label: 'Type', sources: ['deviceType'] },
      { key: 'libraryName', label: 'Library Name', sources: ['name', 'deviceLabel'] },
      { key: 'serialNumber', label: 'Serial Number', sources: ['serialNumber'] },
      { key: 'firmwareVersion', label: 'Firmware Version', sources: ['firmwareVersion'] },
      { key: 'model', label: 'Model', sources: ['model', 'productId'] },
      { key: 'totalSlots', label: 'Total Slots', sources: ['totalSlots', 'storageSlotCount'], number: true },
      { key: 'usedSlots', label: 'Used Slots', sources: ['usedSlots', 'occupiedSlots', 'assignedStorageSlotCount'], number: true },
      { key: 'totalDrives', label: 'Total Drives', sources: ['totalDrives', 'installedDrives', 'driveCount'], number: true },
      { key: 'lastUpdate', label: 'Last Update', sources: ['timestamp', 'lastUpdateTime', 'time'], format: 'timestamp' },
    ],
  };

  /**
   * Per-hwType data source overrides for the global configuration overview.
   * Default is flat item_properties on the device item_id.
   */
  static globalConfigurationSources: Partial<Record<HwTypeKey, TapeGlobalConfigurationSource>> = {
    ibmts4300: {
      load: 'jsonProperty',
      jsonPropertyKey: 'library_{itemId}_id',
    },
  };

  static technology: ITechnology<IDefaultSubsystem> = {
    ibmts4300,
    ibmts4500,
    quantumscalar,
    ibmts3500,
    ibmts2900,
    cyberneticsvtl,
  };
}

