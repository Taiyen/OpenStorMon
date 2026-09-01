/**
 * Health Manager for QuantumScalar Tape Library
 * Manages health status generation for all QuantumScalar components
 */

import { TapeLibraryData, TapeLibraryConfig, EventInfo } from '../../tape-core';
import { HealthStatusItem } from '../../tape-core/base/ComponentHandler';

// Import existing QuantumScalar handlers
import { QuantumScalarDeviceHandler } from './handlers/QuantumScalarDeviceHandler';
import { QuantumScalarDriveHandler } from './handlers/QuantumScalarDriveHandler';
import { QuantumScalarRobotHandler } from './handlers/QuantumScalarRobotHandler';
//import { QuantumScalarBladeHandler } from './handlers/QuantumScalarBladeHandler';
import { QuantumScalarPartitionHandler } from './handlers/QuantumScalarPartitionHandler';
import { QuantumScalarMagazineHandler } from './handlers/QuantumScalarMagazineHandler';
import { QuantumScalarPortHandler } from './handlers/QuantumScalarPortHandler';
import { QuantumScalarIEStationHandler } from './handlers/QuantumScalarIEStationHandler';
import { QuantumScalarTowerHandler } from './handlers/QuantumScalarTowerHandler';
// import { QuantumScalarDataCartridgeHandler } from './handlers/QuantumScalarDataCartridgeHandler';
// import { QuantumScalarCleaningCartridgeHandler } from './handlers/QuantumScalarCleaningCartridgeHandler';
// import { QuantumScalarDiagnosticCartridgeHandler } from './handlers/QuantumScalarDiagnosticCartridgeHandler';

/**
 * QuantumScalar-specific health manager
 */
export class QuantumScalarHealthManager {
  private config: TapeLibraryConfig;
  private additionalData: any = {};
  private logger: any;

  // Component handlers that can generate health status
  private deviceHandler: QuantumScalarDeviceHandler;
  private driveHandler: QuantumScalarDriveHandler;
  private robotHandler: QuantumScalarRobotHandler;
  //private bladeHandler: QuantumScalarBladeHandler;
  private partitionHandler: QuantumScalarPartitionHandler;
  private magazineHandler: QuantumScalarMagazineHandler;
  private portHandler: QuantumScalarPortHandler;
  private ieStationHandler: QuantumScalarIEStationHandler;
  private towerHandler: QuantumScalarTowerHandler;
  //private dataCartridgeHandler: QuantumScalarDataCartridgeHandler;
  //private cleaningCartridgeHandler: QuantumScalarCleaningCartridgeHandler;
  //private diagnosticCartridgeHandler: QuantumScalarDiagnosticCartridgeHandler;

  constructor(config: TapeLibraryConfig, additionalData?: any) {
    this.config = config;
    this.additionalData = additionalData || {};
    this.logger = (config as any).logger || console;

    this.initializeHandlers();
  }

  /**
   * Initialize all QuantumScalar component handlers
   */
  private initializeHandlers(): void {
    this.deviceHandler = new QuantumScalarDeviceHandler(this.additionalData);
    this.driveHandler = new QuantumScalarDriveHandler(this.additionalData);
    this.robotHandler = new QuantumScalarRobotHandler(this.additionalData);
    //this.bladeHandler = new QuantumScalarBladeHandler(this.additionalData);
    this.partitionHandler = new QuantumScalarPartitionHandler(this.additionalData);
    this.magazineHandler = new QuantumScalarMagazineHandler(this.additionalData);
    this.portHandler = new QuantumScalarPortHandler(this.additionalData);
    this.ieStationHandler = new QuantumScalarIEStationHandler(this.additionalData);
    this.towerHandler = new QuantumScalarTowerHandler(this.additionalData);
    // this.dataCartridgeHandler = new QuantumScalarDataCartridgeHandler(this.additionalData);
    // this.cleaningCartridgeHandler = new QuantumScalarCleaningCartridgeHandler(this.additionalData);
    // this.diagnosticCartridgeHandler = new QuantumScalarDiagnosticCartridgeHandler(this.additionalData);
  }

  /**
   * Set additional data and update all handlers
   */
  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;

