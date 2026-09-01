import { ServiceClient } from '../../ts-modules/ServiceClient';
import { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';
import type { TaskInfo } from '../Types';

export interface ConnectionTestResult {
  tcpSuccess: boolean;
  tcpMessage: string;
  authSuccess: boolean;
  authMessage: string;
  token?: string;
  connectionStatus: 'ok' | 'error';
  connectionMessage: string;
}

export class ConnectionTester {
  static async performConnectionTests(
    serviceClient: ServiceClient,
    taskInfo: TaskInfo,
    logger: ServiceLogger
  ): Promise<ConnectionTestResult> {
    logger.debug('Performing TCP connection test...', 1);
    const tcpResult = await serviceClient.connTestTCP(taskInfo.data.host, taskInfo.data.apiPort);
    const tcpSuccess = UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode);
    const tcpMessage = tcpSuccess
      ? `TCP connection to ${taskInfo.data.host}:${taskInfo.data.apiPort} is OK`
      : `TCP connection to ${taskInfo.data.host}:${taskInfo.data.apiPort} failed: ${
          tcpResult.error || tcpResult.message || 'Unknown error'
        }`;
    if (!tcpSuccess) {
      logger.error(tcpMessage);
      return {
        tcpSuccess: false,
        tcpMessage,
        authSuccess: false,
        authMessage: 'TCP connection failed, skipping authorization test',
        connectionStatus: 'error',
        connectionMessage: tcpMessage,
      };
    }
    logger.debug(tcpMessage, 1);
    logger.debug('Performing Morpheus OAuth 2.0 authorization test...', 1);
    const authUrl =
      `https://${taskInfo.data.host}:${taskInfo.data.apiPort}/oauth/token` +
      `?grant_type=password&scope=read` +
      `&username=${encodeURIComponent(taskInfo.data.apiUsername)}` +
      `&password=${encodeURIComponent(taskInfo.data.apiPassword)}` +
      `&client_id=morph-api`;
    const apiAuthResult = await serviceClient.apiTest(authUrl, 'POST', {});
    const authSuccess = UtilityFunctions.isSuccessStatusCode(apiAuthResult.statusCode);
    const authMessage = authSuccess
      ? `API authorization to ${taskInfo.data.host}:${taskInfo.data.apiPort} is OK`
      : `API authorization failed: ${apiAuthResult.error || apiAuthResult.message || 'Unknown error'}`;
    if (!authSuccess) {
      logger.error(authMessage);
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage,
        connectionStatus: 'error',
        connectionMessage: authMessage,
      };
    }
    logger.debug(authMessage, 1);
    let token: string | undefined;
    try {
      const tokenData = JSON.parse(apiAuthResult.message);
      token = tokenData.access_token;
    } catch {
      /* ignore */
    }
    return {
      tcpSuccess: true,
      tcpMessage,
      authSuccess: true,
      authMessage,
      token,
      connectionStatus: 'ok',
      connectionMessage: 'Successfully connected to Morpheus API',
    };
  }
}
