import { ServiceClient } from '../../ts-modules/ServiceClient';
import { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';
import { createTruenasApi, TruenasApiConnection } from './TruenasApiFactory';
import type { TaskInfo } from '../Types';

export interface ConnectionTestResult {
  tcpSuccess: boolean;
  tcpMessage: string;
  authSuccess: boolean;
  authMessage: string;
  connectionStatus: 'ok' | 'error';
  connectionMessage: string;
  /** Open, authenticated connection — only when keepOpen was requested and auth succeeded. */
  conn?: TruenasApiConnection;
}

/**
 * Connection tests for TrueNAS:
 *  1) TCP reachability of the API port
 *  2) API connect + auth via the configured method (REST / WebSocket / auto)
 * With keepOpen the authenticated connection is handed back to the caller
 * (FetchTask reuses it for collection — one login per fetch, not two).
 */
export class ConnectionTester {
  static async performConnectionTests(
    serviceClient: ServiceClient,
    taskInfo: TaskInfo,
    logger: ServiceLogger,
    keepOpen = false,
    preferredMethod?: 'rest' | 'websocket'
  ): Promise<ConnectionTestResult> {
    const { apiHost } = taskInfo.data;
    // apiPort may be unset (legacy configs let it default from proto, like the Perl MS did).
    const apiPort = taskInfo.data.apiPort || (taskInfo.data.proto === 'http' ? 80 : 443);

    logger.debug('Performing TCP connection test...', 1);
    const tcpResult = await serviceClient.connTestTCP(apiHost, apiPort);
    const tcpSuccess = UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode);
    const tcpMessage = tcpSuccess
      ? `TCP connection to ${apiHost}:${apiPort} is OK`
      : `TCP connection to ${apiHost}:${apiPort} failed: ${tcpResult.error || tcpResult.message || 'Unknown error'}`;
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

    logger.debug('Performing TrueNAS API auth test...', 1);
    let authSuccess = false;
    let authMessage: string;
    let conn: TruenasApiConnection | undefined;
    try {
      conn = await createTruenasApi(taskInfo.data, logger, preferredMethod);
      authSuccess = true;
      authMessage = `API authentication OK (${conn.method.toUpperCase()})`;
      if (!keepOpen) {
        conn.close();
        conn = undefined;
      }
    } catch (err) {
      authMessage = `API authentication failed: ${(err as Error).message}`;
    }
    if (!authSuccess) logger.error(authMessage);

    return {
      tcpSuccess,
      tcpMessage,
      authSuccess,
      authMessage,
      connectionStatus: authSuccess ? 'ok' : 'error',
      connectionMessage: authSuccess ? authMessage : `${tcpMessage}\n${authMessage}`,
      conn,
    };
  }
}
