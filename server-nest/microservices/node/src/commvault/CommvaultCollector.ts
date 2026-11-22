/**
 * Commvault Collector - Orchestrator for data collection
 * Delegates processing to specialized managers
 */

import { ServiceLogger } from "../ts-modules/ServiceLogger";
import { ServiceClient, FileType } from "../ts-modules/ServiceClient";
import { TaskInfo, AuthHeaders, SaaSLoginResponse, CustomerManagedLoginResponse } from './Types';
import { ApiService } from "../ts-modules/MicroServiceCore/ApiService";
import { UtilityFunctions } from "../ts-modules/UtilityFunctions";
import { RequestMethod } from '@xormon/request/request.builder';

// Import managers
import { CommvaultArchitectureManager } from './managers/CommvaultArchitectureManager';
import { CommvaultConfigurationManager } from './managers/CommvaultConfigurationManager';
import { CommvaultHealthManager } from './managers/CommvaultHealthManager';
import { CommvaultPerformanceManager } from './managers/CommvaultPerformanceManager';
import { CommvaultEndpoints } from './CommvaultEndpoints';

/**
 * CommvaultCollector
 * Orchestrates data collection and delegates processing to managers
 */
export class CommvaultCollector {
  protected config: TaskInfo['data'];
  protected logger: ServiceLogger;
  protected serviceClient: ServiceClient;
  protected apiUrl: string;
  protected authToken: string | undefined;
  protected authHeaders: AuthHeaders | undefined;
  protected apiService: ApiService;
  protected taskInfo: TaskInfo;
  protected hostcfgId: string;
  protected commCellName: string | undefined;
  protected deploymentType: 'saas' | 'on_premises';

  // Managers
  protected architectureManager: CommvaultArchitectureManager;
  protected configurationManager: CommvaultConfigurationManager;
  protected healthManager: CommvaultHealthManager;
  protected performanceManager: CommvaultPerformanceManager;

  constructor(taskInfo: TaskInfo, serviceClient: ServiceClient, logger: ServiceLogger) {
    this.taskInfo = taskInfo;
    this.config = taskInfo.data;
    this.serviceClient = serviceClient;
    this.logger = logger;
    this.hostcfgId = taskInfo.data.hostcfg_id;
    this.deploymentType = taskInfo.data.deploymentType || 'on_premises';
    this.apiUrl = this.buildApiUrl();

    // Initialize ApiService
    this.apiService = new ApiService(this.apiUrl, taskInfo.jwt);
    this.logger.debug(`Initialized ApiService with baseUrl: ${this.apiUrl}`, 2);

    // Initialize managers (NEW architecture system)
    const architectureConfig = {
      hostcfg_id: this.config.hostcfg_id,
      hostalias: this.config.hostalias,
      microservice: this.config.microservice
    };

    this.architectureManager = new CommvaultArchitectureManager(architectureConfig);
    this.configurationManager = new CommvaultConfigurationManager(architectureConfig);
    this.healthManager = new CommvaultHealthManager(architectureConfig); // Using new handlers
    this.performanceManager = new CommvaultPerformanceManager(architectureConfig);
  }

  /**
   * Build API URL (extracts port from host if specified, otherwise uses default 443)
   */
  protected buildApiUrl(): string {
    const hostWithPort = this.config.host;
    let hostname: string;
    let port: number;

    if (hostWithPort.includes(':')) {
      const parts = hostWithPort.split(':');
      hostname = parts[0];
      port = parseInt(parts[1], 10);
    } else {
      hostname = hostWithPort;
      port = 443; // Default HTTPS port for Commvault
    }

    // Return URL without trailing slash - endpoints start with /
    return `https://${hostname}:${port}`;
  }

  /**
   * Logout from Commvault API
   */
  async logout(): Promise<void> {
    try {
      if (!this.authHeaders) {
        this.logger.debug('No active session to logout', 1);
        return;
      }

      this.logger.debug('Logging out from Commvault API...', 1);
      const logoutEndpoint = CommvaultEndpoints.logout();
      await this.makeRequest(logoutEndpoint, RequestMethod.POST);
      this.logger.debug('Logout successful', 1);

      // Clear auth data
      this.authHeaders = undefined;
      this.authToken = undefined;
    } catch (error: any) {
      this.logger.debug(`Logout failed (non-critical): ${error.message}`, 1);
      // Don't throw error - logout is not critical
    }
  }

