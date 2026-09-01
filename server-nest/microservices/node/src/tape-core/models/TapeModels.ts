/**
 * Data models for tape library monitoring
 */

import { TapeArchitectureItem } from '../interfaces/TapeTypes';

/**
 * Architecture model for tape library - array format for system integration
 */
export type TapeArchitecture = TapeArchitectureItem[];

/**
 * Configuration model
 */
export interface TapeConfiguration {
  timestamp: string;
  library: {
    serialNumber: string;
    model: string;
    firmwareVersion: string;
    status: string;
    totalSlots: number;
    usedSlots: number;
    totalDrives: number;
    slotUsagePercent: number;
  };
  drives: Array<{
    id: string;
    serialNumber: string;
    model: string;
    status: string;
    type: string;
    firmwareVersion?: string;
    elementAddress?: number;
    logicalLibrary?: string;
    location?: string;
    interface?: string;
    operation?: string;
    volser?: string | null;
  }>;
  mediaStatistics: {
    byType: Array<{
      type: string;
      count: number;
    }>;
    byStatus: Record<string, number>;
    total: number;
  };
  logicalLibraries?: any[];
  ethernetPorts?: any[];
  additionalInfo?: any;
}

/**
 * Performance metrics model
 */
export interface TapePerformance {
  timestamp: string;
  metrics: {
    slotUtilization: number;
    driveCount: number;
    activeDrives: number;
    mediaCount: number;
    recentEvents: number;
    dataCartridges?: number;
    cleaningCartridges?: number;
    diagnosticCartridges?: number;
    recentMounts?: number;
    driveUtilization?: number;
  };
}

/**
 * Health status model
 */
export interface TapeHealthStatus {
  statuses: {
    overall: string;
    library: string;
    drives: Record<string, string>;
  };
  data: {
    timestamp: string;
    criticalEvents: Array<{
      id: string;
      timestamp: string;
      severity: string;
      message: string;
      component?: string;
      errorCode?: string;
      user?: string;
      location?: string;
    }>;
    warnings: Array<{
      id: string;
      timestamp: string;
      severity: string;
      message: string;
      component?: string;
      errorCode?: string;
      user?: string;
      location?: string;
    }>;
    failedDrives: Array<{
      id: string;
      serialNumber: string;
      model: string;
      status: string;
      location?: string;
    }>;
    powerSupplyStatus?: any[];
    accessorStatus?: any[];
  };
}

/**
 * Media analysis report
 */
export interface MediaAnalysisReport {
  timestamp: string;
  summary: {
    totalMedia: number;
    byType: Record<string, number>;
    byStatus: Record<string, number>;
    byLogicalLibrary: Record<string, number>;
  };
  cleaningCartridges: {
    total: number;
    averageRemaining: number;
    needReplacement: Array<{
      barcode: string;
      location: string;
      remainingCleans: number;
    }>;
  };
  mediaHealth: {
    totalWithLifetime: number;
    averageLifetime: number;
    criticalLifetime: Array<{
      barcode: string;
      location: string;
      lifetimeRemaining: number;
    }>;
    agedMedia: Array<{
      barcode: string;
      location: string;
      manufactureDate: string;
      ageYears: number;
    }>;
  };
  duplicates: Record<string, Array<{
    barcode: string;
    location: string;
    logicalLibrary?: string;
  }>>;
}

/**
 * Slot efficiency report
 */
export interface SlotEfficiencyReport {
  timestamp: string;
  utilization: number;
  available: number;
  status: 'optimal' | 'warning' | 'critical';
  recommendation: string;
  breakdown: {
    total: number;
    used: number;
    free: number;
    byLogicalLibrary?: Record<string, {
      used: number;
      total: number;
      utilization: number;
    }>;
  };
}

/**
 * Drive performance report
 */
export interface DrivePerformanceReport {
  timestamp: string;
  summary: {
    totalDrives: number;
    activeDrives: number;
    utilization: number;
    byLogicalLibrary: Record<string, {
      total: number;
      active: number;
      utilization: number;
    }>;
  };
  drives: Array<{
    id: string;
    location: string;
    status: string;
    interface: string;
    currentOperation: string;
    loadedCartridge?: string;
    lastCleaned?: string;
    recentActivity: boolean;
  }>;
}

/**
 * Event analysis report
 */
export interface EventAnalysisReport {
  timestamp: string;
  period: {
    from: string;
    to: string;
    hours: number;
  };
  summary: {
    total: number;
    bySeverity: Record<string, number>;
    byComponent: Record<string, number>;
    byUser: Record<string, number>;
  };
  trends: {
    criticalEvents: EventInfo[];
    frequentIssues: Array<{
      pattern: string;
      count: number;
      lastOccurrence: string;
    }>;
    userActivity: Array<{
      user: string;
      eventCount: number;
      lastActivity: string;
    }>;
  };
}

/**
 * Basic event info for reports
 */
interface EventInfo {
  id: string;
  timestamp: string;
  severity: string;
  message: string;
  component?: string;
  user?: string;
  location?: string;
}