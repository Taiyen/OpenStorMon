/**
 * Base collector for tape library monitoring - Enhanced with analyzer architecture
 */

import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { ServiceClient } from "../../ts-modules/ServiceClient";
import {
  TapeLibraryConfig,
  TapeLibraryData,
  TapeTaskInfo,
  BaseTapeAnalyzer,
  TapeCustomerSummary,
  TapeAnalysisResult
} from "../interfaces/TapeTypes";
import { TapeArchitecture } from "../models/TapeModels";
import { TapeUtils } from "../utils/TapeUtils";
import { UtilityFunctions } from "../../ts-modules/UtilityFunctions";
import { ApiService } from "../../ts-modules/MicroServiceCore/ApiService";

export abstract class BaseCollector {
  protected config: TapeLibraryConfig;
  protected logger: ServiceLogger;
  protected serviceClient: ServiceClient;
  protected apiUrl: string;
  protected authToken: string;
  protected apiService: ApiService;
  protected taskInfo: TapeTaskInfo;

  // Enhanced analyzer support
  protected analyzers: Map<string, BaseTapeAnalyzer> = new Map();

  constructor(taskInfo: TapeTaskInfo, serviceClient: ServiceClient, logger: ServiceLogger) {
    this.taskInfo = taskInfo;
    this.config = taskInfo.data;
    this.serviceClient = serviceClient;
    this.logger = logger;
    this.apiUrl = this.buildApiUrl();
    // Initialize ApiService with empty token, will be set after authentication
    this.apiService = new ApiService(this.apiUrl, taskInfo.jwt);
  }

  /**
   * Build API URL based on configuration
   */
  protected abstract buildApiUrl(): string;

  /**
   * Authenticate with the tape library
   */
  abstract authenticate(): Promise<void>;

  /**
   * Collect all data from the tape library
   */
  abstract collectData(): Promise<TapeLibraryData>;

  /**
   * Generate architecture data for storage
   */
  abstract generateArchitecture(data: TapeLibraryData): TapeArchitecture;

  /**
   * Generate configuration data for storage
   */
  abstract generateConfiguration(data: TapeLibraryData): any;

  /**
   * Generate performance metrics
   */
  abstract generatePerformance(data: TapeLibraryData): any;

  /**
   * Generate health status
   */
  abstract generateHealthStatus(data: TapeLibraryData): any;

  /**
   * ENHANCED ANALYZER METHODS - Optional implementation for subclasses
   */

  /**
   * Register analyzer for specific analysis type
   */
  protected registerAnalyzer(analyzerType: string, analyzer: BaseTapeAnalyzer): void {
    this.analyzers.set(analyzerType, analyzer);
    this.logger.debug(`Registered analyzer: ${analyzerType}`, 2);
  }

  /**
   * Get registered analyzer by type
   */
  protected getAnalyzer(analyzerType: string): BaseTapeAnalyzer | undefined {
    return this.analyzers.get(analyzerType);
  }

  /**
   * Run all registered analyzers
   */
  protected async runAllAnalyzers(): Promise<Record<string, TapeAnalysisResult>> {
    const results: Record<string, TapeAnalysisResult> = {};

    for (const [analyzerType, analyzer] of this.analyzers) {
      try {
        this.logger.debug(`Running analyzer: ${analyzerType}`, 2);
        const result = analyzer.analyze();
        results[analyzerType] = result;

        if (!result.success) {
          this.logger.error(`Analyzer ${analyzerType} failed: ${result.errors.join(', ')}`);
        }
      } catch (error) {
        this.logger.error(`Analyzer ${analyzerType} threw exception: ${error.message}`);
        results[analyzerType] = {
          success: false,
          data: null,
          errors: [error.message],
          warnings: [],
          timestamp: new Date().toISOString()
        };
      }
    }

    return results;
  }

  /**
   * Generate enhanced health status with customer-focused analysis
   * Subclasses can override this to implement enhanced monitoring
   */
  generateEnhancedHealthStatus(data: TapeLibraryData, additionalData?: any): Promise<{
    statuses: readonly any[];
    data: Record<string, any>;
  }> {
    // Default implementation returns standard health status
    const standardHealth = this.generateHealthStatus(data);

    return Promise.resolve({
      statuses: standardHealth.statuses || [],
      data: standardHealth.data || {}
    });
  }

  /**
   * Generate customer summary for dashboard
   * Subclasses can override this to provide specific customer insights
   */
  generateCustomerSummary(data: TapeLibraryData, analysisResults?: Record<string, TapeAnalysisResult>): TapeCustomerSummary {
    // Default implementation with basic analysis
    const totalDrives = data.drives.length;
    const onlineDrives = data.drives.filter(d => this.isDriveOnline(d.status)).length;
    const utilizationPercentage = TapeUtils.calculateCapacityUtilization(data.library.usedSlots, data.library.totalSlots);

    return {
      // Quick answers to key customer questions
      canBackupNow: this.canPerformBackup(data),
      isSecure: this.hasBasicSecurity(data),
      needsExpansion: utilizationPercentage > 90,
      performanceGood: onlineDrives / totalDrives > 0.8,

      // Key metrics for dashboard
      healthScore: this.calculateBasicHealthScore(data),
      securityLevel: this.calculateBasicSecurityLevel(data),
      capacityLevel: Math.max(0, 100 - utilizationPercentage),
      performanceLevel: Math.round((onlineDrives / totalDrives) * 100),

      // Critical issues requiring attention
      criticalIssues: this.identifyCriticalIssues(data),
      recommendations: this.generateBasicRecommendations(data)
    };
  }

