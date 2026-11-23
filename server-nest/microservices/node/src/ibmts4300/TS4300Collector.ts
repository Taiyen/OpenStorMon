/**
 * IBM TS4300 Tape Library Collector
 *
 * Comprehensive collector for TS4300 based on TS4500 architecture
 * with full API integration, status mapping, and robust error handling
 *
 * Configuration options (Advanced settings):
 * - deriveFcPortWwn (boolean, default: true): Derive the FC port name of drives with library-assigned
 *   names (WWNN 5000E11..., WWPN = WWNN + 1). The API returns only the WWNN, SAN switches report the WWPN,
 *   so the derived WWPN connects drives to switch ports in the SAN Switch - Tape topology.
 *   Set to false when the library uses a different naming scheme.
 *
 * @example
 * // Disable FC port name derivation in device configuration:
 * {
 *   "deriveFcPortWwn": false
 * }
 */

import { BaseCollector, TapeLibraryData, LibraryInfo, DriveInfo, MediaInfo, EventInfo, TapeArchitecture, TapeAnalysisResult, TapeCustomerSummary, EthernetPortUtils } from '../tape-core';
import { TapeUtils } from '../tape-core/utils/TapeUtils';
import { UtilityFunctions } from '../ts-modules/UtilityFunctions';
import { TS4300StatusMapper } from './helpers/TS4300StatusMapper';
import { TS4300Utils } from './utils/TS4300Utils';
import { STATUS } from '@const/healthStatus.constants';
import {
  TS4300Library,
  TS4300DriveBasic,
  TS4300DriveInfo,
  TS4300LibraryInventory,
  TS4300LogicalLibrary,
  TS4300EthernetPort,
  TS4300Accessor,
  TS4300Event,
  TS4300MountHistory,
  TS4300_API_ENDPOINTS,
  DeviceType,
  DellML3BaseInfo,
  DellML3LibraryStatus,
  SavedCacheData,
  TokenCacheData,
} from './types/TS4300ApiTypes';
import { ApiError, isApiError, ApiErrorUtils } from '../ts-modules/ApiError';
import * as https from 'https';

// Token validity duration - IBM recommends 2 hours, we use 1.9 hours (6840s) to be safe
// If IBM changes token expiration, 401 error will trigger automatic re-authentication
const TOKEN_VALIDITY_MS = 1.9 * 60 * 60 * 1000; // 1.9 hours in milliseconds

export class TS4300Collector extends BaseCollector {
  private sessionToken: string | null = null;
  private deviceType: DeviceType = DeviceType.TS4300; // Auto-detected during authentication
  private basePath: string = '/v1'; // Auto-detected: /v1 for TS4300, /rest for Dell ML3
  private collectedData: {
    library?: TS4300Library;
    baseInfo?: DellML3BaseInfo; // Dell-specific rich library info
    libraryStatus?: DellML3LibraryStatus; // Dell-specific status info
    drives?: TS4300DriveBasic[];
    driveDetails?: TS4300DriveInfo[];
    inventory?: TS4300LibraryInventory;
    logicalLibraries?: TS4300LogicalLibrary[];
    logicalLibrariesMediaInfo?: any[]; // Mediainfo for logical libraries
    ethernetPorts?: TS4300EthernetPort[];
    accessors?: TS4300Accessor | TS4300Accessor[];
    events?: TS4300Event[];
    mountHistory?: TS4300MountHistory[];
    libraryMediaInfo?: any[]; // Mediainfo for the library
  } = {};

  /**
   * Build API URL for TS4300
   */
  protected buildApiUrl(): string {
    // TS4300 uses port 3031 by default
    const port = this.config.apiPort || 3031;
    return `https://${this.config.host}:${port}`;
  }



  /**
   * Make authenticated request with session token and retry logic
   */
  protected async makeRequestWithToken(endpoint: string, method: string = 'GET', body?: any): Promise<any> {
    const url = this.apiUrl + endpoint;
    const options: https.RequestOptions = {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(this.sessionToken && this.sessionToken !== 'authenticated' && {
          'Authorization': this.sessionToken.startsWith('Bearer ') ? this.sessionToken : `Bearer ${this.sessionToken}`
        })
        // this ***** takes 3hours of my life to fix out, who today send the token with Bearer prefix?
        //...(this.sessionToken && this.sessionToken !== 'authenticated' && { 'Authorization': `Bearer ${this.sessionToken}` })
      },
      rejectUnauthorized: false, // Allow self-signed certificates
      timeout: (this.config as any).timeout || 30000 // Cast to any to access timeout
    };

    const data = body ? JSON.stringify(body) : undefined;
    if (data) {
      options.headers['Content-Length'] = Buffer.byteLength(data).toString();
    }

