/**
 * Content type for token requests
 */
export type TokenContentType = 'application/json' | 'application/x-www-form-urlencoded';

/**
 * This interface describes how the API URLs are constructed and how tokens are requested.
 */
export interface ApiServiceConfig {
  // Constructs the final endpoint URL (version + path).
  constructUrl: (apiVersion: string, endpointPath: string) => string;

  // The endpoint (relative or absolute) used to request tokens.
  tokenEndpoint: string;

  // Builds the request body needed to fetch a new token.
  // Returns object for JSON, or URLSearchParams/string for form-urlencoded
  buildTokenRequestBody: (username: string, password: string) => Record<string, any> | URLSearchParams | string;

  // Content-Type for token requests (default: 'application/json')
  tokenContentType?: TokenContentType;

  // Optional custom headers for token requests (e.g., x-api-version)
  tokenHeaders?: Record<string, string>;
}

/**
 * Default configuration - JSON body (original behavior for Veeam One)
 */
export const DefaultApiServiceConfig: ApiServiceConfig = {
  constructUrl: (apiVersion, endpointPath) => `/api/${apiVersion}${endpointPath}`,
  tokenEndpoint: '/api/token',
  tokenContentType: 'application/json',
  buildTokenRequestBody: (username, password) => ({
    username,
    password,
    grant_type: 'password',
  }),
};

/**
 * Configuration for Veeam B&R 13 - form-urlencoded body with OAuth 2.0
 */
export const VeeamBRApiServiceConfig: ApiServiceConfig = {
  constructUrl: (apiVersion, endpointPath) => `/api/${apiVersion}${endpointPath}`,
  tokenEndpoint: '/api/oauth2/token',
  tokenContentType: 'application/x-www-form-urlencoded',
  tokenHeaders: {
    'x-api-version': '1.1-rev2',
  },
  buildTokenRequestBody: (username, password) => {
    const params = new URLSearchParams();
    params.append('grant_type', 'Password');
    params.append('username', username);
    params.append('password', password);
    return params;
  },
};