  /**
   * Make authenticated API request
   */
  protected async makeRequest(endpoint: string, method: string = 'GET', body?: any): Promise<any> {
    this.logger.debug(`Making ${method} request to ${endpoint}`, 1);
    //console.log(`Making2 ${method} request to ${endpoint}, this.url: ${this.apiUrl}`);
    try {
      this.logger.debug(`Making ${method} request to ${endpoint}`, 1);

      // Update token if we have one from authentication
      if (this.authToken) {
        this.apiService.setToken(this.authToken);
      }

      const response = await this.apiService.request(endpoint, method as any, body);

      this.logger.debug(`Response received from ${endpoint}`, 2);
      return response;
    } catch (error) {
      this.logger.error(`Request failed for ${endpoint}: ${error.message}`);
      throw error;
    }
  }

  /**
   * Test connection to the tape library
   */
  async testConnection(): Promise<boolean> {
    try {
      const tcpResult = await this.serviceClient.connTestTCP(this.config.host, this.config.apiPort);
      return UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode);
    } catch (error) {
      this.logger.error(`Connection test failed: ${error.message}`);
      return false;
    }
  }

  /**
   * PROTECTED HELPER METHODS for basic analysis
   */

  /**
   * Check if drive is considered online
   */
  
  protected isDriveOnline(status: string | number): boolean {
    const normalizedStatus = TapeUtils.normalizeStatus(status);
    return ['online', 'normal', 'ok', 'ready'].includes(normalizedStatus);
  }

  /**
   * Basic backup capability check
   */
  protected canPerformBackup(data: TapeLibraryData): boolean {
    const libraryOnline = this.isDriveOnline(data.library.status);
    const hasDrives = data.drives.length > 0;
    const hasOnlineDrives = data.drives.some(d => this.isDriveOnline(d.status));

    return libraryOnline && hasDrives && hasOnlineDrives;
  }

  /**
   * Basic security check
   */
  protected hasBasicSecurity(data: TapeLibraryData): boolean {
    // Override in subclasses with specific security checks
    return true; // Default assumption
  }

  /**
   * Calculate basic health score
   */
  protected calculateBasicHealthScore(data: TapeLibraryData): number {
    const libraryHealthy = this.isDriveOnline(data.library.status) ? 40 : 0;
    const driveHealth = Math.round((data.drives.filter(d => this.isDriveOnline(d.status)).length / data.drives.length) * 40);
    const utilizationScore = TapeUtils.calculateCapacityUtilization(data.library.usedSlots, data.library.totalSlots) < 95 ? 20 : 0;

    return TapeUtils.clamp(libraryHealthy + driveHealth + utilizationScore, 0, 100);
  }

  /**
   * Calculate basic security level
   */
  protected calculateBasicSecurityLevel(data: TapeLibraryData): number {
    // Override in subclasses with specific security calculations
    return this.hasBasicSecurity(data) ? 100 : 0;
  }

  /**
   * Identify critical issues
   */
  protected identifyCriticalIssues(data: TapeLibraryData): string[] {
    const issues: string[] = [];

    if (!this.isDriveOnline(data.library.status)) {
      issues.push('Library is offline or not operational');
    }

    const offlineDrives = data.drives.filter(d => !this.isDriveOnline(d.status)).length;
    if (offlineDrives > 0) {
      issues.push(`${offlineDrives} drive(s) are offline`);
    }

    const utilization = TapeUtils.calculateCapacityUtilization(data.library.usedSlots, data.library.totalSlots);
    if (utilization > 95) {
      issues.push('Storage capacity critically low');
    }

    return issues;
  }

  /**
   * Generate basic recommendations
   */
  protected generateBasicRecommendations(data: TapeLibraryData): string[] {
    const recommendations: string[] = [];

    const utilization = TapeUtils.calculateCapacityUtilization(data.library.usedSlots, data.library.totalSlots);
    if (utilization > 85) {
      recommendations.push('Consider expanding storage capacity');
    }

    const offlineDrives = data.drives.filter(d => !this.isDriveOnline(d.status)).length;
    if (offlineDrives > 0) {
      recommendations.push('Check and repair offline drives');
    }

    if (recommendations.length === 0) {
      recommendations.push('System is operating normally');
    }

    return recommendations;
  }

  /**
   * Hash function for generating IDs
   */
  protected hashId(identifier: string): string {
    // Default simple hash - subclasses can override with better implementation
    return Buffer.from(identifier).toString('base64').replace(/[^a-zA-Z0-9]/g, '').substring(0, 16);
  }
}