    return new Promise((resolve, reject) => {
      const req = https.request(url, options, (res) => {
        let responseData = '';

        res.on('data', chunk => responseData += chunk);
        res.on('end', () => {
          try {
            if (res.statusCode >= 200 && res.statusCode < 300) {
              const result = responseData ? JSON.parse(responseData) : {};
              resolve(result);
            } else {
              // Create simple API error
              const errorMessage = responseData || res.statusMessage || 'Unknown error';
              reject(new ApiError(
                `HTTP ${res.statusCode}: ${errorMessage}`,
                res.statusCode,
                endpoint,
                responseData,
                method
              ));
            }
          } catch (parseError) {
            // Create parsing error as API error
            this.logger.error(`Failed to parse response from ${endpoint}: ${parseError.message}`);
            reject(new ApiError(
              `Failed to parse JSON response: ${parseError.message}`,
              500, // Treat parsing errors as server errors
              endpoint,
              responseData,
              method
            ));
          }
        });
      });

      req.on('error', (networkError) => {
        // For network errors, just use the original error
        reject(networkError);
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Request timeout for ${endpoint} after ${(this.config as any).timeout || 30000}ms`));
      });

      if (data) req.write(data);
      req.end();
    });
  }

  /**
   * Fetch data with retry mechanism
   * Improved with token invalidation on 401 errors
   */
  private async fetchWithRetry(endpoint: string, retries: number = 3): Promise<any> {
    for (let i = 0; i < retries; i++) {
      try {
        return await this.makeRequestWithToken(endpoint);
      } catch (error) {
        // Log HTTP status code if available
        const statusCode = isApiError(error) ? error.httpStatusCode : 'N/A';
        this.logger.debug(`Attempt ${i + 1} failed for ${endpoint}: ${error.message} (HTTP ${statusCode})`, 1);

        // Simple error handling
        if (isApiError(error)) {
          // For API errors, check if we should retry
          if (error.isAuthError() && error.isTokenExpired() && i < retries - 1) {
            const now = new Date().toISOString();
            this.logger.info(`Re-authenticating at ${now} due to 401 Unauthorized response from server - token may have expired on server side`);

            // Invalidate cached token and re-authenticate
            await this.invalidateToken();
            await this.authenticate();

            this.logger.info('Re-authentication completed successfully - retrying request with new token');

            // Continue to retry with new token
          } else if (error.isInvalidCredentials()) {
            // Don't retry for invalid credentials - fail immediately
            this.logger.error(`Authentication failed with invalid credentials (HTTP ${error.httpStatusCode}) - not retrying`);
            throw error;
          } else if (error.isRetryable() && i < retries - 1) {
            this.logger.debug(`Server error (HTTP ${error.httpStatusCode}), will retry`, 1);
          } else if (error.isClientError()) {
            this.logger.error(`Client error (HTTP ${error.httpStatusCode}) for ${endpoint} - not retrying`);
            throw error;
          }
        } else {
          // For network errors and others, retry if not last attempt
          const errorType = error.code || 'Unknown';
          this.logger.debug(`Network/other error (${errorType}): ${error.message}`, 1);
          if (error.message.includes('ENOTFOUND')) {
            // Don't retry DNS resolution errors
            this.logger.error(`DNS resolution failed for ${endpoint} - not retrying`);
            throw error;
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
   * Get dynamic endpoint based on device type
   * Converts /v1 paths to /rest for Dell ML3, handles special cases
   */
  private getEndpoint(endpoint: string): string {
    if (this.deviceType === DeviceType.DELL_ML3) {
      // Map specific endpoints that differ between TS4300 and Dell
      const endpointMap: Record<string, string> = {
        [TS4300_API_ENDPOINTS.LIBRARY]: TS4300_API_ENDPOINTS.LIBRARY_BASEINFO,
        [TS4300_API_ENDPOINTS.LOGICAL_LIBRARY_INFO]: TS4300_API_ENDPOINTS.PARTITION_INFO,
        [TS4300_API_ENDPOINTS.LOGICAL_LIBRARY_INVENTORY]: TS4300_API_ENDPOINTS.PARTITION_INVENTORY,
        [TS4300_API_ENDPOINTS.LOGICAL_LIBRARY_MEDIAINFO]: '/rest/partition/mediainfo', // Dell uses partition instead of logicalLibrary
      };

      // If we have specific mapping, use it
      if (endpointMap[endpoint]) {
        return endpointMap[endpoint];
      }

      // Otherwise, just convert /v1 to /rest
      return endpoint.replace('/v1', '/rest');
    }

    return endpoint;
  }

  /**
   * Normalize data from both TS4300 and Dell ML3 to unified format
   * Converts Partition fields to LogicalLibrary for consistency
   */
  private normalizeLogicalLibrary(data: any): TS4300LogicalLibrary {
    // If Dell ML3 format (has Partition fields), map to TS4300 format
    if (data.PartitionNumber !== undefined) {
      return {
        ...data,
        LogicalLibraryNumber: data.PartitionNumber ?? data.LogicalLibraryNumber,
        LunPrimaryDrive: data.LunMasterDrive ?? data.LunPrimaryDrive,
        LunPrimaryDriveArr: data.LunMasterDriveArr ?? data.LunPrimaryDriveArr,
        LunPrimaryDrivePhys: data.LunMasterDrivePhys ?? data.LunPrimaryDrivePhys,
        LunPrimaryDrivePhysArr: data.LunMasterDrivePhysArr ?? data.LunPrimaryDrivePhysArr,
      };
    }

    // Already in TS4300 format
    return data;
  }

  /**
   * Normalize slot/media data - handle both LogicalLibrary and Partition fields
   */
  private normalizeSlotOrMedia(data: any): any {
    if (data.Partition !== undefined && data.LogicalLibrary === undefined) {
      return {
        ...data,
        LogicalLibrary: data.Partition,
      };
    }
    return data;
  }

  /**
   * Get MAC address from Dell BaseInfo - supports both typo version (MacAdress) and correct version (MacAddress)
   * Prefers correct spelling if both exist
   */
  private getDellMacAddress(baseInfo: DellML3BaseInfo, port: 1 | 2): string | undefined {
    if (!baseInfo.BaseInfo) return undefined;

    if (port === 1) {
      // Prefer correct spelling, fallback to typo
      const macAddress = baseInfo.BaseInfo.MacAddress_1 || baseInfo.BaseInfo.MacAdress_1;
      if (baseInfo.BaseInfo.MacAddress_1) {
        this.logger.debug(`Dell ML3: Using correct field name "MacAddress_1"`, 2);
      } else if (baseInfo.BaseInfo.MacAdress_1) {
        this.logger.debug(`Dell ML3: Using typo field name "MacAdress_1" (Dell API has spelling error)`, 2);
      }
      return macAddress;
    } else {
      const macAddress = baseInfo.BaseInfo.MacAddress_2 || baseInfo.BaseInfo.MacAdress_2;
      if (baseInfo.BaseInfo.MacAddress_2) {
        this.logger.debug(`Dell ML3: Using correct field name "MacAddress_2"`, 2);
      } else if (baseInfo.BaseInfo.MacAdress_2) {
        this.logger.debug(`Dell ML3: Using typo field name "MacAdress_2" (Dell API has spelling error)`, 2);
      }
      return macAddress;
    }
  }

  /**
   * Normalize Dell ML3 BaseInfo to TS4300 Library format
   * Status will be updated later from LibHealth after library status is fetched
   * Note: Dell API has different field names than expected (ProductID, BaseFWRevision, MacAdress with typo)
   */
  private normalizeDellBaseInfoToLibrary(baseInfo: DellML3BaseInfo): TS4300Library {
    return {
      name: baseInfo.BaseInfo?.ProductID || 'Dell ML3 Library',
      sn: baseInfo.BaseInfo?.SerialNumber || 'Unknown',
      firmware: baseInfo.BaseInfo?.BaseFWRevision || 'Unknown',
      status: 'ok', // Default, will be updated from LibHealth if available
      // Other fields not available in baseinfo, will be filled from inventory
    };
  }

  /**
   * Authenticate with TS4300/Dell ML3 using username/password
   * Auto-detects device type (TS4300 vs Dell ML3) based on successful login endpoint
   *
   * Token Caching Implementation:
   * - Checks for valid cached token first (valid for 1.9 hours)
   * - Only performs login if no valid token exists
   * - Saves token to cache after successful login
   * - IBM recommends reusing token to avoid memory leak in TS4300 firmware
   */
  async authenticate(): Promise<void> {
    // Check if we have a valid cached token
    const cachedToken = await this.getTokenFromCache();
    if (cachedToken && this.isTokenValid(cachedToken)) {
      this.sessionToken = cachedToken.token;
      this.authToken = cachedToken.token;
      this.deviceType = cachedToken.deviceType || DeviceType.TS4300;
      this.basePath = cachedToken.basePath || '/v1';

      const remainingMinutes = Math.floor((cachedToken.expiresAt - Date.now()) / 60000);
      const cachedSince = new Date(cachedToken.timestamp).toISOString();
      const expiresAt = new Date(cachedToken.expiresAt).toISOString();

      this.logger.info(`Using cached Bearer token (valid for ${remainingMinutes} more minutes, cached since: ${cachedSince}, expires: ${expiresAt})`);
      this.logger.debug(`Token details: deviceType=${this.deviceType}, basePath=${this.basePath}`, 2);
      return;
    }

    // No valid token - perform login
    if (cachedToken && !this.isTokenValid(cachedToken)) {
      const expiredAt = new Date(cachedToken.expiresAt).toISOString();
      this.logger.info(`Cached token expired at ${expiredAt} - requesting new token from API`);
    } else {
      this.logger.info('No cached token found - performing initial authentication');
    }

    // Try /v1/login first, then /rest/login if that fails
    const endpoints = [
      { path: TS4300_API_ENDPOINTS.LOGIN, type: DeviceType.TS4300, basePath: '/v1' },
      { path: TS4300_API_ENDPOINTS.LOGIN_FALLBACK, type: DeviceType.DELL_ML3, basePath: '/rest' }
    ];

    for (const endpoint of endpoints) {
      try {
        const response = await this.makeRequestWithToken(endpoint.path, 'POST', {
          username: this.config.apiUsername,
          password: this.config.apiPassword
        });

        if (response.token) {
          this.sessionToken = response.token;
          this.authToken = response.token;
          this.deviceType = endpoint.type;
          this.basePath = endpoint.basePath;

          const now = new Date().toISOString();
          this.logger.info(`Authentication successful at ${now} - detected ${this.deviceType} (using ${this.basePath})`);

          // Save token to cache
          await this.saveTokenToCache(response.token, endpoint.type, endpoint.basePath);

          return;
        } else if (response.status === 'success' || response.status === 'ok') {
          this.sessionToken = 'authenticated';
          this.authToken = 'authenticated';
          this.deviceType = endpoint.type;
          this.basePath = endpoint.basePath;
          this.logger.info(`Authentication successful (no token) - detected ${this.deviceType} (using ${this.basePath})`);
          return;
        }
      } catch (error) {
        // If 401/404, try next endpoint
        if (isApiError(error) && (error.httpStatusCode === 401 || error.httpStatusCode === 404)) {
          continue;
        }
        // For other errors, throw immediately
        throw error;
      }
    }

    throw new Error('Authentication failed on all login endpoints');
  }

  /**
   * Collect all data from TS4300 API
   */
  async collectData(): Promise<TapeLibraryData> {
    this.logger.debug('Collecting data', 1);
    await this.authenticate();
    await this.collectAllApiData();

    const library = this.processLibraryInfo();
    const drives = this.processDrives();
    const media = await this.processMedia();
    const events = this.processEvents();

    const tapeLibraryData: TapeLibraryData = {
      library,
      drives,
      media,
      events,
      collectionTimestamp: new Date().toISOString(),
      timestamp: Date.now()
    };

    // Save current data for next collection cycle
    await this.saveCurrentData(tapeLibraryData);

    return tapeLibraryData;
  }

  /**
   * Collect all API data in parallel where possible
   * Handles both TS4300 and Dell ML3 with fallback logic
   */
  private async collectAllApiData(): Promise<void> {
    try {
      // Get API version first
      try {
        const apiVersion = await this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.API_VERSION));
        this.logger.debug(`API Version: ${apiVersion.version} (${this.deviceType})`, 1);
      } catch (error) {
        this.logger.debug('Could not get API version: ' + error.message, 1);
      }

      // Collect core data first - capture errors for better diagnostics
      let libraryError: Error | null = null;

      // Library info - different endpoints for TS4300 vs Dell
      let library = null;
      let baseInfo = null;
      if (this.deviceType === DeviceType.DELL_ML3) {
        // Dell ML3: use /rest/library/baseinfo for richer data
        baseInfo = await this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.LIBRARY)).catch(e => {
          libraryError = e;
          this.logger.debug('Dell BaseInfo data failed: ' + e.message, 1);
          return null;
        });
        this.collectedData.baseInfo = baseInfo;
        // Convert Dell BaseInfo to TS4300 Library format for compatibility
        if (baseInfo) {
          library = this.normalizeDellBaseInfoToLibrary(baseInfo);
        }
      } else {
        // TS4300: use /v1/library
        library = await this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.LIBRARY)).catch(e => {
          libraryError = e;
          this.logger.debug('Library data failed: ' + e.message, 1);
          return null;
        });
      }

      // Drives list - only TS4300 has this, Dell returns drives in inventory
      let drives = null;
      if (this.deviceType === DeviceType.TS4300) {
        drives = await this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.DRIVES)).catch(e => {
          this.logger.debug('Drives data failed: ' + e.message, 1);
          return null;
        });
      }

      // Common endpoints for both devices
      const [inventory, events] = await Promise.all([
        this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.LIBRARY_INVENTORY)).catch(e => {
          this.logger.debug('Inventory data failed: ' + e.message, 1);
          return null;
        }),
        // Events - only for TS4300, Dell ML3 events are not processed
        this.deviceType === DeviceType.TS4300
          ? this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.EVENTS)).catch(e => {
            this.logger.debug('Events data failed: ' + e.message, 1);
            return null;
          })
          : Promise.resolve(null) // Dell ML3: skip events
      ]);

      // Normalize inventory data (Partition -> LogicalLibrary)
      if (inventory && inventory.Slots) {
        inventory.Slots = inventory.Slots.map((slot: any) => this.normalizeSlotOrMedia(slot));
      }
      if (inventory && inventory.Drives) {
        inventory.Drives = inventory.Drives.map((drive: any) => this.normalizeSlotOrMedia(drive));
      }

      this.collectedData.library = library;
      this.collectedData.drives = drives;
      this.collectedData.inventory = inventory;
      this.collectedData.events = events;

      // Log event collection status
      if (this.deviceType === DeviceType.DELL_ML3) {
        this.logger.debug('Dell ML3: Events are not collected (different structure)', 1);
      }

      // Check if critical data collection failed - library info is essential for testing
      if (!library) {
        const errorMessage = libraryError
          ? `Failed to retrieve essential library information: ${libraryError.message}`
          : 'Failed to retrieve essential library information - unknown error occurred';
        throw new Error(errorMessage);
      }

      // Collect additional data with device-specific handling
      const [driveDetails, logicalLibraries, ethernetPorts, accessors, libraryStatus, mountHistory, libraryMediaInfo] = await Promise.all([
        // Drive details - common endpoint
        this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.DRIVES_INFO)).catch(e => {
          this.logger.debug('Drive details failed: ' + e.message, 1);
          return null;
        }),
        // Logical libraries - different endpoint names but same structure
        this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.LOGICAL_LIBRARY_INFO)).catch(e => {
          this.logger.debug('Logical libraries/partitions failed: ' + e.message, 1);
          return null;
        }),
        // Ethernet ports - only TS4300 has dedicated endpoint, Dell has MAC in baseinfo
        this.deviceType === DeviceType.TS4300
          ? this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.ETHERNET_PORTS)).catch(e => {
            this.logger.debug('Ethernet ports failed: ' + e.message, 1);
            return null;
          })
          : Promise.resolve(null), // Dell doesn't have this endpoint
        // Accessors - only TS4300 has dedicated endpoint, Dell has data in library/status
        this.deviceType === DeviceType.TS4300
          ? this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.ACCESSORS)).catch(e => {
            this.logger.debug('Accessors failed: ' + e.message, 1);
            return null;
          })
          : Promise.resolve(null), // Will fetch from library/status for Dell
        // Library status - only for Dell to get accessor info
        this.deviceType === DeviceType.DELL_ML3
          ? this.fetchWithRetry(TS4300_API_ENDPOINTS.LIBRARY_STATUS).catch(e => {
            this.logger.debug('Library status failed: ' + e.message, 1);
            return null;
          })
          : Promise.resolve(null),
        // Mount history - only TS4300 has reporting
        this.deviceType === DeviceType.TS4300
          ? this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.MOUNT_HISTORY)).catch(e => {
            this.logger.debug('Mount history failed: ' + e.message, 1);
            return null;
          })
          : Promise.resolve(null), // Dell doesn't have reporting
        // Library mediainfo - common endpoint
        this.fetchWithRetry(this.getEndpoint(TS4300_API_ENDPOINTS.LIBRARY_MEDIAINFO)).catch(e => {
          this.logger.debug('Library mediainfo failed: ' + e.message, 1);
          return null;
        })
      ]);

      // Normalize drive details (Partition -> LogicalLibrary)
      const normalizedDriveDetails = driveDetails ? driveDetails.map((d: any) => this.normalizeSlotOrMedia(d)) : null;

      // Normalize logical libraries (PartitionNumber -> LogicalLibraryNumber, etc.)
      const normalizedLogicalLibraries = logicalLibraries
        ? (Array.isArray(logicalLibraries) ? logicalLibraries : [logicalLibraries]).map((ll: any) => this.normalizeLogicalLibrary(ll))
        : null;

      // Normalize library mediainfo (Partition -> LogicalLibrary)
      const normalizedLibraryMediaInfo = libraryMediaInfo
        ? (Array.isArray(libraryMediaInfo) ? libraryMediaInfo : [libraryMediaInfo]).map((m: any) => this.normalizeSlotOrMedia(m))
        : null;

      // For Dell ML3, extract accessor info from library status
      let normalizedAccessors = accessors;
      if (this.deviceType === DeviceType.DELL_ML3 && libraryStatus) {
        // Create accessor object from Dell library status
        const robStatus = libraryStatus.BaseStatus.RobStatus?.toLowerCase() || 'unknown';
        // Map Dell RobStatus to TS4300 state format
        // Dell: "Idle", "Moving", "Error", etc. -> TS4300: "online", "offline"
        const state = (robStatus === 'idle' || robStatus === 'moving') ? 'online' : 'offline';
        const moves = parseInt(libraryStatus.BaseStatus.MoveCount || '0', 10);

        normalizedAccessors = {
          location: 'accessor_A1',
          state: state,
          moves: moves
        };

        this.logger.debug(`Dell ML3: Accessor state mapped from RobStatus="${libraryStatus.BaseStatus.RobStatus}" to "${state}"`, 2);
      }

      this.collectedData.driveDetails = normalizedDriveDetails;
      this.collectedData.logicalLibraries = normalizedLogicalLibraries;
      this.collectedData.ethernetPorts = ethernetPorts;
      this.collectedData.accessors = normalizedAccessors;
      this.collectedData.libraryStatus = libraryStatus;
      this.collectedData.mountHistory = mountHistory;
      this.collectedData.libraryMediaInfo = normalizedLibraryMediaInfo;

      // For Dell ML3, update library status from LibHealth if available
      if (this.deviceType === DeviceType.DELL_ML3 && libraryStatus?.BaseStatus?.LibHealth && this.collectedData.library) {
        const libHealth = libraryStatus.BaseStatus.LibHealth.toLowerCase();
        if (libHealth === 'ok') {
          this.collectedData.library.status = 'ok';
        } else if (libHealth === 'warning') {
          this.collectedData.library.status = 'warning';
        } else if (libHealth === 'error' || libHealth === 'critical') {
          this.collectedData.library.status = 'error';
        } else {
          this.collectedData.library.status = 'unknown';
        }
        this.logger.debug(`Dell ML3: Updated library status from LibHealth="${libraryStatus.BaseStatus.LibHealth}" to "${this.collectedData.library.status}"`, 2);
      }

      // Collect mediainfo for each logical library/partition
      // Both TS4300 and Dell ML3 have this endpoint (different query param names)
      if (normalizedLogicalLibraries && Array.isArray(normalizedLogicalLibraries)) {
        const mediaInfoPromises = normalizedLogicalLibraries.map(async (ll) => {
          if (ll.LogicalLibraryNumber) {
            try {
              // Use appropriate query parameter name
              const paramName = this.deviceType === DeviceType.DELL_ML3 ? 'partitionNum' : 'logicalLibraryNum';
              const endpoint = this.getEndpoint(TS4300_API_ENDPOINTS.LOGICAL_LIBRARY_MEDIAINFO);
              const mediaInfo = await this.fetchWithRetry(`${endpoint}?${paramName}=${ll.LogicalLibraryNumber}`);

              // Normalize media info
              const normalizedMediaInfo = Array.isArray(mediaInfo)
                ? mediaInfo.map((m: any) => this.normalizeSlotOrMedia(m))
                : [this.normalizeSlotOrMedia(mediaInfo)];

              return { logicalLibraryNumber: ll.LogicalLibraryNumber, mediaInfo: normalizedMediaInfo };
            } catch (e) {
              this.logger.debug(`Logical library/partition ${ll.LogicalLibraryNumber} mediainfo failed: ${e.message}`, 1);
              return null;
            }
          }
          return null;
        });

        const mediaInfoResults = await Promise.all(mediaInfoPromises);
        this.collectedData.logicalLibrariesMediaInfo = mediaInfoResults.filter(r => r !== null);
      }

      this.logger.debug('Collected data2: ' + JSON.stringify(this.collectedData, null, 2), 2);

      this.logger.info('TS4300 data collection completed successfully');
    } catch (error) {
      this.logger.error(`Failed to collect TS4300 data: ${error.message}`);
      throw error;
    }
  }

  /**
   * Process library information
   * Handles both TS4300 and Dell ML3 formats
   */
  private processLibraryInfo(): LibraryInfo {
    const lib = this.collectedData.library;
    const inventory = this.collectedData.inventory;
    const baseInfo = this.collectedData.baseInfo;

    this.logger.debug('Library info: ' + JSON.stringify(lib, null, 2), 1);
    if (baseInfo) {
      this.logger.debug('Dell BaseInfo: ' + JSON.stringify(baseInfo, null, 2), 1);
    }

    if (!lib) {
      this.logger.error('No library data available');
      const modelName = this.deviceType === DeviceType.DELL_ML3 ? 'Dell ML3 Library' : 'TS4300 Library';
      return {
        name: modelName,
        serialNumber: 'Unknown',
        model: this.deviceType === DeviceType.DELL_ML3 ? 'ML3' : 'TS4300',
        firmwareVersion: 'Unknown',
        status: 'unknown',
        totalSlots: 0
      };
    }

    const statusMapping = TS4300StatusMapper.mapLibraryStatus(lib.status || 'ok');

    // Determine model name based on device type
    let modelName = 'TS4300';
    if (this.deviceType === DeviceType.DELL_ML3) {
      modelName = baseInfo?.BaseInfo?.ProductID || 'ML3';
    }

    return {
      name: lib.name || (this.deviceType === DeviceType.DELL_ML3 ? 'Dell ML3 Library' : 'TS4300 Library'),
      serialNumber: lib.sn || 'Unknown',
      model: modelName,
      firmwareVersion: lib.firmware || 'Unknown',
      status: statusMapping.normalizedStatus,
      totalSlots: lib.totalCartridges || inventory?.Slots?.length || 0,
      usedSlots: lib.assignedCartridges || inventory?.Slots?.filter(s => s.Cartridge).length || 0,
      totalDrives: inventory?.Drives?.length || 0,
      totalCapacity: lib.totalCapacity || 0,
      licensedCapacity: lib.licensedCapacity || lib['licensedCapacity '] || 0, // Handle API key with trailing space
      assignedCartridges: lib.assignedCartridges || 0,
      secureCommunications: lib.secureCommunications || 'unknown',
      lastUpdateTime: lib.time || new Date().toISOString()
    };
  }

  /**
   * Process drives information
   * For TS4300: uses /v1/drive list + /v1/drive/information details
   * For Dell ML3: uses /rest/drive/information directly (has all data)
   */
  private processDrives(): DriveInfo[] {
    const driveDetails = this.collectedData.driveDetails || [];

    // For Dell ML3, use driveDetails directly as it contains all info
    if (this.deviceType === DeviceType.DELL_ML3 && driveDetails && driveDetails.length > 0) {
      this.logger.debug('Dell ML3: Using /rest/drive/information as primary source', 1);

      return driveDetails.map(details => {
        this.logger.debug(`[processDrives] Dell drive detail: ${JSON.stringify(details, null, 2)}`, 2);

        // Convert Dell string booleans to actual booleans
        const hasCartridge = details.Cartridge === 'TRUE' || details.Cartridge === true;
        const errorState = details.ErrorState === 'TRUE' || details.ErrorState === true;
        const power = details.Power === 'TRUE' || details.Power === true;
        const presence = details.Presence === 'TRUE' || details.Presence === true;

        // Map Dell ErrorState (boolean) to TS4300 format for status mapping
        const statusMapping = TS4300StatusMapper.mapDriveErrorState(errorState);
        this.logger.debug(`[processDrives] Status mapping: ${JSON.stringify(statusMapping, null, 2)}`, 2);

        // Parse numbers from strings (Dell returns them as strings)
        const module = typeof details.Module === 'string' ? parseInt(details.Module, 10) : details.Module;
        const logicalNumber = typeof details.LogicalNumber === 'string' ? parseInt(details.LogicalNumber, 10) : details.LogicalNumber;
        const physicalNumber = typeof details.PhysicalNumber === 'string' ? parseInt(details.PhysicalNumber, 10) : details.PhysicalNumber;
        const generation = typeof details.Generation === 'string' ? parseInt(details.Generation, 10) : details.Generation;

        const location = `drive_M${module || 0}R${logicalNumber || 0}`;
        const locationInfo = TS4300Utils.parseDriveLocation(location);

        // Use Partition field from Dell, normalize to LogicalLibrary
        const logicalLibrary = (details.Partition || details.LogicalLibrary)?.toString();

        return {
          id: physicalNumber?.toString() || details.SerialNumber || 'Unknown',
          location: location,
          serialNumber: details.SerialNumber || 'Unknown',
          model: details.Product || 'Unknown',
          status: statusMapping.normalizedStatus,
          state: hasCartridge ? 'loaded' : 'unloaded',
          type: TS4300Utils.getMediaTypeFromGeneration(generation),
          barcode: details.Barcode || null,
          firmwareVersion: details.FWRevision || 'Unknown',
          elementAddress: physicalNumber || 0,
          logicalLibrary: logicalLibrary,
          mediaType: TS4300Utils.getMediaTypeFromGeneration(generation),
          mfgSerialNumber: details.MFGSerialNumber,
          interface: details.Interface,
          wwnn: details.WWNodeName,
          encryption: undefined, // Not available in Dell drive info
          mounts: 0, // Not available in Dell drive info
          module: module || 0,
          row: locationInfo.row,
          position: locationInfo.position,
          // Additional details from drive information API (as any to avoid type conflicts)
          generation: generation || 0,
          logicalNumber: logicalNumber || 0,
          physicalNumber: physicalNumber || 0,
          product: details.Product,
          vendor: details.Vendor,
          powerStatus: power ? 'TRUE' : 'FALSE',
          presenceStatus: presence ? 'TRUE' : 'FALSE',
          errorState: errorState,
          cartridgeLoaded: hasCartridge,
          adtMode: details.ADTMode
        } as any; // Cast to any to allow extra Dell-specific fields
      });
    }

    // For TS4300, use drives list + details
    let drives = this.collectedData.drives || [];

    if (!Array.isArray(drives) || drives.length === 0) {
      this.logger.debug('No drives data available', 1);
      return [];
    }

    return drives.map(drive => {
      this.logger.debug(`[processDrives] Drive: ${JSON.stringify(drive, null, 2)}`, 2);

      const details = driveDetails.find(d => d.SerialNumber === drive.sn);

      // Convert ErrorState to boolean (handle both boolean and undefined)
      const errorState = details?.ErrorState === true || details?.ErrorState === 'TRUE';
      const statusMapping = TS4300StatusMapper.mapDriveErrorState(errorState);
      this.logger.debug(`[processDrives] Status mapping: ${JSON.stringify(statusMapping, null, 2)}`, 2);
      const locationInfo = TS4300Utils.parseDriveLocation(drive.location || '');

      const driveInfo: any = {
        id: drive.elementAddress?.toString() || drive.sn || 'Unknown',
        location: drive.location || 'Unknown',
        serialNumber: drive.sn || 'Unknown',
        model: drive.mtm || 'Unknown',
        status: statusMapping.normalizedStatus,
        state: drive.state || 'unknown',
        type: TS4300Utils.getMediaTypeFromCartridge(drive),
        barcode: details?.Barcode || null,
        firmwareVersion: drive.firmware || 'Unknown',
        elementAddress: drive.elementAddress,
        logicalLibrary: drive.logicalLibrary,
        mediaType: TS4300Utils.getMediaTypeFromCartridge(drive),
        mfgSerialNumber: drive.mfgSn,
        interface: drive.interface,
        wwnn: drive.wwnn,
        encryption: drive.encryption,
        mounts: drive.mounts || 0,
        module: locationInfo.module,
        row: locationInfo.row,
        position: locationInfo.position,
        // Additional details from drive information API
        ...(details && {
          generation: details.Generation,
          logicalNumber: details.LogicalNumber,
          physicalNumber: details.PhysicalNumber,
          product: details.Product,
          vendor: details.Vendor,
          powerStatus: details.Power,
          presenceStatus: details.Presence,
          errorState: errorState,
          cartridgeLoaded: details.Cartridge
        })
      };
      return driveInfo;
    });
  }

  /**
   * Process media information from inventory
   */
  private async processMedia(): Promise<MediaInfo[]> {
    const libraryMediaInfo = this.collectedData.libraryMediaInfo || [];
    const logicalLibrariesMediaInfo = this.collectedData.logicalLibrariesMediaInfo || [];
    const mountHistory = this.collectedData.mountHistory || [];

    // Combine all media from library mediainfo
    let allMedia: any[] = [];
    if (Array.isArray(libraryMediaInfo)) {
      allMedia = libraryMediaInfo;
    } else if (libraryMediaInfo && Array.isArray((libraryMediaInfo as any).MediaInfo)) {
      allMedia = (libraryMediaInfo as any).MediaInfo;
    } else {
      allMedia = [];
    }

    // Add media from each logical library (for enriching LogicalLibrary info)
    if (Array.isArray(logicalLibrariesMediaInfo)) {
      logicalLibrariesMediaInfo.forEach(llmi => {
        if (llmi && Array.isArray(llmi.mediaInfo)) {
          allMedia = allMedia.concat(llmi.mediaInfo);
        }
      });
    }

    // Log how many media entries are found
    this.logger.debug(`[processMedia] Total media entries found: ${allMedia.length}`, 1);

    // Deduplication by barcode (prefer logical library info if exists)
    const mediaMap: Map<string, any> = new Map();
    allMedia.forEach(medium => {
      const barcode = medium.Barcode || medium.barcode;
      if (!barcode) return;
      // Prefer logical library info (has LogicalLibrary)
      if (!mediaMap.has(barcode) || (medium.LogicalLibrary && medium.LogicalLibrary !== 0)) {
        mediaMap.set(barcode, medium);
      }
    });

    // Create MediaInfo array
    const result: MediaInfo[] = [];
    for (const medium of mediaMap.values()) {
      const barcode = medium.Barcode || medium.barcode;
      const isCleaning = medium.Cleaning === true;
      const type = isCleaning ? 'cleaning' : 'data';
      const logicalLibrary = medium.LogicalLibrary != null ? medium.LogicalLibrary : null;
      const mount = Array.isArray(mountHistory) ? mountHistory.find((m: any) => m.barcode === barcode) : undefined;
      const usageCount = Array.isArray(mountHistory) ? mountHistory.filter((m: any) => m.barcode === barcode).length : 0;
      // Filter mount history for this specific barcode
      const cartridgeMountHistory = Array.isArray(mountHistory) ? mountHistory.filter((m: any) => m.barcode === barcode) : [];
      const lifetimeMetrics = mount ? {
        dataWrittenToCartridge: mount.hostIOWrites,
        errorsCorrectedRead: mount.errorsCorrectedReads,
        errorsCorrectedWrite: mount.errorsCorrectedWrites,
        errorsUncorrectedRead: mount.errorsUncorrectedReads,
        errorsUncorrectedWrite: mount.errorsUncorrectedWrites,
        volser: mount.barcode
      } : undefined;

      // Convert generation number to LTO format string for capacity calculation
      const generationNumber = medium.Generation || medium.CartridgeGeneration || 7;
      const subType = medium.SubType || 0; // 0 = default (L), 1 = Type M
      const generationString = subType === 1 ? `M${generationNumber}` : `LTO${generationNumber}`;

      result.push({
        barcode: barcode,
        type: type,
        logicalLibrary: logicalLibrary,
        cleaning: isCleaning,
        generation: generationString, // Use string format for capacity calculation
        status: 'ok',
        elementAddress: medium.PhysicalNumber,
        encrypted: medium.Encryption ? 'encrypted' : 'unencrypted',
        capacity: medium.capacity || 0,
        mediaType: isCleaning ? 'cleaning' : generationString,
        usageCount: usageCount,
        lastAccess: mount?.unmountTime || mount?.mountTime || null,
        lifetimeMetrics: lifetimeMetrics,
        mountHistory: cartridgeMountHistory,
        ...medium
      });
    }
    // Log summary of processed media
    this.logger.debug(`[processMedia] Processed media count: ${result.length}`, 1);
    this.logger.debug(`[processMedia] Media types: ` + JSON.stringify(result.map(m => ({ barcode: m.barcode, type: m.type, generation: m.generation, logicalLibrary: m.logicalLibrary })), null, 2), 2);
    return result;
  }

  /**
   * Process events information - filter only error events
   */
  private processEvents(): EventInfo[] {
    const events = this.collectedData.events || [];
    if (!Array.isArray(events)) return [];

    // Filter only events with severity "error"
    const errorEvents = events.filter(event => event.severity === 'error');

    // Log filtering information
    this.logger.debug(`[TS4300] Event filtering: ${events.length} total events, ${errorEvents.length} error events (filtered)`, 1);

    return errorEvents.map(event => {
      const severityMapping = TS4300StatusMapper.mapEventSeverity(event.severity || 'information');

      return {
        id: event.ID || 'Unknown',
        timestamp: event.time || new Date().toISOString(),
        severity: severityMapping.normalizedStatus,
        message: event.description || 'No description',
        component: event.location || 'Unknown',
        resolved: false, // Would need additional status info
        description: event.description || 'No description',
        location: event.location || 'Unknown',
        errorCode: event.errorCode,
        type: event.type || 'information',
        requiresAttention: severityMapping.requiresAttention
      };
    });
  }

  /**
   * Save current data for next collection cycle
   * Preserves token cache from previous save
   */
  private async saveCurrentData(data: TapeLibraryData): Promise<void> {
    try {
      // Get existing saved data to preserve token cache
      const existingSavedData = await this.serviceClient.getData() as SavedCacheData | null;

      const cartridges: Record<string, any> = {};
      const drives: Record<string, any> = {};

      // Save cartridge metrics for delta calculation
      data.media.forEach(media => {
        const id = TS4300Utils.generateCartridgeId(media.barcode, media.elementAddress);
        cartridges[id] = {
          barcode: media.barcode,
          type: media.type,
          generation: media.generation,
          usageCount: media.usageCount || 0
        };
      });

      // Save drive metrics
      (data.drives || []).forEach(drive => {
        const id = drive.serialNumber;
        drives[id] = {
          mounts: drive.mounts || 0,
          location: drive.location,
          status: drive.status
        };
      });

      const dataToSave: SavedCacheData = {
        timestamp: Date.now(),
        tokenCache: existingSavedData?.tokenCache, // Preserve token cache
        cartridges: cartridges,
        drives: drives
      };

      await this.serviceClient.saveData(dataToSave);
    } catch (error) {
      this.logger.debug('Failed to save data for next cycle: ' + error.message, 1);
    }
  }

  /**
   * Generate architecture for object hierarchy
   * Creates proper hierarchical structure: hostcfg -> groups -> logical libraries -> drives/media
   * Follows TS4500 pattern with component groups
   */
  generateArchitecture(data: TapeLibraryData): TapeArchitecture {
    const hostcfgId = this.config.hostcfg_id;
    const hwType = this.config.libraryType || 'ibmts4300';
    const items: any[] = [];

    // Add device/library root - every system starts with hostcfg as device
    items.push({
      hostcfg_id: hostcfgId,
      hw_type: hwType,
      item_id: hostcfgId,
      label: this.config.hostalias || 'TS4300 Library',
      parents: [],
      subsystem: 'device'
    });

    // Create mapping for logical libraries to handle different reference formats
    const logicalLibrariesData = this.collectedData.logicalLibraries || [];
    const logicalLibraryMapping = this.createLogicalLibraryMapping(logicalLibrariesData);

    // Add component group subsystems (similar to TS4500)
    this.addComponentGroupSubsystems(items, data, hostcfgId, hwType);

    // Define common group IDs used across components
    const libraryGroupId = `library_${hostcfgId}_id`;

    // Add logical libraries as children of logical libraries group
    const logicalLibrariesGroupId = `logicallibraries_${hostcfgId}_id`;
    logicalLibrariesData.forEach(ll => {
      const llId = this.hashId(`${hostcfgId}_ll_${ll.LogicalLibraryNumber}`);
      items.push({
        hostcfg_id: '',
        hw_type: hwType,
        item_id: llId,
        label: ll.Name || `Logical Library ${ll.LogicalLibraryNumber}`,
        parents: [hostcfgId, libraryGroupId, logicalLibrariesGroupId],
        subsystem: 'logicallibrary',
        wwn: ll.WWNode ? UtilityFunctions.formatWWN(ll.WWNode) : undefined
      });
    });

    // Add drives with proper logical library parent relationships
    const drivesGroupId = `drives_${hostcfgId}_id`;
    this.logger.debug(`generateArchitecture - Adding drives, hostcfgId: ${hostcfgId}`, 1);
    this.logger.debug(`generateArchitecture - drives data: ${JSON.stringify(data.drives, null, 2)}`, 2);

    // Derivation of the FC port name can be disabled in Advanced settings ("deriveFcPortWwn": false)
    const deriveFcPortWwn = TapeUtils.sanitizeBoolean((this.config as any).deriveFcPortWwn, true);

    (data.drives || []).forEach(drive => {
      const driveId = this.hashId(`${hostcfgId}_drive_${drive.serialNumber}`);
      this.logger.debug(`generateArchitecture - drive ${drive.location} (${drive.serialNumber}): generated item_id = ${driveId}`, 2);

      const parents = [hostcfgId, libraryGroupId, drivesGroupId];
      const formattedWWN = drive.wwnn ? UtilityFunctions.formatWWN(drive.wwnn) : undefined;
      // Find logical library parent
      let isLogicalLibrary = false;
      if (drive.logicalLibrary) {
        const llParentId = this.findLogicalLibraryParentId(drive.logicalLibrary, logicalLibraryMapping, hostcfgId);
        if (llParentId && llParentId !== hostcfgId) {
          parents.push(llParentId);
          isLogicalLibrary = true;
        }
      }

      const driveItem: any = {
        hostcfg_id: '',
        hw_type: hwType,
        item_id: driveId,
        label: `${drive.location.replace('drive_', '')}`,
        parents: parents,
        subsystem: 'drive'
      };

      // Add WWN for drive if available - important for mapping
      // FC drive: node name as wwn (target=false), derived port name as target_wwn - SAN switches report the WWPN
      const derivedWwpn = deriveFcPortWwn && TS4300Utils.isFibreChannelInterface(drive.interface)
        ? TS4300Utils.deriveDriveWwpn(formattedWWN)
        : undefined;
      if (derivedWwpn) {
        driveItem.wwn = formattedWWN;
        driveItem.target_wwn = derivedWwpn;
      } else if (isLogicalLibrary && drive.wwnn) {
        driveItem.target_wwn = formattedWWN
      } else if (drive.wwnn) {
        driveItem.wwn = formattedWWN
      }

      items.push(driveItem);
      this.logger.debug(`generateArchitecture - added drive item: ${JSON.stringify(driveItem, null, 2)}`, 2);
    });

    // Add media (cartridges) with distinction between cleaning and data cartridges
    //  Not needed for now
    //this.addMediaWithTypes(items, data, logicalLibraryMapping, hostcfgId, hwType);

    // Add unassigned cartridges group and items
    const unassignedGroupId = `unassigned_cartridges_${hostcfgId}_id`;
    items.push({
      hostcfg_id: '',
      hw_type: hwType,
      item_id: unassignedGroupId,
      label: 'Unassigned Cartridges',
      parents: [hostcfgId],
      subsystem: 'unassigned_cartridges'
    });
    const unassignedCartridges = data.media.filter(m => m.logicalLibrary == null);
    unassignedCartridges.forEach(cartridge => {
      const cartridgeId = this.hashId(`${hostcfgId}_unassigned_${cartridge.barcode}`);
      items.push({
        hostcfg_id: '',
        hw_type: hwType,
        item_id: cartridgeId,
        label: cartridge.barcode,
        parents: [hostcfgId, unassignedGroupId],
        subsystem: 'unassigned_cartridge',
        type: cartridge.type
      });
    });

    // Add ethernet ports as direct children of device
    this.addEthernetPorts(items, hostcfgId, hwType);

    // Add accessors as children of robotic accessors group
    this.addAccessors(items, hostcfgId, hwType);

    // Add events as children of events group
    this.addEvents(items, data, hostcfgId, hwType);

    this.logger.debug(`Generated TS4300 architecture with ${items.length} items`, 1);
    return items;
  }

  /**
   * Add component group subsystems (similar to TS4500)
   */
  private addComponentGroupSubsystems(items: any[], data: TapeLibraryData, hostcfgId: string, hwType: string): void {

    // Define component groups to create (always create for consistency with configuration)
    const componentGroups = [
      { type: 'library', label: 'Library' }, // Always create library group
      { type: 'logicallibraries', label: 'Logical Libraries' },
      { type: 'drives', label: 'Drives' },
      { type: 'slots', label: 'Slots' },
      { type: 'data_cartridges', label: 'Data Cartridges' },
      { type: 'cleaning_cartridges', label: 'Cleaning Cartridges' },
      { type: 'ethernetports', label: 'Ethernet Ports' },
      { type: 'robotic_accessors', label: 'Robotic Accessors' },
      { type: 'events', label: 'Events' }
    ];

    // Add all group subsystems for consistency with configuration (even if empty)
    componentGroups.forEach(group => {
      const groupId = `${group.type}_${hostcfgId}_id`;
      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: groupId,
        label: group.label,
        parents: [hostcfgId],
        subsystem: group.type
      });
    });

    this.logger.debug(`Created ${componentGroups.length} component groups`, 1);
  }

  /**
 * Add media with proper type distinction and logical library relationships
 */
  private addMediaWithTypes(items: any[], data: TapeLibraryData, logicalLibraryMapping: Map<string, any>, hostcfgId: string, hwType: string): void {
    data.media.forEach(media => {
      const mediaId = this.hashId(`${hostcfgId}_media_${media.barcode}`);

      // Determine subsystem type based on Cleaning field (TS4300 specific)
      let subsystem: string;
      let groupId: string;

      // Check if it's a cleaning cartridge based on type field (determined from Cleaning API field)
      const isCleaningCartridge = media.type === 'cleaning';

      if (isCleaningCartridge) {
        subsystem = 'cartridge_cleaning';
        groupId = `cleaning_cartridges_${hostcfgId}_id`;
      } else {
        subsystem = 'cartridge_data';
        groupId = `data_cartridges_${hostcfgId}_id`;
      }

      const libraryGroupId = `library_${hostcfgId}_id`;
      const parents = [hostcfgId, libraryGroupId, groupId];

      // Find logical library parent for media - only if not unassigned
      if (media.logicalLibrary && media.logicalLibrary.toString() !== '0') {
        const llParentId = this.findLogicalLibraryParentId(media.logicalLibrary, logicalLibraryMapping, hostcfgId);
        if (llParentId && llParentId !== hostcfgId) {
          parents.push(llParentId);
        }
      }
      // Note: If LogicalLibrary is 0, the cartridge is unassigned and has no logical library parent

      items.push({
        hostcfg_id: hostcfgId,
        hw_type: hwType,
        item_id: mediaId,
        label: media.barcode,
        parents: parents,
        subsystem: subsystem
      });
    });
  }

  /**
   * Add ethernet ports as children of ethernet ports group
   */
  private addEthernetPorts(items: any[], hostcfgId: string, hwType: string): void {
    const ethernetPorts = this.collectedData.ethernetPorts || [];
    const ethernetGroupId = `ethernetports_${hostcfgId}_id`;
    const libraryGroupId = `library_${hostcfgId}_id`;

    ethernetPorts.forEach((port, index) => {
      const portId = this.hashId(`${hostcfgId}_ethernet_${port.location}`);

      items.push({
        hostcfg_id: '',
        hw_type: hwType,
        item_id: portId,
        label: `Ethernet Port ${port.location || index + 1}`,
        parents: [hostcfgId, libraryGroupId, ethernetGroupId],
        subsystem: 'ethernetport'
      });
    });
  }

  /**
   * Add accessors as children of robotic accessors group
   */
  private addAccessors(items: any[], hostcfgId: string, hwType: string): void {
    const accessorsData = this.collectedData.accessors;
    const accessors = Array.isArray(accessorsData) ? accessorsData : (accessorsData ? [accessorsData] : []);
    const accessorsGroupId = `robotic_accessors_${hostcfgId}_id`;
    const libraryGroupId = `library_${hostcfgId}_id`;

    accessors.forEach((accessor, index) => {
      const accessorId = this.hashId(`${hostcfgId}_accessor_${accessor.location}`);
      const locationInfo = TS4300Utils.parseAccessorLocation(accessor.location || '');

      items.push({
        hostcfg_id: '',
        hw_type: hwType,
        item_id: accessorId,
        label: locationInfo.accessor || `Accessor ${index + 1}`,
        parents: [hostcfgId, libraryGroupId, accessorsGroupId],
        subsystem: 'accessor'
      });
    });
  }

  /**
   * Add events as children of events group
   * Only processes error severity events (already filtered in processEvents)
   */
  private addEvents(items: any[], data: TapeLibraryData, hostcfgId: string, hwType: string): void {
    const eventsGroupId = `events_${hostcfgId}_id`;
    const libraryGroupId = `library_${hostcfgId}_id`;

    if (data.events.length === 0) {
      this.logger.debug('[TS4300] No error events found for architecture', 1);
      return;
    }

    this.logger.debug(`[TS4300] Processing ${data.events.length} error events for architecture`, 1);

    data.events.forEach((event, index) => {
      const eventId = event.id || `event_${index + 1}`;
      const eventHashId = this.hashId(`${hostcfgId}_event_${eventId}`);

      // Parse TS4300 location format
      const locationInfo = this.parseTS4300Location(event.location);
      const displayName = locationInfo.displayName || event.location || 'Unknown Location';

      items.push({
        hostcfg_id: '',
        hw_type: hwType,
        item_id: eventHashId,
        label: `${event.message || 'Unknown Event'} - ${displayName}`,
        parents: [hostcfgId, libraryGroupId, eventsGroupId],
        subsystem: 'event'
      });
    });

    this.logger.debug(`[TS4300] Created ${data.events.length} event architecture items`, 1);
  }

  /**
   * Create mapping between logical library references and their data
   */
  private createLogicalLibraryMapping(logicalLibraries: any[]): Map<string, any> {
    const mapping = new Map<string, any>();

    logicalLibraries.forEach(ll => {
      // Map by number
      if (ll.LogicalLibraryNumber !== undefined) {
        mapping.set(ll.LogicalLibraryNumber.toString(), ll);
      }

      // Map by name
      if (ll.Name) {
        mapping.set(ll.Name, ll);
      }
    });

    return mapping;
  }

  /**
   * Find logical library parent ID based on reference
   */
  private findLogicalLibraryParentId(reference: string | number, mapping: Map<string, any>, hostcfgId: string): string | null {
    const refStr = reference.toString();

    // Try direct lookup by reference
    if (mapping.has(refStr)) {
      const ll = mapping.get(refStr);
      return this.hashId(`${hostcfgId}_ll_${ll.LogicalLibraryNumber}`);
    }

    // Try numeric lookup for logical library number
    if (!isNaN(Number(refStr))) {
      for (const [key, ll] of mapping.entries()) {
        if (ll.LogicalLibraryNumber?.toString() === refStr) {
          return this.hashId(`${hostcfgId}_ll_${ll.LogicalLibraryNumber}`);
        }
      }
    }

    // Try name-based lookup
    for (const [key, ll] of mapping.entries()) {
      if (ll.Name === refStr) {
        return this.hashId(`${hostcfgId}_ll_${ll.LogicalLibraryNumber}`);
      }
    }

    this.logger.debug(`Could not find logical library parent for reference: ${reference}`, 2);
    return null;
  }

  /**
   * Generate configuration data
   */
  generateConfiguration(data: TapeLibraryData): any {
    const hostcfgId = this.config.hostcfg_id;
    const mediaByType = TapeUtils.groupMediaByType(data.media);
    const mediaByStatus = TapeUtils.countMediaByStatus(data.media);
    const result: any = {};
    this.logger.debug(`[TS4300] generateConfiguration: data.library: ${JSON.stringify(data.library, null, 2)}`, 2);

    // Main device configuration
    const deviceConfig = {
      timestamp: data.collectionTimestamp || new Date().toISOString(),
      type: 'library',
      name: data.library.name || 'TS4300 Library', // TODO another enpoint /basicInfo
      serialNumber: data.library.serialNumber || 'Unknown',
      firmwareVersion: data.library.firmwareVersion || 'Unknown',
      model: 'TS4300', // TODO another enpoint /basicInfo
      status: data.library.status || 'unknown',
      totalSlots: data.library.totalSlots || 0,
      usedSlots: data.library.usedSlots || 0,
      totalDrives: data.library.totalDrives || 0,
      totalCapacity: data.library.totalCapacity || 0,
      licensedCapacity: data.library.licensedCapacity || 0,
      assignedCartridges: data.library.assignedCartridges || 0,
      secureCommunications: this.collectedData.library?.secureCommunications || 'unknown',
      slotUtilization: TapeUtils.calculateSlotUsage(data.library.usedSlots || 0, data.library.totalSlots || 0),
      lastUpdateTime: data.library.lastUpdateTime || new Date().toISOString()
    };

    // Add main device under hostcfg_id (for compatibility) - this stays outside data wrapper
    result[hostcfgId] = {
      ...deviceConfig
    };

    // Add library_id group with device configuration (TS4500 style)
    result[`library_${hostcfgId}_id`] = {
      data: {
        [hostcfgId]: {
          ...deviceConfig
        }
      }
    };

    // Always create all groups for consistent structure (even if empty)

    // Add logical libraries as objects under keys (always create, even if empty)
    const logicalLibrariesData = this.collectedData.logicalLibraries || [];
    const logicalLibrariesObj: any = {};
    logicalLibrariesData.forEach(ll => {
      const llKey = this.hashId(`${hostcfgId}_ll_${ll.LogicalLibraryNumber}`);
      logicalLibrariesObj[llKey] = {
        timestamp: data.collectionTimestamp || new Date().toISOString(),
        logicalLibraryNumber: ll.LogicalLibraryNumber,
        name: ll.Name,
        ...ll
      };

      // // Add logical library as separate top-level node
      // result[llKey] = {
      //   timestamp: data.collectionTimestamp || new Date().toISOString(),
      //   logicalLibraryNumber: ll.LogicalLibraryNumber,
      //   name: ll.Name,
      //   ...ll
      // };
    });
    result[`logicallibraries_${hostcfgId}_id`] = { data: logicalLibrariesObj };

    // Also add flattened logical libraries at top-level (not nested under group)
    Object.entries(logicalLibrariesObj).forEach(([llKey, llVal]: [string, any]) => {
      // Keep a concise, flattened view
      result[llKey] = {
        timestamp: llVal.timestamp,
        logicalLibraryNumber: llVal.logicalLibraryNumber,
        name: llVal.name,
        ...llVal
      };
      // Remove nested duplication keys if present
      delete result[llKey].timestamp; // will reassign next line to ensure top-level
      result[llKey].timestamp = llVal.timestamp;
    });


    // Add drives as objects under keys (always create, even if empty)
    const drivesObj: any = {};
    (data.drives || []).forEach(drive => {
      //const driveKey = drive.location || `drive_${drive.serialNumber}`;
      const driveKey = this.hashId(`${hostcfgId}_drive_${drive.serialNumber}`);
      drivesObj[driveKey] = {
        timestamp: data.collectionTimestamp || new Date().toISOString(),
        physicalConfig: {
          location: drive.location,
          serialNumber: drive.serialNumber,
          model: drive.model
        },
        interfaceConfig: {
          type: drive.interface,
          wwnn: drive.wwnn
        },
        capabilityConfig: {
          encryptionCapable: drive.encryption === 'enabled',
          compressionCapable: true // Most TS4300 drives support compression
        },
        operationalConfig: {
          status: drive.status,
          elementAddress: drive.elementAddress,
          logicalLibrary: drive.logicalLibrary,
          firmwareVersion: drive.firmwareVersion,
          mounts: drive.mounts || 0,
          cartridgeLoaded: drive.cartridgeLoaded || false
        },
        locationConfig: {
          module: drive.module,
          row: drive.row,
          position: drive.position
        },
        // Include all additional properties
        ...drive
      };
    });
    result[`drives_${hostcfgId}_id`] = { data: drivesObj };

    // Also add flattened drives at top-level
    Object.entries(drivesObj).forEach(([driveKey, driveVal]: [string, any]) => {
      const flat: any = { ...driveVal };
      // Remove nested sections to keep a flat structure
      if (flat.physicalConfig) Object.assign(flat, flat.physicalConfig);
      if (flat.interfaceConfig) Object.assign(flat, flat.interfaceConfig);
      if (flat.capabilityConfig) Object.assign(flat, flat.capabilityConfig);
      if (flat.operationalConfig) Object.assign(flat, flat.operationalConfig);
      if (flat.locationConfig) Object.assign(flat, flat.locationConfig);
      delete flat.physicalConfig;
      delete flat.interfaceConfig;
      delete flat.capabilityConfig;
      delete flat.operationalConfig;
      delete flat.locationConfig;
      result[driveKey] = flat;
    });

    // Separate media types and create objects (always create, even if empty)
    const cleaningCartridges = data.media.filter(m => m.type === 'cleaning' && m.logicalLibrary != null && String(m.logicalLibrary) !== '0' && Number(m.logicalLibrary) !== 0);
    const dataCartridges = data.media.filter(m => m.type === 'data' && m.logicalLibrary != null && String(m.logicalLibrary) !== '0' && Number(m.logicalLibrary) !== 0);
    const unassignedCartridges = data.media.filter(m => m.logicalLibrary == null || String(m.logicalLibrary) === '0' || Number(m.logicalLibrary) === 0);

    // Create map of logicalLibraryNumber -> name
    const logicalLibraryNumberToName: Record<string, string> = {};
    (this.collectedData.logicalLibraries || []).forEach(ll => {
      if (ll.LogicalLibraryNumber != null && ll.Name) {
        logicalLibraryNumberToName[String(ll.LogicalLibraryNumber)] = ll.Name;
      }
    });

    // Group data cartridges by logical library hashId
    const dataCartridgesGrouped: any = { data: {} };
    dataCartridges.forEach(cartridge => {
      const llHashId = this.hashId(`${hostcfgId}_ll_${cartridge.logicalLibrary}`);

      const cartridgeKey = cartridge.barcode || `cartridge_${cartridge.elementAddress}`;
      dataCartridgesGrouped.data[cartridgeKey] = {
        timestamp: data.collectionTimestamp || new Date().toISOString(),
        physicalConfig: {
          barcode: cartridge.barcode,
          location: cartridge.location,
          elementAddress: cartridge.elementAddress
        },
        mediaConfig: {
          type: cartridge.type,
          generation: cartridge.generation,
          mediaType: cartridge.mediaType,
          capacity: cartridge.capacity,
          encrypted: cartridge.encrypted,
          encryptionSupported: cartridge.encryptionSupported,
          // Enhanced capacity information
          nativeCapacityTB: this.calculateNativeCapacityTB(cartridge.generation),
          compressedCapacityTB: this.calculateCompressedCapacityTB(cartridge.generation),
          usedCapacityTB: this.calculateUsedCapacityTB(cartridge),
          usedCapacityPercent: this.calculateUsedCapacityPercent(cartridge),
          freeCapacityTB: this.calculateFreeCapacityTB(cartridge)
        },
        assignmentConfig: {
          logicalLibrary: cartridge.logicalLibrary,
          logicalLibraryName: logicalLibraryNumberToName[String(cartridge.logicalLibrary)] || 'Unassigned',
          logicalLibraryHashId: llHashId,
          access: cartridge.access,
          blocked: cartridge.blocked,
          mailslot: cartridge.mailslot
        },
        usageConfig: {
          usageCount: cartridge.usageCount || 0,
          lastAccess: cartridge.lastAccess
        },
        lifetimeMetrics: cartridge.lifetimeMetrics,
        logicalLibraryName: logicalLibraryNumberToName[String(cartridge.logicalLibrary)] || 'Unassigned',
        ...cartridge
      };
    });
    result[`data_cartridges_${hostcfgId}_id`] = dataCartridgesGrouped;

    // Do not flatten assigned data cartridges to top-level (no matching items in architecture)

    // Group cleaning cartridges by logical library hashId
    const cleaningCartridgesGrouped: any = { data: {} };
    cleaningCartridges.forEach(cartridge => {
      const llHashId = this.hashId(`${hostcfgId}_ll_${cartridge.logicalLibrary}`);
      const cartridgeKey = cartridge.barcode || `cleaning_${cartridge.elementAddress}`;
      cleaningCartridgesGrouped.data[cartridgeKey] = {
        timestamp: data.collectionTimestamp || new Date().toISOString(),
        physicalConfig: {
          barcode: cartridge.barcode,
          location: cartridge.location,
          elementAddress: cartridge.elementAddress
        },
        mediaConfig: {
          type: cartridge.type,
          generation: cartridge.generation,
          mediaType: cartridge.mediaType
        },
        assignmentConfig: {
          logicalLibrary: cartridge.logicalLibrary,
          logicalLibraryName: logicalLibraryNumberToName[String(cartridge.logicalLibrary)] || 'Unassigned',
          logicalLibraryHashId: llHashId,
          access: cartridge.access,
          blocked: cartridge.blocked,
          mailslot: cartridge.mailslot
        },
        usageConfig: {
          usageCount: cartridge.usageCount || 0,
          lastAccess: cartridge.lastAccess
        },
        lifetimeMetrics: cartridge.lifetimeMetrics,
        logicalLibraryName: logicalLibraryNumberToName[String(cartridge.logicalLibrary)] || 'Unassigned',
        ...cartridge
      };
    });
    result[`cleaning_cartridges_${hostcfgId}_id`] = cleaningCartridgesGrouped;

    // Do not flatten cleaning cartridges to top-level (no matching items in architecture)

    // Unassigned cartridges (data or cleaning) - use same structure as assigned cartridges
    const unassignedCartridgesGrouped: any = { data: {} };
    if (unassignedCartridges.length > 0) {

      unassignedCartridges.forEach(cartridge => {
        const cartridgeKey = cartridge.barcode || `unassigned_${cartridge.elementAddress}`;
        unassignedCartridgesGrouped.data[cartridgeKey] = {
          timestamp: data.collectionTimestamp || new Date().toISOString(),
          physicalConfig: {
            barcode: cartridge.barcode,
            location: cartridge.location,
            elementAddress: cartridge.elementAddress
          },
          mediaConfig: {
            type: cartridge.type,
            generation: cartridge.generation,
            mediaType: cartridge.mediaType,
            capacity: cartridge.capacity,
            encrypted: cartridge.encrypted,
            encryptionSupported: cartridge.encryptionSupported,
            // Enhanced capacity information
            nativeCapacityTB: this.calculateNativeCapacityTB(cartridge.generation),
            compressedCapacityTB: this.calculateCompressedCapacityTB(cartridge.generation),
            usedCapacityTB: this.calculateUsedCapacityTB(cartridge),
            usedCapacityPercent: this.calculateUsedCapacityPercent(cartridge),
            freeCapacityTB: this.calculateFreeCapacityTB(cartridge)
          },
          assignmentConfig: {
            logicalLibrary: null,
            logicalLibraryName: 'Unassigned',
            logicalLibraryHashId: null,
            access: cartridge.access,
            blocked: cartridge.blocked,
            mailslot: cartridge.mailslot
          },
          usageConfig: {
            usageCount: cartridge.usageCount || 0,
            lastAccess: cartridge.lastAccess
          },
          lifetimeMetrics: cartridge.lifetimeMetrics,
          logicalLibraryName: 'Unassigned',
          ...cartridge
        };
      });
    }
    result[`unassigned_cartridges_${hostcfgId}_id`] = unassignedCartridgesGrouped;

    // Also add flattened UNASSIGNED cartridges at top-level using hashed keys aligned with architecture
    Object.entries(unassignedCartridgesGrouped.data).forEach(([cartKey, cartVal]: [string, any]) => {
      const flat: any = { ...cartVal };
      if (flat.physicalConfig) Object.assign(flat, flat.physicalConfig);
      if (flat.mediaConfig) Object.assign(flat, flat.mediaConfig);
      if (flat.assignmentConfig) Object.assign(flat, flat.assignmentConfig);
      if (flat.usageConfig) Object.assign(flat, flat.usageConfig);
      delete flat.physicalConfig;
      delete flat.mediaConfig;
      delete flat.assignmentConfig;
      delete flat.usageConfig;
      const barcode = flat.barcode || cartKey;
      const unassignedHashKey = this.hashId(`${hostcfgId}_unassigned_${barcode}`);
      result[unassignedHashKey] = flat;
    });

    // Add ethernet ports as objects (always create, even if empty)
    const ethernetPorts = this.collectedData.ethernetPorts || [];
    const ethernetPortsObj: any = {};
    ethernetPorts.forEach((port, index) => {
      //const portKey = port.location || `ethernet_${index + 1}`;
      const portKey = this.hashId(`${hostcfgId}_ethernet_${port.location}`);
      ethernetPortsObj[portKey] = {
        timestamp: data.collectionTimestamp || new Date().toISOString(),
        physicalConfig: {
          location: port.location,
          portNumber: index + 1
        },
        networkConfig: {
          // Add network configuration properties here
        },
        // Include all additional properties
        ...port
      };
    });
    result[`ethernetports_${hostcfgId}_id`] = { data: ethernetPortsObj };

    // Also add flattened ethernet ports at top-level
    Object.entries(ethernetPortsObj).forEach(([portKey, portVal]: [string, any]) => {
      const flat: any = { ...portVal };
      if (flat.physicalConfig) Object.assign(flat, flat.physicalConfig);
      if (flat.networkConfig) Object.assign(flat, flat.networkConfig);
      delete flat.physicalConfig;
      delete flat.networkConfig;
      result[portKey] = flat;
    });

    // Add accessors as objects (always create, even if empty)
    const accessorsData = this.collectedData.accessors;
    const accessors = Array.isArray(accessorsData) ? accessorsData : (accessorsData ? [accessorsData] : []);
    const accessorsObj: any = {};
    accessors.forEach((accessor, index) => {
      //const accessorKey = accessor.location || `accessor_${index + 1}`;
      const accessorKey = this.hashId(`${hostcfgId}_accessor_${accessor.location}`);
      accessorsObj[accessorKey] = {
        timestamp: data.collectionTimestamp || new Date().toISOString(),
        physicalConfig: {
          location: accessor.location
        },
        operationalConfig: {
          state: accessor.state,
          moves: accessor.moves || 0
        },
        // Include all additional properties
        ...accessor
      };
    });
    result[`robotic_accessors_${hostcfgId}_id`] = { data: accessorsObj };

    // Also add flattened accessors at top-level
    Object.entries(accessorsObj).forEach(([accKey, accVal]: [string, any]) => {
      const flat: any = { ...accVal };
      if (flat.physicalConfig) Object.assign(flat, flat.physicalConfig);
      if (flat.operationalConfig) Object.assign(flat, flat.operationalConfig);
      delete flat.physicalConfig;
      delete flat.operationalConfig;
      result[accKey] = flat;
    });

    // Add events as objects (always create, even if empty)
    // Using same structure as TS4500 for consistency, mapping TS4300 API fields
    const eventsObj: any = {};
    data.events.forEach((event, index) => {
      // TS4300 uses 'id' field with format like C338, I123, T113
      const eventKey = event.id || `event_${index + 1}`;

      // Map TS4300-specific severity values to standard ones
      const normalizedSeverity = this.normalizeTS4300Severity(event.severity);

      // Parse TS4300 location format (accessor_Aa, module_M<m>, drive_M<m>R<r>)
      const locationInfo = this.parseTS4300Location(event.location);

      eventsObj[eventKey] = {
        timestamp: event.timestamp || new Date().toISOString(),
        type: "event",
        eventId: event.id,
        errorCode: event.errorCode,
        errorCodeDescription: event.errorCode ? `TS4300 Error Code: ${event.errorCode}` : "No error code",
        errorCodeCategory: this.getErrorCodeCategory(event.errorCode),
        errorCodeSeverity: event.severity || "unknown",
        isKnownErrorCode: !!event.errorCode,
        description: event.message || "No description",
        time: event.timestamp || new Date().toISOString(),
        user: "System", // TS4300 API doesn't provide user info in event
        location: event.location,
        locationInfo: locationInfo,
        displayName: locationInfo.displayName || event.location || "Unknown Location",
        severity: normalizedSeverity,
        normalizedSeverity: normalizedSeverity,
        severityLevel: this.getSeverityLevel(normalizedSeverity),
        severityDescription: this.getSeverityDescription(event.severity),
        requiresAttention: normalizedSeverity === 'error',
        state: null, // TS4300 API doesn't provide state in event
        stateDescription: "Unknown state",
        category: this.getCategoryFromLocation(event.location),
        priority: this.calculatePriority(normalizedSeverity),
        impact: this.calculateImpact(normalizedSeverity),
        relatedComponent: locationInfo.component,
        recommendedAction: this.getRecommendedAction(event.severity, event.location),
        processed: true,
        processingTimestamp: new Date().toISOString(),
        source: "IBM TS4300 Event Log",
        resolved: false // TS4300 API doesn't provide resolved status
      };
    });
    result[`events_${hostcfgId}_id`] = { data: eventsObj };

    // Also add flattened events at top-level using hashed keys matching architecture item_id
    Object.entries(eventsObj).forEach(([evtKey, evtVal]: [string, any]) => {
      const eventId = evtVal.eventId || evtKey;
      const eventHashId = this.hashId(`${hostcfgId}_event_${eventId}`);
      result[eventHashId] = { ...evtVal };
    });

    // Add slots configuration (grouped by logical library or device)
    const slotsObj: any = {};
    const inventory = this.collectedData.inventory;
    const logicalLibraries = this.collectedData.logicalLibraries || [];

    if (inventory && inventory.Slots && Array.isArray(inventory.Slots)) {
      this.logger.debug(`[generateConfiguration] Processing ${inventory.Slots.length} slots from inventory`);

      inventory.Slots.forEach(slot => {
        if (slot.PhysicalNumber !== undefined) {
          const slotKey = `slot_${slot.PhysicalNumber}`;
          const slotConfig = {
            timestamp: data.collectionTimestamp || new Date().toISOString(),
            physicalConfig: {
              physicalNumber: slot.PhysicalNumber,
              module: slot.Module,
              logicalNumber: slot.LogicalNumber
            },
            cartridgeConfig: {
              hasCartridge: slot.Cartridge || false,
              barcode: slot.Barcode,
              cartridgeType: slot.CartridgeType,
              cartridgeGeneration: slot.CartridgeGeneration,
              cartridgeSubType: slot.CartridgeSubType,
              cartridgeEncrypted: slot.CartridgeEncrypted
            },
            assignmentConfig: {
              logicalLibrary: slot.LogicalLibrary,
              logicalNumber: slot.LogicalNumber,
              access: slot.Access,
              blocked: slot.Blocked,
              mailslot: slot.Mailslot
            },
            ...slot
          };

          // Determine the group key based on logical library assignment
          let groupKey: string;
          if (slot.LogicalLibrary && slot.LogicalLibrary > 0) {
            // Find logical library by LogicalLibraryNumber
            const logicalLib = logicalLibraries.find(ll => ll.LogicalLibraryNumber === slot.LogicalLibrary);
            if (logicalLib && logicalLib.LogicalLibraryNumber) {
              groupKey = this.hashId(`${hostcfgId}_ll_${logicalLib.LogicalLibraryNumber}`);
              //groupKey = logicalLib.Name;
            } else {
              // Fallback to hashId if name not found
              groupKey = this.hashId(`${hostcfgId}_ll_${slot.LogicalLibrary}`);
            }
          } else {
            // Slot not assigned to logical library - assign to device
            groupKey = hostcfgId;
          }

          if (!slotsObj[groupKey]) {
            slotsObj[groupKey] = {};
          }
          slotsObj[groupKey][slotKey] = slotConfig;
        }
      });
    }

    result[`slots_${hostcfgId}_id`] = { data: slotsObj };

    // Object.values(slotsObj).forEach((group: any) => {
    //   Object.entries(group).forEach(([slotKey, slotVal]: [string, any]) => {
    //     const flat: any = { ...slotVal };
    //     if (flat.physicalConfig) Object.assign(flat, flat.physicalConfig);
    //     if (flat.cartridgeConfig) Object.assign(flat, flat.cartridgeConfig);
    //     if (flat.assignmentConfig) Object.assign(flat, flat.assignmentConfig);
    //     delete flat.physicalConfig;
    //     delete flat.cartridgeConfig;
    //     delete flat.assignmentConfig;
    //     result[slotKey] = flat;
    //   });
    // });

    // Ensure top-level flattened keys correspond to existing architecture item_ids
    try {
      this.reconcileConfigWithArchitecture(result, data);
    } catch (e) {
      this.logger.debug(`[TS4300] reconcileConfigWithArchitecture failed: ${e instanceof Error ? e.message : String(e)}`, 1);
    }

    return result;
  }

  /**
   * Generate performance metrics in TS4500 format
   */
  generatePerformance(data: TapeLibraryData): any {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    // Generate device metrics (library-level performance)
    const deviceMetrics: Record<string, any> = {};
    const totalSlots = data.library?.totalSlots || 0;
    const usedSlots = data.library?.usedSlots || (data.media ? data.media.length : 0);

    // Calculate device capacity as sum of all logical libraries
    const deviceCapacityMetrics = this.calculateDeviceCapacityFromLogicalLibraries(data);
    const deviceId = this.config.hostcfg_id;

    // Calculate aggregate drive metrics - handle null/undefined drives
    const drives = data.drives || [];
    const totalDrives = drives.length;
    const drivesWithCartridge = drives.filter(drive => drive && (drive.cartridgeLoaded || drive.barcode)).length;

    deviceMetrics[deviceId] = {
      [timestamp]: {
        capacity_total: deviceCapacityMetrics.capacity_total,
        capacity_compressed_total: deviceCapacityMetrics.capacity_compressed_total,
        drives_total: totalDrives,
        drives_with_cartridge: drivesWithCartridge
      }
    };

    // Generate drive metrics
    const driveMetrics: Record<string, any> = {};
    drives.forEach(drive => {
      this.logger.debug(`[generatePerformance] Drive: ${JSON.stringify(drive, null, 2)}`, 2);
      if (drive.serialNumber || drive.id) {
        const driveId = this.hashId(`${this.config.hostcfg_id}_drive_${drive.serialNumber}`);
        //const cartridgeName = `Cartridge is ${drive.state} and volser is ${drive.barcode ? drive.barcode : "empty"}`;
        driveMetrics[driveId] = {
          [timestamp]: {
            drive_operation: this.normalizeOperationToNumber(drive.state),
            drive_has_cartridge: drive.cartridgeLoaded ? 1 : 0,
            utilization_percent: this.calculateDriveUtilization(drive),
            drive_cartridge_name: drive.barcode ? drive.barcode : ""
          }
        };
      }
    });

    // Generate logical library metrics (capacity analysis per logical library)
    const logicalLibraryMetrics: Record<string, any> = {};
    const logicalLibraries = this.collectedData.logicalLibraries || [];

    logicalLibraries.forEach(ll => {
      if (ll.Name) {
        const libraryId = this.hashId(`${this.config.hostcfg_id}_ll_${ll.LogicalLibraryNumber}`);

        // Calculate capacity for this logical library based on assigned cartridges
        const libraryCartridges = data.media.filter(m =>
          m.logicalLibrary?.toString() === ll.LogicalLibraryNumber?.toString() ||
          m.logicalLibrary?.toString() === ll.Name
        );

        this.logger.debug(`[generatePerformance] Logical library ${ll.Name} (${ll.LogicalLibraryNumber}): found ${libraryCartridges.length} cartridges`);
        this.logger.debug(`[generatePerformance] Looking for: LogicalLibraryNumber="${ll.LogicalLibraryNumber?.toString()}", Name="${ll.Name}"`);
        this.logger.debug(`[generatePerformance] Available cartridges logicalLibrary values: ` + JSON.stringify(data.media.map(m => ({ barcode: m.barcode, logicalLibrary: m.logicalLibrary, type: typeof m.logicalLibrary })), null, 2));

        // Get mediainfo data for this logical library
        const libraryMediaInfo = this.collectedData.libraryMediaInfo?.find(
          lmi => lmi.logicalLibraryNumber === ll.LogicalLibraryNumber
        );

        const libraryCapacityMetrics = this.calculateLogicalLibraryCapacity(
          libraryCartridges,
          libraryMediaInfo?.mediaInfo
        );

        // Calculate drive metrics for this logical library
        const libraryDriveMetrics = this.calculateLogicalLibraryDriveMetrics(ll, data.drives || []);

        logicalLibraryMetrics[libraryId] = {
          [timestamp]: {
            capacity_total: libraryCapacityMetrics.capacity_total,
            capacity_compressed_total: libraryCapacityMetrics.capacity_compressed_total,
            drives_total: libraryDriveMetrics.drives_total,
            drives_with_cartridge: libraryDriveMetrics.drives_with_cartridge
          }
        };
      }
    });

    // Generate accessor metrics for robotics
    const accessorMetrics: Record<string, any> = {};
    const accessorsData = this.collectedData.accessors;
    const accessors = Array.isArray(accessorsData) ? accessorsData : (accessorsData ? [accessorsData] : []);

    accessors.forEach((accessor, index) => {
      const accessorId = this.hashId(`${this.config.hostcfg_id}_accessor_${accessor.location}`);
      accessorMetrics[accessorId] = {
        [timestamp]: {
          moves_total: accessor.moves || 0,
          state: accessor.state === 'online' ? 1 : 0,
          utilization: accessor.state === 'online' ? 80 : 0,
          errors: 0 // Would need additional data
        }
      };
    });

    return {
      ibmts4300: {
        device: deviceMetrics,
        drive: driveMetrics,
        logicallibrary: logicalLibraryMetrics,
        //accessor: accessorMetrics
      }
    };
  }

  /**
   * Generate health status data for drives, robotic accessors, and library
   * Returns structure with statuses for saveStatus() and data for saveConfJSON()
   */
  generateHealthStatus(data: TapeLibraryData): any {
    const timestamp = Date.now() / 1000;//new Date().toISOString();
    const hostcfgId = this.config.hostcfg_id;

    // Get recent critical events (last 15 minutes)
    const recentCriticalEvents = this.getRecentCriticalEvents(data.events, 15);

    // Generate component health statuses
    const libraryHealth = this.generateLibraryHealth(data);
    const drivesHealth = this.generateDrivesHealth(data);
    const accessorsHealth = this.generateAccessorsHealth();

    // Determine overall status
    const overallStatus = libraryHealth.status;

    // const overallStatus = this.determineOverallHealthStatus([
    //   libraryHealth.status,
    //   ...drivesHealth.map(d => d.status),
    //   ...accessorsHealth.map(a => a.status)
    // ], recentCriticalEvents.length > 0);

    // Create flat statuses array for saveStatus()
    const flatStatuses = [];

    // Overall device status (like Veeam)
    flatStatuses.push({
      label: "",
      item_id: hostcfgId,
      status: overallStatus,
      data: libraryHealth.data
    });

    // Drives
    drivesHealth.forEach(drive => {
      flatStatuses.push({
        label: drive.name.replace('drive ', ''),
        item_id: drive.item_id,
        status: drive.status,
        data: drive.data
      });
    });

    // Accessors
    accessorsHealth.forEach(accessor => {
      flatStatuses.push({
        label: accessor.name,
        item_id: accessor.item_id,
        status: accessor.status,
        data: accessor.data
      });
    });

    // Create table format for healthStatusData
    const tableData = [
      {
        library: {
          label: 'Library',
          data: {
            name: libraryHealth.name,
            item_id: hostcfgId,
            status: libraryHealth.status,
            data: libraryHealth.data
          }
        },
        drives: {
          label: 'Drives',
          data: drivesHealth.map(drive => ({
            label: drive.name,
            item_id: drive.item_id,
            status: drive.status,
            data: drive.data
          }))
        },
        accessors: {
          label: 'Accessors',
          data: accessorsHealth.map(accessor => ({
            label: accessor.name,
            item_id: accessor.item_id,
            status: accessor.status,
            data: accessor.data
          }))
        }
      }
    ];

    // Create the main structure as requested
    const healthStatusData = {
      [hostcfgId]: {
        health_status_data: {
          overview: {
            "Library": {
              name: data.library.name || "TS4300 Library",
              status: libraryHealth.status
            },
            "Robotics Accessors": (accessorsHealth.length === 1 && accessorsHealth[0]) ? {
              name: accessorsHealth[0].name || 'Unknown',
              status: accessorsHealth[0].status || 'unknown'
            } : accessorsHealth.map(accessor => ({
              name: accessor.name,
              status: accessor.status
            })),
            "Drives": drivesHealth.map(drive => ({
              name: drive.name,
              status: drive.status
            }))
          },
          tableData,
          timestamp,
          overallStatus,
          recentCriticalEvents: recentCriticalEvents.length
        }
      }
    };

    return {
      // Expected by TapeFetchTask.saveStatus() - flat array
      statuses: flatStatuses,

      // Expected by TapeFetchTask.saveConfJSON() with FileType.HS
      data: healthStatusData
    };
  }

  /**
   * Generate library health status
   * For Dell ML3: Uses LibHealth from library status if available
   * For TS4300: Uses status from library info
   */
  private generateLibraryHealth(data: TapeLibraryData): any {
    let status: string = STATUS.OK;
    let statusMessage = 'Library is operational';
    let libraryStatus = data.library.status;

    // For Dell ML3, prefer LibHealth from library status
    if (this.deviceType === DeviceType.DELL_ML3 && this.collectedData.libraryStatus?.BaseStatus?.LibHealth) {
      const libHealth = this.collectedData.libraryStatus.BaseStatus.LibHealth.toUpperCase();
      this.logger.debug(`Dell ML3: Using LibHealth="${libHealth}" for library health status`, 2);

      if (libHealth === 'OK') {
        status = STATUS.OK;
        statusMessage = 'Library is operational and ready for backup operations';
      } else if (libHealth === 'WARNING') {
        status = STATUS.WARNING;
        statusMessage = 'Library has warning conditions that need attention';
      } else if (libHealth === 'ERROR' || libHealth === 'CRITICAL') {
        status = STATUS.CRITICAL;
        statusMessage = 'Library is offline or has critical errors';
      } else {
        status = STATUS.UNKNOWN;
        statusMessage = `Library health: ${libHealth} - Please check system status`;
      }
    } else {
      // TS4300 or Dell without LibHealth: use library status field
      const normalizedStatus = libraryStatus?.toLowerCase();

      if (libraryStatus === 'ERROR' || normalizedStatus === 'error') {
        status = STATUS.CRITICAL;
        statusMessage = 'Library is offline or has critical errors';
      } else if (libraryStatus === 'WARNING' || normalizedStatus === 'warning') {
        status = STATUS.WARNING;
        statusMessage = 'Library has warning conditions that need attention';
      } else if (libraryStatus === 'OK' || normalizedStatus === 'ok') {
        status = STATUS.OK;
        statusMessage = 'Library is operational and ready for backup operations';
      } else {
        status = STATUS.UNKNOWN;
        statusMessage = `Library status: ${libraryStatus} - Please check system status`;
      }
    }

    return {
      name: data.library.name || (this.deviceType === DeviceType.DELL_ML3 ? "Dell ML3 Library" : "TS4300 Library"),
      status,
      data: statusMessage
    };
  }

  /**
   * Generate drives health status
   */
  private generateDrivesHealth(data: TapeLibraryData): any[] {
    const hostcfgId = this.config.hostcfg_id;
    this.logger.debug('generateDrivesHealth - hostcfgId: ' + hostcfgId, 1);
    this.logger.debug('generateDrivesHealth - drives data: ' + JSON.stringify(data.drives, null, 2), 2);

    return (data.drives || []).map(drive => {
      let status: string = STATUS.OK;
      let statusMessage = 'Drive is operational and ready';

      // Check ErrorState boolean - this is the primary indicator
      if (drive.errorState === true) {
        status = STATUS.CRITICAL;
        statusMessage = 'Drive has error state - requires attention';
      } else if (drive.errorState === false) {
        status = STATUS.OK;
        statusMessage = 'Drive is operational and ready for use';
      } else {
        // errorState is undefined/null - unknown state
        status = STATUS.UNKNOWN;
        statusMessage = 'Drive error state is unknown - check device connectivity';
      }

      // Generate the same item_id as in architecture
      const driveId = this.hashId(`${hostcfgId}_drive_${drive.serialNumber}`);
      this.logger.debug(`generateDrivesHealth - drive ${drive.location} (${drive.serialNumber}): generated item_id = ${driveId}`, 1);

      return {
        name: drive.location || `Drive ${drive.serialNumber}`,
        item_id: driveId,
        status: status,
        data: statusMessage
      };
    });
  }

  /**
   * Generate robotic accessors health status
   */
  private generateAccessorsHealth(): any[] {
    const hostcfgId = this.config.hostcfg_id;
    const accessorsData = this.collectedData.accessors;
    const accessors = Array.isArray(accessorsData) ? accessorsData : (accessorsData ? [accessorsData] : []);

    return accessors.map((accessor, index) => {
      let status: string = STATUS.OK;
      let statusMessage = 'Robotic accessor is operational';

      // Check accessor state
      if (accessor.state === 'offline') {
        status = STATUS.CRITICAL;
        statusMessage = 'Robotic accessor is offline - check power and connectivity';
      } else if (accessor.state === 'online') {
        status = STATUS.OK;
        statusMessage = 'Robotic accessor is online and operational';
      } else {
        status = STATUS.UNKNOWN;
        statusMessage = `Robotic accessor state: ${accessor.state || 'unknown'} - verify status`;
      }

      // Generate item_id using same logic as in architecture
      const accessorId = this.hashId(`${hostcfgId}_accessor_${accessor.location}`);

      return {
        name: `Robotic Accessor ${index + 1}`,
        item_id: accessorId,
        status,
        data: statusMessage
      };
    });
  }

  /**
   * Get recent critical events (last N minutes)
   */
  private getRecentCriticalEvents(events: EventInfo[], minutesBack: number): EventInfo[] {
    if (!events || events.length === 0) return [];

    const cutoffTime = new Date(Date.now() - minutesBack * 60 * 1000);

    return events.filter(event => {
      const eventAny = event as any;
      if (!event.timestamp && !eventAny.time) return false;

      // Use 'time' field if available, otherwise fall back to 'timestamp'
      const eventTimeString = eventAny.time || event.timestamp;
      const eventTime = new Date(eventTimeString);

      return eventTime >= cutoffTime && event.severity === 'error';
    });
  }

  /**
   * Calculate drive metrics for specific logical library
   */
  private calculateLogicalLibraryDriveMetrics(logicalLibrary: any, drives: any[]): any {
    // Filter drives that belong to this logical library
    // TS4300 uses LogicalLibraryNumber for identification
    const llDrives = drives.filter(drive =>
      drive.logicalLibrary?.toString() === logicalLibrary.LogicalLibraryNumber?.toString() ||
      drive.logicalLibrary?.toString() === logicalLibrary.Name
    );

    // Count drives with cartridges (have barcode or cartridgeLoaded flag)
    const drivesWithCartridge = llDrives.filter(drive =>
      drive.cartridgeLoaded || (drive.barcode && drive.barcode !== null && drive.barcode !== '')
    ).length;

    this.logger.debug(`[calculateLogicalLibraryDriveMetrics] Logical library ${logicalLibrary.Name} (${logicalLibrary.LogicalLibraryNumber}): ${llDrives.length} total drives, ${drivesWithCartridge} with cartridge`);

    return {
      drives_total: llDrives.length,
      drives_with_cartridge: drivesWithCartridge
    };
  }

  /**
   * Calculate capacity metrics for logical library based on assigned cartridges
   */
  private calculateLogicalLibraryCapacity(cartridges: MediaInfo[], mediaInfo?: any[]): any {
    const dataCartridges = cartridges.filter(c => c.type === 'data');
    let totalNativeCapacity = 0;
    let totalCompressedCapacity = 0;
    let usedCapacity = 0;
    let compressionRatio = 0;
    let cartridgeCount = 0;

    this.logger.debug(`[calculateLogicalLibraryCapacity] Cartridges for calculation: ${dataCartridges.length}`);
    this.logger.debug(`[calculateLogicalLibraryCapacity] Cartridges detail: ` + JSON.stringify(dataCartridges.map(c => ({ barcode: c.barcode, generation: c.generation, logicalLibrary: c.logicalLibrary })), null, 2));

    dataCartridges.forEach(cartridge => {
      const mediaType = cartridge.generation || 'L7';
      const capacity = TapeUtils.getLTOCapacity(mediaType);

      totalNativeCapacity += capacity.native;
      totalCompressedCapacity += capacity.compressed;
      compressionRatio += capacity.compressed / capacity.native;
      cartridgeCount++;

      const mountHistory = this.collectedData.mountHistory || [];
      const cartridgeHistory = mountHistory.find(m => m.barcode === cartridge.barcode);
      const mediaInfoCartridge = mediaInfo?.find(m => m.Barcode === cartridge.barcode);

      this.logger.debug(`[calculateLogicalLibraryCapacity] Cartridge ${cartridge.barcode}: native=${capacity.native}, compressed=${capacity.compressed}, MBWritten=${mediaInfoCartridge?.MBWritten}, hostIOWrites=${cartridgeHistory?.hostIOWrites}`);

      if (mediaInfoCartridge && mediaInfoCartridge.MBWrittenLoad) {
        const mbWrittenBytes = mediaInfoCartridge.MBWrittenLoad * 1024 * 1024;
        // Validate that used capacity doesn't exceed cartridge capacity
        const maxCapacity = capacity.native;
        const actualUsedBytes = Math.min(mbWrittenBytes, maxCapacity);
        usedCapacity += actualUsedBytes;
        this.logger.debug(`[calculateLogicalLibraryCapacity] Cartridge ${cartridge.barcode}: using MBWrittenLoad data: ${mbWrittenBytes} bytes, capped to: ${actualUsedBytes} bytes (max: ${maxCapacity} bytes)`);
      } else if (cartridgeHistory && cartridgeHistory.hostIOWrites) {
        const hostIOWritesBytes = (cartridgeHistory.hostIOWrites || 0) * 1024 * 1024;
        usedCapacity += hostIOWritesBytes;
        this.logger.debug(`[calculateLogicalLibraryCapacity] Cartridge ${cartridge.barcode}: using hostIOWrites data: ${hostIOWritesBytes} bytes`);
      } else if (cartridge.lifetimeMetrics && cartridge.lifetimeMetrics.dataWrittenToCartridge) {
        const lifetimeBytes = cartridge.lifetimeMetrics.dataWrittenToCartridge * 1024 * 1024;
        usedCapacity += lifetimeBytes;
        this.logger.debug(`[calculateLogicalLibraryCapacity] Cartridge ${cartridge.barcode}: using lifetimeMetrics data: ${lifetimeBytes} bytes`);
      } else {
        // Skip cartridges without usage data - only count total capacity
        this.logger.debug(`[calculateLogicalLibraryCapacity] Cartridge ${cartridge.barcode}: no usage data available, skipping from used capacity calculation`);
      }
    });

    usedCapacity = Math.min(usedCapacity, totalNativeCapacity);
    const freeCapacity = Math.max(0, totalNativeCapacity - usedCapacity);
    const usedPercent = totalNativeCapacity > 0 ? Math.round((usedCapacity / totalNativeCapacity) * 100 * 10) / 10 : 0;
    const avgCompressionRatio = cartridgeCount > 0 ? compressionRatio / cartridgeCount : 2.5;
    const compressedUsed = Math.round((usedCapacity || 0) * avgCompressionRatio);
    const compressedFree = Math.max(0, totalCompressedCapacity - compressedUsed);

    this.logger.debug(`[calculateLogicalLibraryCapacity] Final: totalNative=${totalNativeCapacity}, used=${usedCapacity}, free=${freeCapacity}, usedPercent=${usedPercent}`);

    return {
      capacity_total: totalNativeCapacity || 0,
      capacity_compressed_total: totalCompressedCapacity || 0,
    };
  }

  /**
 * Calculate device capacity for ALL cartridges in the library (regardless of logical library assignment)
 */
  private calculateDeviceCapacityFromLogicalLibraries(data: TapeLibraryData): any {
    const allCartridges = data.media.filter(m => m.type === 'data');
    const allMediaInfo: any[] = [];
    const logicalLibrariesMediaInfo = this.collectedData.logicalLibrariesMediaInfo || [];
    logicalLibrariesMediaInfo.forEach(llmi => {
      if (llmi.mediaInfo && Array.isArray(llmi.mediaInfo)) {
        allMediaInfo.push(...llmi.mediaInfo);
      }
    });



    this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] All data cartridges: ${allCartridges.length}`);
    this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] Cartridges detail: ` + JSON.stringify(allCartridges.map(c => ({ barcode: c.barcode, generation: c.generation, logicalLibrary: c.logicalLibrary })), null, 2));

    let totalCapacity = 0;
    let totalUsedCapacity = 0;
    let totalCompressedCapacity = 0;
    let compressionRatioSum = 0;
    let cartridgeCount = 0;

    allCartridges.forEach(cartridge => {
      const mediaType = cartridge.generation || 'L7';
      const capacity = TapeUtils.getLTOCapacity(mediaType);
      totalCapacity += capacity.native;
      totalCompressedCapacity += capacity.compressed;
      // compressionRatioSum += capacity.compressed / capacity.native;
      // cartridgeCount++;
      // const mountHistory = this.collectedData.mountHistory || [];
      // const cartridgeHistory = mountHistory.find(m => m.barcode === cartridge.barcode);
      // const mediaInfoCartridge = allMediaInfo.find(m => m.Barcode === cartridge.barcode);
      // this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] Cartridge ${cartridge.barcode}: native=${capacity.native}, compressed=${capacity.compressed}, MBWritten=${mediaInfoCartridge?.MBWritten}, MBWrittenLoad=${mediaInfoCartridge?.MBWrittenLoad}, hostIOWrites=${cartridgeHistory?.hostIOWrites}`);
      // // Prefer MBWrittenLoad as it represents current usage, hostIOWrites are cumulative
      // if (mediaInfoCartridge && mediaInfoCartridge.MBWrittenLoad) {
      //   const mbWrittenBytes = mediaInfoCartridge.MBWrittenLoad * 1024 * 1024;
      //   // Validate that used capacity doesn't exceed cartridge capacity
      //   const maxCapacity = capacity.native;
      //   const actualUsedBytes = Math.min(mbWrittenBytes, maxCapacity);
      //   totalUsedCapacity += actualUsedBytes;
      //   this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] Cartridge ${cartridge.barcode}: using MBWrittenLoad data: ${mbWrittenBytes} bytes, capped to: ${actualUsedBytes} bytes (max: ${maxCapacity} bytes)`);
      // } else if (cartridgeHistory && cartridgeHistory.hostIOWrites) {
      //   const hostIOWritesBytes = (cartridgeHistory.hostIOWrites || 0) * 1024 * 1024;
      //   // Validate that used capacity doesn't exceed cartridge capacity
      //   const maxCapacity = capacity.native;
      //   const actualUsedBytes = Math.min(hostIOWritesBytes, maxCapacity);
      //   totalUsedCapacity += actualUsedBytes;
      //   this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] Cartridge ${cartridge.barcode}: using hostIOWrites data: ${hostIOWritesBytes} bytes, capped to: ${actualUsedBytes} bytes (max: ${maxCapacity} bytes)`);
      // } else if (cartridge.lifetimeMetrics && cartridge.lifetimeMetrics.dataWrittenToCartridge) {
      //   const lifetimeBytes = cartridge.lifetimeMetrics.dataWrittenToCartridge * 1024 * 1024;
      //   totalUsedCapacity += lifetimeBytes;
      //   this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] Cartridge ${cartridge.barcode}: using lifetimeMetrics data: ${lifetimeBytes} bytes`);
      // } else {
      //   // Skip cartridges without usage data - only count total capacity
      //   this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] Cartridge ${cartridge.barcode}: no usage data available, skipping from used capacity calculation`);
      // }
    });

    // // Use the calculated totalUsedCapacity from individual cartridges (which uses MBWrittenLoad)
    // // Don't override with mount history as it contains cumulative data
    // totalUsedCapacity = Math.min(totalUsedCapacity, totalCapacity);
    // this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] Using calculated usage from individual cartridges: ${totalUsedCapacity} bytes (${(totalUsedCapacity / (1024 * 1024 * 1024 * 1024)).toFixed(2)} TB)`);

    // // Validate that total used capacity doesn't exceed total capacity
    // const validatedUsedCapacity = Math.min(totalUsedCapacity, totalCapacity);
    // const freeCapacity = Math.max(0, totalCapacity - validatedUsedCapacity);
    // const usedPercent = totalCapacity > 0 ? Math.round((validatedUsedCapacity / totalCapacity) * 100 * 10) / 10 : 0;

    // this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] Final calculation: totalCapacity=${totalCapacity} bytes (${(totalCapacity / (1024 * 1024 * 1024 * 1024)).toFixed(2)} TB), usedCapacity=${validatedUsedCapacity} bytes (${(validatedUsedCapacity / (1024 * 1024 * 1024 * 1024)).toFixed(2)} TB), freeCapacity=${freeCapacity} bytes (${(freeCapacity / (1024 * 1024 * 1024 * 1024)).toFixed(2)} TB), usedPercent=${usedPercent}%`);
    // const avgCompressionRatio = cartridgeCount > 0 ? compressionRatioSum / cartridgeCount : 2.5;
    // const compressedUsed = Math.round((validatedUsedCapacity || 0) * avgCompressionRatio);
    // const compressedFree = Math.max(0, totalCompressedCapacity - compressedUsed);

    this.logger.debug(`[calculateDeviceCapacityFromLogicalLibraries] Final: totalNative=${totalCapacity}, used=${totalUsedCapacity}`);

    return {
      capacity_total: totalCapacity || 0,
      capacity_compressed_total: totalCompressedCapacity || 0,
    };
  }

  /**
 * Calculate drive utilization percentage based on TS4300 drive states
 * Uses actual TS4300 states: online, cleaning, loading, unloading, reading, writing,
 * locating, rewinding, erasing, formatting, calibrating, updating, ready, unloaded
 */
  private calculateDriveUtilization(drive: any): number {
    const driveState = (drive.state || '').toLowerCase().trim();
    this.logger.debug(`[calculateDriveUtilization] Drive state: ${driveState}`, 1);
    // Map TS4300 drive states to utilization percentages
    switch (driveState) {
      case 'online':
        return 5;    // Logged in and empty according to library inventory - minimal utilization

      case 'cleaning':
        return 60;   // Not empty, cleaning activity - moderate utilization

      // Active operations - high utilization
      case 'loading':
      case 'unloading':
        return 90;   // Loading/unloading operations - high activity

      case 'reading':
      case 'writing':
        return 100;  // Data transfer operations - maximum utilization

      case 'locating':
      case 'rewinding':
        return 85;   // Positioning operations - high activity

      case 'erasing':
      case 'formatting':
        return 95;   // Media management operations - very high activity

      case 'calibrating':
      case 'updating':
        return 70;   // Maintenance operations - moderate-high activity

      case 'ready':
        return 75;   // No activity but mounted - good utilization (ready for work)

      case 'loaded':
        return 75;   // Dell ML3: Cartridge loaded - same as ready

      case 'unloaded':
        return 0;    // No activity and not mounted - no utilization

      default:
        // For unknown states, check if cartridge is present
        const hasCartridge = drive.cartridgeLoaded || drive.barcode || drive.volser;
        return hasCartridge ? 40 : 0; // Some utilization if cartridge present, otherwise none
    }
  }

  /**
   * Hash ID for consistent object identification
   */
  protected hashId(identifier: string): string {
    // Simple hash function - replace with proper hash in production
    let hash = 0;
    for (let i = 0; i < identifier.length; i++) {
      const char = identifier.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash).toString(16);
  }

  /**
   * Reconcile configuration top-level keys with architecture item_ids.
   * Keeps only:
   * - main device key (hostcfgId)
   * - group keys ending with `_id`
   * - flattened keys that exist among architecture item_ids
   */
  private reconcileConfigWithArchitecture(result: Record<string, any>, data: TapeLibraryData): void {
    const hostcfgId = this.config.hostcfg_id;
    const architectureItems = this.generateArchitecture(data);
    const validItemIds = new Set<string>(architectureItems.map((i: any) => i.item_id));

    Object.keys(result).forEach(key => {
      const isGroupKey = key.endsWith('_id');
      const isDeviceKey = key === hostcfgId;
      if (!isGroupKey && !isDeviceKey && !validItemIds.has(key)) {
        delete result[key];
      }
    });
  }

  // ==================== TS4300-SPECIFIC EVENT PROCESSING METHODS ====================

  /**
   * Normalize TS4300 severity values to standard format
   */
  private normalizeTS4300Severity(severity: string): string {
    if (!severity) return 'info';

    const severityLower = severity.toLowerCase();
    switch (severityLower) {
      case 'error':
      case 'inactiveerror':
        return 'error';
      case 'warning':
      case 'inactivewarning':
        return 'warning';
      case 'information':
        return 'info';
      case 'configuration':
        return 'info';
      default:
        return 'info';
    }
  }

  /**
   * Parse TS4300 location format (accessor_Aa, module_M<m>, drive_M<m>R<r>)
   */
  private parseTS4300Location(location: string): any {
    if (!location) {
      return {
        frame: null,
        position: null,
        component: null,
        isValidLocation: false,
        originalLocation: location,
        displayName: 'Unknown Location'
      };
    }

    let component = null;
    let displayName = location;

    if (location.startsWith('accessor_')) {
      component = 'accessor';
      displayName = `Robotic Accessor ${location.replace('accessor_', '')}`;
    } else if (location.startsWith('module_')) {
      component = 'module';
      displayName = `Module ${location.replace('module_', '')}`;
    } else if (location.startsWith('drive_')) {
      component = 'drive';
      displayName = `Drive ${location.replace('drive_', '')}`;
    }

    return {
      frame: null,
      position: location,
      component: component,
      isValidLocation: true,
      originalLocation: location,
      displayName: displayName
    };
  }

  /**
   * Get error code category based on code
   */
  private getErrorCodeCategory(errorCode: string): string {
    if (!errorCode) return 'Unknown';

    // TS4300 error code patterns (simplified)
    const code = parseInt(errorCode);
    if (code >= 4000 && code < 5000) return 'Drive';
    if (code >= 5000 && code < 6000) return 'Accessor';
    if (code >= 6000 && code < 7000) return 'Module';
    return 'General';
  }

  /**
   * Get severity level numeric value
   */
  private getSeverityLevel(severity: string): number {
    switch (severity?.toLowerCase()) {
      case 'error': return 4;
      case 'warning': return 3;
      case 'info': return 2;
      default: return 1;
    }
  }

  /**
   * Get severity description
   */
  private getSeverityDescription(severity: string): string {
    if (!severity) return 'Unknown severity';

    switch (severity.toLowerCase()) {
      case 'error':
      case 'inactiveerror':
        return 'Error condition that requires attention';
      case 'warning':
      case 'inactivewarning':
        return 'Warning condition that should be monitored';
      case 'information':
        return 'Informational event';
      case 'configuration':
        return 'Configuration change event';
      default:
        return `${severity} condition`;
    }
  }

  /**
   * Get category from TS4300 location
   */
  private getCategoryFromLocation(location: string): string {
    if (!location) return 'Unknown';

    if (location.startsWith('accessor_')) return 'Accessor';
    if (location.startsWith('module_')) return 'Module';
    if (location.startsWith('drive_')) return 'Drive';
    return 'System';
  }

  /**
   * Calculate priority based on severity
   */
  private calculatePriority(severity: string): number {
    switch (severity?.toLowerCase()) {
      case 'error': return 80;
      case 'warning': return 60;
      case 'info': return 40;
      default: return 20;
    }
  }

  /**
   * Calculate impact based on severity
   */
  private calculateImpact(severity: string): string {
    switch (severity?.toLowerCase()) {
      case 'error': return 'High';
      case 'warning': return 'Medium';
      default: return 'Low';
    }
  }

  /**
   * Get recommended action based on severity and location
   */
  private getRecommendedAction(severity: string, location: string): string {
    if (!severity) return 'Monitor system status';

    const severityLower = severity.toLowerCase();

    if (severityLower.includes('error')) {
      if (location?.startsWith('drive_')) {
        return 'Check drive status, verify cartridge compatibility, consider cleaning';
      } else if (location?.startsWith('accessor_')) {
        return 'Check accessor movement, verify mechanical operation';
      } else if (location?.startsWith('module_')) {
        return 'Check module connectivity and power status';
      }
      return 'Investigate error condition and take corrective action';
    }

    if (severityLower.includes('warning')) {
      return 'Monitor condition and schedule maintenance if needed';
    }

    return 'Review event details and monitor system';
  }

  /**
   * Check if token is still valid
   * @param tokenData - Cached token data
   * @returns true if token is valid, false otherwise
   */
  private isTokenValid(tokenData: TokenCacheData): boolean {
    if (!tokenData || !tokenData.token) {
      this.logger.debug('Token validation: no token data', 2);
      return false;
    }

    const now = Date.now();
    const isValid = now < tokenData.expiresAt;

    if (!isValid) {
      const expiredAt = new Date(tokenData.expiresAt).toISOString();
      const expiredMinutesAgo = Math.floor((now - tokenData.expiresAt) / 60000);
      this.logger.debug(`Token validation: token expired at ${expiredAt} (${expiredMinutesAgo} minutes ago)`, 2);
    } else {
      const remainingMinutes = Math.floor((tokenData.expiresAt - now) / 60000);
      this.logger.debug(`Token validation: token is valid (${remainingMinutes} minutes remaining)`, 2);
    }

    return isValid;
  }

  /**
   * Get token from cache
   * @returns Cached token data or null if not found
   */
  private async getTokenFromCache(): Promise<TokenCacheData | null> {
    try {
      const savedData = await this.serviceClient.getData() as SavedCacheData | null;

      if (savedData?.tokenCache) {
        const cachedSince = new Date(savedData.tokenCache.timestamp).toISOString();
        const expiresAt = new Date(savedData.tokenCache.expiresAt).toISOString();
        this.logger.debug(`Token found in cache (cached: ${cachedSince}, expires: ${expiresAt})`, 2);
        return savedData.tokenCache;
      }

      this.logger.debug('No token found in cache - will perform fresh authentication', 2);
      return null;
    } catch (error) {
      this.logger.error(`Failed to get token from cache: ${error.message}`);
      return null;
    }
  }

  /**
   * Save token to cache
   * @param token - Bearer token
   * @param deviceType - Detected device type
   * @param basePath - API base path
   */
  private async saveTokenToCache(token: string, deviceType: DeviceType, basePath: string): Promise<void> {
    try {
      const now = Date.now();
      const expiresAt = now + TOKEN_VALIDITY_MS;

      const tokenCache: TokenCacheData = {
        token: token,
        timestamp: now,
        expiresAt: expiresAt,
        deviceType: deviceType,
        basePath: basePath
      };

      // Get existing saved data to preserve other fields
      const existingSavedData = await this.serviceClient.getData() as SavedCacheData | null;

      const dataToSave: SavedCacheData = {
        timestamp: now,
        tokenCache: tokenCache,
        cartridges: existingSavedData?.cartridges || {},
        drives: existingSavedData?.drives || {}
      };

      await this.serviceClient.saveData(dataToSave);

      const expiresInMinutes = Math.floor(TOKEN_VALIDITY_MS / 60000);
      const expiresAtTime = new Date(expiresAt).toISOString();

      this.logger.info(`Bearer token cached successfully (valid for ${expiresInMinutes} minutes, expires at: ${expiresAtTime})`);
      this.logger.debug(`Token cache: deviceType=${deviceType}, basePath=${basePath}, tokenLength=${token.length}`, 2);
    } catch (error) {
      this.logger.error(`Failed to save token to cache: ${error.message}`);
    }
  }

  /**
   * Invalidate cached token
   * Called when we receive 401 error
   */
  private async invalidateToken(): Promise<void> {
    try {
      const now = new Date().toISOString();

      // Get existing token info for logging
      const existingSavedData = await this.serviceClient.getData() as SavedCacheData | null;
      const oldToken = existingSavedData?.tokenCache;

      this.sessionToken = null;
      this.authToken = null;

      if (existingSavedData) {
        const dataToSave: SavedCacheData = {
          timestamp: Date.now(),
          tokenCache: undefined, // Remove token from cache
          cartridges: existingSavedData.cartridges || {},
          drives: existingSavedData.drives || {}
        };

        await this.serviceClient.saveData(dataToSave);
      }

      if (oldToken) {
        const cachedSince = new Date(oldToken.timestamp).toISOString();
        const shouldExpireAt = new Date(oldToken.expiresAt).toISOString();
        this.logger.info(`Token invalidated at ${now} (was cached since: ${cachedSince}, should expire: ${shouldExpireAt}) - server returned 401`);
      } else {
        this.logger.info(`Token invalidated at ${now} - server returned 401`);
      }
    } catch (error) {
      this.logger.error(`Failed to invalidate token: ${error.message}`);
    }
  }

  /**
   * Cleanup session and resources
   */
  async cleanup(): Promise<void> {
    try {
      // Clear session token
      this.sessionToken = null;
      this.authToken = null;

      // Clear collected data
      this.collectedData = {};

      this.logger.debug('TS4300 collector cleanup completed');
    } catch (error) {
      this.logger.debug(`TS4300 cleanup failed: ${error.message}`);
    }
  }

  /**
   * Calculate native capacity in TB for given LTO generation
   */
  private calculateNativeCapacityTB(generation: string): number {
    const capacity = TapeUtils.getLTOCapacity(generation);
    return TapeUtils.convertBytesToTB(capacity.native, 2);
  }

  /**
   * Calculate compressed capacity in TB for given LTO generation
   */
  private calculateCompressedCapacityTB(generation: string): number {
    const capacity = TapeUtils.getLTOCapacity(generation);
    return TapeUtils.convertBytesToTB(capacity.compressed, 2);
  }

  /**
   * Calculate used capacity in TB for cartridge
   */
  private calculateUsedCapacityTB(cartridge: any): number {
    const mountHistory = this.collectedData.mountHistory || [];
    const libraryMediaInfo = this.collectedData.libraryMediaInfo || [];

    // Try to get actual usage data
    const cartridgeHistory = mountHistory.find(m => m.barcode === cartridge.barcode);
    const mediaInfoCartridge = libraryMediaInfo.find(m => m.Barcode === cartridge.barcode);

    let usedBytes = 0;

    if (mediaInfoCartridge && mediaInfoCartridge.MBWrittenLoad) {
      usedBytes = mediaInfoCartridge.MBWrittenLoad * 1024 * 1024; // Convert MB to bytes
      // Validate that used capacity doesn't exceed cartridge capacity
      const nativeCapacity = TapeUtils.getLTOCapacity(cartridge.generation).native;
      usedBytes = Math.min(usedBytes, nativeCapacity);
    } else if (cartridgeHistory && cartridgeHistory.hostIOWrites) {
      usedBytes = (cartridgeHistory.hostIOWrites || 0) * 1024 * 1024; // Convert MB to bytes
    } else if (cartridge.lifetimeMetrics && cartridge.lifetimeMetrics.dataWrittenToCartridge) {
      usedBytes = cartridge.lifetimeMetrics.dataWrittenToCartridge * 1024 * 1024; // Convert MB to bytes
    } else {
      // Return 0 if no usage data available - no estimation
      usedBytes = 0;
    }

    // Cap at native capacity
    const nativeCapacity = TapeUtils.getLTOCapacity(cartridge.generation).native;
    usedBytes = Math.min(usedBytes, nativeCapacity);

    return TapeUtils.convertBytesToTB(usedBytes, 2);
  }

  /**
   * Calculate used capacity percentage for cartridge
   */
  private calculateUsedCapacityPercent(cartridge: any): number {
    const nativeCapacity = TapeUtils.getLTOCapacity(cartridge.generation).native;
    const usedBytes = TapeUtils.convertTBtoBytes(this.calculateUsedCapacityTB(cartridge));

    if (nativeCapacity === 0) return 0;

    return Math.round((usedBytes / nativeCapacity) * 100 * 10) / 10; // Return percentage with 1 decimal place
  }

  /**
   * Calculate free capacity in TB for cartridge
   */
  private calculateFreeCapacityTB(cartridge: any): number {
    const nativeCapacityTB = this.calculateNativeCapacityTB(cartridge.generation);
    const usedCapacityTB = this.calculateUsedCapacityTB(cartridge);

    return Math.max(0, nativeCapacityTB - usedCapacityTB);
  }

  /**
   * Normalize TS4300 drive state to operation number for drive_operation metric
   * Maps TS4300 states to numerical values for Gantt chart compatibility
   */
  private normalizeOperationToNumber(state: string): number {
    if (!state) return 0;

    const stateLower = state.toLowerCase().trim();
    switch (stateLower) {
      case 'online':
        return 1;    // Logged in and empty - minimal activity

      case 'cleaning':
        return 6;    // Cleaning activity - maintenance operation

      case 'loading':
        return 3;    // Loading operations - transitional state

      case 'unloading':
        return 4;    // Unloading operations - transitional state

      case 'reading':
        return 8;    // Data transfer - active operation

      case 'writing':
        return 9;    // Data transfer - active operation

      case 'locating':
        return 7;    // Positioning operations - active

      case 'rewinding':
        return 7;    // Positioning operations - active (same as locating)

      case 'erasing':
        return 10;   // Media management - high activity

      case 'formatting':
        return 10;   // Media management - high activity (same as erasing)

      case 'calibrating':
        return 6;    // Maintenance operations - similar to cleaning

      case 'updating':
        return 6;    // Maintenance operations - similar to cleaning

      case 'ready':
        return 2;    // No activity but mounted - ready state

      case 'loaded':
        return 2;    // Dell ML3: Cartridge loaded - same as ready

      case 'unloaded':
        return 0;    // No activity and not mounted - empty

      default:
        return 0;    // Unknown states default to empty
    }
  }
}