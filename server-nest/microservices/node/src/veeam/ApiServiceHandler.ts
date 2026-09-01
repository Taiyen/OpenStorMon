import * as https from 'https';
import * as http from 'http';
import { URL } from 'url';
import { ServiceLogger } from '../ts-modules/ServiceLogger';
import { ApiVersion, QueryParams, SchemaMapping } from './Types';
import { ModelProcessor } from './processors/ModelProcessor';
import { ApiServiceConfig, DefaultApiServiceConfig } from './ApiServiceConfig';
import { RequestMethod } from '@xormon/request/request.builder';

/**
 * Extended error interface with network properties
 */
interface NetworkError extends Error {
  code?: string;
  statusCode?: number;
  statusMessage?: string;
  responseBody?: string;
  rawData?: string;
}

/**
 * Handler for API communication with Veeam Backup & Replication
 * Manages authentication, request retries, and data fetching
 */
export class ApiServiceHandler {
  private retryLimit: number = 2;
  protected logger: ServiceLogger;
  private schemaMapping: SchemaMapping;
  private apiUsername: string;
  private apiPassword: string;
  private apiVersion: string;

  protected url: string;
  private httpsAgent: https.Agent;
  private authorizationToken: string | null = null;
  private pendingAuthorization: Promise<void> | null = null;

  constructor(taskInfo: any, url: string, logger: ServiceLogger, schemaMapping: SchemaMapping, private config: ApiServiceConfig = DefaultApiServiceConfig) {
    this.url = url;
    this.apiUsername = taskInfo.data.apiUsername;
    this.apiPassword = taskInfo.data.apiPassword;
    this.apiVersion = taskInfo.data.apiVersion;

    this.logger = logger;
    this.schemaMapping = schemaMapping;

    // Create an HTTPS agent to handle self-signed certificates
    this.httpsAgent = new https.Agent({
      rejectUnauthorized: false, // Allow self-signed certificates
    });
  }

  /**
   * Fetch raw data from an endpoint dynamically based on schema mapping.
   * @param operationId - The identifier of the endpoint operation (from schema).
   * @param queryParams - Additional query parameters for the request.
   * @param body - Optional request body.
   * @returns A promise that resolves to the raw response data.
   */
  async fetchRawData<T>(
    operationId: string,
    queryParams: QueryParams = {},
    body?: any
  ): Promise<T[]> {
    const endpoint = this.schemaMapping[operationId];
    if (!endpoint) {
      this.logger.error(`Endpoint with operationId '${operationId}' not found in schema mapping. Returning empty array.`);
      return [];
    }

    // Ensure we have a valid token before making the request
    if (!this.authorizationToken) {
      await this.reauthorize();
    }

    const url = this.url + this.config.constructUrl(this.apiVersion, endpoint.url);
    const method = endpoint.method;

    // Start pagination logic
    let offset = 0;
    const defaultLimit = 100; // Default limit
    let limit = defaultLimit;
    let allItems: T[] = [];

    while (true) {
      const combinedParams = { ...endpoint.queryParameters, ...queryParams, Offset: offset, Limit: limit };

      try {
        this.logger.debug(`Fetching data from ${url} with Offset=${offset} and Limit=${limit}`, 1);

        // Fetch data from the API
        const response = await this.makeRequest<{ items: T[]; totalCount: number }>(
          url,
          method,
          combinedParams,
          body
        );

        if (response?.items) {
          allItems = allItems.concat(response.items);
        }

        // Check if we need to continue fetching
        if (response?.totalCount && allItems.length < response.totalCount) {
          offset += limit; // Move to the next page
        } else {
          break; // Exit loop if no more items to fetch
        }
      } catch (error) {
        this.logger.error(`Error during fetch from ${url}: ${error.message}`);
        // Instead of throwing, we'll return what we have so far
        break;
      }
    }

    this.logger.debug(`Fetched total ${allItems.length} items from ${url}`, 1);
    return allItems;
  }

  /**
   * Fetch and process data from an endpoint
   * @param operationId - The identifier of the endpoint operation
   * @returns A promise that resolves to the processed response data
   */
  async fetchData<T>(
    operationId: string
  ): Promise<T[]> {
    const endpoint = this.schemaMapping[operationId];
    if (!endpoint) {
      this.logger.error(`Endpoint with operationId '${operationId}' not found in schema mapping. Returning empty array.`);
      return [];
    }
    try {
      const response = await this.fetchRawData(operationId);
      return ModelProcessor.process(response, endpoint.model);
    } catch (error) {
      this.logger.error(`Error processing data for operationId '${operationId}': ${error.message}`);
      return [];
    }
  }

