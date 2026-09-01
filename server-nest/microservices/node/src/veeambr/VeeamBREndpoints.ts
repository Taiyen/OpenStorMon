/**
 * VeeamBR API Endpoints
 * Veeam Backup & Replication v13 REST API
 * 
 * Base URL: https://{host}:9419/api/v1
 * Authentication: OAuth 2.0
 */

export class VeeamBREndpoints {
  // Default API port for Veeam B&R 13
  static readonly DEFAULT_PORT = 9419;

  /**
   * Value for required header x-api-version (see swagger components.parameters.apiVersionParam).
   * Must match the REST API revision documented for your VBR release (e.g. 1.3-rev1 on Help Center).
   */
  static readonly REST_API_REVISION = '1.3-rev1';

  // API version prefix
  static readonly API_PREFIX = '/api/v1';

  /**
   * OAuth 2.0 Token endpoint
   * POST /api/oauth2/token
   */
  static oauthToken(): string {
    return '/api/oauth2/token';
  }

  /**
   * OAuth 2.0 Logout endpoint
   * POST /api/oauth2/logout
   */
  static oauthLogout(): string {
    return '/api/oauth2/logout';
  }

  // NOTE: /api/v1/serverInfo is intentionally NOT exposed here. It requires the
  // Veeam Backup Administrator role. All endpoints below are available to the
  // Veeam Backup Viewer role, which is the minimum role XorMon monitoring needs.

  // ===== JOBS ENDPOINTS =====

  /**
   * Get all jobs
   * GET /api/v1/jobs
   * Query params: skip, limit, orderColumn, orderAsc, nameFilter, typeFilter
   */
  static jobs(): string {
    return `${this.API_PREFIX}/jobs`;
  }

  /**
   * Get job states (status, last result, progress)
   * GET /api/v1/jobs/states
   * Query params: skip, limit, orderColumn, orderAsc, nameFilter, typeFilter, statusFilter
   */
  static jobStates(): string {
    return `${this.API_PREFIX}/jobs/states`;
  }

  /**
   * Get sessions (execution history)
   * GET /api/v1/sessions
   * Query params: skip, limit, orderColumn, orderAsc, nameFilter, typeFilter, stateFilter, resultFilter
   */
  static sessions(): string {
    return `${this.API_PREFIX}/sessions`;
  }

  /**
   * Get specific session by ID
   * GET /api/v1/sessions/{id}
   */
  static session(sessionId: string): string {
    return `${this.API_PREFIX}/sessions/${sessionId}`;
  }

  // ===== REPOSITORY ENDPOINTS =====

  /**
   * Get backup repositories
   * GET /api/v1/backupInfrastructure/repositories
   * Query params: skip, limit, orderColumn, orderAsc, nameFilter, typeFilter
   */
  static repositories(): string {
    return `${this.API_PREFIX}/backupInfrastructure/repositories`;
  }

  /**
   * Get repository states (capacity, used, free)
   * GET /api/v1/backupInfrastructure/repositories/states
   */
  static repositoryStates(): string {
    return `${this.API_PREFIX}/backupInfrastructure/repositories/states`;
  }

  /**
   * Get scale-out repositories
   * GET /api/v1/backupInfrastructure/scaleOutRepositories
   */
  static scaleOutRepositories(): string {
    return `${this.API_PREFIX}/backupInfrastructure/scaleOutRepositories`;
  }

  // ===== INFRASTRUCTURE ENDPOINTS =====

  /**
   * Get managed servers
   * GET /api/v1/backupInfrastructure/managedServers
   * Query params: skip, limit, orderColumn, orderAsc, nameFilter, typeFilter
   */
  static managedServers(): string {
    return `${this.API_PREFIX}/backupInfrastructure/managedServers`;
  }

  /**
   * Get backup proxies
   * GET /api/v1/backupInfrastructure/proxies
   * Query params: skip, limit, orderColumn, orderAsc, nameFilter, typeFilter
   */
  static proxies(): string {
    return `${this.API_PREFIX}/backupInfrastructure/proxies`;
  }

  /**
   * Get proxy states (status, current tasks)
   * GET /api/v1/backupInfrastructure/proxies/states
   */
  static proxyStates(): string {
    return `${this.API_PREFIX}/backupInfrastructure/proxies/states`;
  }

  // ===== BACKUP ENDPOINTS =====

  /**
   * Get all backups
   * GET /api/v1/backups
   * Query params: skip, limit, orderColumn, orderAsc, nameFilter, typeFilter
   */
  static backups(): string {
    return `${this.API_PREFIX}/backups`;
  }

  /**
   * Get backup objects (protected VMs, computers, etc.)
   * GET /api/v1/backupObjects
   * Query params: skip, limit, orderColumn, orderAsc, nameFilter, typeFilter, platformNameFilter
   */
  static backupObjects(): string {
    return `${this.API_PREFIX}/backupObjects`;
  }

  /**
   * Build full URL with query parameters
   */
  static buildUrl(endpoint: string, params?: Record<string, string | number>): string {
    if (!params || Object.keys(params).length === 0) {
      return endpoint;
    }

    const queryString = Object.entries(params)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
      .join('&');

    return queryString ? `${endpoint}?${queryString}` : endpoint;
  }

  /**
   * Get all endpoint names for logging/debugging
   */
  static getAllEndpoints(): Record<string, string> {
    return {
      // Authentication
      'oauthToken': this.oauthToken(),
      'oauthLogout': this.oauthLogout(),
      // Jobs
      'jobs': this.jobs(),
      'jobStates': this.jobStates(),
      'sessions': this.sessions(),
      // Repositories
      'repositories': this.repositories(),
      'repositoryStates': this.repositoryStates(),
      'scaleOutRepositories': this.scaleOutRepositories(),
      // Infrastructure
      'managedServers': this.managedServers(),
      'proxies': this.proxies(),
      'proxyStates': this.proxyStates(),
      // Backups
      'backups': this.backups(),
      'backupObjects': this.backupObjects()
    };
  }
}
