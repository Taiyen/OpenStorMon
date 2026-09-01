/**
 * IBM TS4500 Tape Library Collector
 *
 * Configuration options:
 * - sequentialMode (boolean, default: false): When true, fetches API endpoints one by one instead of in parallel.
 *   Recommended for older REST APIs or systems with limited resources.
 *   Sequential mode reduces server load but increases collection time.
 *
 * - disableReportTimeFilters (boolean, default: false): When true, fetches reports WITHOUT 'before' and 'after'
 *   query parameters. This is a WORKAROUND for IBM TS4500 firmware bug that causes memory leak when using
 *   time filters on reports endpoints. Without filters, API returns all reports for the last week.
 *   IBM planned fix: fix pack 1.12.0.2 (April 2026).
 *
 * @example
 * // Enable sequential mode in device configuration:
 * {
 *   "sequentialMode": true
 * }
 *
 * @example
 * // Enable IBM memory leak workaround (disable time filters on reports):
 * {
 *   "disableReportTimeFilters": true
 * }
 */

import { StatusMapper } from './helpers/StatusMapper';
import { DataValidator } from './helpers/DataValidator';
import { BaseCollector, TapeLibraryData, LibraryInfo, DriveInfo, MediaInfo, EventInfo, TapeArchitecture, TapeAnalysisResult, TapeCustomerSummary } from '../tape-core';
import { TapeUtils } from '../tape-core/utils/TapeUtils';
import * as https from 'https';
import {
  TS4500CollectorConfig,
  CollectedApiData,
  LifetimeMetricsData,
  AggregateRefresh,
  DrivePortInfo,
  ProcessedReportTimes,
  SavedCacheData,
  ReportTimeParams,
  TS4500Report,
  ApiResponse,
  isApiError
} from './types/TS4500Types';

// Import manager types (will be properly typed later)
import type { TS4500ArchitectureManager } from './configuration/TS4500ArchitectureManager';
import type { TS4500ConfigurationManager } from './configuration/TS4500ConfigurationManager';
import type { TS4500PerformanceManager } from './configuration/TS4500PerformanceManager';
import type { TS4500HealthManager } from './configuration/TS4500HealthManager';

export class TS4500Collector extends BaseCollector {
  // Override config type from BaseCollector
  protected config: TS4500CollectorConfig;

  private cookies: string[] = [];
  private configurationManager?: TS4500ConfigurationManager;
  private architectureBuilder?: TS4500ArchitectureManager;
  private performanceManager?: TS4500PerformanceManager;
  private healthManager?: TS4500HealthManager;

  /**
   * Build API URL for TS4500
   */
  protected buildApiUrl(): string {
    // TS4500 uses standard HTTPS port (config values come as strings, so parse to number)
    const port = DataValidator.sanitizeNumber((this.config as any).apiPort, 443);
    return `https://${this.config.host}:${port}/web/api`;
  }

  /**
   * Make request with cookie authentication
   * @param endpoint - API endpoint
   * @param method - HTTP method
   * @param body - Request body
   * @param customTimeout - Custom timeout in ms (default: 30000ms for standard requests)
   */
  protected async makeRequestWithCookies(endpoint: string, method: string = 'GET', body?: any, customTimeout?: number): Promise<any> {
    const url = this.apiUrl + endpoint;
    const timeoutValue = customTimeout !== undefined ? customTimeout : 30000;
    this.logger.debug(`Making ${method} request to ${url} (timeout: ${timeoutValue}ms)`, 1);

    const options: https.RequestOptions = {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(this.cookies.length > 0 && { 'Cookie': this.cookies.join('; ') })
      },
      rejectUnauthorized: false, // Allow self-signed certificates
      timeout: timeoutValue
    };

    const data = body ? JSON.stringify(body) : undefined;
    if (data) {
      options.headers['Content-Length'] = Buffer.byteLength(data).toString();
    }