  /**
   * Authenticate with Commvault API
   */
  async authenticate(): Promise<void> {
    try {
      const authType = this.config.authType || 'username_password';
      const deploymentType = this.config.deploymentType || 'on_premises';
      const isSaaS = deploymentType === 'saas';

      this.logger.debug(`Authenticating (authType: ${authType}, deploymentType: ${deploymentType})...`, 1);

      if (authType === 'token') {
        // Token-based authentication
        const token = this.config.apiToken;
        if (!token) {
          throw new Error('Token is required for token authentication');
        }

        if (isSaaS) {
          // SaaS uses Bearer token
          this.authHeaders = {
            headerName: 'Authorization',
            headerValue: `Bearer ${token}`
          };
          this.authToken = token;
        } else {
          // Customer Managed uses Authtoken with QSDK prefix
          let finalToken = token;
          if (
            !token.startsWith('QSDK ') &&
            !token.startsWith('SAML ') &&
            !token.startsWith('Bearer ')
          ) {
            finalToken = `QSDK ${token}`;
          }
          this.authHeaders = {
            headerName: 'Authtoken',
            headerValue: finalToken
          };
          this.authToken = finalToken;
        }

        // Store auth headers for future requests
        this.logger.debug(`Token authentication configured for ${isSaaS ? 'SaaS' : 'Customer Managed'}`, 1);
        return;
      }

      // Username/Password authentication
      if (!this.config.apiUsername || !this.config.apiPassword) {
        throw new Error('Username and password are required for username_password authentication');
      }

      // Encode password to Base64
      const encodedPassword = Buffer.from(this.config.apiPassword).toString('base64');

      this.logger.debug(`Encoded password length: ${encodedPassword.length} characters`, 2);
      this.logger.debug(`Encoded password (first 20 chars): ${encodedPassword.substring(0, 20)}...`, 2);

      // Prepare login payload - same structure for both SaaS and Customer Managed
      const authBody = {
        username: this.config.apiUsername,
        password: encodedPassword
      };

      const loginEndpoint = CommvaultEndpoints.login();
      this.logger.debug(`Calling API with endpoint: ${loginEndpoint}, baseUrl: ${this.apiUrl}`, 2);

      // IMPORTANT: Login endpoint must NOT have Authorization header!
      // Use skipDefaultHeaders to prevent ApiService from adding Bearer token
      const response = await this.apiService.request(loginEndpoint, RequestMethod.POST, authBody, {
        skipDefaultHeaders: true,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json' // Request JSON response instead of XML
        }
      });

      // Log response details for debugging
      this.logger.debug(`Authentication response received`, 2);
      this.logger.debug(`Response statusCode: ${response.statusCode}`, 2);
      this.logger.debug(`Response contentType: ${response.contentType}`, 2);
      this.logger.debug(`Response isJson: ${response.isJson}`, 2);

      // Check for parse errors from RequestBuilder
      if (response.parseError) {
        this.logger.error(`RequestBuilder failed to parse JSON: ${response.parseError}`);
        this.logger.error(`Raw response body: ${response.body}`);
        throw new Error(`API returned invalid JSON: ${response.parseError}. Status: ${response.statusCode}`);
      }

      // Check for HTTP errors
      if (response.statusCode && response.statusCode >= 400) {
        this.logger.error(`HTTP error ${response.statusCode}: ${response.body}`);
        throw new Error(`Authentication failed with status ${response.statusCode}: ${typeof response.body === 'string' ? response.body : JSON.stringify(response.body)}`);
      }

      this.logger.debug(`Response.body type: ${typeof response.body}`, 2);
      this.logger.debug(`Response.body content: ${typeof response.body === 'string' ? response.body.substring(0, 500) : JSON.stringify(response.body).substring(0, 500)}`, 2);

      // Parse response - RequestBuilder already parsed it if parse=true was used
      let loginData: any;
      try {
        // Response might be wrapped in body/data or be direct
        if (response.body) {
          loginData = typeof response.body === 'string' ? JSON.parse(response.body) : response.body;
        } else if (response.data) {
          loginData = response.data;
        } else {
          loginData = response;
        }
      } catch (parseError: any) {
        this.logger.error(`JSON parse error: ${parseError.message}`);
        this.logger.error(`Response content that failed to parse: ${JSON.stringify(response)}`);
        throw new Error(`Failed to parse authentication response: ${parseError.message}. Status: ${response.statusCode}, Body type: ${typeof response.body}`);
      }

      if (isSaaS) {
        // SaaS response handling
        const saasResponse = loginData as SaaSLoginResponse;
        if (saasResponse.error) {
          throw new Error(saasResponse.error.errorMessage);
        }

        const authToken = saasResponse.data?.authToken;
        if (!authToken) {
          throw new Error('No authToken in SaaS response');
        }

        this.authHeaders = {
          headerName: 'Authorization',
          headerValue: `Bearer ${authToken}`
        };
        this.authToken = authToken;
        this.logger.debug('SaaS authentication successful', 1);
      } else {
        // Customer Managed response handling
        const cmResponse = loginData as CustomerManagedLoginResponse;

        // Check for errors
        if (cmResponse.errList && cmResponse.errList.length > 0) {
          throw new Error(cmResponse.errList[0].errLogMessage);
        }

        // Check account lock
        if (cmResponse.isAccountLocked) {
          throw new Error(
            `Account locked for ${cmResponse.remainingLockTime} seconds. Login attempts: ${cmResponse.loginAttempts}`
          );
        }

        // Check force password change
        if (cmResponse.forcePasswordChange) {
          throw new Error('Password change required');
        }

        const authToken = cmResponse.token;
        if (!authToken) {
          throw new Error('No token in Customer Managed response');
        }

        this.authHeaders = {
          headerName: 'Authtoken',
          headerValue: authToken
        };
        this.authToken = authToken;
        this.logger.debug(`Customer Managed authentication successful for user: ${cmResponse.userName}`, 1);
      }
    } catch (error: any) {
      this.logger.error(`Commvault authentication failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Make authenticated API request
   */
  protected async makeRequest(endpoint: string, method: RequestMethod = RequestMethod.GET, body?: any): Promise<any> {
    this.logger.debug(`Making ${method} request to ${endpoint}`, 1);

    try {
      // Normalize endpoint - add /commandcenter/api prefix if not present
      let fullEndpoint = endpoint;
      if (!endpoint.startsWith('http') && !endpoint.startsWith('/commandcenter/api/')) {
        // Strip leading slash if present
        const cleanEndpoint = endpoint.startsWith('/') ? endpoint.substring(1) : endpoint;
        fullEndpoint = `/commandcenter/api/${cleanEndpoint}`;
      }

      // Prepare custom headers with authentication
      const customHeaders: { [key: string]: string } = {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      };

      if (this.authHeaders) {
        customHeaders[this.authHeaders.headerName] = this.authHeaders.headerValue;
      }

      // Add Content-Length for POST/PUT requests with body
      if (body && (method === RequestMethod.POST || method === RequestMethod.PUT)) {
        const postData = JSON.stringify(body);
        customHeaders['Content-Length'] = Buffer.byteLength(postData).toString();
      }

      // Make request with custom headers and skip default Authorization Bearer header from ApiService
      const response = await this.apiService.request(fullEndpoint, method, body, {
        headers: customHeaders,
        skipDefaultHeaders: true
      });

      this.logger.debug(`Request to ${endpoint} successful`, 2);
      return response;
    } catch (error: any) {
      this.logger.error(`Request to ${endpoint} failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Extract body from API response
   * Handles both direct body objects and wrapped response objects
   */
  protected extractResponseBody(response: any): any {
    // If response has body property, extract it
    if (response && typeof response === 'object' && 'body' in response) {
      // Handle string body (parse JSON)
      if (typeof response.body === 'string') {
        try {
          return JSON.parse(response.body);
        } catch (e) {
          return response.body;
        }
      }
      // Handle object body
      return response.body;
    }
    // If response has data property, use it
    if (response && typeof response === 'object' && 'data' in response) {
      return response.data;
    }
    // Otherwise return response as-is
    return response;
  }

  /**
   * POST /Jobs with pagingConfig. Official default page is 100; walk offset
   * until a short page, totalRecordsWithoutPaging, or JOBS_MAX.
   */
  private async fetchAllJobs(): Promise<{ jobs: any[]; totalRecordsWithoutPaging?: number }> {
    const pageSize = 100;
    const maxJobs = 2000;
    const seenIds = new Set<number | string>();
    const jobs: any[] = [];
    let offset = 0;
    let totalRecords: number | undefined;

    while (jobs.length < maxJobs) {
      const jobsRequest = {
        scope: 1,
        category: 0,
        pagingConfig: {
          sortDirection: 1,
          offset,
          sortField: 'jobId',
          limit: pageSize
        }
      };

      this.logger.debug(`API Call: POST ${CommvaultEndpoints.jobs()} offset=${offset} limit=${pageSize}`, 2);
      const jobsResponse = await this.makeRequest(CommvaultEndpoints.jobs(), RequestMethod.POST, jobsRequest);
      const body = this.extractResponseBody(jobsResponse);
      const page = Array.isArray(body?.jobs) ? body.jobs : [];

      if (totalRecords == null) {
        const reported = body?.totalRecordsWithoutPaging ?? body?.totalCount;
        if (typeof reported === 'number') {
          totalRecords = reported;
          this.logger.debug(`Jobs totalRecordsWithoutPaging: ${totalRecords}`, 1);
        }
      }

      let added = 0;
      for (const job of page) {
        const jobId = job?.jobSummary?.jobId ?? job?.jobId;
        if (jobId != null) {
          if (seenIds.has(jobId)) {
            continue;
          }
          seenIds.add(jobId);
        }
        jobs.push(job);
        added++;
        if (jobs.length >= maxJobs) {
          break;
        }
      }

      this.logger.debug(`Jobs page offset=${offset}: received ${page.length}, unique added ${added}, collected ${jobs.length}`, 1);

      if (page.length < pageSize) {
        break;
      }
      if (totalRecords != null && jobs.length >= totalRecords) {
        break;
      }
      if (added === 0) {
        break;
      }

      offset += pageSize;
    }

    if (totalRecords != null && jobs.length < totalRecords) {
      this.logger.debug(`Jobs fetch stopped at ${jobs.length} of ${totalRecords} (cap ${maxJobs})`, 1);
    } else if (jobs.length >= maxJobs) {
      this.logger.debug(`Jobs fetch reached cap of ${maxJobs}`, 1);
    }

    return { jobs, totalRecordsWithoutPaging: totalRecords };
  }

  /**
   * Collect all data from Commvault API
   */
  async collectData(): Promise<any> {
    try {
      this.logger.debug('Starting data collection...', 1);
      const data: any = {};

      // 1. Get CommServe info
      this.logger.debug('Fetching CommServe info...', 1);
      try {
        this.logger.debug(`API Call: GET ${CommvaultEndpoints.commServ()}`, 2);
        const commServResponse = await this.makeRequest(CommvaultEndpoints.commServ(), RequestMethod.GET);
        this.logger.debug(`CommServ raw response: ${JSON.stringify(commServResponse)}`, 2);
        data.commServ = this.extractResponseBody(commServResponse);
        this.commCellName = data.commServ?.commcell?.commCellName;
        this.logger.debug(`Extracted CommCell name: ${this.commCellName}`, 2);
      } catch (error: any) {
        this.logger.error(`Failed to fetch CommServ: ${error.message}`);
      }

      // 2. Get Clients - DISABLED (returns huge amount of data at customer sites)
      // this.logger.debug('Fetching Clients...', 1);
      data.clients = { clientProperties: [] };
      data.clientDetails = [];
      /*
      try {
        this.logger.debug(`API Call: GET ${CommvaultEndpoints.clients()}`, 2);
        const clientsResponse = await this.makeRequest(CommvaultEndpoints.clients(), RequestMethod.GET);
        this.logger.debug(`Clients raw response: ${JSON.stringify(clientsResponse), null, 2}`, 2);
        data.clients = this.extractResponseBody(clientsResponse);
        const clientCount = data.clients?.clientProperties?.length || 0;
        this.logger.debug(`Found ${clientCount} clients`, 2);
      } catch (error: any) {
        this.logger.error(`Failed to fetch Clients: ${error.message}`);
        data.clients = { clientProperties: [] };
      }

      // 2a. Get detailed client information for each client
      this.logger.debug('Fetching detailed Client information...', 1);
      data.clientDetails = [];
      const clients = data.clients?.clientProperties || [];

      for (const clientProp of clients) {
        const clientEntity = clientProp.client?.clientEntity || clientProp.clientEntity;
        const clientProps = clientProp.client?.clientProps || clientProp.clientProps || {};

        if (!clientEntity || !clientEntity.clientId) continue;

        // Updated: Filter deleted clients - skip them
        if (clientProps.IsDeletedClient === true) {
          this.logger.debug(`Skipping deleted client: ${clientEntity.clientName} (ID: ${clientEntity.clientId})`, 2);
          continue;
        }

        try {
          this.logger.debug(`API Call: GET ${CommvaultEndpoints.client(clientEntity.clientId)}`, 2);
          const clientDetailResponse = await this.makeRequest(CommvaultEndpoints.client(clientEntity.clientId), RequestMethod.GET);
          this.logger.debug(`Client detail raw response: ${JSON.stringify(clientDetailResponse, null, 2)}`, 2);
          const clientDetail = this.extractResponseBody(clientDetailResponse);

          if (clientDetail && clientDetail.clientProperties && clientDetail.clientProperties.length > 0) {
            data.clientDetails.push(clientDetail.clientProperties[0]);
            this.logger.debug(`Fetched details for client: ${clientEntity.clientName}`, 3);
          }
        } catch (error: any) {
          this.logger.error(`Failed to fetch details for client ${clientEntity.clientId}: ${error.message}`);
          // Continue with other clients even if one fails
        }
      }

      this.logger.debug(`Fetched detailed information for ${data.clientDetails.length} clients`, 2);
      */

      // 2b. Get Agents for each client - DISABLED (returns huge amount of data at customer sites)
      // this.logger.debug('Fetching Agents for each client...', 1);
      data.agents = [];

      // 2c. Get Instances (v4 API) - DISABLED
      // this.logger.debug('Fetching Instances (v4 API)...', 1);
      data.instancesV4 = { instances: [] };
      /*
      try {
        this.logger.debug(`API Call: GET ${CommvaultEndpoints.instancesV4()}`, 2);
        const instancesResponse = await this.makeRequest(CommvaultEndpoints.instancesV4(), RequestMethod.GET);
        this.logger.debug(`Instances raw response: ${JSON.stringify(instancesResponse).substring(0, 1000)}`, 2);
        data.instancesV4 = this.extractResponseBody(instancesResponse);
        const instanceCount = data.instancesV4?.instances?.length || 0;
        this.logger.debug(`Found ${instanceCount} instances`, 2);
      } catch (error: any) {
        this.logger.error(`Failed to fetch Instances: ${error.message}`);
        data.instancesV4 = { instances: [] };
      }
      */

      // 3. Get MediaAgents (v4 OpenAPI3)
      this.logger.debug('Fetching MediaAgents (v4)...', 1);
      try {
        this.logger.debug(`API Call: GET ${CommvaultEndpoints.mediaAgentsV4()}`, 2);
        const mediaAgentsResponse = await this.makeRequest(CommvaultEndpoints.mediaAgentsV4(), RequestMethod.GET);
        this.logger.debug(`MediaAgents V4 raw response: ${JSON.stringify(mediaAgentsResponse).substring(0, 1000)}`, 2);
        data.mediaAgentsV4 = this.extractResponseBody(mediaAgentsResponse);
        const mediaAgentList = data.mediaAgentsV4?.mediaAgents || [];
        const mediaAgentCount = Array.isArray(mediaAgentList) ? mediaAgentList.length : 0;
        this.logger.debug(`Found ${mediaAgentCount} media agents (v4)`, 2);
      } catch (error: any) {
        this.logger.error(`Failed to fetch MediaAgents V4: ${error.message}`);
        data.mediaAgentsV4 = { mediaAgents: [] };
      }

      // 3a. Get MediaAgents (v2 - DEPRECATED, kept for backward compatibility)
      // Customer Managed only endpoint
      if (CommvaultEndpoints.isEndpointAvailable('mediaAgents', this.deploymentType)) {
        this.logger.debug('Fetching MediaAgents (v2 - deprecated)...', 1);
        try {
          this.logger.debug(`API Call: GET ${CommvaultEndpoints.mediaAgents()}`, 2);
          const mediaAgentsResponse = await this.makeRequest(CommvaultEndpoints.mediaAgents(), RequestMethod.GET);
          this.logger.debug(`MediaAgents V2 raw response: ${JSON.stringify(mediaAgentsResponse).substring(0, 1000)}`, 2);
          data.mediaAgents = this.extractResponseBody(mediaAgentsResponse);
          // Handle both mediaAgents array and mediaAgentList
          const mediaAgentList = data.mediaAgents?.mediaAgentList || data.mediaAgents?.mediaAgents || [];
          const mediaAgentCount = Array.isArray(mediaAgentList) ? mediaAgentList.length : 0;
          this.logger.debug(`Found ${mediaAgentCount} media agents (v2)`, 2);
        } catch (error: any) {
          this.logger.error(`Failed to fetch MediaAgents V2: ${error.message}`);
          data.mediaAgents = { mediaAgentList: [] };
        }
      } else {
        this.logger.debug('Skipping MediaAgents V2 - not available in SaaS deployment', 1);
        data.mediaAgents = { mediaAgentList: [] };
      }

      // 4. Get Storage Pools
      // Customer Managed only endpoint
      if (CommvaultEndpoints.isEndpointAvailable('storagePools', this.deploymentType)) {
        this.logger.debug('Fetching Storage Pools...', 1);
        try {
          this.logger.debug(`API Call: GET ${CommvaultEndpoints.storagePools()}`, 2);
          const storagePoolsResponse = await this.makeRequest(CommvaultEndpoints.storagePools(), RequestMethod.GET);
          this.logger.debug(`Storage Pools raw response: ${JSON.stringify(storagePoolsResponse).substring(0, 1000)}`, 2);
          data.storagePools = this.extractResponseBody(storagePoolsResponse);
          // Handle both storagePoolList array and storagePools array
          const storagePoolList = data.storagePools?.storagePoolList || data.storagePools?.storagePools || [];
          const storagePoolCount = Array.isArray(storagePoolList) ? storagePoolList.length : 0;
          this.logger.debug(`Found ${storagePoolCount} storage pools`, 2);
        } catch (error: any) {
          this.logger.error(`Failed to fetch Storage Pools: ${error.message}`);
          data.storagePools = { storagePoolList: [] };
        }
      } else {
        this.logger.debug('Skipping Storage Pools - not available in SaaS deployment', 1);
        data.storagePools = { storagePoolList: [] };
      }

      // 5. Get Libraries
      // Customer Managed only endpoint
      if (CommvaultEndpoints.isEndpointAvailable('libraries', this.deploymentType)) {
        this.logger.debug('Fetching Libraries...', 1);
        try {
          this.logger.debug(`API Call: GET ${CommvaultEndpoints.libraries()}`, 2);
          const librariesResponse = await this.makeRequest(CommvaultEndpoints.libraries(), RequestMethod.GET);
          this.logger.debug(`Libraries raw response: ${JSON.stringify(librariesResponse).substring(0, 1000)}`, 2);
          data.libraries = this.extractResponseBody(librariesResponse);
          // Handle both response array and libraries array
          const libraryList = data.libraries?.response || data.libraries?.libraries || [];
          const libraryCount = Array.isArray(libraryList) ? libraryList.length : 0;
          this.logger.debug(`Found ${libraryCount} libraries`, 2);
        } catch (error: any) {
          this.logger.error(`Failed to fetch Libraries: ${error.message}`);
          data.libraries = { response: [] };
        }
      } else {
        this.logger.debug('Skipping Libraries - not available in SaaS deployment', 1);
        data.libraries = { response: [] };
      }

      // 6. Get Jobs (POST /Jobs pages by 100; we walk offset until exhausted)
      this.logger.debug('Fetching Jobs...', 1);
      try {
        data.jobs = await this.fetchAllJobs();
        this.logger.debug(`Found ${data.jobs?.jobs?.length || 0} jobs`, 2);
      } catch (error: any) {
        this.logger.error(`Failed to fetch Jobs: ${error.message}`);
        data.jobs = { jobs: [] };
      }

      // 7. Get Alerts (Critical only)
      this.logger.debug('Fetching Critical Alerts...', 1);
      try {
        this.logger.debug(`API Call: GET ${CommvaultEndpoints.alertsCritical()}`, 2);
        const alertsResponse = await this.makeRequest(CommvaultEndpoints.alertsCritical(), RequestMethod.GET);
        this.logger.debug(`Alerts raw response: ${JSON.stringify(alertsResponse)}`, 2);
        // Check if response is error (404, etc.)
        if (alertsResponse?.statusCode && alertsResponse.statusCode >= 400) {
          this.logger.debug(`Alerts endpoint returned status ${alertsResponse.statusCode}, treating as empty`, 1);
          data.alerts = { alerts: [] };
        } else {
          data.alerts = this.extractResponseBody(alertsResponse);
          const alertCount = data.alerts?.alerts?.length || 0;
          this.logger.debug(`Found ${alertCount} critical alerts`, 2);
        }
      } catch (error: any) {
        this.logger.debug(`Failed to fetch Alerts: ${error.message}`, 1);
        data.alerts = { alerts: [] };
      }

      // 8. Get Events (Critical only)
      this.logger.debug('Fetching Critical Events...', 1);
      try {
        this.logger.debug(`API Call: GET ${CommvaultEndpoints.events()}`, 2);
        const eventsResponse = await this.makeRequest(CommvaultEndpoints.events(), RequestMethod.GET);
        //this.logger.debug(`Events raw response: ${JSON.stringify(eventsResponse)}`, 2);
        data.events = this.extractResponseBody(eventsResponse);
        const eventCount = data.events?.events?.length || 0;
        this.logger.debug(`Found ${eventCount} events`, 2);
      } catch (error: any) {
        this.logger.debug(`Failed to fetch Events: ${error.message}`, 1);
        data.events = { events: [] };
      }

      // 9. Get Library details
      // Customer Managed only endpoint
      if (CommvaultEndpoints.isEndpointAvailable('library', this.deploymentType)) {
        const libraryList = data.libraries?.response || data.libraries?.libraries || [];
        if (Array.isArray(libraryList) && libraryList.length > 0) {
          this.logger.debug(`Fetching Library details for ${libraryList.length} libraries...`, 1);
          const libraryDetails = [];
          for (const lib of libraryList) {
            try {
              const libraryId = lib.entityInfo?.id || lib.libraryId;
              this.logger.debug(`API Call: GET ${CommvaultEndpoints.library(libraryId)}`, 2);
              const detailResponse = await this.makeRequest(CommvaultEndpoints.library(libraryId), RequestMethod.GET);
              const detail = this.extractResponseBody(detailResponse);
              this.logger.debug(`Library ${libraryId} raw response: ${JSON.stringify(detail).substring(0, 500)}`, 2);
              libraryDetails.push(detail);
            } catch (error: any) {
              this.logger.debug(`Failed to fetch Library ${lib.entityInfo?.id || lib.libraryId} detail: ${error.message}`, 1);
            }
          }
          this.logger.debug(`Fetched ${libraryDetails.length} library details`, 2);
          data.libraryDetails = libraryDetails;
        }
      } else {
        this.logger.debug('Skipping Library details - not available in SaaS deployment', 1);
      }

      // 10. Get Storage Pool details
      // Customer Managed only endpoint
      if (CommvaultEndpoints.isEndpointAvailable('storagePool', this.deploymentType)) {
        const storagePoolList = data.storagePools?.storagePoolList || data.storagePools?.storagePools || [];
        if (Array.isArray(storagePoolList) && storagePoolList.length > 0) {
          this.logger.debug(`Fetching Storage Pool details for ${storagePoolList.length} pools...`, 1);
          const storagePoolDetails = [];
          for (const sp of storagePoolList) {
            try {
              const poolId = sp.storagePoolEntity?.storagePoolId;
              this.logger.debug(`API Call: GET ${CommvaultEndpoints.storagePool(poolId)}`, 2);
              const detailResponse = await this.makeRequest(CommvaultEndpoints.storagePool(poolId), RequestMethod.GET);
              const detail = this.extractResponseBody(detailResponse);
              this.logger.debug(`Storage Pool ${poolId} raw response: ${JSON.stringify(detail).substring(0, 500)}`, 2);
              storagePoolDetails.push(detail);
            } catch (error: any) {
              this.logger.debug(`Failed to fetch Storage Pool ${sp.storagePoolEntity?.storagePoolId || sp.storagePoolId} detail: ${error.message}`, 1);
            }
          }
          this.logger.debug(`Fetched ${storagePoolDetails.length} storage pool details`, 2);
          data.storagePoolDetails = storagePoolDetails;
        }
      } else {
        this.logger.debug('Skipping Storage Pool details - not available in SaaS deployment', 1);
      }

      // 11. Get Client details - REMOVED (duplicated at step 2a)
      // Client details are already fetched in step 2a after getting clients list

      // 12. Get Disk Storages (OpenAPI3)
      this.logger.debug('Fetching Disk Storages...', 1);
      try {
        const diskStoragesResponse = await this.makeRequest(
          CommvaultEndpoints.diskStorages(),
          RequestMethod.GET
        );
        data.diskStorages = this.extractResponseBody(diskStoragesResponse);
        const diskStorageList = data.diskStorages?.diskStorage || [];
        this.logger.debug(`Found ${diskStorageList.length} disk storages`, 2);
      } catch (error: any) {
        this.logger.debug(`Failed to fetch Disk Storages: ${error.message}`, 1);
        data.diskStorages = { diskStorage: [] };
      }

      // 12a. Get Disk Storage Details
      const diskStorageList = data.diskStorages?.diskStorage || [];
      if (Array.isArray(diskStorageList) && diskStorageList.length > 0) {
        this.logger.debug(`Fetching Disk Storage details for ${diskStorageList.length} storages...`, 1);
        const diskStorageDetails = [];
        for (const ds of diskStorageList) {
          try {
            const storageId = ds.id;
            const detailResponse = await this.makeRequest(
              CommvaultEndpoints.diskStorageDetails(storageId),
              RequestMethod.GET
            );
            const detail = this.extractResponseBody(detailResponse);
            diskStorageDetails.push(detail);
          } catch (error: any) {
            this.logger.debug(`Failed to fetch Disk Storage ${ds.id} detail: ${error.message}`, 1);
          }
        }
        data.diskStorageDetails = diskStorageDetails;
        this.logger.debug(`Fetched ${diskStorageDetails.length} disk storage details`, 2);
      }

      // 13. Get Cloud Storages (OpenAPI3)
      this.logger.debug('Fetching Cloud Storages...', 1);
      try {
        const cloudStoragesResponse = await this.makeRequest(
          CommvaultEndpoints.cloudStorages(),
          RequestMethod.GET
        );
        data.cloudStorages = this.extractResponseBody(cloudStoragesResponse);
        const cloudStorageList = data.cloudStorages?.cloudStorage || [];
        this.logger.debug(`Found ${cloudStorageList.length} cloud storages`, 2);
      } catch (error: any) {
        this.logger.debug(`Failed to fetch Cloud Storages: ${error.message}`, 1);
        data.cloudStorages = { cloudStorage: [] };
      }

      // 13a. Get Cloud Storage Details (uses same endpoint as Disk Storage)
      const cloudStorageList = data.cloudStorages?.cloudStorage || [];
      if (Array.isArray(cloudStorageList) && cloudStorageList.length > 0) {
        this.logger.debug(`Fetching Cloud Storage details for ${cloudStorageList.length} storages...`, 1);
        const cloudStorageDetails = [];
        for (const cs of cloudStorageList) {
          try {
            const storageId = cs.id;
            const detailResponse = await this.makeRequest(
              CommvaultEndpoints.diskStorageDetails(storageId),
              RequestMethod.GET
            );
            const detail = this.extractResponseBody(detailResponse);
            cloudStorageDetails.push(detail);
          } catch (error: any) {
            this.logger.debug(`Failed to fetch Cloud Storage ${cs.id} detail: ${error.message}`, 1);
          }
        }
        data.cloudStorageDetails = cloudStorageDetails;
        this.logger.debug(`Fetched ${cloudStorageDetails.length} cloud storage details`, 2);
      }

      // 14. Get HyperScale Storages (OpenAPI3)
      this.logger.debug('Fetching HyperScale Storages...', 1);
      try {
        const hyperScaleStoragesResponse = await this.makeRequest(
          CommvaultEndpoints.hyperScaleStorages(),
          RequestMethod.GET
        );
        data.hyperScaleStorages = this.extractResponseBody(hyperScaleStoragesResponse);
        const hyperScaleStorageList = data.hyperScaleStorages?.hyperScaleStorage || [];
        this.logger.debug(`Found ${hyperScaleStorageList.length} hyperscale storages`, 2);
      } catch (error: any) {
        this.logger.debug(`Failed to fetch HyperScale Storages: ${error.message}`, 1);
        data.hyperScaleStorages = { hyperScaleStorage: [] };
      }

      // 14a. Get HyperScale Storage Details
      const hyperScaleStorageList = data.hyperScaleStorages?.hyperScaleStorage || [];
      if (Array.isArray(hyperScaleStorageList) && hyperScaleStorageList.length > 0) {
        this.logger.debug(`Fetching HyperScale Storage details for ${hyperScaleStorageList.length} storages...`, 1);
        const hyperScaleStorageDetails = [];
        for (const hs of hyperScaleStorageList) {
          try {
            const storageId = hs.id;
            const detailResponse = await this.makeRequest(
              CommvaultEndpoints.hyperScaleStorageById(storageId),
              RequestMethod.GET
            );
            const detail = this.extractResponseBody(detailResponse);
            hyperScaleStorageDetails.push(detail);
          } catch (error: any) {
            this.logger.debug(`Failed to fetch HyperScale Storage ${hs.id} detail: ${error.message}`, 1);
          }
        }
        data.hyperScaleStorageDetails = hyperScaleStorageDetails;
        this.logger.debug(`Fetched ${hyperScaleStorageDetails.length} hyperscale storage details`, 2);
      }

      // 15. Get Tape Storages (OpenAPI3) - no detail endpoint
      // Customer Managed only endpoint
      if (CommvaultEndpoints.isEndpointAvailable('tapeStorages', this.deploymentType)) {
        this.logger.debug('Fetching Tape Storages...', 1);
        try {
          const tapeStoragesResponse = await this.makeRequest(
            CommvaultEndpoints.tapeStorages(),
            RequestMethod.GET
          );
          data.tapeStorages = this.extractResponseBody(tapeStoragesResponse);
          const tapeStorageList = data.tapeStorages?.tapeStorage || [];
          this.logger.debug(`Found ${tapeStorageList.length} tape storages`, 2);
        } catch (error: any) {
          this.logger.debug(`Failed to fetch Tape Storages: ${error.message}`, 1);
          data.tapeStorages = { tapeStorage: [] };
        }
      } else {
        this.logger.debug('Skipping Tape Storages - not available in SaaS deployment', 1);
        data.tapeStorages = { tapeStorage: [] };
      }

      // 16. Get Local Storages (OpenAPI3)
      this.logger.debug('Fetching Local Storages...', 1);
      try {
        const localStoragesResponse = await this.makeRequest(
          CommvaultEndpoints.localStorages(),
          RequestMethod.GET
        );
        data.localStorages = this.extractResponseBody(localStoragesResponse);
        const localStorageList = data.localStorages?.localStorage || [];
        this.logger.debug(`Found ${localStorageList.length} local storages`, 2);
      } catch (error: any) {
        this.logger.debug(`Failed to fetch Local Storages: ${error.message}`, 1);
        data.localStorages = { localStorage: [] };
      }

      // 16a. Get Local Storage Details
      const localStorageList = data.localStorages?.localStorage || [];
      if (Array.isArray(localStorageList) && localStorageList.length > 0) {
        this.logger.debug(`Fetching Local Storage details for ${localStorageList.length} storages...`, 1);
        const localStorageDetails = [];
        for (const ls of localStorageList) {
          try {
            const storageId = ls.id;
            const detailResponse = await this.makeRequest(
              CommvaultEndpoints.localStorageDetails(storageId),
              RequestMethod.GET
            );
            const detail = this.extractResponseBody(detailResponse);
            localStorageDetails.push(detail);
          } catch (error: any) {
            this.logger.debug(`Failed to fetch Local Storage ${ls.id} detail: ${error.message}`, 1);
          }
        }
        data.localStorageDetails = localStorageDetails;
        this.logger.debug(`Fetched ${localStorageDetails.length} local storage details`, 2);
      }

      this.logger.debug('Data collection completed successfully', 1);
      return data;
    } catch (error: any) {
      this.logger.error(`Data collection failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Generate architecture using ArchitectureManager
   */
  generateArchitecture(data: any): any[] {
    this.logger.debug('Delegating architecture generation to ArchitectureManager', 1);
    return this.architectureManager.buildArchitecture(data);
  }

  /**
   * Save architecture to database
   */
  async saveArchitecture(architecture: any[]): Promise<any> {
    if (!architecture || architecture.length === 0) {
      this.logger.debug('No architecture data to save', 1);
      return { statusCode: 200 };
    }

    this.logger.debug(`Saving architecture: ${architecture.length} items`, 1);

    const result = await this.serviceClient.saveArchitecture(architecture);
    if (UtilityFunctions.isSuccessStatusCode(result.statusCode)) {
      this.logger.debug(`Architecture saved successfully: ${architecture.length} items`, 1);
    } else {
      this.logger.error(`Failed to save architecture: ${result.message || result.error}`);
    }
    return result;
  }

  /**
   * Generate health status using HealthManager
   */
  generateHealthStatus(data: any): any {
    this.logger.debug('Delegating health status generation to HealthManager', 1);
    return this.healthManager.generateHealthStatus(data);
  }

  /**
   * Save health status to database
   */
  async saveHealthStatus(healthStatus: any): Promise<void> {
    if (!healthStatus) {
      this.logger.debug('No health status data to save', 1);
      return;
    }

    this.logger.debug('Saving health status...', 1);

    // Collect child health items for saveStatus
    const statusItems: any[] = [];
    const flatChildHealth: Record<string, any> = {};

    // Save child-level health status (configuration table)
    if (healthStatus.childHealth && Object.keys(healthStatus.childHealth).length > 0) {
      for (const [subsystem, items] of Object.entries(healthStatus.childHealth)) {
        if (Array.isArray(items)) {
          for (const item of items as any[]) {
            flatChildHealth[item.item_id] = {
              item_id: item.item_id,
              status: item.status,
              status_message: item.data,
              last_check: new Date().toISOString()
            };

            // Add child health item to status items
            statusItems.push({
              name: item.name || subsystem,
              item_id: item.item_id,
              label: item.label || item.name || subsystem,
              status: item.status,
              data: item.data
            });
          }
        }
      }

      if (Object.keys(flatChildHealth).length > 0) {
        const childResult = await this.serviceClient.saveConfJSON(flatChildHealth, FileType.HS);
        if (UtilityFunctions.isSuccessStatusCode(childResult.statusCode)) {
          this.logger.debug(`Child health status saved: ${Object.keys(flatChildHealth).length} items`, 1);
        } else {
          this.logger.error(`Failed to save child health status: ${childResult.message || childResult.error}`);
        }
      }
    }

    // Add device-level health status
    if (healthStatus.deviceHealth) {
      const deviceHealthItem = {
        name: 'Device Health',
        item_id: this.hostcfgId,
        label: this.config.hostalias,
        status: healthStatus.deviceHealth.status,
        data: healthStatus.deviceHealth.message
      };

      statusItems.push(deviceHealthItem);
    }

    // Save all status items (device + children)
    if (statusItems.length > 0) {
      const deviceResult = await this.serviceClient.saveStatus(statusItems);

      if (UtilityFunctions.isSuccessStatusCode(deviceResult.statusCode)) {
        this.logger.debug(`Status saved successfully: ${statusItems.length} items (device + children)`, 1);
      } else {
        this.logger.error(`Failed to save status: ${deviceResult.message || deviceResult.error}`);
      }
    }
  }

  /**
   * Generate configuration using ConfigurationManagerNew
   * Uses new Configuration Manager with all new handlers
   */
  generateConfiguration(data: any): any {
    this.logger.debug('Delegating configuration generation to ConfigurationManagerNew', 1);

    const configuration = this.configurationManager.generateConfiguration(data);

    this.logger.debug(`Generated configuration: ${Object.keys(configuration).length} items`, 2);

    return configuration;
  }

  /**
   * Save configuration to database
   */
  async saveConfiguration(configuration: Record<string, any>): Promise<void> {
    if (!configuration || Object.keys(configuration).length === 0) {
      this.logger.debug('No configuration data to save', 1);
      return;
    }

    this.logger.debug(`Saving configuration: ${Object.keys(configuration).length} items`, 1);

    const result = await this.serviceClient.saveConfJSON(configuration, FileType.CONF);
    if (UtilityFunctions.isSuccessStatusCode(result.statusCode)) {
      this.logger.debug(`Configuration saved successfully: ${Object.keys(configuration).length} items`, 1);
    } else {
      this.logger.error(`Failed to save configuration: ${result.message || result.error}`);
      throw new Error(`Configuration save failed: ${result.message || result.error}`);
    }
  }

  /**
   * Generate performance metrics using CommvaultPerformanceManager
   * Returns structure: { commvault: { subsystem: { item_id: { timestamp: { metrics } } } } }
   */
  generatePerformance(data: any): Record<string, any> {
    this.logger.debug('Generating performance metrics...', 1);

    try {
      // Add deploymentType to data for handlers
      const dataWithDeploymentType = {
        ...data,
        deploymentType: this.deploymentType
      };

      const performance = this.performanceManager.generatePerformance(dataWithDeploymentType);

      const subsystemCount = Object.keys(performance.commvault || {}).length;
      this.logger.debug(`Performance metrics generated for ${subsystemCount} subsystems`, 1);

      return performance;
    } catch (error) {
      this.logger.error(`Error generating performance metrics: ${error}`);
      // Return empty object on error to prevent breaking the collection flow
      return { commvault: {} };
    }
  }

  /**
   * Save performance to database
   */
  async savePerformance(performance: Record<string, any>): Promise<void> {
    if (!performance || Object.keys(performance).length === 0) {
      this.logger.debug('No performance data to save', 1);
      return;
    }

    this.logger.debug(`Saving performance: ${Object.keys(performance).length} subsystems`, 1);

    const result = await this.serviceClient.saveJSON2(performance);
    if (UtilityFunctions.isSuccessStatusCode(result.statusCode)) {
      this.logger.debug('Performance saved successfully', 1);
    } else {
      this.logger.error(`Failed to save performance: ${result.message || result.error}`);
      throw new Error(`Performance save failed: ${result.message || result.error}`);
    }
  }
}

