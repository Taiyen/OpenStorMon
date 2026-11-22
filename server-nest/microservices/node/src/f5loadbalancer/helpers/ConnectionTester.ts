import { ServiceClient } from '../../ts-modules/ServiceClient';
import { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';
import { RequestMethod } from '@xormon/request/request.builder';
import { f5BaseUrl, type AuthHeaders, type F5AuthTokenResponse, type TaskInfo } from '../Types';
import { DEBUG_REQUESTS, describeRequest, elapsed, formatDuration } from './DebugLog';

/**
 * Connection / authentication probe shared by TestTask and FetchTask.
 *
 * F5 BIG-IP iControl REST has a single auth mode: POST /mgmt/shared/authn/login
 * with username+password returns a bearer-style token, attached on subsequent
 * calls as `X-F5-Auth-Token`. Unlike FortiGate there's no session-cookie mode,
 * but the token should still be invalidated when the caller is done
 * (`ConnectionTester.logoutToken`) instead of waiting out its idle timeout.
 *
 * Error classification (per microservice contract):
 *   network        - TCP/TLS/DNS/timeout
 *   authentication - 401 / missing token in response body
 *   unknown        - anything else (5xx, malformed JSON)
 */
export interface ConnectionTestResult {
  tcpSuccess: boolean;
  tcpMessage: string;
  authSuccess: boolean;
  authMessage: string;
  authHeaders?: AuthHeaders;
  /** Masked token, for log/UI display only. */
  tokenSummary?: string;
  errorCategory?: 'network' | 'authentication' | 'unknown';
  connectionStatus: 'ok' | 'error';
  connectionMessage: string;
}

export class ConnectionTester {
  static async performConnectionTests(
    serviceClient: ServiceClient,
    taskInfo: TaskInfo,
    logger: ServiceLogger,
  ): Promise<ConnectionTestResult> {
    const props = taskInfo.data;
    const port = props.port || 443;
    const host = props.host;
    const baseUrl = f5BaseUrl(props);

    // ------------- Step 1: TCP probe -------------
    logger.debug(`Performing TCP probe to ${host}:${port}`, 1);
    const tcpResult = await serviceClient.connTestTCP(host, port);
    const tcpSuccess = UtilityFunctions.isSuccessStatusCode(tcpResult.statusCode);
    const tcpMessage = tcpSuccess
      ? `TCP connection to ${host}:${port} is OK`
      : `TCP connection to ${host}:${port} failed: ${tcpResult.error || tcpResult.message || 'Unknown error'}`;

    if (!tcpSuccess) {
      logger.error(tcpMessage);
      return {
        tcpSuccess: false,
        tcpMessage,
        authSuccess: false,
        authMessage: 'TCP probe failed; skipping login',
        errorCategory: 'network',
        connectionStatus: 'error',
        connectionMessage: tcpMessage,
      };
    }
    logger.debug(tcpMessage, 1);

    // ------------- Step 2: login -------------
    try {
      return await this.login(serviceClient, logger, baseUrl, host, port, props.username, props.password, tcpMessage);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`F5 authentication failed: ${message}`);
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: message,
        errorCategory: 'unknown',
        connectionStatus: 'error',
        connectionMessage: message,
      };
    }
  }

  private static async login(
    serviceClient: ServiceClient,
    logger: ServiceLogger,
    baseUrl: string,
    host: string,
    port: number,
    username: string | undefined,
    password: string | undefined,
    tcpMessage: string,
  ): Promise<ConnectionTestResult> {
    if (!username || !password) {
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: 'Username and password are required',
        errorCategory: 'authentication',
        connectionStatus: 'error',
        connectionMessage: 'Missing credentials',
      };
    }

    const loginUrl = `${baseUrl}/mgmt/shared/authn/login`;
    const loginStarted = Date.now();
    const loginResp = await serviceClient.apiTest(
      loginUrl,
      RequestMethod.POST,
      { 'Content-Type': 'application/json' },
      { username, password, loginProviderName: 'tmos' },
    );
    logger.debug(
      `F5 REST request ${describeRequest(RequestMethod.POST, loginUrl)} [user ${username}, password not logged]`
      + ` -> HTTP ${loginResp.statusCode ?? '-'}${loginResp.error ? `, transport error: ${loginResp.error}` : ''}`
      + `, ${formatDuration(elapsed(loginStarted))}`,
      DEBUG_REQUESTS,
    );

    if (!UtilityFunctions.isSuccessStatusCode(loginResp.statusCode)) {
      const category = this.classifyHttp(loginResp.statusCode);
      const message = `Login failed (${loginResp.statusCode || 'no status'}): ${loginResp.error || loginResp.message || 'Unknown error'}`;
      logger.error(message);
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: message,
        errorCategory: category,
        connectionStatus: 'error',
        connectionMessage: message,
      };
    }

    let body: F5AuthTokenResponse | null = null;
    try {
      body = JSON.parse(String(loginResp.message ?? ''));
    } catch {
      body = null;
    }
    const token = body?.token?.token;
    if (!token) {
      const message = `Login OK but response body did not contain a token (body: ${String(loginResp.message).slice(0, 120)})`;
      logger.error(message);
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: message,
        errorCategory: 'authentication',
        connectionStatus: 'error',
        connectionMessage: message,
      };
    }

    return {
      tcpSuccess: true,
      tcpMessage,
      authSuccess: true,
      authMessage: `Login OK to ${host}:${port}`,
      authHeaders: { 'X-F5-Auth-Token': token },
      tokenSummary: this.maskToken(token),
      connectionStatus: 'ok',
      connectionMessage: 'Successfully authenticated to F5 BIG-IP',
    };
  }

  /**
   * DELETE /mgmt/shared/authz/tokens/{token} to invalidate the token early
   * instead of waiting out its idle timeout. Non-fatal on failure.
   */
  static async logoutToken(
    serviceClient: ServiceClient,
    logger: ServiceLogger,
    baseUrl: string,
    headers: AuthHeaders,
  ): Promise<void> {
    const token = headers?.['X-F5-Auth-Token'];
    if (!token) return;
    try {
      const url = `${baseUrl}/mgmt/shared/authz/tokens/${token}`;
      const started = Date.now();
      const result = await serviceClient.apiTest(url, RequestMethod.DELETE, { 'X-F5-Auth-Token': token });
      logger.debug(
        `F5 REST request ${describeRequest(RequestMethod.DELETE, url, { 'X-F5-Auth-Token': token })} (release auth token)`
        + ` -> HTTP ${result?.statusCode ?? '-'}${result?.error ? `, transport error: ${result.error}` : ''}`
        + `, ${formatDuration(elapsed(started))}`,
        DEBUG_REQUESTS,
      );
      if (!UtilityFunctions.isSuccessStatusCode(result?.statusCode ?? 0)) {
        logger.error(`F5 token invalidation failed (non-fatal): HTTP ${result?.statusCode ?? 'no response'}`);
      }
    } catch (err) {
      logger.error(`F5 token invalidation failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private static classifyHttp(statusCode: number | undefined): ConnectionTestResult['errorCategory'] {
    if (!statusCode) return 'network';
    if (statusCode === 401 || statusCode === 403) return 'authentication';
    return 'unknown';
  }

  private static maskToken(token: string): string {
    if (!token) return '';
    if (token.length <= 12) return `${token.slice(0, 2)}***`;
    return `${token.slice(0, 6)}...${token.slice(-4)}`;
  }
}
