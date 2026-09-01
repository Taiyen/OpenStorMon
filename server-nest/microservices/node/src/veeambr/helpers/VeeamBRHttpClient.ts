/**
 * VeeamBR HTTP Client - Shared HTTP client for Veeam B&R API
 * Handles OAuth 2.0 authentication and API requests
 *
 * This is the SINGLE source of truth for HTTP requests in VeeamBR service.
 * Used by: VeeamBRCollector, ConnectionTester
 */

import * as https from 'https';
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { VeeamBREndpoints } from "../VeeamBREndpoints";
import { OAuth2TokenResponse, AuthHeaders } from "../Types";

/** Limit JSON dump size in debug logs (full responses can be huge). */
const RESPONSE_BODY_LOG_MAX = 16000;

function truncateForDebugLog(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen)}... [truncated, ${text.length} chars total]`;
}

/**
 * HTTP response structure
 */
export interface HttpResponse<T = any> {
  statusCode: number;
  data: T;
  raw?: string;
}

/**
 * HTTP Client configuration
 */
export interface VeeamBRHttpClientConfig {
  hostname: string;
  port: number;
  username: string;
  password: string;
  timeout?: number;
}

/**
 * Shared HTTP Client for Veeam B&R API
 * Handles all HTTP communication including OAuth 2.0 authentication
 */
export class VeeamBRHttpClient {
  private hostname: string;
  private port: number;
  private username: string;
  private password: string;
  private timeout: number;
  private accessToken: string | undefined;
  private logger: ServiceLogger | undefined;

  constructor(config: VeeamBRHttpClientConfig, logger?: ServiceLogger) {
    this.hostname = config.hostname;
    this.port = config.port;
    this.username = config.username;
    this.password = config.password;
    this.timeout = config.timeout || 60000;
    this.logger = logger;
  }

  /**
   * Get base URL
   */
  get baseUrl(): string {
    return `https://${this.hostname}:${this.port}`;
  }

  /**
   * Get current access token
   */
  get token(): string | undefined {
    return this.accessToken;
  }

  /**
   * Get auth headers for requests
   */
  get authHeaders(): AuthHeaders | undefined {
    if (!this.accessToken) return undefined;
    return {
      headerName: 'Authorization',
      headerValue: `Bearer ${this.accessToken}`
    };
  }

  /**
   * Authenticate with OAuth 2.0
   * @returns OAuth2 token response
   */
  async authenticate(): Promise<OAuth2TokenResponse> {
    if (!this.username || !this.password) {
      throw new Error('Username and password are required for OAuth 2.0 authentication');
    }

    this.log(`Authenticating with OAuth 2.0 to ${this.baseUrl}...`, 1);

    // Build form-urlencoded body
    // NOTE: Veeam B&R requires 'Password' with capital P (per official docs)
    const formData = new URLSearchParams();
    formData.append('grant_type', 'Password');
    formData.append('username', this.username);
    formData.append('password', this.password);

    const response = await this.request<OAuth2TokenResponse>(
      VeeamBREndpoints.oauthToken(),
      'POST',
      formData.toString(),
      {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Accept': 'application/json',
        'x-api-version': VeeamBREndpoints.REST_API_REVISION
      }
    );

    if (!response.data.access_token) {
      throw new Error('No access_token in OAuth 2.0 response');
    }

    this.accessToken = response.data.access_token;
    this.log(`OAuth 2.0 authentication successful, token expires in ${response.data.expires_in} seconds`, 1);

    return response.data;
  }

  /**
   * Logout from API
   */
  async logout(): Promise<void> {
    if (!this.accessToken) {
      this.log('No active session to logout', 1);
      return;
    }

    try {
      this.log('Logging out from Veeam B&R API...', 1);

      await this.request(
        VeeamBREndpoints.oauthLogout(),
        'POST',
        undefined,
        {
          'Authorization': `Bearer ${this.accessToken}`,
          'x-api-version': VeeamBREndpoints.REST_API_REVISION
        }
      );

      this.log('Logout successful', 1);
    } catch (error: any) {
      this.log(`Logout failed (non-critical): ${error.message}`, 1);
    } finally {
      this.accessToken = undefined;
    }
  }

  /**
   * Make authenticated API request (JSON)
   * @param endpoint - API endpoint path
   * @param method - HTTP method
   * @param body - Optional JSON body
   */
  async apiRequest<T = any>(endpoint: string, method: string = 'GET', body?: any): Promise<T> {
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'x-api-version': VeeamBREndpoints.REST_API_REVISION
    };

    if (this.accessToken) {
      headers['Authorization'] = `Bearer ${this.accessToken}`;
    }

    if (body) {
      headers['Content-Type'] = 'application/json';
    }

    this.log(`Making ${method} request to ${endpoint}`, 2);

    const response = await this.request<T>(
      endpoint,
      method,
      body ? JSON.stringify(body) : undefined,
      headers
    );

    return response.data;
  }

  /**
   * Low-level HTTP request
   * @param endpoint - API endpoint (path only, not full URL)
   * @param method - HTTP method
   * @param body - Request body (string)
   * @param headers - Request headers
   */
  request<T = any>(
    endpoint: string,
    method: string,
    body?: string,
    headers?: Record<string, string>
  ): Promise<HttpResponse<T>> {
    return new Promise((resolve, reject) => {
      const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

      const requestHeaders: Record<string, string> = {
        ...headers
      };

      if (body) {
        requestHeaders['Content-Length'] = Buffer.byteLength(body).toString();
      }

      const options: https.RequestOptions = {
        hostname: this.hostname,
        port: this.port,
        path: path,
        method: method,
        headers: requestHeaders,
        rejectUnauthorized: false, // Allow self-signed certificates
        timeout: this.timeout
      };

      this.log(`HTTP ${method} https://${this.hostname}:${this.port}${path}`, 2);

      const req = https.request(options, (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          const statusCode = res.statusCode || 0;

          this.log(`Response: ${statusCode} (${data.length} bytes)`, 2);

          if (statusCode >= 200 && statusCode < 300) {
            try {
              const parsed = data ? JSON.parse(data) : {};
              // Level 3: log each endpoint response (token body not logged in full)
              if (path.includes('/oauth2/token')) {
                const p = parsed as OAuth2TokenResponse & { refresh_token?: string };
                this.log(
                  `Response body ${path}: expires_in=${p?.expires_in} access_token_len=${p?.access_token?.length ?? 0}`,
                  3
                );
              } else {
                const dump = truncateForDebugLog(JSON.stringify(parsed), RESPONSE_BODY_LOG_MAX);
                this.log(`Response body ${path}: ${dump}`, 3);
              }
              resolve({ statusCode, data: parsed, raw: data });
            } catch (e) {
              // Return raw data if not JSON
              this.log(`Response body ${path} (non-JSON): ${truncateForDebugLog(data, RESPONSE_BODY_LOG_MAX)}`, 3);
              resolve({ statusCode, data: data as any, raw: data });
            }
          } else {
            let errorMessage = `HTTP ${statusCode}`;
            try {
              const errorData = JSON.parse(data);
              errorMessage = errorData.error_description || errorData.message || errorData.error || errorMessage;
            } catch (e) {
              errorMessage = data || errorMessage;
            }
            reject(new Error(errorMessage));
          }
        });
      });

      req.on('error', (error) => {
        this.log(`Request error: ${error.message}`, 1);
        reject(error);
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Request timeout after ${this.timeout}ms`));
      });

      if (body) {
        req.write(body);
      }

      req.end();
    });
  }

  /**
   * Log message using logger or console
   */
  private log(message: string, level: number = 1): void {
    if (this.logger) {
      this.logger.debug(message, level);
    }
  }
}
