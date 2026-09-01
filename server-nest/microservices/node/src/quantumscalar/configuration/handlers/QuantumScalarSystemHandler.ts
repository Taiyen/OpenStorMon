/**
 * @deprecated - this handler is no longer used
 * QuantumScalar System Handler
 * Processes system management - licenses, datetime, enumerations
 * Based on Figure 32: dateTime and system endpoints
 * Uses /aml/system/licenses, /aml/system/dateTime, /aml/enum endpoints
 */

import {
  BaseComponentHandler,
  TapeLibraryData,
  TapeComponentType,
  TapeArchitectureItem
} from '../../../tape-core';
import { HealthStatusItem } from '../../../tape-core/base/ComponentHandler';
import { generateQuantumScalarItemId } from '../../utils/QuantumScalarUtils';

/**
 * Handler for QuantumScalar system management
 */
export class QuantumScalarSystemHandler extends BaseComponentHandler {
  public readonly componentType: TapeComponentType = 'library'; // System is part of library
  private additionalData: any = {};

  constructor(additionalData?: any) {
    super();
    this.additionalData = additionalData || {};
  }

  public setAdditionalData(additionalData: any): void {
    this.additionalData = additionalData || {};
  }

  /**
   * Validate system data from multiple endpoints
   */
  public validateData(data: TapeLibraryData): boolean {
    return super.validateData(data) &&
      (this.additionalData.systemLicenses ||
        this.additionalData.systemDateTime ||
        this.additionalData.enum);
  }

  /**
   * Process system configuration
   */
  public processComponent(data: TapeLibraryData, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};

    if (!this.validateData(data)) {
      return result;
    }

    const licenses = this.additionalData.systemLicenses || [];
    const dateTime = this.additionalData.systemDateTime || {};
    const enumData = this.additionalData.enum || {};

    const systemId = generateQuantumScalarItemId(hostcfgId, 'system', 'main');

    result[systemId] = {
      timestamp,
      type: 'system',

      // Date/time information from Figure 32 (from overview)
      currentDate: dateTime.date,
      currentTime: dateTime.time,
      timezone: dateTime.timezone,
      timezoneOffset: dateTime.timezoneOffset,
      ntpEnabled: dateTime.ntpEnabled,
      ntpServers: dateTime.ntpServers || [],
      totalLicenses: licenses.length,
      activeLicenses: licenses.filter(l => l.status === 'active').length,
      expiredLicenses: licenses.filter(l => l.status === 'expired').length,

      // System specific information (from quantumScalar)
      dateTime: dateTime,
      systemLicenses: licenses,
      enumData: enumData,
      licenseManagement: true,
      timeManagement: true,
      ntpSupport: dateTime.ntpEnabled,

      // License details (from licenses)
      licenses: licenses.map(license => ({
        name: license.name,
        type: license.type,
        status: license.status,
        expirationDate: license.expirationDate,
        features: license.features || [],
      })),

      // Time configuration (from timeConfiguration)
      timeConfiguration_date: dateTime.date,
      timeConfiguration_time: dateTime.time,
      timeConfiguration_timezone: dateTime.timezone, // prefixed to avoid duplicate
      timeConfiguration_timezoneOffset: dateTime.timezoneOffset, // prefixed to avoid duplicate
      timeConfiguration_ntpEnabled: dateTime.ntpEnabled, // prefixed to avoid duplicate
      timeConfiguration_ntpServers: dateTime.ntpServers || [],

      // Available operations
      operations: this.getSystemOperations(),

      // Customer-focused summary (from summary)
      summary_timeConfigured: !!dateTime.date,
      summary_ntpEnabled: dateTime.ntpEnabled, // prefixed to avoid duplicate
      summary_licensesActive: licenses.filter(l => l.status === 'active').length,
      summary_licensesExpired: licenses.filter(l => l.status === 'expired').length,
      needsAttention: this.needsAttention(licenses, dateTime),
      summary_message: this.generateRealisticMessage(licenses, dateTime),
    };

    return result;
  }

  /**
   * Get architecture items for system
   */
  public getArchitectureItems(
    data: TapeLibraryData,
    hostcfgId: string,
    hwType: string
  ): TapeArchitectureItem[] {
    const items: TapeArchitectureItem[] = [];

    if (!this.validateData(data)) {
      return items;
    }

    const systemId = generateQuantumScalarItemId(hostcfgId, 'system', 'main');
    const label = `System Management`;
    const parents = [hostcfgId]; // Direct child of hostcfg

    items.push(this.createArchitectureItem(
      hostcfgId,
      hwType,
      systemId,
      label,
      parents,
      'system'
    ));

    return items;
  }

  /**
   * Generate performance metrics for system
   */
  public generatePerformance(data: TapeLibraryData, hostcfgId: string, timestamp: string): Record<string, any> {
    // Performance metrics generation disabled - returning empty object
    return {};
  }

  /**
   * Check if system needs attention
   */
  private needsAttention(licenses: any[], dateTime: any): boolean {
    // Check for expired licenses
    const expiredLicenses = licenses.filter(l => l.status === 'expired').length > 0;

    // Check if time is not configured
    const timeNotConfigured = !dateTime.date;

    return expiredLicenses || timeNotConfigured;
  }

  /**
   * Get available system operations
   */
  private getSystemOperations(): Record<string, boolean> {
    return {
      licenseManagement: true,    // GET/PUT /aml/system/licenses
      timeConfiguration: true,    // GET/PUT /aml/system/dateTime
      enumValues: true,          // GET /aml/enum
      ntpConfiguration: true,     // NTP server configuration
    };
  }

  /**
   * Generate realistic system message
   */
  protected generateRealisticMessage(licenses: any[], dateTime: any): string {
    const expiredLicenses = licenses.filter(l => l.status === 'expired').length;

    if (expiredLicenses > 0) {
      return `System has ${expiredLicenses} expired license(s) that need attention`;
    }

    if (!dateTime.date) {
      return `System time is not configured`;
    }

    if (!dateTime.ntpEnabled) {
      return `System time configured, NTP disabled`;
    }

    const activeLicenses = licenses.filter(l => l.status === 'active').length;
    return `System operational with ${activeLicenses} active license(s), NTP enabled`;
  }

  /**
   * Generate health status for system
   */
  public generateHealthStatus(data: TapeLibraryData, hostcfgId: string): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];

    if (!this.validateData(data)) {
      return items;
    }

    const licenses = this.additionalData.systemLicenses || [];
    const dateTime = this.additionalData.systemDateTime || {};
    const systemId = generateQuantumScalarItemId(hostcfgId, 'system', 'main');

    const needsAttention = this.needsAttention(licenses, dateTime);

    items.push({
      item_id: systemId,
      status: needsAttention ? 'warning' : 'ok',
      data: this.generateRealisticMessage(licenses, dateTime),
      name: 'System Management'
    });

    return items;
  }
}