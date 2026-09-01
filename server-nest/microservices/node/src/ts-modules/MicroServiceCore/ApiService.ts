import { PROTO } from '@xormon/common/hostcfgs/hostcfgData.types';
import { RequestBuilder, RequestMethod, RequestOptions, RequestResponse } from '@xormon/request/request.builder';
import { OutgoingHttpHeaders } from 'http';

export class ApiService {
  private baseUrl: string;
  private jwtToken: string;

  /**
   * Creates an instance of ApiService.
   * @param baseUrl - The base URL for the API.
   * @param jwtToken - The JWT token for authorization.
   */
  constructor(baseUrl: string, jwtToken: string) {
    this.baseUrl = baseUrl;
    this.jwtToken = jwtToken;
  }

  /**
 * Dynamically sets or updates the JWT token for authorization.
 * @param token - The JWT token to set.
 */
  setToken(token: string): void {
    this.jwtToken = token;
  }

  /**
 * Returns the current JWT token.
 */
  getToken(): string {
    return this.jwtToken;
  }

  async request(endpoint: string, requestMethod: RequestMethod, data?: any, _options?: {
    headers?: { [key: string]: string },
    skipDefaultHeaders?: boolean,  // skip default headers if not needed, typically for GET requests
    [key: string]: any
  }): Promise<any> {

    // TODO
    // REWORK OF SENDING REQUESTS, NOW ITS NOT NICE
    // THIS if (!_options?.skipDefaultHeaders) used only in PUREBLADE because it needs 'x-auth-token' header and when 'Authorization' is set, we get ACCESS DENIED
    const postData = data ? JSON.stringify(data) : undefined;
    let headers: OutgoingHttpHeaders = {};

    if (!_options?.skipDefaultHeaders) {
      // Set default headers
      const defaultHeaders = {
        'Content-Type': 'application/json',
        'Content-Length': postData ? Buffer.byteLength(postData) : 0,
        'Authorization': `Bearer ${this.jwtToken}`,
      };
      headers = { ...defaultHeaders };
    }

    headers = { ...headers, ...(_options?.headers || {}) };

    const requestOptions: RequestOptions = {
      url: `${this.baseUrl}${endpoint}`,
      method: requestMethod,
      protocol: PROTO.HTTPS,
      body: postData,
      timeout: 30000,
      ..._options,
      headers
    };

    return RequestBuilder.simpleRequest(requestOptions, true, true);
  }

  /**
   * Sends a GET request to the specified endpoint.
   * @param endpoint - The API endpoint path.
   * @param options - Optional settings, including custom headers.
   * @returns A promise that resolves with the response data or rejects with an error.
   */
  async get(endpoint: string, options?: { headers?: { [key: string]: string }, [key: string]: any }): Promise<any> {
    return this.request(endpoint, RequestMethod.GET, undefined, options);
  }

  /**
   * Sends a POST request to the specified endpoint.
   * @param endpoint - The API endpoint path.
   * @param data - The data to send with the POST request.
   * @param options - Optional settings, including custom headers.
   * @returns A promise that resolves with the response data or rejects with an error.
   */
  async post(endpoint: string, data: any, options?: { headers?: { [key: string]: string }, [key: string]: any }): Promise<any> {
    return this.request(endpoint, RequestMethod.POST, data, options);
  }

  /**
   * Sends a PUT request to the specified endpoint.
   * @param endpoint - The API endpoint path.
   * @param data - The data to send with the PUT request.
   * @param options - Optional settings, including custom headers.
   * @returns A promise that resolves with the response data or rejects with an error.
   */
  async put(endpoint: string, data: any, options?: { headers?: { [key: string]: string }, [key: string]: any }): Promise<any> {
    return this.request(endpoint, RequestMethod.PUT, data, options);
  }
}
