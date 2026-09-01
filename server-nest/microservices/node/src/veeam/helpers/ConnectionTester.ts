import { ServiceClient } from "../../ts-modules/ServiceClient";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../../ts-modules/UtilityFunctions";
import { TaskInfo } from "../Types";

/**
 * Result of connection tests
 */
export interface ConnectionTestResult {
  tcpSuccess: boolean;
  tcpMessage: string;
  authSuccess: boolean;
  authMessage: string;
  token?: string;
  connectionStatus: 'ok' | 'error';
  connectionMessage: string;
}

/**
 * Utility class for performing connection tests (TCP and API authorization)
 */
export class ConnectionTester {
  /**
   * Performs TCP and API authorization tests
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
    // Test TCP connection
    logger.debug('Performing TCP connection test...', 1);
    const tcpResult = await serviceClient.connTestTCP(taskInfo.data.host, taskInfo.data.apiPort);
    const tcpSuccess = UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode);
    const tcpMessage = tcpSuccess
      ? `TCP connection to ${taskInfo.data.host}:${taskInfo.data.apiPort} is OK`
      : `TCP connection to ${taskInfo.data.host}:${taskInfo.data.apiPort} failed. Error: ${tcpResult.error || tcpResult.message || 'Unknown error'}`;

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

    // Test API authorization
    logger.debug('Performing API authorization test...', 1);
    const authData = {
      username: taskInfo.data.apiUsername,
      password: taskInfo.data.apiPassword,
      grant_type: 'password'
    };

    const apiAuthResult = await serviceClient.apiTest(
      `https://${taskInfo.data.host}:${taskInfo.data.apiPort}/api/token`,
      'POST',
      {},
      authData
    );

    const authSuccess = UtilityFunctions.isSuccessStatusCode(apiAuthResult.statusCode);
    const authMessage = authSuccess
      ? `API authorization to https://${taskInfo.data.host}:${taskInfo.data.apiPort} is OK`
      : `API authorization to https://${taskInfo.data.host}:${taskInfo.data.apiPort} failed. Error: ${apiAuthResult.error || apiAuthResult.message || 'Unknown error'}`;

    if (!authSuccess) {
      logger.error(authMessage);
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage,
        connectionStatus: 'error',
        connectionMessage: authMessage
      };
    }

    logger.debug(authMessage, 1);

    // Extract token if available
    let token: string | undefined;
    try {
      const tokenData = JSON.parse(apiAuthResult.message);
      token = tokenData.access_token;
    } catch (error) {
      // Token extraction is optional, continue without it
    }

    return {
      tcpSuccess: true,
      tcpMessage,
      authSuccess: true,
      authMessage,
      token,
      connectionStatus: 'ok',
      connectionMessage: 'Successfully connected to Veeam API'
    };
  }
}

