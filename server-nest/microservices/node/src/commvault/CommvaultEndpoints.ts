/**
 * Commvault API Endpoints
 * Centralized definition of all API endpoints used in CommvaultCollector
 */

export class CommvaultEndpoints {
  /**
   * Check if endpoint is available for the given deployment type
   * @param endpointName - Name of the endpoint method
   * @param deploymentType - 'saas' or 'on_premises'
   */
  static isEndpointAvailable(endpointName: string, deploymentType: 'saas' | 'on_premises'): boolean {
    // Customer Managed only endpoints
    const customerManagedOnlyEndpoints = [
      'mediaAgents',      // v2/MediaAgents
      'storagePools',     // /StoragePool
      'storagePool',      // /StoragePool/{id}
      'libraries',        // /Library
      'library',          // /Library/{id}
      'tapeStorages',     // v4/storage/tape
    ];

    // If SaaS deployment, check if endpoint is Customer Managed only
    if (deploymentType === 'saas' && customerManagedOnlyEndpoints.includes(endpointName)) {
      return false;
    }

    return true;
  }
  /**
   * Authentication endpoint
   */
  static login(): string {
    return '/commandcenter/api/Login';
  }

  /**
   * Logout endpoint
   */
  static logout(): string {
    return '/Logout';
  }

  /**
   * Get CommServe information
   */
  static commServ(): string {
    return '/CommServ';
  }

  /**
   * Get all clients
   * NOTE: Currently disabled in collector - returns huge amount of data at customer sites (config only)
   */
  static clients(): string {
    return '/Client';
  }

  /**
   * Get specific client by ID
   * NOTE: Currently disabled in collector - returns huge amount of data at customer sites (config only)
   */
  static client(clientId: number | string): string {
    return `/Client/${clientId}`;
  }

  /**
   * Get agents for a specific client
   * NOTE: Currently disabled in collector - returns huge amount of data at customer sites (config only)
   */
  static agents(clientId: number | string): string {
    return `/Agent?clientId=${clientId}`;
  }

  /**
   * Get all media agents
   * Customer Managed - This API is Applicable only for Customer Managed Environment
   */
  static mediaAgents(): string {
    return '/v2/MediaAgents';
  }

  /**
   * Get all media agents (v4 OpenAPI3)
   * Simplified endpoint with cleaner response structure
   */
  static mediaAgentsV4(): string {
    return '/v4/mediaagent';
  }

  /**
   * Get all storage pools
   * Customer Managed - This API is Applicable only for Customer Managed Environment
   */
  static storagePools(): string {
    return '/StoragePool';
  }

  /**
   * Get specific storage pool by ID
   * Customer Managed - This API is Applicable only for Customer Managed Environment
   */
  static storagePool(poolId: number | string): string {
    return `/StoragePool/${poolId}`;
  }

  /**
   * Get all libraries
   * Customer Managed - This API is Applicable only for Customer Managed Environment
   */
  static libraries(): string {
    return '/Library';
  }

  /**
   * Get specific library by ID
   * Customer Managed - This API is Applicable only for Customer Managed Environment
   */
  static library(libraryId: number | string): string {
    return `/Library/${libraryId}`;
  }

  /**
   * Get jobs (requires POST with body)
   */
  static jobs(): string {
    return '/Jobs';
  }

  /**
   * Get critical alerts
   */
  static alertsCritical(): string {
    return '/v4/triggeredalerts';
  }

  /**
   * Get events (critical only)
   */
  static events(): string {
    return '/Events?showInfo=False&showMinor=False&showMajor=False&showCritical=True';
  }

  /**
   * Get all instances (v4 API)
   * NOTE: Currently disabled in collector - returns huge amount of data at customer sites (config only)
   */
  static instancesV4(): string {
    return '/v4/instances';
  }

  /**
   * Get disk storages (v4 API)
   */
  static diskStorages(): string {
    return '/v4/storage/disk';
  }

  /**
   * Get disk storage details (v4 API)
   */
  static diskStorageDetails(storagePoolId: number | string): string {
    return `/v4/storage/disk/${storagePoolId}`;
  }

  /**
   * Get cloud storage list (v4 API)
   */
  static cloudStorages(): string {
    return '/v4/storage/cloud';
  }

  /**
   * Get hyper scale storage list (v4 API)
   */
  static hyperScaleStorages(): string {
    return '/v4/storage/hyperscale';
  }

  /**
   * Get hyper scale storage by ID (v4 API)
   */
  static hyperScaleStorageById(hyperScaleStorageId: number | string): string {
    return `/v4/storage/hyperscale/${hyperScaleStorageId}`;
  }

  /**
   * Get tape storages (v4 API)
   * Customer Managed - This API is Applicable only for Customer Managed Environment
   */
  static tapeStorages(): string {
    return '/v4/storage/tape';
  }

  /**
   * Get local storages (v4 API)
   */
  static localStorages(): string {
    return '/v4/storage/local';
  }

  /**
   * Get local storage details (v4 API)
   */
  static localStorageDetails(localStorageId: number | string): string {
    return `/v4/storage/local/${localStorageId}`;
  }
}


