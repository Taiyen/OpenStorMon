import { ServiceClient } from "../../ts-modules/ServiceClient";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../../ts-modules/UtilityFunctions";
import { TaskInfo, SaaSLoginResponse, CustomerManagedLoginResponse, AuthHeaders } from "../Types";

/**
 * Result of connection tests
 */
export interface ConnectionTestResult {
  tcpSuccess: boolean;
  tcpMessage: string;
  authSuccess: boolean;
  authMessage: string;
  authHeaders?: AuthHeaders;
  token?: string;
  connectionStatus: 'ok' | 'error';
  connectionMessage: string;
  loginDetails?: CustomerManagedLoginResponse | SaaSLoginResponse;
}

/**
 * Utility class for performing connection tests (TCP and API authorization)
 */
export class ConnectionTester {
  /**
   * Performs TCP and API authorization tests for Commvault
   * @param serviceClient - ServiceClient instance for network operations
   * @param taskInfo - Task information containing connection details
   * @param logger - Logger instance for logging
   * @returns Promise with connection test results
   */
  static async performConnectionTests(
    serviceClient: ServiceClient,
    taskInfo: TaskInfo,
    logger: ServiceLogger
  ): Promise<ConnectionTestResult> {
    // Extract hostname and port from host (format: "hostname" or "hostname:port")
    const hostWithPort = taskInfo.data.host;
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

    // Test TCP connection
    logger.debug('Performing TCP connection test...', 1);
    const tcpResult = await serviceClient.connTestTCP(hostname, port);
    const tcpSuccess = UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode);
    const tcpMessage = tcpSuccess
      ? `TCP connection to ${hostname}:${port} is OK`
      : `TCP connection to ${hostname}:${port} failed. Error: ${tcpResult.error || tcpResult.message || 'Unknown error'}`;

    if (!tcpSuccess) {
      logger.error(tcpMessage);
      return {
        tcpSuccess: false,
        tcpMessage,
        authSuccess: false,
        authMessage: 'TCP connection failed, skipping authorization test',
        connectionStatus: 'error',
        connectionMessage: tcpMessage
      };
    }

    logger.debug(tcpMessage, 1);

    // Perform authentication based on authType and deploymentType
    const authType = taskInfo.data.authType || 'username_password';
    const deploymentType = taskInfo.data.deploymentType || 'on_premises';
    const isSaaS = deploymentType === 'saas';

    logger.debug(`Performing API authorization test (authType: ${authType}, deploymentType: ${deploymentType})...`, 1);