    // Update all handlers with new data
    this.deviceHandler.setAdditionalData(additionalData);
    this.driveHandler.setAdditionalData(additionalData);
    this.robotHandler.setAdditionalData(additionalData);
    //this.bladeHandler.setAdditionalData(additionalData);
    this.partitionHandler.setAdditionalData(additionalData);
    this.magazineHandler.setAdditionalData(additionalData);
    this.portHandler.setAdditionalData(additionalData);
    this.ieStationHandler.setAdditionalData(additionalData);
    this.towerHandler.setAdditionalData(additionalData);
    // this.dataCartridgeHandler.setAdditionalData(additionalData);
    // this.cleaningCartridgeHandler.setAdditionalData(additionalData);
    // this.diagnosticCartridgeHandler.setAdditionalData(additionalData);
  }

  /**
   * Generate enhanced health status with detailed customer-focused analyses
   */
  public generateHealthStatus(data: TapeLibraryData): any {
    const timestamp = Date.now() / 1000;//new Date().toISOString();
    const hostcfgId = this.config.hostcfg_id;

    //this.logger.debug(`=== GENERATING QUANTUMSCALAR HEALTH STATUS USING MANAGER ===`, 1);

    // Get recent critical events (last 15 minutes)
    const recentCriticalEvents = this.getRecentCriticalEvents(data.events, 15);

    // Generate component health statuses using handlers
    const libraryHealth = this.deviceHandler.generateHealthStatus(data, hostcfgId);
    const drivesHealth = this.driveHandler.generateHealthStatus(data, hostcfgId);
    const robotsHealth = this.robotHandler.validateData(data) ?
      this.robotHandler.generateHealthStatus(data, hostcfgId) : [];
    // const bladesHealth = this.bladeHandler.validateData(data) ?
    //   this.bladeHandler.generateHealthStatus(data, hostcfgId) : [];
    const partitionsHealth = this.partitionHandler.validateData(data) ?
      this.partitionHandler.generateHealthStatus(data, hostcfgId) : [];
    const magazinesHealth = this.magazineHandler.validateData(data) ?
      this.magazineHandler.generateHealthStatus(data, hostcfgId) : [];
    const portsHealth = this.portHandler.validateData(data) ?
      this.portHandler.generateHealthStatus(data, hostcfgId) : [];
    const ieStationsHealth = this.ieStationHandler.validateData(data) ?
      this.ieStationHandler.generateHealthStatus(data, hostcfgId) : [];
    const towersHealth = this.towerHandler.validateData(data) ?
      this.towerHandler.generateHealthStatus(data, hostcfgId) : [];
    // const dataCartridgesHealth = this.dataCartridgeHandler.validateData(data) ?
    //   this.dataCartridgeHandler.generateHealthStatus(data, hostcfgId) : [];
    // const cleaningCartridgesHealth = this.cleaningCartridgeHandler.validateData(data) ?
    //   this.cleaningCartridgeHandler.generateHealthStatus(data, hostcfgId) : [];
    // const diagnosticCartridgesHealth = this.diagnosticCartridgeHandler.validateData(data) ?
    //   this.diagnosticCartridgeHandler.generateHealthStatus(data, hostcfgId) : [];

    // Collect all component statuses for overall health determination
    const allStatuses = [
      ...libraryHealth.map(h => h.status),
      ...drivesHealth.map(h => h.status),
      ...robotsHealth.map(h => h.status),
      //...bladesHealth.map(h => h.status),
      ...partitionsHealth.map(h => h.status),
      ...magazinesHealth.map(h => h.status),
      ...portsHealth.map(h => h.status),
      ...ieStationsHealth.map(h => h.status),
      ...towersHealth.map(h => h.status),
      // ...dataCartridgesHealth.map(h => h.status),
      // ...cleaningCartridgesHealth.map(h => h.status),
      // ...diagnosticCartridgesHealth.map(h => h.status)
    ];

    // Determine overall status
    const overallStatus = this.determineOverallHealthStatus([...libraryHealth.map(h => h.status)], recentCriticalEvents.length > 0);

    // Create grouped table format for HS data file
    const tableData = [{
      library: { label: 'Library', data: libraryHealth },
      robots: { label: 'Robots', data: robotsHealth },
      drives: { label: 'Drives', data: drivesHealth },
      //blades: { label: 'I/O Blades', data: bladesHealth },
      partitions: { label: 'Partitions', data: partitionsHealth },
      magazines: { label: 'Magazines', data: magazinesHealth },
      ports: { label: 'Ports', data: portsHealth },
      ieStations: { label: 'IE Stations', data: ieStationsHealth },
      towers: { label: 'Towers', data: towersHealth },
      //dataCartridges: { label: 'Data Cartridges', data: dataCartridgesHealth },
      //cleaningCartridges: { label: 'Cleaning Cartridges', data: cleaningCartridgesHealth },
      //diagnosticCartridges: { label: 'Diagnostic Cartridges', data: diagnosticCartridgesHealth }
    }];

    // Create overview structure
    const healthOverview = this.createHealthOverview(
      libraryHealth,
      drivesHealth,
      robotsHealth,
      //bladesHealth,
      partitionsHealth,
      magazinesHealth,
      portsHealth,
      ieStationsHealth,
      towersHealth,
      //dataCartridgesHealth,
      //cleaningCartridgesHealth,
      //diagnosticCartridgesHealth,
      recentCriticalEvents,
      overallStatus
    );

    //this.logger.debug(`=== QUANTUMSCALAR HEALTH STATUS GENERATED USING MANAGER ===`, 1);

    // Build flattened statuses list (omit property entirely if empty)
    const flattenedStatuses = [
      ...libraryHealth,
      ...robotsHealth,
      ...drivesHealth,
      //...bladesHealth,
      ...partitionsHealth,
      ...magazinesHealth,
      ...portsHealth,
      ...ieStationsHealth,
      ...towersHealth,
      // ...dataCartridgesHealth,
      // ...cleaningCartridgesHealth,
      // ...diagnosticCartridgesHealth
    ];

    const result: any = {
      data: {
        [hostcfgId]: {
          health_status_data: {
            overview: healthOverview,
            tableData,
            timestamp,
            overallStatus,
            recentCriticalEvents: recentCriticalEvents.length
          }
        }
      }
    };

    // Only attach statuses if non-empty to avoid producing empty HS entries
    if (flattenedStatuses.length > 0) {
      result.statuses = flattenedStatuses;
    }

    return result;
  }

  /**
   * Get recent critical events from events array
   */
  private getRecentCriticalEvents(events: EventInfo[], minutesBack: number = 15): EventInfo[] {
    if (!Array.isArray(events)) return [];

    const cutoffTime = new Date();
    cutoffTime.setMinutes(cutoffTime.getMinutes() - minutesBack);

    return events.filter(event => {
      if (!event.timestamp) return false;

      const eventTime = new Date(event.timestamp);
      return eventTime >= cutoffTime &&
        event.severity &&
        ['critical', 'error'].includes(event.severity.toLowerCase());
    });
  }

  /**
   * Create health overview with comprehensive analysis
   */
  private createHealthOverview(
    libraryHealth: HealthStatusItem[],
    drivesHealth: HealthStatusItem[],
    robotsHealth: HealthStatusItem[],
    //bladesHealth: HealthStatusItem[],
    partitionsHealth: HealthStatusItem[],
    magazinesHealth: HealthStatusItem[],
    portsHealth: HealthStatusItem[],
    ieStationsHealth: HealthStatusItem[],
    towersHealth: HealthStatusItem[],
    //dataCartridgesHealth: HealthStatusItem[],
    //cleaningCartridgesHealth: HealthStatusItem[],
    //diagnosticCartridgesHealth: HealthStatusItem[],
    recentCriticalEvents: EventInfo[],
    overallStatus: string
  ): any {
    // Count components by status
    const statusCounts = this.countStatusTypes([
      ...libraryHealth,
      ...drivesHealth,
      ...robotsHealth,
      //...bladesHealth,
      ...partitionsHealth,
      ...magazinesHealth,
      ...portsHealth,
      ...ieStationsHealth,
      ...towersHealth,
      //...dataCartridgesHealth,
      //...cleaningCartridgesHealth,
      //  ...diagnosticCartridgesHealth
    ]);

    return {
      // Overall system status
      overallStatus,
      overallMessage: this.getOverallStatusMessage(overallStatus),

      // Component summary
      componentSummary: {
        library: {
          total: libraryHealth.length,
          ...this.countStatusTypes(libraryHealth)
        },
        drives: {
          total: drivesHealth.length,
          ...this.countStatusTypes(drivesHealth)
        },
        robots: {
          total: robotsHealth.length,
          ...this.countStatusTypes(robotsHealth)
        },
        // blades: {
        //   total: bladesHealth.length,
        //   ...this.countStatusTypes(bladesHealth)
        // },
        partitions: {
          total: partitionsHealth.length,
          ...this.countStatusTypes(partitionsHealth)
        },
        magazines: {
          total: magazinesHealth.length,
          ...this.countStatusTypes(magazinesHealth)
        },
        ports: {
          total: portsHealth.length,
          ...this.countStatusTypes(portsHealth)
        },
        ieStations: {
          total: ieStationsHealth.length,
          ...this.countStatusTypes(ieStationsHealth)
        },
        towers: {
          total: towersHealth.length,
          ...this.countStatusTypes(towersHealth)
        },
        // dataCartridges: {
        //   total: dataCartridgesHealth.length,
        //   ...this.countStatusTypes(dataCartridgesHealth)
        // },
        // cleaningCartridges: {
        //   total: cleaningCartridgesHealth.length,
        //   ...this.countStatusTypes(cleaningCartridgesHealth)
        // },
        // diagnosticCartridges: {
        //   total: diagnosticCartridgesHealth.length,
        //   ...this.countStatusTypes(diagnosticCartridgesHealth)
        // }
      },

      // Status distribution
      statusDistribution: statusCounts,

      // Recent events summary
      recentEvents: {
        criticalCount: recentCriticalEvents.length,
        hasCriticalEvents: recentCriticalEvents.length > 0,
        recentCriticalEvents: recentCriticalEvents.slice(0, 5) // Max 5 recent events
      },

      // Health score (0-100)
      healthScore: this.calculateHealthScore(statusCounts),

      // Recommendations
      recommendations: this.generateSystemRecommendations(
        statusCounts,
        recentCriticalEvents.length > 0
      )
    };
  }

  /**
   * Determine overall health status from component statuses
   */
  private determineOverallHealthStatus(statuses: string[], hasCriticalEvents: boolean): string {
    if (statuses.length === 0) return 'unknown';

    // If any recent critical events, overall is error
    if (hasCriticalEvents) return 'error';

    // Count status types
    const errorCount = statuses.filter(s => s === 'error').length;
    const warningCount = statuses.filter(s => s === 'warning').length;

    // Overall status logic
    if (errorCount > 0) return 'error';
    if (warningCount > 0) return 'warning';
    if (statuses.every(s => s === 'ok')) return 'ok';

    return 'unknown';
  }

  /**
   * Count status types in health items
   */
  private countStatusTypes(healthItems: HealthStatusItem[]): any {
    return {
      ok: healthItems.filter(h => h.status === 'ok').length,
      warning: healthItems.filter(h => h.status === 'warning').length,
      error: healthItems.filter(h => h.status === 'error').length,
      unknown: healthItems.filter(h => h.status === 'unknown').length
    };
  }

  /**
   * Get overall status message
   */
  private getOverallStatusMessage(status: string): string {
    const messages = {
      'ok': 'All QuantumScalar systems are operating normally',
      'warning': 'Some QuantumScalar components require attention',
      'error': 'Critical QuantumScalar system issues detected - immediate attention required',
      'unknown': 'QuantumScalar system status cannot be determined'
    };

    return messages[status] || messages['unknown'];
  }

  /**
   * Calculate overall health score (0-100)
   */
  private calculateHealthScore(statusCounts: any): number {
    const total = statusCounts.ok + statusCounts.warning + statusCounts.error + statusCounts.unknown;
    if (total === 0) return 0;

    // Weight the scores
    const score = (
      (statusCounts.ok * 100) +
      (statusCounts.warning * 60) +
      (statusCounts.error * 0) +
      (statusCounts.unknown * 20)
    ) / total;

    return Math.round(score);
  }

  /**
   * Generate system-level recommendations
   */
  private generateSystemRecommendations(statusCounts: any, hasCriticalEvents: boolean): string[] {
    const recommendations: string[] = [];

    if (hasCriticalEvents) {
      recommendations.push('Review recent critical events and take corrective action');
    }

    if (statusCounts.error > 0) {
      recommendations.push(`${statusCounts.error} components require immediate attention`);
    }

    if (statusCounts.warning > 0) {
      recommendations.push(`${statusCounts.warning} components should be monitored closely`);
    }

    if (statusCounts.unknown > 0) {
      recommendations.push(`${statusCounts.unknown} components have unclear status - investigate`);
    }

    if (recommendations.length === 0) {
      recommendations.push('System is operating normally - continue regular monitoring');
    }

    return recommendations;
  }

  /**
   * Normalize status to standard values
   */
  private normalizeStatus(status: string): 'ok' | 'warning' | 'error' | 'unknown' {
    const statusMap: Record<string, 'ok' | 'warning' | 'error' | 'unknown'> = {
      'online': 'ok',
      'normal': 'ok',
      'ready': 'ok',
      'active': 'ok',
      'warning': 'warning',
      'degraded': 'warning',
      'error': 'error',
      'failed': 'error',
      'offline': 'error',
      'critical': 'error',
      'unknown': 'unknown'
    };

    return statusMap[status?.toLowerCase()] || 'unknown';
  }
}