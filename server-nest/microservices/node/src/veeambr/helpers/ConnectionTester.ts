/**
 * Connection Tester for VeeamBR
 * Performs TCP and OAuth 2.0 authentication tests
 *
 * Uses VeeamBRHttpClient for HTTP operations (DRY principle)
 */

import { ServiceClient } from "../../ts-modules/ServiceClient";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../../ts-modules/UtilityFunctions";
import { TaskInfo, AuthHeaders } from "../Types";
import { VeeamBREndpoints } from "../VeeamBREndpoints";
import { VeeamBRHttpClient } from "./VeeamBRHttpClient";

/**
 * Result of connection tests
 */
export interface ConnectionTestResult {
  tcpSuccess: boolean;
  tcpMessage: string;
  authSuccess: boolean;
  authMessage: string;
  authHeaders?: AuthHeaders;
  accessToken?: string;
  /** Authenticated client; the caller is responsible for logout() */
  httpClient?: VeeamBRHttpClient;
  connectionStatus: 'ok' | 'error';
  connectionMessage: string;
}

/**
 * Utility class for performing connection tests (TCP and OAuth 2.0 authorization)
 */
export class ConnectionTester {
  /**
   * Performs TCP and OAuth 2.0 authorization tests for VeeamBR
   * @param serviceClient - ServiceClient instance for TCP test
   * @param taskInfo - Task information containing connection details
   * @param logger - Logger instance for logging
   * @param httpClient - Client to authenticate; a new one is created when omitted
   * @returns Promise with connection test results
   */
  static async performConnectionTests(
    serviceClient: ServiceClient,
    taskInfo: TaskInfo,
    logger: ServiceLogger,
    httpClient?: VeeamBRHttpClient
  ): Promise<ConnectionTestResult> {
    const hostname = taskInfo.data.host;
    const port = taskInfo.data.apiPort || VeeamBREndpoints.DEFAULT_PORT;

    // Test TCP connection
    logger.debug(`Performing TCP connection test to ${hostname}:${port}...`, 1);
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

    // Perform OAuth 2.0 authentication using shared HTTP client
    logger.debug('Performing OAuth 2.0 authentication test...', 1);

    try {
      const client = httpClient ?? new VeeamBRHttpClient({
        hostname,
        port,
        username: taskInfo.data.apiUsername,
        password: taskInfo.data.apiPassword
      }, logger);

      const tokenResponse = await client.authenticate();

      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: true,
        authMessage: `OAuth 2.0 authentication successful (token expires in ${tokenResponse.expires_in}s)`,
        authHeaders: client.authHeaders,
        accessToken: client.token,
        httpClient: client,
        connectionStatus: 'ok',
        connectionMessage: 'Successfully connected to Veeam B&R API'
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
}
