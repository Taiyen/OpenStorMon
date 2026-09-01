/**
 * Type definitions for TS4500 Collector
 */

import { TapeLibraryConfig } from '../../tape-core';

// ============================================================================
// API Response Types
// ============================================================================

export interface TS4500LibraryData {
    sn: string;
    name: string;
    firmware: string;
    status: string;
    totalCapacity: number;
    totalCartridges: number;
    assignedCartridges: number;
    licensedCapacity: number;
    statusMessage?: string;
}

export interface TS4500Frame {
    location: string;
    status: string;
    driveCount?: number;
    [key: string]: any;
}

export interface TS4500Slot {
    location: string;
    state: string;
    contents: any[];
    [key: string]: any;
}

export interface TS4500Drive {
    sn: string;
    location: string;
    mtm: string;
    state: string;
    interface: string;
    interfaceMode?: string;
    firmware: string;
    operation: string;
    volser?: string;
    logicalLibrary?: string | null;
    wwnn?: string;
    mediaType?: string;
    accessible?: boolean;
    barcode?: string;
    beacon?: boolean;
    encryption?: boolean;
    lastCleaned?: string;
    use?: string;
    [key: string]: any;
}

export interface TS4500Cartridge {
    volser: string;
    location: string;
    type?: string;
    typeDescription?: string;
    status: string;
    isEncrypted?: boolean;
    remainingCleans?: number;
    lifetimeMetrics?: any;
    mediaType?: string;
    [key: string]: any;
}

export interface TS4500Event {
    ID: number;
    time: string;
    severity: string;
    description: string;
    location?: string;
    user?: string;
    errorCode?: string;
    state?: string;
    [key: string]: any;
}

export interface TS4500Port {
    driveLocation: string;
    [key: string]: any;
}

export interface TS4500Report {
    time: string;
    [key: string]: any;
}

export interface TS4500LifetimeMetrics {
    volser: string;
    dataWrittenToCartridge?: number;
    [key: string]: any;
}

// ============================================================================
// Collector Config Types
// ============================================================================

export interface CollectedApiData {
    libraryData: TS4500LibraryData;
    frames: TS4500Frame[];
    slots: TS4500Slot[];
    drives: TS4500Drive[];
    dataCartridges: TS4500Cartridge[];
    cleaningCartridges: TS4500Cartridge[];
    diagnosticCartridges: TS4500Cartridge[];
    events: TS4500Event[];
    logicalLibraries: any[];
    fcPorts: TS4500Port[];
    sasPorts: TS4500Port[];
    ioStations: any[];
    powerSupplies: any[];
    ethernetPorts: any[];
    accessors: any[];
    dataLifetimeMetrics: TS4500LifetimeMetrics[];
    diagnosticLifetimeMetrics: TS4500LifetimeMetrics[];
    // Report data
    newLibraryReports: TS4500Report[];
    newDriveReports: TS4500Report[];
    newAccessorReports: TS4500Report[];
    allLibraryReports: TS4500Report[];
    allDriveReports: TS4500Report[];
    allAccessorReports: TS4500Report[];
    // Backward compatibility aliases (used by config/architecture handlers)
    libraryReports?: TS4500Report[];
    driveReports?: TS4500Report[];
    accessorReports?: TS4500Report[];
    // Flags
    reportsFromExtendedWindow: boolean;
}

export interface LifetimeMetricsData {
    data: TS4500LifetimeMetrics[];
    diagnostic: TS4500LifetimeMetrics[];
}

export interface AggregateRefresh {
    hwType: string;
    subsystem: string;
    reportTime: string;
}

export interface DrivePortInfo {
    fcPorts: number;
    sasPorts: number;
}

export interface ProcessedReportTimes {
    library: string[];
    drives: string[];
    accessors: string[];
}

export interface SavedCacheData {
    timestamp: number;
    libraryData: TS4500LibraryData | null;
    cartridges: Record<string, { metrics: any }>;
    drives: Record<string, any>;
    processedReportTimes: ProcessedReportTimes;
}

// ============================================================================
// Extended Collector Config
// ============================================================================

export interface TS4500CollectorConfig extends TapeLibraryConfig {
    // Runtime data storage
    collectedApiData?: CollectedApiData;
    additionalData?: CollectedApiData; // Backward compatibility
    lifetimeMetrics?: LifetimeMetricsData;
    pendingAggregateRefreshes?: AggregateRefresh[];
    drivePortInfo?: Record<string, DrivePortInfo>;

    // Configuration options
    timeout?: number;
    reportsLookbackHours?: number;
    eventsLookbackMinutes?: number;
}

// ============================================================================
// API Response Wrappers
// ============================================================================

export interface ApiErrorResponse {
    error: true;
    message: string;
    is404: boolean;
}

export type ApiResponse<T> = T | ApiErrorResponse;

export function isApiError(response: any): response is ApiErrorResponse {
    return response && response.error === true;
}

// ============================================================================
// Report Filtering Types
// ============================================================================

export interface ReportTimeParams {
    after?: string;
    before?: string;
}