  /**
   * Make a single API request with retry logic, including authorization handling.
   * @param url - The API endpoint URL.
   * @param method - The HTTP method.
   * @param queryParams - Optional query parameters.
   * @param body - Optional request body.
   * @returns A promise that resolves to the response data.
   */
  private async makeRequest<T>(
    url: string,
    method: RequestMethod,
    queryParams: QueryParams,
    body?: any
  ): Promise<T> {
    let retries = 0;

    while (retries < this.retryLimit) {
      try {
        this.logger.debug(`Attempting request to ${url}`, 1);

        const response = await this.sendRequest<T>(url, method, queryParams, body);
        this.logger.debug(`Request successful: ${url}`, 1);
        return response;
      } catch (error: any) {
        retries++;

        // Safely handle any type of error - not just NetworkError
        // Create a safe error details object avoiding undefined properties
        const errorDetails: Record<string, any> = {
          message: error?.message || 'Unknown error',
        };

        // Only add properties that exist to avoid undefined errors
        if (error?.code !== undefined) errorDetails.code = error.code;
        if (error?.statusCode !== undefined) errorDetails.statusCode = error.statusCode;
        if (error?.statusMessage !== undefined) errorDetails.statusMessage = error.statusMessage;

        // Safely handle responseBody if it exists
        if (error?.responseBody) {
          try {
            errorDetails.responseBody = String(error.responseBody).substring(0, 200);
          } catch (e) {
            errorDetails.responseBody = 'Error accessing response body';
          }
        }

        // Get stack trace if available but limit its size
        if (error?.stack) {
          try {
            errorDetails.stack = String(error.stack).split('\n')[0]; // Just the first line
          } catch (e) {
            errorDetails.stack = 'Error accessing stack trace';
          }
        }

        this.logger.error(`Request failed: ${url}. Retry ${retries}/${this.retryLimit}`);

        // Safely stringify error details
        try {
          this.logger.error(`Error details: ${JSON.stringify(errorDetails, null, 2)}`);
        } catch (jsonError) {
          this.logger.error(`Error details: Could not stringify error details: ${jsonError.message}`);
          this.logger.error(`Raw error message: ${error?.message || 'Unknown error'}`);
        }

        // Handle 401 Unauthorized - check both possible sources of status code
        const statusCode = error?.statusCode || (error?.message && error.message.includes('401') ? 401 : null);
        const isUnauthorized = statusCode === 401 ||
          (typeof error?.message === 'string' && error.message.includes('401'));

        if (isUnauthorized) {
          this.logger.debug('Authorization failed. Attempting to reauthorize.', 1);
          await this.reauthorize();
        }

        if (retries === this.retryLimit) {
          const errorCode = error?.code || error?.statusCode || 'unknown error';
          const errorMessage = error?.message || 'Unknown error';
          this.logger.error(`Max retries reached for ${url}. Giving up.`);
          throw new Error(`Max retries reached for ${url}: ${errorMessage} (${errorCode})`);
        }
      }
    }
  }

  /**
   * Send an HTTP or HTTPS request.
   * @param url - The API endpoint URL.
   * @param method - The HTTP method.
   * @param queryParams - Optional query parameters.
   * @param body - Optional request body.
   * @param includeAuthorization - Whether to include the Authorization header.
   * @returns A promise that resolves to the response data.
   */
  private sendRequest<T>(
    url: string,
    method: string,
    queryParams: QueryParams,
    body?: any,
    includeAuthorization: boolean = true // Default: include Authorization header
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const urlObj = new URL(url);
      Object.keys(queryParams).forEach(key => {
        if (queryParams[key] !== undefined) {
          urlObj.searchParams.append(key, queryParams[key]!.toString());
        }
      });

      // Build headers
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      };

      if (includeAuthorization && this.authorizationToken) {
        headers.Authorization = `Bearer ${this.authorizationToken}`;
      }

      const options: https.RequestOptions = {
        method,
        hostname: urlObj.hostname,
        port: urlObj.port,
        path: urlObj.pathname + urlObj.search,
        headers,
        agent: this.httpsAgent,
        timeout: 60000, // 60 second timeout
      };

      // Enhanced logging to show complete headers with masked sensitive data
      const logHeaders = { ...headers };
      if (logHeaders.Authorization) {
        logHeaders.Authorization = 'Bearer [MASKED]';
      }