    return new Promise((resolve, reject) => {
      const req = https.request(url, options, (res) => {
        let responseData = '';

        // Extract cookies from response
        if (res.headers['set-cookie']) {
          res.headers['set-cookie'].forEach(cookie => {
            const sessionCookie = cookie.split(';')[0];
            if (!this.cookies.includes(sessionCookie)) {
              this.cookies.push(sessionCookie);
            }
          });
        }

        res.on('data', chunk => responseData += chunk);
        res.on('end', () => {
          try {
            if (res.statusCode === 302) {
              // Login successful with redirect
              resolve({ success: true });
            } else if (res.statusCode >= 200 && res.statusCode < 300) {
              const result = responseData ? JSON.parse(responseData) : {};
              resolve(result);
            } else {
              // Enhanced error message with status code and response data
              const errorMessage = responseData || res.statusMessage || 'Unknown error';
              const error = new Error(`HTTP ${res.statusCode}: ${errorMessage}`) as any;
              // Add statusCode property for easier detection (especially for 404)
              error.statusCode = res.statusCode;
              reject(error);
            }
          } catch (parseError) {
            // Handle JSON parsing errors
            this.logger.error(`Failed to parse response from ${endpoint}: ${parseError.message}`);
            reject(new Error(`Failed to parse JSON response: ${parseError.message}`));
          }
        });
      });

      req.on('error', (networkError) => {
        // Enhanced network error handling
        this.logger.debug(`Network error for ${endpoint}: ${networkError.message}`, 1);
        reject(networkError);
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Request timeout for ${endpoint} after ${timeoutValue}ms`));
      });

      if (data) req.write(data);
      req.end();
    });
  }

  /**
   * Get long timeout value for heavy endpoints (library, lifetimeMetrics, reports)
   * @returns Timeout in milliseconds (config value or default 90000ms)
   */
  private getLongTimeout(): number {
    return DataValidator.sanitizeNumber((this.config as any).timeout, 90000);
  }

  /**
   * Fetch data with retry mechanism and enhanced error handling
   * @param endpoint - The endpoint to fetch data from
   * @param retries - The number of retries to attempt. Note that the default is 1, which means no retries. because we have big timeout for the requests (90s)
   * @param customTimeout - Custom timeout in ms (undefined = 30s default, or specify for long-running endpoints)
   * @returns The data from the endpoint
   */
  private async fetchWithRetry(endpoint: string, retries: number = 1, customTimeout?: number): Promise<any> {
    for (let i = 0; i < retries; i++) {
      try {
        return await this.makeRequestWithCookies(endpoint, 'GET', undefined, customTimeout);
      } catch (error) {
        this.logger.debug(`Attempt ${i + 1} failed for ${endpoint}: ${error.message}`, 1);

        if (error instanceof Error) {
          // Handle authentication errors - re-authenticate if session expired
          if ((error.message.includes('HTTP 401') || error.message.includes('HTTP 403')) && i < retries - 1) {
            this.logger.debug('Session expired, re-authenticating...', 1);
            this.cookies = []; // Clear expired cookies
            try {
              await this.authenticate();
              continue; // Retry with new session
            } catch (authError) {
              this.logger.error('Re-authentication failed, not retrying');
              throw authError;
            }
          }

          // Don't retry for client errors (4xx except 401/403)
          if (error.message.includes('HTTP 4') && !error.message.includes('HTTP 401') && !error.message.includes('HTTP 403')) {
            this.logger.error(`Client error ${error.message} - not retrying`);
            throw error;
          }

          // Don't retry for DNS resolution errors
          if (error.message.includes('ENOTFOUND')) {
            this.logger.error('DNS resolution failed - not retrying');
            throw error;
          }

          // Retry for server errors (5xx) and network issues
          if (error.message.includes('HTTP 5') || error.message.includes('ECONNREFUSED') || error.message.includes('timeout')) {
            this.logger.debug(`Retryable error: ${error.message}`, 1);
          }
        }

        if (i === retries - 1) throw error;
        await this.sleep(1000 * (i + 1)); // Exponential backoff
      }
    }
  }

  /**
   * Sleep utility for retry mechanism
   */
  private async sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Get time parameters for reports query (1 hour - original mechanism)
   * Used for fast reporting when reports arrive on time
   */
  private getReportsTimeParams1h(): ReportTimeParams {
    const now = new Date();
    const hoursBack = 1; // Original 1 hour window
    const afterTime = new Date(now.getTime() - (hoursBack * 60 * 60 * 1000));

    // Remove milliseconds (.930Z) from timestamp - API expects YYYY-MM-DDThh:mm:ss format
    const afterTimeFormatted = afterTime.toISOString().split('.')[0];
    const nowFormatted = now.toISOString().split('.')[0];

    this.logger.debug(`Reports time range (1h): from ${afterTimeFormatted} to ${nowFormatted}`, 1);

    return {
      after: afterTimeFormatted,
      before: nowFormatted
    };
  }

  /**
   * Get time parameters for reports query (24 hours - fallback for delayed reports)
   * Default: last 24 hours from now (to handle TS4500 delayed report generation)
   *
   * Configuration options:
   * - reportsLookbackHours: Number of hours to look back (default: 24)
   *
   * @example
   * // In device configuration:
   * {
   *   "reportsLookbackHours": 48  // Get last 48 hours of reports
   * }
   */
  private getReportsTimeParams24h(): ReportTimeParams {
    const now = new Date();

    // Get configuration for reports time range (in hours, default 24)
    // TS4500 can generate reports with significant delay (5+ hours), so we need wider window
    const hoursBack = DataValidator.sanitizeNumber((this.config as any).reportsLookbackHours, 24);

    const afterTime = new Date(now.getTime() - (hoursBack * 60 * 60 * 1000));

    // Remove milliseconds (.930Z) from timestamp - API expects YYYY-MM-DDThh:mm:ss format
    const afterTimeFormatted = afterTime.toISOString().split('.')[0];
    const nowFormatted = now.toISOString().split('.')[0];

    this.logger.debug(`Reports time range (24h fallback): ${hoursBack} hours back (from ${afterTimeFormatted} to ${nowFormatted})`, 1);

    return {
      after: afterTimeFormatted,
      before: nowFormatted
    };
  }

  /**
   * Fetch reports with time parameters
   *
   * Configuration option:
   * - disableReportTimeFilters (boolean, default: false): When true, fetches reports WITHOUT
   *   'before' and 'after' query parameters. This is a workaround for IBM TS4500 firmware bug
   *   that causes memory leak when using time filters on reports endpoints.
   *   Without filters, API returns all reports for the last week (per IBM documentation).
   *   See IBM case: memory leak fix planned for fix pack 1.12.0.2 (April 2026).
   */
  private async fetchReports(reportType: string, params: ReportTimeParams): Promise<TS4500Report[]> {
    let endpoint = `/v1/reports/${reportType}`;

    // Check if time filters should be disabled (workaround for IBM firmware memory leak bug)
    const disableTimeFilters = DataValidator.sanitizeBoolean((this.config as any).disableReportTimeFilters, false);

    if (disableTimeFilters) {
      // IBM workaround: fetch reports WITHOUT before/after parameters
      // API will return all reports for the last week
      this.logger.debug(`Fetching ${reportType} reports WITHOUT time filters (IBM workaround enabled)`, 1);
    } else {
    // Normal mode: use time filters
      const queryParams: string[] = [];

      if (params.after) {
        queryParams.push(`after=${encodeURIComponent(params.after)}`);
      }

      if (params.before) {
        queryParams.push(`before=${encodeURIComponent(params.before)}`);
      }

      if (queryParams.length > 0) {
        endpoint += '?' + queryParams.join('&');
      }

      this.logger.debug(`Fetching ${reportType} reports with endpoint: ${endpoint}`, 1);
    }

    // Reports can take long time, use extended timeout
    return await this.fetchWithRetry(endpoint, 1);
  }

  /**
   * Fetch library reports with time parameters
   */
  private async fetchLibraryReports(params: ReportTimeParams): Promise<TS4500Report[]> {
    return this.fetchReports('library', params);
  }

  /**
   * Fetch drive reports with time parameters
   */
  private async fetchDriveReports(params: ReportTimeParams): Promise<TS4500Report[]> {
    return this.fetchReports('drives', params);
  }

  /**
   * Fetch accessor reports with time parameters
   */
  private async fetchAccessorReports(params: ReportTimeParams): Promise<TS4500Report[]> {
    return this.fetchReports('accessors', params);
  }

  /**
   * Authenticate with TS4500 using cookies
   */
  async authenticate(): Promise<void> {
    try {
      const response = await this.makeRequestWithCookies('/v1/login', 'POST', {
        user: this.config.apiUsername,
        password: this.config.apiPassword
      });

      if (this.cookies.length === 0) {
        this.logger.error('TS4500 authentication failed - no session cookie received');
        this.logger.debug('TS4500 authentication response: ' + JSON.stringify(response, null, 2), 2);
        throw new Error('Authentication failed - no session cookie received from TS4500');
      }

      this.logger.debug('TS4500 authentication successful with session cookie', 1);
    } catch (error) {
      if (error instanceof Error) {
        this.logger.error(`TS4500 authentication failed: ${error.message}`);

        // Handle specific network errors with user-friendly messages
        if (error.message.includes('ENOTFOUND')) {
          throw new Error(`Cannot connect to TS4500 device at ${this.config.host}. Please verify device address and network connectivity.`);
        } else if (error.message.includes('ECONNREFUSED')) {
          throw new Error(`Connection refused to TS4500 device at ${this.config.host}:${this.config.apiPort || 443}. Please verify device is powered on and accessible.`);
        } else if (error.message.includes('timeout')) {
          throw new Error(`Authentication request timed out. Please verify device is responding and network connectivity.`);
        } else if (error.message.includes('HTTP 401') || error.message.includes('HTTP 403')) {
          throw new Error(`Invalid username or password for TS4500 device. Please verify credentials in configuration.`);
        } else if (error.message.includes('HTTP 404')) {
          throw new Error(`TS4500 login endpoint not found. Please verify device firmware version and API availability.`);
        } else if (error.message.includes('HTTP 500')) {
          throw new Error(`TS4500 device internal server error. Please check device status and try again.`);
        } else if (error.message.includes('No session cookie received')) {
          // Already handled above, re-throw as is
          throw error;
        } else {
          // Re-throw the original error with additional context
          throw new Error(`TS4500 authentication failed: ${error.message}`);
        }
      } else {
        this.logger.error(`TS4500 authentication failed with unknown error: ${error}`);
        throw new Error(`Authentication failed due to unexpected error: ${String(error)}`);
      }
    }
  }

  /**
   * Logout and cleanup session
   */
  async logout(): Promise<void> {
    if (this.cookies.length === 0) {
      this.logger.debug('No active session to logout from', 1);
      return;
    }

    try {
      await this.makeRequestWithCookies('/v1/logout', 'POST');
      this.cookies = []; // Clear cookies after logout
      this.logger.debug('TS4500 logout successful', 1);
    } catch (error) {
      this.logger.debug(`TS4500 logout failed: ${error.message}`, 1);
      // Clear cookies anyway in case of error
      this.cookies = [];
    }
  }

  /**
   * Cleanup session and resources
   * Call this when all operations are complete
   */
  async cleanup(): Promise<void> {
    await this.logout();
  }

  /**
   * Get saved library data from previous collection cycle
   */
  private async getSavedLibraryData(): Promise<any> {
    try {
      const savedData = await this.serviceClient.getData() as SavedCacheData | null;
      return savedData?.libraryData || null;
    } catch (error) {
      this.logger.debug('Failed to get saved library data: ' + error.message, 1);
      return null;
    }
  }

  /**
   * Get saved reports data from previous collection cycle
   * Note: This method is kept for backward compatibility but may not be used
   */
  private async getSavedReportsData(): Promise<any> {
    try {
      const savedData = await this.serviceClient.getData() as any;
      return savedData?.reports || { library: [], drives: [], accessors: [] };
    } catch (error) {
      this.logger.debug('Failed to get saved reports data: ' + error.message, 1);
      return { library: [], drives: [], accessors: [] };
    }
  }

  /**
   * Get processed report timestamps from previous collection cycles
   * Returns Set of timestamps that have already been processed
   */
  private async getProcessedReportTimes(): Promise<{ library: Set<string>; drives: Set<string>; accessors: Set<string>; }> {
    try {
      const savedData = await this.serviceClient.getData() as SavedCacheData | null;
      const processedTimes: ProcessedReportTimes = savedData?.processedReportTimes || { library: [], drives: [], accessors: [] };

      this.logger.debug(`[getProcessedReportTimes] Loaded from cache: library=[${(processedTimes.library || []).join(', ')}], drives=[${(processedTimes.drives || []).join(', ')}], accessors=[${(processedTimes.accessors || []).join(', ')}]`, 1);

      return {
        library: new Set(processedTimes.library || []),
        drives: new Set(processedTimes.drives || []),
        accessors: new Set(processedTimes.accessors || [])
      };
    } catch (error) {
      this.logger.debug(`[getProcessedReportTimes] Failed to load cache: ${error.message} - starting with empty cache`, 1);
      return { library: new Set(), drives: new Set(), accessors: new Set() };
    }
  }

  /**
   * Filter new reports - returns reports that are NEWER than cached timestamp
   * Finds the latest report time and returns all reports with that time
   * Returns array of reports or empty array
   */
  private filterNewReports(reports: TS4500Report[], processedTimes: Set<string>, reportType: string): TS4500Report[] {
    if (!Array.isArray(reports) || reports.length === 0) {
      this.logger.debug(`[filterNewReports] ${reportType}: No reports received from API`, 1);
      return [];
    }

    this.logger.debug(`[filterNewReports] ${reportType}: Received ${reports.length} reports from API`, 1);

    // Get cached timestamp (latest processed)
    const cachedTimestamps = Array.from(processedTimes);
    const cachedTime = cachedTimestamps.length > 0 ? new Date(cachedTimestamps[0]).getTime() : 0;

    this.logger.debug(`[filterNewReports] ${reportType}: Cached time: ${cachedTimestamps[0] || 'none'}`, 1);

    // Show first 3 report times from API
    const sampleTimes = reports.slice(0, 3).map(r => r.time).filter(Boolean);
    this.logger.debug(`[filterNewReports] ${reportType}: Sample API report times: [${sampleTimes.join(', ')}]`, 1);

    // Find the LATEST (maximum) timestamp in all reports
    let latestTimestamp = 0;
    let latestTimeString = '';

    for (const report of reports) {
      if (!report?.time) continue;
      const reportTime = new Date(report.time).getTime();
      if (reportTime > latestTimestamp) {
        latestTimestamp = reportTime;
        latestTimeString = report.time;
      }
    }

    if (latestTimestamp === 0) {
      this.logger.debug(`[filterNewReports] ${reportType}: No valid timestamps found in reports`, 1);
      return [];
    }

    this.logger.debug(`[filterNewReports] ${reportType}: Latest time in API data: ${latestTimeString}`, 1);

    // Check if latest time is NEWER than cached time
    if (latestTimestamp <= cachedTime) {
      this.logger.debug(`[filterNewReports] ${reportType}: Latest time (${latestTimeString}) is NOT newer than cached (${cachedTimestamps[0]}) - no new data`, 1);
      return [];
    }

    this.logger.debug(`[filterNewReports] ${reportType}: Latest time IS NEWER - returning all reports with this time`, 1);

    // Return ALL reports that have the latest timestamp
    // (for drives: all drives with same time, for library: single report)
    const reportsWithLatestTime = reports.filter(r => r.time === latestTimeString);
    this.logger.debug(`[filterNewReports] ${reportType}: Returning ${reportsWithLatestTime.length} reports with latest time`, 1);

    return reportsWithLatestTime;
  }



  /**
   * PHASE 1: Save cartridge metrics and library cache (needed for delta calculations)
   * This is called DURING collectData() - before performance save
   * Does NOT save processed report timestamps yet (that happens in Phase 2)
   */
  private async saveCartridgeMetricsAndLibraryCache(data: TapeLibraryData): Promise<void> {
    try {
      // Get current saved data to preserve existing timestamps
      const existingSavedData = await this.serviceClient.getData() as SavedCacheData | null;

      const dataToSave: SavedCacheData = {
        timestamp: Date.now(),
        libraryData: null, // Cache library data for use in degraded mode if library endpoint fails
        cartridges: {},
        drives: {},
        // Preserve existing processed timestamps - don't update them yet
        processedReportTimes: existingSavedData?.processedReportTimes || {
          library: [],
          drives: [],
          accessors: []
        }
      };

      // Save library data from API for use as fallback cache in degraded mode
      const apiData = this.config.collectedApiData;
      if (apiData?.libraryData && Object.keys(apiData.libraryData).length > 0) {
        // Check if we're currently using cached data
        const isUsingCache = apiData.libraryData.statusMessage?.includes('Using cached data');

        if (!isUsingCache) {
          // Fresh data - save it normally
          dataToSave.libraryData = apiData.libraryData;
          this.logger.debug('[Phase 1] Saving fresh library data to cache for future degraded mode use', 1);
        } else {
          // Currently using cache - get original cached data and save it again
          // This preserves the cache for future degraded mode cycles
          if (existingSavedData?.libraryData && Object.keys(existingSavedData.libraryData).length > 0) {
            dataToSave.libraryData = existingSavedData.libraryData;
            this.logger.debug('[Phase 1] Preserving original cached library data for continued degraded mode use', 1);
          }
        }
      }

      // Save data cartridge metrics for delta calculation
      data.media
        .filter(m => m.type === 'data')
        .forEach(cart => {
          const id = this.createCompositeId(cart.barcode, cart.elementAddress?.toString() || '');
          dataToSave.cartridges[id] = {
            metrics: (cart as any).lifetimeMetrics || {}
          };
        });

      // Save diagnostic cartridge metrics for delta calculation
      data.media
        .filter(m => m.type === 'diagnostic')
        .forEach(cart => {
          const id = this.createCompositeId(cart.barcode, cart.elementAddress?.toString() || '');
          dataToSave.cartridges[id] = {
            metrics: (cart as any).lifetimeMetrics || {}
          };
        });

      this.logger.debug(`[Phase 1] Saved cartridge metrics (${Object.keys(dataToSave.cartridges).length} cartridges) and library cache`, 1);
      this.logger.debug(`[Phase 1] Preserved existing timestamps: library=[${dataToSave.processedReportTimes.library.join(',')}], drives=[${dataToSave.processedReportTimes.drives.join(',')}]`, 1);

      await this.serviceClient.saveData(dataToSave);
    } catch (error) {
      this.logger.debug('[Phase 1] Failed to save cartridge metrics: ' + error.message, 1);
    }
  }

  /**
   * Prepare pending aggregate refreshes based on new reports found
   * This stores refresh requests in config memory for later execution
   * Refreshes are queued AFTER performance data is saved (to avoid race conditions)
   */
  private preparePendingAggregateRefreshes(): void {
    const apiData = this.config.collectedApiData;

    // Initialize pending refreshes array
    if (!this.config.pendingAggregateRefreshes) {
      this.config.pendingAggregateRefreshes = [];
    }

    // Check library reports
    if (apiData?.newLibraryReports && Array.isArray(apiData.newLibraryReports) && apiData.newLibraryReports.length > 0) {
      const latestTime = apiData.newLibraryReports[0]?.time; // All reports have same time
      if (latestTime) {
        this.logger.debug(`[preparePendingRefreshes] Library: NEW report(s) found (${apiData.newLibraryReports.length}), will queue aggregate refresh for time: ${latestTime}`, 1);
        this.config.pendingAggregateRefreshes.push({
          hwType: 'ibmts4500',
          subsystem: 'device',
          reportTime: latestTime
        });
      }
    }

    // Check drive reports
    if (apiData?.newDriveReports && Array.isArray(apiData.newDriveReports) && apiData.newDriveReports.length > 0) {
      const latestTime = apiData.newDriveReports[0]?.time; // All drive reports have same time
      if (latestTime) {
        this.logger.debug(`[preparePendingRefreshes] Drives: NEW report(s) found (${apiData.newDriveReports.length} drives), will queue aggregate refresh for time: ${latestTime}`, 1);
        this.config.pendingAggregateRefreshes.push({
          hwType: 'ibmts4500',
          subsystem: 'drive',
          reportTime: latestTime
        });
      }
    }

    if (this.config.pendingAggregateRefreshes.length > 0) {
      this.logger.debug(`[preparePendingRefreshes] Prepared ${this.config.pendingAggregateRefreshes.length} aggregate refresh(es) to queue after performance save`, 1);
    }
  }

  /**
   * PHASE 2: Save processed report timestamps
   * This is called from TapeFetchTask AFTER performance data is successfully saved
   * This ensures we don't lose report data if performance save fails
   *
   * Public method - called externally by TapeFetchTask
   */
  async saveProcessedReportTimestamps(): Promise<void> {
    try {
      const apiData = this.config.collectedApiData;

      // Get current saved data to preserve cartridge metrics and library cache
      const existingSavedData = await this.serviceClient.getData() as SavedCacheData | null;

      const dataToSave: SavedCacheData = {
        timestamp: Date.now(),
        libraryData: existingSavedData?.libraryData || null,
        cartridges: existingSavedData?.cartridges || {},
        drives: existingSavedData?.drives || {},
        processedReportTimes: {
          library: [],
          drives: [],
          accessors: []
        }
      };

      // Get previous processed times for comparison
      const previousProcessedTimes = await this.getProcessedReportTimes();

      // Update library report timestamp
      if (apiData?.newLibraryReports && Array.isArray(apiData.newLibraryReports) && apiData.newLibraryReports.length > 0) {
        const latestTime = apiData.newLibraryReports[0]?.time; // All reports have same time
        dataToSave.processedReportTimes.library = latestTime ? [latestTime] : [];
        this.logger.debug(`[Phase 2] Library: Saving NEW timestamp: ${latestTime} (${apiData.newLibraryReports.length} reports)`, 1);
      } else {
        // No new reports - keep previous timestamp
        dataToSave.processedReportTimes.library = Array.from(previousProcessedTimes.library);
        this.logger.debug(`[Phase 2] Library: NO new reports, keeping previous: [${Array.from(previousProcessedTimes.library).join(', ')}]`, 1);
      }

      // Update drive report timestamp
      if (apiData?.newDriveReports && Array.isArray(apiData.newDriveReports) && apiData.newDriveReports.length > 0) {
        const latestTime = apiData.newDriveReports[0]?.time; // All drive reports have same time
        dataToSave.processedReportTimes.drives = latestTime ? [latestTime] : [];
        this.logger.debug(`[Phase 2] Drives: Saving NEW timestamp: ${latestTime} (${apiData.newDriveReports.length} drives)`, 1);
      } else {
        // No new reports - keep previous timestamp
        dataToSave.processedReportTimes.drives = Array.from(previousProcessedTimes.drives);
        this.logger.debug(`[Phase 2] Drives: NO new reports, keeping previous: [${Array.from(previousProcessedTimes.drives).join(', ')}]`, 1);
      }

      this.logger.debug(`[Phase 2] Final timestamps to save: library=[${dataToSave.processedReportTimes.library.join(',')}], drives=[${dataToSave.processedReportTimes.drives.join(',')}]`, 1);

      await this.serviceClient.saveData(dataToSave);
      this.logger.debug('[Phase 2] Successfully saved processed report timestamps', 1);
    } catch (error) {
      this.logger.error('[Phase 2] Failed to save processed report timestamps: ' + error.message);
      throw error; // Re-throw to let caller know save failed
    }
  }

  /**
   * Collect all data from TS4500
   */
  async collectData(): Promise<TapeLibraryData> {
    const collectionTimestamp = new Date().toISOString();

    try {
      // Collect all data in one batch to avoid duplicate API calls
      await this.collectAllApiData();

      // Process collected data into structured format
      const library = this.processLibraryInfo();
      const drives = this.processDrives();
      const media = await this.processMedia();
      const events = this.processEvents();

      const collectedData: TapeLibraryData = {
        library,
        drives,
        media,
        events,
        collectionTimestamp
      };

      // PHASE 1: Save cartridge metrics and library cache (needed for delta calculations)
      // Does NOT save processed report timestamps yet - that happens in Phase 2 after performance save
      await this.saveCartridgeMetricsAndLibraryCache(collectedData);

      // Prepare pending aggregate refreshes for new reports (stored in memory, executed after perf save)
      this.preparePendingAggregateRefreshes();

      return collectedData;
    } catch (error) {
      this.logger.error(`Failed to collect TS4500 data: ${error.message}`);
      throw error;
    }
    // Note: Logout is handled by the calling code when all operations are complete
  }

  /**
   * Collect all API data once to avoid duplicates
   */
  private async collectAllApiData(): Promise<void> {
    // Check if sequential mode is enabled (safer for old REST APIs)
    const sequentialMode = DataValidator.sanitizeBoolean((this.config as any).sequentialMode, false);

    if (sequentialMode) {
      this.logger.debug('[collectAllApiData] Sequential mode enabled - fetching endpoints one by one', 1);
      return this.collectAllApiDataSequential();
    } else {
      this.logger.debug('[collectAllApiData] Parallel mode - fetching all endpoints simultaneously', 1);
      return this.collectAllApiDataParallel();
    }
  }

  /**
   * Collect all API data sequentially (step by step - safer for old REST APIs)
   * Reduces server load by making one request at a time
   */
  private async collectAllApiDataSequential(): Promise<void> {
    try {
      const eventsAfterParam = this.getEventsAfterParam();
      const reportsParams1h = this.getReportsTimeParams1h();

      this.logger.debug('[Sequential] Fetching endpoints one by one', 1);

      // Helper function to fetch and log
      const fetchEndpoint = async (endpoint: string, longTimeout: boolean = false): Promise<any> => {
        this.logger.debug(`[Sequential] Fetching ${endpoint}`, 1);
        const timeout = longTimeout ? this.getLongTimeout() : undefined;
        return await this.fetchWithRetry(endpoint, 1, timeout).catch(e => {
          this.logger.debug(`Failed: ${e.message}`, 1);
          return [];
        });
      };

      // Critical endpoint (with cache fallback support)
      let libraryError: Error | null = null;
      let libraryData: any = [];
      try {
        this.logger.debug('[Sequential] Fetching /v1/library (critical)', 1);
        libraryData = await this.fetchWithRetry('/v1/library', 1, this.getLongTimeout());
      } catch (e) {
        libraryError = e;
        this.logger.debug(`Critical endpoint failed: ${e.message}`, 1);
      }

      // Core endpoints
      const frames = await fetchEndpoint('/v1/frames');
      const slots = await fetchEndpoint('/v1/slots');
      const drives = await fetchEndpoint('/v1/drives');
      const dataCartridges = await fetchEndpoint('/v1/dataCartridges', true);

      // Supplementary endpoints
      const cleaningCartridges = await fetchEndpoint('/v1/cleaningCartridges');
      const diagnosticCartridges = await fetchEndpoint('/v1/diagnosticCartridges');
      const events = await fetchEndpoint(`/v1/events?after=${eventsAfterParam}`);
      const logicalLibraries = await fetchEndpoint('/v1/logicalLibraries');
      const fcPorts = await fetchEndpoint('/v1/fcPorts');
      const sasPorts = await fetchEndpoint('/v1/sasPorts');
      const ioStations = await fetchEndpoint('/v1/ioStations');
      const powerSupplies = await fetchEndpoint('/v1/powerSupplies');
      const ethernetPorts = await fetchEndpoint('/v1/ethernetPorts');
      const accessors = await fetchEndpoint('/v1/accessors');

      // Lifetime metrics
      const dataLifetimeMetrics = await fetchEndpoint('/v1/dataCartridges/lifetimeMetrics', true);
      const diagnosticLifetimeMetrics = await fetchEndpoint('/v1/diagnosticCartridges/lifetimeMetrics', true);

      // Reports (1h window)
      const fetchReport = async (type: string, params: any): Promise<any> => {
        this.logger.debug(`[Sequential] Fetching ${type} reports (1h)`, 1);
        const fetchMethod = type === 'library' ? this.fetchLibraryReports.bind(this) :
          type === 'drive' ? this.fetchDriveReports.bind(this) :
            this.fetchAccessorReports.bind(this);
        return await fetchMethod(params).catch(e => {
          const statusCode = (e as any)?.statusCode || (e.message?.includes('HTTP 404') ? 404 : undefined);
          return { error: true, message: e.message, is404: statusCode === 404 };
        });
      };

      const libraryReports = await fetchReport('library', reportsParams1h);
      const driveReports = await fetchReport('drive', reportsParams1h);
      const accessorReports = await fetchReport('accessor', reportsParams1h);

      // Process all collected data (shared logic with parallel mode)
      await this.processCollectedData(
        libraryError, libraryData, frames, slots, drives, dataCartridges,
        cleaningCartridges, diagnosticCartridges, events, logicalLibraries,
        fcPorts, sasPorts, ioStations, powerSupplies, ethernetPorts, accessors,
        dataLifetimeMetrics, diagnosticLifetimeMetrics,
        libraryReports, driveReports, accessorReports, reportsParams1h
      );
    } catch (error) {
      this.logger.error('Error in sequential API data collection: ' + error.message);
      throw error;
    }
  }

  /**
   * Get events after parameter for API query
   */
  private getEventsAfterParam(): string {
    const eventsLookbackMinutes = DataValidator.sanitizeNumber((this.config as any).eventsLookbackMinutes, 15);
    const eventsLookbackMs = eventsLookbackMinutes * 60 * 1000;
    const currentTimestamp = new Date();
    const eventsAfterDate = new Date(currentTimestamp.getTime() - eventsLookbackMs);
    return eventsAfterDate.toISOString().split('.')[0];
  }

  /**
   * Collect all API data in parallel (original fast method)
   */
  private async collectAllApiDataParallel(): Promise<void> {
    try {
      const eventsAfterParam = this.getEventsAfterParam();
      const reportsParams1h = this.getReportsTimeParams1h();

      this.logger.debug('[Parallel] Fetching all endpoints simultaneously', 1);

      // Collect all data in parallel for efficiency
      let libraryError: Error | null = null;

      const [
        libraryData, frames, slots, drives, dataCartridges,
        cleaningCartridges, diagnosticCartridges, events, logicalLibraries,
        fcPorts, sasPorts, ioStations, powerSupplies, ethernetPorts, accessors,
        dataLifetimeMetrics, diagnosticLifetimeMetrics,
        libraryReports, driveReports, accessorReports
      ] = await Promise.all([
        this.fetchWithRetry('/v1/library', 1, this.getLongTimeout()).catch(e => {
          libraryError = e;
          this.logger.debug(`Failed to fetch library data: ${e.message}`, 1);
          return [];
        }),
        this.fetchWithRetry('/v1/frames').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/slots').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/drives').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/dataCartridges', 1, this.getLongTimeout()).catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/cleaningCartridges').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/diagnosticCartridges').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry(`/v1/events?after=${eventsAfterParam}`).catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/logicalLibraries').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/fcPorts').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/sasPorts').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/ioStations').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/powerSupplies').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/ethernetPorts').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/accessors').catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/dataCartridges/lifetimeMetrics', 1, this.getLongTimeout()).catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchWithRetry('/v1/diagnosticCartridges/lifetimeMetrics', 1, this.getLongTimeout()).catch(e => { this.logger.debug(`Failed: ${e.message}`, 1); return []; }),
        this.fetchLibraryReports(reportsParams1h).catch(e => {
          const statusCode = (e as any)?.statusCode || (e.message?.includes('HTTP 404') ? 404 : undefined);
          return { error: true, message: e.message, is404: statusCode === 404 };
        }),
        this.fetchDriveReports(reportsParams1h).catch(e => {
          const statusCode = (e as any)?.statusCode || (e.message?.includes('HTTP 404') ? 404 : undefined);
          return { error: true, message: e.message, is404: statusCode === 404 };
        }),
        this.fetchAccessorReports(reportsParams1h).catch(e => {
          const statusCode = (e as any)?.statusCode || (e.message?.includes('HTTP 404') ? 404 : undefined);
          return { error: true, message: e.message, is404: statusCode === 404 };
        })
      ]);

      // Process all collected data (shared logic with sequential mode)
      await this.processCollectedData(
        libraryError, libraryData, frames, slots, drives, dataCartridges,
        cleaningCartridges, diagnosticCartridges, events, logicalLibraries,
        fcPorts, sasPorts, ioStations, powerSupplies, ethernetPorts, accessors,
        dataLifetimeMetrics, diagnosticLifetimeMetrics,
        libraryReports, driveReports, accessorReports, reportsParams1h
      );
    } catch (error) {
      this.logger.error('Error in parallel API data collection: ' + error.message);
      throw error;
    }
  }

  /**
   * Process collected API data (shared logic for both parallel and sequential modes)
   */
  private async processCollectedData(
    libraryError: Error | null,
    libraryData: any,
    frames: any,
    slots: any,
    drives: any,
    dataCartridges: any,
    cleaningCartridges: any,
    diagnosticCartridges: any,
    events: any,
    logicalLibraries: any,
    fcPorts: any,
    sasPorts: any,
    ioStations: any,
    powerSupplies: any,
    ethernetPorts: any,
    accessors: any,
    dataLifetimeMetrics: any,
    diagnosticLifetimeMetrics: any,
    libraryReports: any,
    driveReports: any,
    accessorReports: any,
    reportsParams1h: ReportTimeParams
  ): Promise<void> {
    // Check if critical data collection failed - try to use cached data from previous successful run
    let processedLibraryData = Array.isArray(libraryData) && libraryData.length > 0 ? libraryData[0] : {};

    if (!processedLibraryData || Object.keys(processedLibraryData).length === 0) {
      this.logger.error(`Library endpoint failed: ${libraryError?.message || 'no library data'}`);

      // Try to get cached library data from previous successful collection
      const cachedLibraryData = await this.getSavedLibraryData();

      if (cachedLibraryData && Object.keys(cachedLibraryData).length > 0) {
        // Use cached data - this allows us to process other endpoints (drives, cartridges, etc.)
        processedLibraryData = { ...cachedLibraryData };

        // Mark library status as error since we're using stale cached data
        processedLibraryData.status = 'error';
        processedLibraryData.statusMessage = `Using cached data - current endpoint timeout: ${libraryError?.message || 'timeout'}`;

        this.logger.debug('Using cached library data from previous successful collection - operating in degraded mode', 1);
        this.logger.debug(`Cached data age: library will be processed with other fresh data (drives: ${Array.isArray(drives) ? drives.length : 0}, cartridges: ${Array.isArray(dataCartridges) ? dataCartridges.length : 0})`, 1);
      } else {
        // No cached data available - we must fail completely
        const errorMessage = libraryError
          ? `Failed to retrieve essential library information and no cached data available: ${libraryError.message}`
          : 'Failed to retrieve essential library information - no library data or cache available';
        throw new Error(errorMessage);
      }
    }

    // Filter new reports based on processed timestamps (1h window)
    const processedTimes = await this.getProcessedReportTimes();

    // Check if any fetch failed with 404 (indicates delayed reports)
    const libraryReports404 = libraryReports && typeof libraryReports === 'object' && !Array.isArray(libraryReports) && libraryReports.is404;
    const driveReports404 = driveReports && typeof driveReports === 'object' && !Array.isArray(driveReports) && driveReports.is404;
    const accessorReports404 = accessorReports && typeof accessorReports === 'object' && !Array.isArray(accessorReports) && accessorReports.is404;

    // Log 404 detection for debugging
    if (libraryReports404 || driveReports404 || accessorReports404) {
      const detected404s = [];
      if (libraryReports404) detected404s.push('library');
      if (driveReports404) detected404s.push('drives');
      if (accessorReports404) detected404s.push('accessors');
      this.logger.debug(`[processCollectedData] Detected HTTP 404 errors for 1h reports: ${detected404s.join(', ')} - will trigger 24h fallback`, 1);
    }

    // Normalize reports arrays (handle error objects)
    const libraryReportsArray = Array.isArray(libraryReports) ? libraryReports : [];
    const driveReportsArray = Array.isArray(driveReports) ? driveReports : [];
    const accessorReportsArray = Array.isArray(accessorReports) ? accessorReports : [];

    let newLibraryReports = this.filterNewReports(
      libraryReportsArray,
      processedTimes.library,
      'library'
    );
    let newDriveReports = this.filterNewReports(
      driveReportsArray,
      processedTimes.drives,
      'drives'
    );
    let newAccessorReports = this.filterNewReports(
      accessorReportsArray,
      processedTimes.accessors,
      'accessors'
    );

    // STEP 2: If no new reports found in 1h window OR any fetch failed with 404, try 24h window (fallback for delayed reports)
    let reportsFromExtendedWindow = false;
    let finalLibraryReports = libraryReportsArray;
    let finalDriveReports = driveReportsArray;
    let finalAccessorReports = accessorReportsArray;

    // Check if we need fallback: either no new reports OR any fetch failed with 404
    const needsFallback = (newLibraryReports.length === 0 && newDriveReports.length === 0 && newAccessorReports.length === 0) ||
      libraryReports404 || driveReports404 || accessorReports404;

    if (needsFallback) {
      const reason = libraryReports404 || driveReports404 || accessorReports404
        ? '404 error(s) detected'
        : 'no new reports found';
      this.logger.debug(`[processCollectedData] Step 2: ${reason} in 1h window, trying 24h fallback window`, 1);
      const reportsParams24h = this.getReportsTimeParams24h();

      // Check if sequential mode is enabled
      const sequentialMode = DataValidator.sanitizeBoolean((this.config as any).sequentialMode, false);

      let libraryReports24h: any;
      let driveReports24h: any;
      let accessorReports24h: any;

      if (sequentialMode) {
        // Fetch reports sequentially (step by step)
        this.logger.debug('[Sequential] Fetching library reports (24h)', 1);
        libraryReports24h = await this.fetchLibraryReports(reportsParams24h).catch(e => {
          this.logger.debug(`Failed: ${e.message}`, 1);
          return [];
        });

        this.logger.debug('[Sequential] Fetching drive reports (24h)', 1);
        driveReports24h = await this.fetchDriveReports(reportsParams24h).catch(e => {
          this.logger.debug(`Failed: ${e.message}`, 1);
          return [];
        });

        this.logger.debug('[Sequential] Fetching accessor reports (24h)', 1);
        accessorReports24h = await this.fetchAccessorReports(reportsParams24h).catch(e => {
          this.logger.debug(`Failed: ${e.message}`, 1);
          return [];
        });
      } else {
        // Fetch reports in parallel (original method)
        [libraryReports24h, driveReports24h, accessorReports24h] = await Promise.all([
          this.fetchLibraryReports(reportsParams24h).catch(e => {
            this.logger.debug(`Failed to fetch library reports (24h): ${e.message}`, 1);
            return [];
          }),
          this.fetchDriveReports(reportsParams24h).catch(e => {
            this.logger.debug(`Failed to fetch drive reports (24h): ${e.message}`, 1);
            return [];
          }),
          this.fetchAccessorReports(reportsParams24h).catch(e => {
            this.logger.debug(`Failed to fetch accessor reports (24h): ${e.message}`, 1);
            return [];
          })
        ]);
      }

      // Filter new reports from 24h window
      newLibraryReports = this.filterNewReports(
        Array.isArray(libraryReports24h) ? libraryReports24h : [],
        processedTimes.library,
        'library'
      );
      newDriveReports = this.filterNewReports(
        Array.isArray(driveReports24h) ? driveReports24h : [],
        processedTimes.drives,
        'drives'
      );
      newAccessorReports = this.filterNewReports(
        Array.isArray(accessorReports24h) ? accessorReports24h : [],
        processedTimes.accessors,
        'accessors'
      );

      if (newLibraryReports.length > 0 || newDriveReports.length > 0 || newAccessorReports.length > 0) {
        reportsFromExtendedWindow = true;
        // Use 24h reports for allLibraryReports/allDriveReports/allAccessorReports
        finalLibraryReports = libraryReports24h;
        finalDriveReports = driveReports24h;
        finalAccessorReports = accessorReports24h;
        this.logger.debug(`[processCollectedData] Found new reports in 24h window - will use aggregate refresh policy`, 1);
      } else {
        this.logger.debug(`[processCollectedData] No new reports found in 24h window either`, 1);
      }
    } else {
      this.logger.debug(`[processCollectedData] Found new reports in 1h window - will NOT use aggregate refresh policy`, 1);
    }

    // Store all collected data for processing
    this.config.collectedApiData = {
      libraryData: processedLibraryData,
      frames: Array.isArray(frames) ? frames : [],
      slots: Array.isArray(slots) ? slots : [],
      drives: Array.isArray(drives) ? drives : [],
      dataCartridges: Array.isArray(dataCartridges) ? dataCartridges : [],
      cleaningCartridges: Array.isArray(cleaningCartridges) ? cleaningCartridges : [],
      diagnosticCartridges: Array.isArray(diagnosticCartridges) ? diagnosticCartridges : [],
      events: Array.isArray(events) ? events : [],
      logicalLibraries: Array.isArray(logicalLibraries) ? logicalLibraries : [],
      fcPorts: Array.isArray(fcPorts) ? fcPorts : [],
      sasPorts: Array.isArray(sasPorts) ? sasPorts : [],
      ioStations: Array.isArray(ioStations) ? ioStations : [],
      powerSupplies: Array.isArray(powerSupplies) ? powerSupplies : [],
      ethernetPorts: Array.isArray(ethernetPorts) ? ethernetPorts : [],
      accessors: Array.isArray(accessors) ? accessors : [],
      dataLifetimeMetrics: Array.isArray(dataLifetimeMetrics) ? dataLifetimeMetrics : [],
      diagnosticLifetimeMetrics: Array.isArray(diagnosticLifetimeMetrics) ? diagnosticLifetimeMetrics : [],
      // Store only NEW reports (filtered by timestamp)
      newLibraryReports,
      newDriveReports,
      newAccessorReports,
      // Flag indicating if reports came from extended window (24h) - used for aggregate refresh policy
      reportsFromExtendedWindow,
      // Keep all reports for backward compatibility in config/architecture handlers
      // Use reports from whichever window was used (1h or 24h)
      allLibraryReports: Array.isArray(finalLibraryReports) ? finalLibraryReports : [],
      allDriveReports: Array.isArray(finalDriveReports) ? finalDriveReports : [],
      allAccessorReports: Array.isArray(finalAccessorReports) ? finalAccessorReports : []
    };

    this.logger.debug(`New report data: library=${newLibraryReports.length}, drives=${newDriveReports.length}, accessors=${newAccessorReports.length}`, 1);

    // Store for backward compatibility (copy all data from collectedApiData)
    this.config.additionalData = {
      ...this.config.collectedApiData,
      // Add backward compatibility aliases
      libraryReports: this.config.collectedApiData.allLibraryReports,
      driveReports: this.config.collectedApiData.allDriveReports,
      accessorReports: this.config.collectedApiData.allAccessorReports
    };

    // Initialize lifetime metrics with safety checks
    this.config.lifetimeMetrics = {
      data: Array.isArray(this.config.collectedApiData.dataLifetimeMetrics)
        ? this.config.collectedApiData.dataLifetimeMetrics
        : [],
      diagnostic: Array.isArray(this.config.collectedApiData.diagnosticLifetimeMetrics)
        ? this.config.collectedApiData.diagnosticLifetimeMetrics
        : []
    };

    // Debug output for capacity calculation troubleshooting
    this.logger.debug(`[TS4500Collector] Collected data summary for capacity calculation:`, 1);
    this.logger.debug(`[TS4500Collector] - Data cartridges: ${this.config.additionalData.dataCartridges.length}`, 1);
    this.logger.debug(`[TS4500Collector] - Data lifetime metrics: ${this.config.lifetimeMetrics.data.length}`, 1);

    // Safety check before accessing first element of lifetime metrics
    if (this.config.lifetimeMetrics.data.length > 0 && this.config.lifetimeMetrics.data[0]) {
      this.logger.debug(`[TS4500Collector] - Sample lifetime metric:`, 1);
      this.logger.debug(`[TS4500Collector] - Volser: ${this.config.lifetimeMetrics.data[0].volser || 'N/A'}`, 1);
      this.logger.debug(`[TS4500Collector] - Data written to cartridge: ${this.config.lifetimeMetrics.data[0].dataWrittenToCartridge || 'N/A'}`, 1);
    } else {
      this.logger.debug(`[TS4500Collector] - No lifetime metrics data available for debugging`, 1);
    }

    // Check for data quality issues in lifetime metrics - with safety checks
    if (this.config.lifetimeMetrics.data && Array.isArray(this.config.lifetimeMetrics.data)) {
      const lifetimeValues = this.config.lifetimeMetrics.data
        .filter(m => m && typeof m === 'object') // Filter out null/undefined elements
        .map(m => m.dataWrittenToCartridge)
        .filter(v => v !== undefined && v !== null);

      if (lifetimeValues.length > 0) {
        const uniqueValues = [...new Set(lifetimeValues)];
        const duplicatePercentage = ((lifetimeValues.length - uniqueValues.length) / lifetimeValues.length) * 100;

        this.logger.debug(`[TS4500Collector] Lifetime metrics quality check:`, 1);
        this.logger.debug(`[TS4500Collector] - Total values: ${lifetimeValues.length}`, 1);
        this.logger.debug(`[TS4500Collector] - Unique values: ${uniqueValues.length}`, 1);
        this.logger.debug(`[TS4500Collector] - Duplicate percentage: ${duplicatePercentage.toFixed(1)}%`, 1);
      } else {
        this.logger.debug(`[TS4500Collector] - No valid lifetime values found for quality check`, 1);
      }
    } else {
      this.logger.debug(`[TS4500Collector] - Lifetime metrics data is not a valid array`, 1);
    }

    // Calculate port information for drives
    this.calculateDrivePortInfo(this.config.collectedApiData.fcPorts, this.config.collectedApiData.sasPorts);

    this.logger.debug(`Collected all API data: ${Object.keys(this.config.collectedApiData).length} endpoint types`, 1);
  }

  /**
   * Process library information from collected data according to IBM TS4500 documentation
   */
  private processLibraryInfo(): LibraryInfo {
    const apiData = this.config.collectedApiData;
    const libInfo = apiData.libraryData;
    const frames = apiData.frames;
    const slots = apiData.slots;
    const drives = apiData.drives;

    // Calculate actual slot usage from slots array (how many slots have cartridges)
    const physicalSlots = slots.length;
    const occupiedSlots = slots.filter(s => {
      // Check if slot has contents and at least one tier is not null
      return s.state === 'normal' &&
        s.contents &&
        Array.isArray(s.contents) &&
        s.contents.some(c => c !== null && c !== undefined);
    }).length;

    return {
      serialNumber: libInfo.sn || 'Unknown',
      model: libInfo.name || 'TS4500',
      firmwareVersion: libInfo.firmware || 'Unknown',
      status: TapeUtils.normalizeStatus(libInfo.status || 'unknown'),

      // Physical slot capacity (according to IBM: totalCapacity = physical cartridge slots)
      totalSlots: libInfo.totalCapacity || physicalSlots,
      usedSlots: occupiedSlots, // Actual slots with cartridges

      // Cartridge counts (according to IBM documentation)
      totalCartridges: libInfo.totalCartridges || 0, // All cartridges in library
      assignedCartridges: libInfo.assignedCartridges || 0, // Cartridges assigned to logical libraries
      licensedCapacity: libInfo.licensedCapacity || libInfo.totalCapacity || physicalSlots, // Licensed capacity

      // Drive counts
      totalDrives: drives?.length || frames?.reduce((sum, frame) => sum + (frame.driveCount || 0), 0) || 0,
      assignedDrives: drives?.filter(d => d.logicalLibrary !== null && d.logicalLibrary !== undefined).length || 0
    };
  }

  /**
   * Process drives information from collected data
   */
  private processDrives(): DriveInfo[] {
    const apiData = this.config.collectedApiData;
    const drivesData = apiData.drives;
    const fcPorts = apiData.fcPorts;
    const sasPorts = apiData.sasPorts;

    // Store port information separately
    this.config.drivePortInfo = {};

    return drivesData.map(drive => {
      const driveId = drive.location || drive.sn || 'Unknown';

      // Store port counts for each drive
      this.config.drivePortInfo[driveId] = {
        fcPorts: fcPorts?.filter(p => p.driveLocation === drive.location).length || 0,
        sasPorts: sasPorts?.filter(p => p.driveLocation === drive.location).length || 0
      };

      return {
        id: driveId,
        serialNumber: drive.sn || 'Unknown',
        location: drive.location || 'Unknown',
        model: drive.mtm || 'Unknown',
        status: TapeUtils.normalizeStatus(drive.state || 'unknown'),
        type: this.getMediaTypeFromCart({ mediaType: drive.mediaType }),
        interface: drive.interface || 'Unknown',
        interfaceMode: drive.interfaceMode, // Include interface mode from raw API data
        firmware: drive.firmware || 'Unknown',
        operation: drive.operation || 'idle',
        volser: drive.volser || null,
        logicalLibrary: drive.logicalLibrary || null,
        wwnn: drive.wwnn, // Include WWNN from raw API data
        // Include other fields that are available in raw API data
        mtm: drive.mtm,
        mediaType: drive.mediaType,
        state: drive.state,
        accessible: drive.accessible !== undefined ? String(drive.accessible) : undefined,
        barcode: drive.barcode,
        beacon: drive.beacon !== undefined ? String(drive.beacon) : undefined,
        encryption: drive.encryption !== undefined ? String(drive.encryption) : undefined,
        lastCleaned: drive.lastCleaned,
        use: drive.use
      };
    });
  }

  /**
   * Process media information from collected data
   */
  private async processMedia(): Promise<MediaInfo[]> {
    const apiData = this.config.collectedApiData;
    const dataCartridges = apiData.dataCartridges;
    const cleaningCartridges = apiData.cleaningCartridges;
    const diagnosticCartridges = apiData.diagnosticCartridges;

    const media: MediaInfo[] = [];

    // Process data cartridges
    if (Array.isArray(dataCartridges)) {
      dataCartridges.forEach(cart => {
        media.push({
          volser: cart.volser || 'Unknown',
          barcode: cart.volser || 'Unknown',
          location: cart.location || 'Unknown',
          type: this.getMediaTypeFromCart(cart),
          status: TapeUtils.normalizeStatus(cart.status || 'unknown'),
          encrypted: cart.isEncrypted === true ? 'enabled' : 'disabled',
          lifetimeMetrics: cart.lifetimeMetrics
        });
      });
    }

    // Process cleaning cartridges
    if (Array.isArray(cleaningCartridges)) {
      cleaningCartridges.forEach(cart => {
        media.push({
          volser: cart.volser,
          barcode: cart.volser,
          location: cart.location || 'Unknown',
          type: this.getMediaTypeFromCart(cart),
          status: TapeUtils.normalizeStatus(cart.status || 'unknown'),
          encrypted: 'disabled',
          remainingCleans: cart.remainingCleans
        });
      });
    }

    // Process diagnostic cartridges
    if (Array.isArray(diagnosticCartridges)) {
      diagnosticCartridges.forEach(cart => {
        media.push({
          volser: cart.volser,
          barcode: cart.volser,
          location: cart.location || 'Unknown',
          type: this.getMediaTypeFromCart(cart),
          status: TapeUtils.normalizeStatus(cart.status || 'unknown'),
          encrypted: cart.isEncrypted === true ? 'enabled' : 'disabled',
          lifetimeMetrics: cart.lifetimeMetrics
        });
      });
    }

    return media;
  }

  /**
   * Process events from collected data
   */
  private processEvents(): EventInfo[] {
    const apiData = this.config.collectedApiData;
    const eventsData = apiData.events;

    return eventsData.map(event => ({
      id: event.ID?.toString() || 'Unknown',
      timestamp: event.time || new Date().toISOString(),
      severity: this.normalizeSeverity(event.severity),
      message: event.description || 'No message',
      component: event.location || event.user,
      resolved: false,
      // Additional fields from real data
      errorCode: event.errorCode,
      user: event.user,
      location: event.location,
      state: event.state
    }));
  }

  /**
   * Get media type from cartridge data
   * Supports both LTO (L6, L7, L8, L9) and IBM 3592 (JE, JD, JC, etc.) media types
   */
  private getMediaTypeFromCart(cart: any): string {
    // Check type field first (L6, L7, L8, L9, JE, JD, JC, etc.)
    if (cart.type) {
      // LTO types
      const ltoTypeMap: Record<string, string> = {
        'L6': 'L6',
        'L7': 'L7',
        'L8': 'L8',
        'L9': 'L9',
        'M8': 'M8'
      };
      if (ltoTypeMap[cart.type]) {
        return ltoTypeMap[cart.type];
      }

      // IBM 3592 types (JE, JD, JC, JB, JA, JM, JL, JK)
      if (cart.type.match(/^J[A-Z]$/i)) {
        return cart.type.toUpperCase();
      }
    }

    // For IBM 3592 media, use TapeUtils detection (single source of truth)
    if (cart.mediaType === '3592' && cart.volser) {
      const detected3592Type = TapeUtils.detect3592TypeFromVolser(cart.volser);
      if (detected3592Type) {
        return detected3592Type;
      }
    }

    // Try to extract LTO type from volser/barcode
    if (cart.volser) {
      const ltoMatch = cart.volser.match(/L(\d+)$/i);
      if (ltoMatch) {
        const detectedType = `L${ltoMatch[1]}`;
        return detectedType;
      }
    }

    // Check typeDescription
    if (cart.typeDescription) {
      // Check for IBM 3592 types
      const j3592Match = cart.typeDescription.match(/(J[A-Z])/i);
      if (j3592Match) {
        return j3592Match[1].toUpperCase();
      }

      // Check for LTO types
      const ltoMatch = cart.typeDescription.match(/LTO-(\d+)/i);
      if (ltoMatch) {
        return `L${ltoMatch[1]}`;
      }

      this.logger.debug(`[TS4500Collector] Using typeDescription: ${cart.typeDescription}`, 1);
      return cart.typeDescription;
    }

    // Default fallback based on mediaType
    if (cart.mediaType === '3592') {
      return 'JE'; // Default 3592 type (20TB)
    }

    return cart.mediaType || 'L7'; // Default LTO-7 for LTO media
  }

  /**
   * Normalize event severity
   */
  private normalizeSeverity(severity: string): string {
    const severityMap: Record<string, string> = {
      'information': 'info',
      'warning': 'warning',
      'error': 'error',
      'critical': 'error'
    };

    return severityMap[severity?.toLowerCase()] || severity?.toLowerCase() || 'info';
  }


  /**
   * Calculate port information for each drive
   */
  private calculateDrivePortInfo(fcPorts: any[], sasPorts: any[]): void {
    this.config.drivePortInfo = {};

    // Process collected drives to calculate port counts
    const drives = this.config.additionalData?.drives || [];
    drives.forEach(drive => {
      const driveId = this.hashId(drive.location || drive.serialNumber || `drive_${Date.now()}`);

      // Count FC ports for this drive
      const fcPortCount = Array.isArray(fcPorts)
        ? fcPorts.filter(p => p.driveLocation === drive.location).length
        : 0;

      // Count SAS ports for this drive
      const sasPortCount = Array.isArray(sasPorts)
        ? sasPorts.filter(p => p.driveLocation === drive.location).length
        : 0;

      this.config.drivePortInfo[driveId] = {
        fcPorts: fcPortCount,
        sasPorts: sasPortCount
      };
    });
  }

  /**
   * Helper Methods
   */

  /**
   * Create hash identifier
   */
  protected hashId(identifier: string): string {
    // Comment out during development for readability
    // return UtilityFunctions.createHashKey(identifier);

    // Development format - handle undefined/null identifier
    if (!identifier || typeof identifier !== 'string') {
      return 'unknown_id';
    }

    const result = identifier.replace(/[^a-zA-Z0-9]/g, '_');
    return result;
  }

  /**
   * Create composite identifier for cartridges
   */
  private createCompositeId(volser: string, internalAddress: string): string {
    return `${volser}_${internalAddress}`;
  }


  normalizeOperationToNumber(operation: string): number {
    /*
    null	The drive is not online.
empty	No cartridge is present.
loading	Cartridge is loading and doing initial optimization after first mount.
ready	Cartridge is loaded and ready for host operations.
unloading	Cartridge is unloading after eject.
unloaded	Cartridge is ejected but still present.
*/
    const operationMap: Record<string, number> = {
      'null': 0,
      'empty': 0,
      'loading': 1,
      'ready': 2,
      'unloading': 3,
      'unloaded': 4
    };
    return operationMap[operation?.toLowerCase()] || 0;
  }

  /**
   * Normalize status to standard values
   */
  private normalizeStatus(status: string): string {
    // Use tape-core normalization for consistency, then map vendor-specific severities
    const normalized = TapeUtils.normalizeStatus(status);
    if (normalized === 'error' || normalized === 'failed' || normalized === 'offline') return 'error';
    if (normalized === 'warning') return 'warning';
    if (normalized === 'ok' || normalized === 'ready' || normalized === 'online' || normalized === 'normal') return 'ok';
    return 'unknown';
  }

  /**
   * Generate architecture data for UI navigation using new modular system
   */
  generateArchitecture(data: TapeLibraryData): TapeArchitecture {
    this.logger.debug(`=== GENERATING ARCHITECTURE WITH NEW SYSTEM ===`, 1);

    if (!this.architectureBuilder) {
      const { TS4500ArchitectureManager } = require('./configuration/TS4500ArchitectureManager');
      this.architectureBuilder = new TS4500ArchitectureManager(this.config, this.config.additionalData);
    }

    this.architectureBuilder.setAdditionalData(this.config.additionalData);
    const architecture = this.architectureBuilder.buildArchitecture(data);

    this.logger.debug(`=== NEW ARCHITECTURE GENERATED ===`, 1);
    this.logger.debug(`Total architecture items: ${architecture.length}`, 1);

    return architecture;
  }

  /**
   * Generate configuration using TS4500ConfigurationManager (proper architecture)
   */
  generateConfiguration(data: TapeLibraryData): any {
    this.logger.debug(`=== GENERATING TS4500 CONFIGURATION USING MANAGER ===`, 1);

    // Initialize configuration manager if not already done
    if (!this.configurationManager) {
      const { TS4500ConfigurationManager } = require('./configuration/TS4500ConfigurationManager');
      this.configurationManager = new TS4500ConfigurationManager(
        this.config,
        this.config.additionalData,
        this.config.lifetimeMetrics
      );
    }

    // Update manager with current data
    this.configurationManager.setAdditionalData(this.config.additionalData);
    this.configurationManager.setLifetimeMetrics(this.config.lifetimeMetrics);

    // Generate configuration using proper handlers
    const configuration = this.configurationManager.generateConfiguration(data);

    // Reconcile: keep only flattened top-level keys that exist in architecture, and group keys
    try {
      this.reconcileConfigWithArchitecture(configuration, data);
    } catch (e) {
      this.logger.debug(`[TS4500Collector] reconcileConfigWithArchitecture failed: ${e instanceof Error ? e.message : String(e)}`);
    }

    this.logger.debug(`=== TS4500 CONFIGURATION GENERATED USING MANAGER ===`, 1);
    this.logger.debug(`Configuration keys: ${Object.keys(configuration).join(', ')}`, 1);

    return configuration;
  }


  /**
   * Ensure config top-level keys align with architecture item_ids
   *
   * Removes configuration objects that don't exist in the current architecture.
   * Keeps only:
   * - Group objects (ending with '_id')
   * - Device objects (hostcfg_id)
   * - Individual items that exist in architecture
   *
   * @example
   * // Before reconcile:
   * {
   *   "library_hostcfg_id": { ... },           // device - kept
   *   "drives_hostcfg_id_id": { ... },         // group - kept
   *   "slots_hostcfg_id_id": { ... },          // group - kept
   *   "hostcfg_drive123": { ... },             // in architecture - kept
   *   "hostcfg_drive999": { ... },             // NOT in architecture - DELETED
   *   "hostcfg_slot456": { ... },              // in architecture - kept
   * }
   *
   * // After reconcile:
   * {
   *   "library_hostcfg_id": { ... },
   *   "drives_hostcfg_id_id": { ... },
   *   "slots_hostcfg_id_id": { ... },
   *   "hostcfg_drive123": { ... },
   *   "hostcfg_slot456": { ... },
   *   // hostcfg_drive999 was deleted
   * }
   */
  private reconcileConfigWithArchitecture(configObj: Record<string, any>, data: TapeLibraryData): void {
    const hostcfgId = this.config.hostcfg_id;
    // Build (or reuse) architecture to gather valid item_ids
    const architecture = this.generateArchitecture(data);
    const validIds = new Set<string>(architecture.map((i: any) => i.item_id));

    Object.keys(configObj).forEach(key => {
      const isGroup = key.endsWith('_id');
      const isDevice = key === hostcfgId;
      if (!isGroup && !isDevice && !validIds.has(key)) {
        delete configObj[key];
      }
    });
  }

  /**
   * Generate performance metrics
   */
  generatePerformance(data: TapeLibraryData): Record<string, any> {
    this.logger.debug(`Generating TS4500 performance metrics`, 1);

    try {
      if (!this.performanceManager) {
        const { TS4500PerformanceManager } = require('./configuration/TS4500PerformanceManager');
        this.performanceManager = new TS4500PerformanceManager(
          this.config,
          this.config.additionalData,
          this.config.lifetimeMetrics
        );
      }

      this.performanceManager.setAdditionalData(this.config.additionalData);
      this.performanceManager.setLifetimeMetrics(this.config.lifetimeMetrics);

      const performance = this.performanceManager.generatePerformance(data);

      this.logger.debug(`Performance metrics generated successfully`, 1);
      this.logger.debug(`Performance sections: ${Object.keys(performance.ibmts4500).join(', ')}`, 1);

      return performance;

    } catch (error) {
      this.logger.error(`Error generating TS4500 performance: ${error.message}`);
      throw error;
    }
  }

  /**
   * Generate health status using TS4500HealthManager
   */
  generateHealthStatus(data: TapeLibraryData): any {
    this.logger.debug(`=== GENERATING TS4500 HEALTH STATUS USING MANAGER ===`, 1);

    try {
      if (!this.healthManager) {
        const { TS4500HealthManager } = require('./configuration/TS4500HealthManager');
        this.healthManager = new TS4500HealthManager(
          this.config,
          this.config.additionalData
        );
      }

      this.healthManager.setAdditionalData(this.config.additionalData);
      const healthStatus = this.healthManager.generateHealthStatus(data);

      this.logger.debug(`=== TS4500 HEALTH STATUS GENERATED USING MANAGER ===`, 1);
      this.logger.debug(`Health status generated successfully`, 1);

      return healthStatus;

    } catch (error) {
      this.logger.error(`Error generating TS4500 health status: ${error.message}`);
      throw error;
    }
  }
}