    try {
      const authResult = await this.getAuthHeaders(
        hostname,
        port,
        isSaaS,
        authType,
        taskInfo.data.apiUsername,
        taskInfo.data.apiPassword,
        taskInfo.data.apiToken,
        serviceClient,
        logger
      );

      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: true,
        authMessage: authResult.authMessage,
        authHeaders: authResult.authHeaders,
        token: authResult.token,
        loginDetails: authResult.loginDetails,
        connectionStatus: 'ok',
        connectionMessage: 'Successfully connected to Commvault API'
      };
    } catch (error: any) {
      logger.error(`Authentication failed: ${error.message}`);
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: `Authentication failed: ${error.message}`,
        connectionStatus: 'error',
        connectionMessage: `Authentication failed: ${error.message}`
      };
    }
  }

  /**
   * Get authentication headers based on configuration
   */
  private static async getAuthHeaders(
    hostname: string,
    port: number,
    isSaaS: boolean,
    authType: 'token' | 'username_password',
    username?: string,
    password?: string,
    token?: string,
    serviceClient?: ServiceClient,
    logger?: ServiceLogger
  ): Promise<{ authHeaders: AuthHeaders; authMessage: string; token?: string; loginDetails?: any }> {
    if (authType === 'username_password') {
      if (!username || !password) {
        throw new Error('Username and password are required for username_password auth');
      }

      // Encode password to Base64
      const encodedPassword = Buffer.from(password).toString('base64');

      // Prepare login payload - same structure for both SaaS and Customer Managed
      const payload = {
        username,
        password: encodedPassword
      };

      const loginEndpoint = `https://${hostname}:${port}/commandcenter/api/Login`;
      logger?.debug(`Calling login endpoint: ${loginEndpoint}`, 2);

      // Make login request with proper headers
      const response = await serviceClient!.apiTest(
        loginEndpoint,
        'POST',
        {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        payload
      );

      if (!UtilityFunctions.isSuccessStatusCode(response.statusCode)) {
        // Try to parse error response
        let errorMessage = 'Login failed';
        try {
          const errorData = JSON.parse(response.message || '{}');

          if (isSaaS) {
            errorMessage = errorData.error?.errorMessage || errorMessage;
          } else {
            // Customer Managed error handling
            if (errorData.isAccountLocked) {
              errorMessage = `Account locked for ${errorData.remainingLockTime} seconds. Login attempts: ${errorData.loginAttempts}`;
            } else if (errorData.errList && errorData.errList.length > 0) {
              errorMessage = errorData.errList[0].errLogMessage;
            } else if (errorData.forcePasswordChange) {
              errorMessage = 'Password change required';
            }
          }
        } catch (parseError) {
          errorMessage = response.error || response.message || errorMessage;
        }
        throw new Error(errorMessage);
      }

      // Parse successful response
      let loginData: any;
      try {
        loginData = JSON.parse(response.message || '{}');
      } catch (parseError) {
        throw new Error('Failed to parse login response');
      }

      if (isSaaS) {
        // SaaS response
        const saasResponse = loginData as SaaSLoginResponse;
        if (saasResponse.error) {
          throw new Error(saasResponse.error.errorMessage);
        }
        const authToken = saasResponse.data?.authToken;
        if (!authToken) {
          throw new Error('No authToken in SaaS response');
        }

        return {
          authHeaders: {
            headerName: 'Authorization',
            headerValue: `Bearer ${authToken}`
          },
          authMessage: 'SaaS authentication successful',
          token: authToken,
          loginDetails: saasResponse
        };
      } else {
        // Customer Managed response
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

        return {
          authHeaders: {
            headerName: 'Authtoken',
            headerValue: authToken
          },
          authMessage: `Customer Managed authentication successful for user: ${cmResponse.userName}`,
          token: authToken,
          loginDetails: cmResponse
        };
      }
    } else if (authType === 'token') {
      // Token-based authentication
      if (!token) {
        throw new Error('Token is required for token auth');
      }

      if (isSaaS) {
        // SaaS with token - validate by calling an API endpoint
        const testEndpoint = `https://${hostname}:${port}/commandcenter/api/Client`;
        const response = await serviceClient!.apiTest(
          testEndpoint,
          'GET',
          { 'Authorization': `Bearer ${token}` },
          undefined
        );

        if (!UtilityFunctions.isSuccessStatusCode(response.statusCode)) {
          let errorMessage = 'Invalid or expired token';
          try {
            const errorData = JSON.parse(response.message || '{}');
            errorMessage = errorData.error?.errorMessage || errorMessage;
          } catch (e) {
            errorMessage = response.error || response.message || errorMessage;
          }
          throw new Error(errorMessage);
        }

        return {
          authHeaders: {
            headerName: 'Authorization',
            headerValue: `Bearer ${token}`
          },
          authMessage: 'SaaS token authentication successful',
          token: token
        };
      } else {
        // Customer Managed with token - add QSDK prefix if not present
        let finalToken = token;
        if (
          !token.startsWith('QSDK ') &&
          !token.startsWith('SAML ') &&
          !token.startsWith('Bearer ')
        ) {
          finalToken = `QSDK ${token}`;
        }

        // Validate token by calling an API endpoint
        const testEndpoint = `https://${hostname}:${port}/commandcenter/api/Client`;
        const response = await serviceClient!.apiTest(
          testEndpoint,
          'GET',
          { 'Authtoken': finalToken },
          undefined
        );

        if (!UtilityFunctions.isSuccessStatusCode(response.statusCode)) {
          throw new Error('Invalid or expired token');
        }

        return {
          authHeaders: {
            headerName: 'Authtoken',
            headerValue: finalToken
          },
          authMessage: 'Customer Managed token authentication successful',
          token: finalToken
        };
      }
    } else {
      throw new Error(`Unknown authType: ${authType}`);
    }
  }
}