      this.logger.debug(`Request options: ${JSON.stringify({
        method: options.method,
        url: `${urlObj.protocol}//${options.hostname}:${options.port}${options.path}`,
        headers: logHeaders,
      })}`, 1);

      const req = https.request(options, res => {
        let data = '';

        res.on('data', chunk => {
          data += chunk;
        });

        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(JSON.parse(data));
            } catch (parseError) {
              const error: NetworkError = new Error(`JSON parse error: ${parseError.message}`);
              error.rawData = data.substring(0, 1000); // Include first 1000 chars of response
              error.statusCode = res.statusCode;
              reject(error);
            }
          } else {
            const error: NetworkError = new Error(`HTTP error: ${res.statusCode} - ${res.statusMessage}`);
            error.statusCode = res.statusCode;
            error.statusMessage = res.statusMessage;

            // Include response body for better error context
            try {
              error.responseBody = data.substring(0, 1000); // Limit to first 1000 chars
            } catch (e) {
              error.responseBody = 'Could not extract response body';
            }

            reject(error);
          }
        });
      });

      // Add timeout handler
      req.setTimeout(60000, () => {
        req.destroy();
        const error: NetworkError = new Error('Request timeout after 60 seconds');
        error.code = 'ETIMEDOUT';
        reject(error);
      });

      req.on('error', (error: NodeJS.ErrnoException) => {
        // Add networking details to the error
        const networkError: NetworkError = error;
        this.logger.debug(`Network error: ${networkError.message} (${networkError.code})`, 1);
        reject(networkError);
      });

      if (body) {
        req.write(JSON.stringify(body));
      }

      req.end();
    });
  }

  /**
   * Reauthorize by obtaining a new access token.
   */
  private async reauthorize(): Promise<void> {
    if (this.pendingAuthorization) {
      await this.pendingAuthorization;
      return;
    }

    try {
      this.logger.debug('Reauthorizing API client...', 1);

      const tokenUrl = this.url + this.config.tokenEndpoint;
      const body = this.config.buildTokenRequestBody(this.apiUsername, this.apiPassword);

      // Use token-specific request for different content types
      this.pendingAuthorization = this.sendTokenRequest<{ access_token: string; }>(
        tokenUrl,
        body
      ).then(response => {
        const token = response.access_token;
        if (token) {
          this.authorizationToken = token;
          this.logger.debug('Reauthorization successful. Updating headers.', 1);
        } else {
          throw new Error('Failed to obtain access token.');
        }
      }).finally(() => {
        this.pendingAuthorization = null; // Reset
      });

      await this.pendingAuthorization;
    } catch (error) {
      this.logger.error(`Reauthorization failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * Send token request with support for different content types (JSON or form-urlencoded)
   * @param url - The token endpoint URL
   * @param body - Request body (object for JSON, URLSearchParams/string for form-urlencoded)
   * @returns Promise resolving to token response
   */
  private sendTokenRequest<T>(
    url: string,
    body: Record<string, any> | URLSearchParams | string
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const urlObj = new URL(url);
      const contentType = this.config.tokenContentType || 'application/json';
      const isFormUrlEncoded = contentType === 'application/x-www-form-urlencoded';

      // Serialize body based on content type
      let serializedBody: string;
      if (isFormUrlEncoded) {
        // For form-urlencoded: use toString() for URLSearchParams, or string as-is
        serializedBody = body instanceof URLSearchParams ? body.toString() : String(body);
      } else {
        // For JSON: stringify the object
        serializedBody = JSON.stringify(body);
      }

      // Build headers
      const headers: Record<string, string> = {
        'Content-Type': contentType,
        'Accept': 'application/json',
        'Content-Length': Buffer.byteLength(serializedBody).toString(),
        ...this.config.tokenHeaders, // Add custom headers (e.g., x-api-version)
      };

      const options: https.RequestOptions = {
        method: 'POST',
        hostname: urlObj.hostname,
        port: urlObj.port,
        path: urlObj.pathname + urlObj.search,
        headers,
        agent: this.httpsAgent,
        timeout: 30000,
      };

      // Log request details (mask sensitive data)
      const logHeaders = { ...headers };
      this.logger.debug(`Token request: ${JSON.stringify({
        method: 'POST',
        url: `${urlObj.protocol}//${options.hostname}:${options.port}${options.path}`,
        contentType,
        headers: logHeaders,
      })}`, 1);
      this.logger.debug(`Token request body: ${isFormUrlEncoded ? serializedBody : '[JSON body]'}`, 2);

      const req = https.request(options, res => {
        let data = '';

        res.on('data', chunk => {
          data += chunk;
        });

        res.on('end', () => {
          this.logger.debug(`Token response: ${res.statusCode} - ${data.substring(0, 200)}`, 2);

          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            try {
              resolve(JSON.parse(data));
            } catch (parseError) {
              const error: NetworkError = new Error(`JSON parse error: ${parseError.message}`);
              error.rawData = data.substring(0, 1000);
              error.statusCode = res.statusCode;
              reject(error);
            }
          } else {
            const error: NetworkError = new Error(`HTTP error: ${res.statusCode} - ${res.statusMessage}`);
            error.statusCode = res.statusCode;
            error.statusMessage = res.statusMessage;
            error.responseBody = data.substring(0, 1000);
            reject(error);
          }
        });
      });

      req.setTimeout(30000, () => {
        req.destroy();
        const error: NetworkError = new Error('Token request timeout after 30 seconds');
        error.code = 'ETIMEDOUT';
        reject(error);
      });

      req.on('error', (error: NodeJS.ErrnoException) => {
        const networkError: NetworkError = error;
        this.logger.debug(`Token request error: ${networkError.message} (${networkError.code})`, 1);
        reject(networkError);
      });

      req.write(serializedBody);
      req.end();
    });
  }
}