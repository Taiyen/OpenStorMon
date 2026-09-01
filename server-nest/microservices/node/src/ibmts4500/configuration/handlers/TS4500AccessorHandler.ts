/**
 * TS4500 Accessor Handler
 * Processes robotic accessor configuration data
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';

export class TS4500AccessorHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'robotic_accessors';
  private additionalData: any;

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData;
  }

  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      this.additionalData.accessors &&
      Array.isArray(this.additionalData.accessors);
  }

  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const accessors = this.additionalData.accessors || [];

    for (const accessor of accessors) {
      if (accessor.location) {
        const config = this.createAccessorConfiguration(accessor, timestamp);
        const accessorId = `${hostcfgId}_${accessor.location}`;
        result[accessorId] = config;
      }
    }

    return result;
  }

  /**
   * Get architecture items for robotic accessors
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];
    const accessors = this.additionalData?.accessors || [];

    if (accessors.length === 0) {
      return items;
    }

    accessors.forEach(accessor => {
      const accessorId = `${hostcfgId}_${accessor.location}`; // eg: 12345-6xxxx-x7890_accessor_F4_C1
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: accessorId,
        label: `Accessor ${accessor.location} [${accessor.state}]`,
        parents: [hostcfgId, `library_${hostcfgId}_id`, `robotic_accessors_${hostcfgId}_id`],
        subsystem: 'accessor'
      });
    });

    return items;
  }

  private createAccessorConfiguration(accessor: any, timestamp: number): any {
    const statusInfo = this.getRoboticsStatusInfo(accessor.state);

    // Calculate derived analytics once
    const performanceMetrics = this.calculateAccessorPerformanceMetrics(accessor);
    const healthAnalysis = this.analyzeAccessorHealth(accessor);
    const operationalAnalysis = this.analyzeAccessorOperationalStatus(accessor);
    const gripperBalance = this.calculateGripperBalance(accessor);
    const redundancyStatus = this.evaluateRedundancyStatus(accessor);

    // Return flattened, single-level configuration object
    return {
      timestamp,
      type: 'accessor',

      // Identification
      location: accessor.location,

      // Status
      state: statusInfo.originalStatus,
      normalizedStatus: statusInfo.normalized,
      statusSeverity: statusInfo.severity,
      statusDescription: statusInfo.description,
      requiresAttention: statusInfo.requiresAttention,

      // Access capabilities
      cartridgeAccess: accessor.cartridgeAccess || 'normal',
      driveAccess: accessor.driveAccess || 'normal',
      cartridgeAccessDescription: this.getAccessStatusDescription(accessor.cartridgeAccess || 'normal'),
      driveAccessDescription: this.getAccessStatusDescription(accessor.driveAccess || 'normal'),

      // Movement statistics (flattened)
      barCodeScans: accessor.barCodeScans || 0,
      getsGripper1: accessor.getsGripper1 || 0,
      getsGripper2: accessor.getsGripper2 || 0,
      putsGripper1: accessor.putsGripper1 || 0,
      putsGripper2: accessor.putsGripper2 || 0,
      pivots: accessor.pivots || 0,
      travelX: accessor.travelX || 0,
      travelY: accessor.travelY || 0,
      totalGets: (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0),
      totalPuts: (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0),
      totalMoves: (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0) + (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0),
      totalTravel: (accessor.travelX || 0) + (accessor.travelY || 0),

      // Velocity & performance settings (flattened)
      velocityScalingPivot: accessor.velocityScalingPivot || 100,
      velocityScalingXY: accessor.velocityScalingXY || 100,
      performanceLevel: this.determinePerformanceLevel(accessor.velocityScalingPivot || 100, accessor.velocityScalingXY || 100),

      // Environmental (flattened)
      temperature: accessor.temperature,
      humidity: accessor.humidity,
      temperatureStatus: this.evaluateTemperatureStatus(accessor.temperature),
      humidityStatus: this.evaluateHumidityStatus(accessor.humidity),

      // State reference
      stateReferenceEvent: accessor.stateReferenceEvent,

      // Performance metrics (flattened)
      totalOperations: performanceMetrics.totalOperations,
      totalTravelDistance: performanceMetrics.totalTravelDistance,
      avgOperationsPerDay: performanceMetrics.averageOperationsPerDay,
      avgTravelPerDay: performanceMetrics.averageTravelPerDay,
      operationalEfficiency: performanceMetrics.operationalEfficiency,
      movementRatio: performanceMetrics.movementRatio,
      barCodeScanRatio: performanceMetrics.barCodeScanRatio,
      performanceScore: performanceMetrics.performanceScore,

      // Health analysis (flattened)
      overallHealth: healthAnalysis.overallHealth,
      healthScore: healthAnalysis.healthScore,
      criticalIssues: healthAnalysis.criticalIssues,
      warnings: healthAnalysis.warnings,
      requiresService: healthAnalysis.requiresService,
      recommendsService: healthAnalysis.recommendsService,
      lastServiceRecommendation: healthAnalysis.lastServiceRecommendation,

      // Operational analysis (flattened)
      isFullyOperational: operationalAnalysis.isFullyOperational,
      operationalStatus: operationalAnalysis.operationalStatus,
      activityLevel: operationalAnalysis.activityLevel,
      utilizationLevel: operationalAnalysis.utilizationLevel,
      redundancyAvailable: operationalAnalysis.redundancyAvailable,
      maintenanceWindow: operationalAnalysis.maintenanceWindow,

      // Gripper analysis (flattened)
      gripper1Active: (accessor.getsGripper1 || 0) > 0 || (accessor.putsGripper1 || 0) > 0,
      gripper2Active: (accessor.getsGripper2 || 0) > 0 || (accessor.putsGripper2 || 0) > 0,
      bothGrippersOperational: this.areBothGrippersOperational(accessor),
      gripper1Percentage: gripperBalance.gripper1Percentage,
      gripper2Percentage: gripperBalance.gripper2Percentage,
      imbalancePercentage: gripperBalance.imbalancePercentage,
      redundancyStatus,

      // Recommendations
      recommendations: this.generateAccessorRecommendations(accessor, performanceMetrics, healthAnalysis)
    };
  }

  private getRoboticsStatusInfo(status: string): any {
    const statusMap: Record<string, any> = {
      'onlineactive': { normalized: 'ok', severity: 'ok', description: 'Online and active' },
      'online': { normalized: 'ok', severity: 'ok', description: 'Online and idle' },
      'offline': { normalized: 'error', severity: 'error', description: 'Offline' },
      'degraded': { normalized: 'warning', severity: 'warning', description: 'Operating in a degraded state' },
      'failed': { normalized: 'error', severity: 'error', description: 'Failed - requires immediate attention' },
      'inactive': { normalized: 'error', severity: 'error', description: 'Inactive - not operational' },
      'maintenance': { normalized: 'warning', severity: 'warning', description: 'In maintenance mode' },
      'singleactive': { normalized: 'warning', severity: 'warning', description: 'Single gripper active' },
    };
    const statusInfo = statusMap[status?.toLowerCase()] || {
      normalized: 'unknown',
      severity: 'unknown',
      description: `Unknown robotics status: ${status}`
    };
    return {
      originalStatus: status,
      ...statusInfo,
      requiresAttention: ['error', 'warning'].includes(statusInfo.severity)
    };
  }

  private getAccessStatusDescription(accessStatus: string): string {
    const descriptions = {
      'normal': 'Full access available - optimal operation',
      'limited': 'Access limited - reduced functionality',
      'blocked': 'Access blocked - manual intervention required',
      'degraded': 'Access degraded - performance impacted',
      'maintenance': 'Access disabled - maintenance mode active'
    };

    return descriptions[accessStatus.toLowerCase()] || `Access status: ${accessStatus}`;
  }

  private calculateAccessorPerformanceMetrics(accessor: any): any {
    const totalMoves = (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0) +
      (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0);
    const totalTravel = (accessor.travelX || 0) + (accessor.travelY || 0);

    return {
      totalOperations: totalMoves,
      totalTravelDistance: totalTravel,
      averageOperationsPerDay: this.calculateDailyAverage(totalMoves),
      averageTravelPerDay: this.calculateDailyAverage(totalTravel),
      operationalEfficiency: this.calculateOperationalEfficiency(accessor),
      movementRatio: totalMoves > 0 ? Math.round((totalTravel / totalMoves) * 100) / 100 : 0,
      barCodeScanRatio: totalMoves > 0 ? Math.round(((accessor.barCodeScans || 0) / totalMoves) * 100) / 100 : 0,
      performanceScore: this.calculateAccessorPerformanceScore(accessor)
    };
  }

  private analyzeAccessorHealth(accessor: any): any {
    const healthScore = this.calculateAccessorHealthScore(accessor);
    const criticalIssues = this.identifyAccessorCriticalIssues(accessor);
    const warnings = this.identifyAccessorWarnings(accessor);

    return {
      overallHealth: healthScore >= 90 ? 'excellent' : healthScore >= 75 ? 'good' :
        healthScore >= 60 ? 'fair' : healthScore >= 40 ? 'poor' : 'error',
      healthScore,
      criticalIssues,
      warnings,
      requiresService: criticalIssues.length > 0,
      recommendsService: warnings.length > 2,
      lastServiceRecommendation: this.getServiceRecommendation(healthScore, criticalIssues, warnings)
    };
  }

  private analyzeAccessorOperationalStatus(accessor: any): any {
    const isOperational = accessor.state === 'onlineActive' || accessor.state === 'online';
    const hasRecentActivity = this.hasRecentActivity(accessor);

    return {
      isFullyOperational: isOperational && hasRecentActivity,
      operationalStatus: isOperational ? 'active' : 'inactive',
      activityLevel: this.determineActivityLevel(accessor),
      utilizationLevel: this.calculateUtilizationLevel(accessor),
      redundancyAvailable: this.isRedundancyAvailable(accessor),
      maintenanceWindow: this.suggestMaintenanceWindow(accessor)
    };
  }

  private determinePerformanceLevel(pivotVelocity: number, xyVelocity: number): string {
    const avgVelocity = (pivotVelocity + xyVelocity) / 2;

    if (avgVelocity >= 95) return 'maximum';
    if (avgVelocity >= 85) return 'high';
    if (avgVelocity >= 70) return 'medium';
    if (avgVelocity >= 50) return 'low';
    return 'minimal';
  }

  private evaluateTemperatureStatus(temperature: number | null): string {
    if (temperature === null) return 'unknown';

    if (temperature < 10 || temperature > 35) return 'error';
    if (temperature < 15 || temperature > 30) return 'warning';
    return 'normal';
  }

  private evaluateHumidityStatus(humidity: number | null): string {
    if (humidity === null) return 'unknown';

    if (humidity < 20 || humidity > 80) return 'error';
    if (humidity < 30 || humidity > 70) return 'warning';
    return 'normal';
  }

  private areBothGrippersOperational(accessor: any): boolean {
    const gripper1Active = (accessor.getsGripper1 || 0) > 0 || (accessor.putsGripper1 || 0) > 0;
    const gripper2Active = (accessor.getsGripper2 || 0) > 0 || (accessor.putsGripper2 || 0) > 0;

    return gripper1Active && gripper2Active;
  }

  private calculateGripperBalance(accessor: any): any {
    const gripper1Ops = (accessor.getsGripper1 || 0) + (accessor.putsGripper1 || 0);
    const gripper2Ops = (accessor.getsGripper2 || 0) + (accessor.putsGripper2 || 0);
    const totalOps = gripper1Ops + gripper2Ops;

    if (totalOps === 0) {
      return { balance: 'inactive', gripper1Percentage: 0, gripper2Percentage: 0 };
    }

    const gripper1Percentage = Math.round((gripper1Ops / totalOps) * 100);
    const gripper2Percentage = Math.round((gripper2Ops / totalOps) * 100);
    const imbalance = Math.abs(gripper1Percentage - gripper2Percentage);

    let balance = 'balanced';
    if (imbalance > 30) balance = 'highly_imbalanced';
    else if (imbalance > 15) balance = 'imbalanced';
    else if (imbalance > 5) balance = 'slightly_imbalanced';

    return {
      balance,
      gripper1Percentage,
      gripper2Percentage,
      imbalancePercentage: imbalance
    };
  }

  private evaluateRedundancyStatus(accessor: any): string {
    const bothGrippersActive = this.areBothGrippersOperational(accessor);

    if (!bothGrippersActive) return 'degraded';

    const balance = this.calculateGripperBalance(accessor);
    if (balance.imbalancePercentage > 50) return 'compromised';

    return 'full';
  }

  private generateAccessorRecommendations(accessor: any, performanceMetrics: any, healthAnalysis: any): string[] {
    const recommendations = [];

    // Performance recommendations
    if (performanceMetrics.performanceScore < 70) {
      recommendations.push('Consider performance optimization - accessor efficiency below optimal levels');
    }

    // Velocity recommendations
    if (accessor.velocityScalingPivot < 80 || accessor.velocityScalingXY < 80) {
      recommendations.push('Velocity scaling below 80% - consider increasing for better performance');
    }

    // Gripper balance recommendations
    const gripperBalance = this.calculateGripperBalance(accessor);
    if (gripperBalance.imbalancePercentage > 20) {
      recommendations.push('Gripper usage imbalance detected - monitor for potential hardware issues');
    }

    // Health recommendations
    if (healthAnalysis.healthScore < 80) {
      recommendations.push('Health score below 80% - schedule preventive maintenance');
    }

    // Environmental recommendations
    if (accessor.temperature !== null && (accessor.temperature < 15 || accessor.temperature > 30)) {
      recommendations.push('Temperature outside optimal range - check environmental controls');
    }

    if (accessor.humidity !== null && (accessor.humidity < 30 || accessor.humidity > 70)) {
      recommendations.push('Humidity outside optimal range - verify environmental systems');
    }

    // Activity recommendations
    const totalMoves = (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0) +
      (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0);

    if (totalMoves === 0) {
      recommendations.push('No recent activity detected - verify accessor operational status');
    }

    return recommendations;
  }

  private calculateDailyAverage(total: number): number {
    // Assuming data represents cumulative operations - calculate daily average
    const daysInOperation = 365; // This could be calculated from actual operational days
    return Math.round((total / daysInOperation) * 100) / 100;
  }

  private calculateOperationalEfficiency(accessor: any): number {
    const totalMoves = (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0) +
      (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0);
    const totalTravel = (accessor.travelX || 0) + (accessor.travelY || 0);

    if (totalMoves === 0 || totalTravel === 0) return 0;

    // Higher moves per travel unit indicates better efficiency
    const efficiency = (totalMoves / totalTravel) * 100;
    return Math.min(100, Math.round(efficiency * 100) / 100);
  }

  private calculateAccessorPerformanceScore(accessor: any): number {
    let score = 100;

    // Deduct points for low velocity settings
    const avgVelocity = ((accessor.velocityScalingPivot || 100) + (accessor.velocityScalingXY || 100)) / 2;
    if (avgVelocity < 100) score -= (100 - avgVelocity) / 2;

    // Deduct points for gripper imbalance
    const gripperBalance = this.calculateGripperBalance(accessor);
    score -= gripperBalance.imbalancePercentage / 4;

    // Deduct points for environmental issues
    if (accessor.temperature !== null && (accessor.temperature < 15 || accessor.temperature > 30)) {
      score -= 10;
    }

    if (accessor.humidity !== null && (accessor.humidity < 30 || accessor.humidity > 70)) {
      score -= 10;
    }

    // Deduct points for state issues
    if (accessor.state !== 'onlineActive' && accessor.state !== 'online') {
      score -= 20;
    }

    return Math.max(0, Math.round(score));
  }

  private calculateAccessorHealthScore(accessor: any): number {
    let score = 100;

    // State-based scoring
    if (accessor.state === 'failed' || accessor.state === 'inactive') score -= 50;
    else if (accessor.state === 'degraded' || accessor.state === 'maintenance') score -= 25;
    else if (accessor.state === 'singleActive') score -= 15;

    // Environmental factors
    if (accessor.temperature !== null) {
      if (accessor.temperature < 10 || accessor.temperature > 35) score -= 20;
      else if (accessor.temperature < 15 || accessor.temperature > 30) score -= 10;
    }

    if (accessor.humidity !== null) {
      if (accessor.humidity < 20 || accessor.humidity > 80) score -= 20;
      else if (accessor.humidity < 30 || accessor.humidity > 70) score -= 10;
    }

    // Activity level
    const totalMoves = (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0) +
      (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0);
    if (totalMoves === 0) score -= 15;

    return Math.max(0, Math.round(score));
  }

  private identifyAccessorCriticalIssues(accessor: any): string[] {
    const issues = [];

    if (accessor.state === 'failed' || accessor.state === 'inactive') {
      issues.push('Accessor is failed or inactive - requires immediate attention');
    }

    if (accessor.temperature !== null && (accessor.temperature < 10 || accessor.temperature > 35)) {
      issues.push(`Critical temperature: ${accessor.temperature}°C - outside safe operating range`);
    }

    if (accessor.humidity !== null && (accessor.humidity < 20 || accessor.humidity > 80)) {
      issues.push(`Critical humidity: ${accessor.humidity}% - outside safe operating range`);
    }

    const totalMoves = (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0) +
      (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0);

    if (totalMoves === 0 && accessor.state === 'onlineActive') {
      issues.push('No movement activity despite active status - potential mechanical issue');
    }

    if (!this.areBothGrippersOperational(accessor) && accessor.state === 'dualActive') {
      issues.push('Dual accessor configuration but only one gripper operational');
    }

    return issues;
  }

  private identifyAccessorWarnings(accessor: any): string[] {
    const warnings = [];

    if (accessor.state === 'degraded' || accessor.state === 'singleActive') {
      warnings.push('Accessor operating in degraded mode - reduced performance expected');
    }

    if (accessor.temperature !== null && (accessor.temperature < 15 || accessor.temperature > 30)) {
      warnings.push(`Temperature warning: ${accessor.temperature}°C - monitor environmental conditions`);
    }

    if (accessor.humidity !== null && (accessor.humidity < 30 || accessor.humidity > 70)) {
      warnings.push(`Humidity warning: ${accessor.humidity}% - monitor environmental conditions`);
    }

    const gripperBalance = this.calculateGripperBalance(accessor);
    if (gripperBalance.imbalancePercentage > 20) {
      warnings.push(`Gripper usage imbalance: ${gripperBalance.imbalancePercentage}% - monitor for wear patterns`);
    }

    const avgVelocity = ((accessor.velocityScalingPivot || 100) + (accessor.velocityScalingXY || 100)) / 2;
    if (avgVelocity < 80) {
      warnings.push(`Velocity scaling below 80% (${avgVelocity}%) - performance may be impacted`);
    }

    return warnings;
  }

  private getServiceRecommendation(healthScore: number, criticalIssues: string[], warnings: string[]): string {
    if (criticalIssues.length > 0) {
      return 'Immediate service required - critical issues detected';
    }

    if (healthScore < 60) {
      return 'Schedule service within 30 days - health score critical';
    }

    if (healthScore < 80) {
      return 'Schedule preventive maintenance within 90 days';
    }

    if (warnings.length > 2) {
      return 'Consider preventive maintenance - multiple warnings detected';
    }

    return 'Continue normal operations - schedule routine maintenance as planned';
  }

  private hasRecentActivity(accessor: any): boolean {
    const totalMoves = (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0) +
      (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0);
    return totalMoves > 0;
  }

  private determineActivityLevel(accessor: any): string {
    const totalMoves = (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0) +
      (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0);

    if (totalMoves === 0) return 'inactive';
    if (totalMoves < 1000) return 'low';
    if (totalMoves < 10000) return 'medium';
    if (totalMoves < 50000) return 'high';
    return 'very_high';
  }

  private calculateUtilizationLevel(accessor: any): number {
    // This is a simplified calculation - in reality would need more data
    const totalMoves = (accessor.getsGripper1 || 0) + (accessor.getsGripper2 || 0) +
      (accessor.putsGripper1 || 0) + (accessor.putsGripper2 || 0);

    // Assuming max theoretical moves per day
    const maxMovesPerDay = 2000; // This would be based on actual accessor specifications
    const daysInPeriod = 365; // This should be the actual measurement period
    const maxTotalMoves = maxMovesPerDay * daysInPeriod;

    return Math.min(100, Math.round((totalMoves / maxTotalMoves) * 100));
  }

  private isRedundancyAvailable(accessor: any): boolean {
    // This would typically check if there are multiple accessors in the library
    // For now, check if both grippers are operational
    return this.areBothGrippersOperational(accessor);
  }

  private suggestMaintenanceWindow(accessor: any): string {
    const activityLevel = this.determineActivityLevel(accessor);

    switch (activityLevel) {
      case 'very_high':
        return 'Weekend maintenance window recommended - high activity detected';
      case 'high':
        return 'Off-hours maintenance window recommended';
      case 'medium':
        return 'Standard maintenance window acceptable';
      case 'low':
        return 'Flexible maintenance scheduling available';
      case 'inactive':
        return 'Immediate maintenance possible - accessor inactive';
      default:
        return 'Standard maintenance window recommended';
    }
  }

  /**
   * Generate robotic accessors health status based on IBM TS4500 documentation
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const accessorsData = this.additionalData?.accessors || [];
    const accessors = Array.isArray(accessorsData) ? accessorsData : (accessorsData ? [accessorsData] : []);

    if (accessors.length === 0) {
      // Default accessor if none found
      return [{
        name: 'Robotic Accessor',
        item_id: hostcfgId,
        status: 'ok',
        data: 'Robotic accessor is operational'
      }];
    }

    return accessors.map((accessor, index) => {
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'unknown';
      let statusMessage = 'Accessor status is unknown';

      // Map IBM TS4500 accessor states to internal status according to documentation
      switch (accessor.state) {
        case 'onlineActive':
          status = 'ok';
          statusMessage = 'Accessor is operational and can fulfill requests for media';
          break;

        case 'onlineStandby':
          status = 'ok';
          statusMessage = 'Accessor is parked in Service Bay - becomes active if other accessor fails';
          break;

        case 'calibrating':
          status = 'warning';
          statusMessage = 'Accessor is initializing and orienting - cannot move cartridges yet';
          break;

        case 'noMotorPower':
          status = 'warning';
          statusMessage = 'Motor power removed by library - usually due to open door';
          break;

        case 'scannerFailed':
          status = 'warning';
          statusMessage = 'One or more scanners not communicating or require service';
          break;

        case 'gripper1Failed':
        case 'gripper2Failed':
          status = 'warning';
          statusMessage = 'One gripper has failed but accessor is still usable';
          break;

        case 'noMovementAllowed':
          status = 'error';
          statusMessage = 'Movement not allowed due to failure or internal process';
          break;

        case 'bothGrippersFailed':
          status = 'error';
          statusMessage = 'Both grippers failed - accessor no longer usable';
          break;

        case 'inServiceMode':
          status = 'error';
          statusMessage = 'Accessor being serviced - cannot move cartridges';
          break;

        default:
          status = 'unknown';
          statusMessage = `Unknown accessor state: ${accessor.state || 'unknown'} - verify status`;
          break;
      }

      // Generate item_id using same logic as in architecture
      const accessorId = `${hostcfgId}_${accessor.location}`;

      return {
        name: `Robotic Accessor ${accessor.location || index + 1}`,
        item_id: accessorId,
        status,
        data: statusMessage
      };
    });
  }
}