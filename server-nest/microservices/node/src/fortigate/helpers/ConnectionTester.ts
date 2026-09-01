import { ServiceClient } from '../../ts-modules/ServiceClient';
import { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { UtilityFunctions } from '../../ts-modules/UtilityFunctions';
import { RequestMethod } from '@xormon/request/request.builder';
import type { AuthHeaders, TaskInfo } from '../Types';

/**
 * Connection / authentication probe shared by TestTask and FetchTask.
 *
 * Supports two FortiOS auth modes:
 *  - `token`   : Bearer API token (REST API Admin profile). Stateless.
 *  - `session` : POST /logincheck with username + password, capture
 *                APSCOOKIE_* and ccsrftoken_* cookies, attach Cookie + CSRF
 *                header on subsequent calls. MUST POST /logout in caller's
 *                finally block to release the FortiGate admin pool slot.
 *
 * Error classification (per microservice contract):
 *   network          - TCP/TLS/DNS/timeout / 503 device_down
 *   authentication   - 401 / login body status=false
 *   permissions      - 403 or empty results on read-only endpoint
 *   api_compatibility- 404 on system/status, unknown FortiOS version
 *   unknown          - 5xx, malformed JSON
 */
export interface ConnectionTestResult {
  tcpSuccess: boolean;
  tcpMessage: string;
  authSuccess: boolean;
  authMessage: string;
  authMode: 'token' | 'session';
  authHeaders?: AuthHeaders;
  /** Bearer token (token mode) or APSCOOKIE/CSRF concatenation (session mode), for log only. */
  tokenSummary?: string;
  /** Set in session mode so caller can POST /logout in finally. */
  sessionEstablished: boolean;
  errorCategory?: 'network' | 'authentication' | 'permissions' | 'api_compatibility' | 'unknown';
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
    const authMode: 'token' | 'session' = props.authType || 'token';
    const port = props.port || 443;
    const host = props.host;
    const baseUrl = `https://${host}:${port}`;

    // ------------- Step 1: TCP probe -------------
    logger.debug(`Performing TCP probe to ${host}:${port} (auth: ${authMode})`, 1);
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
        authMessage: 'TCP probe failed; skipping authorization test',
        authMode,
        sessionEstablished: false,
        errorCategory: 'network',
        connectionStatus: 'error',
        connectionMessage: tcpMessage,
      };
    }
    logger.debug(tcpMessage, 1);

    // ------------- Step 2: authenticate + status probe -------------
    try {
      if (authMode === 'token') {
        return await this.testTokenMode(serviceClient, logger, baseUrl, host, port, props.apiToken, tcpMessage);
      }
      return await this.testSessionMode(
        serviceClient,
        logger,
        baseUrl,
        host,
        port,
        props.apiUsername,
        props.apiPassword,
        tcpMessage,
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`FortiGate authentication failed: ${message}`);
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: message,
        authMode,
        sessionEstablished: false,
        errorCategory: 'unknown',
        connectionStatus: 'error',
        connectionMessage: message,
      };
    }
  }

  // ------------- Token mode -------------

  private static async testTokenMode(
    serviceClient: ServiceClient,
    logger: ServiceLogger,
    baseUrl: string,
    host: string,
    port: number,
    apiToken: string | undefined,
    tcpMessage: string,
  ): Promise<ConnectionTestResult> {
    if (!apiToken) {
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: 'API token is required in token mode',
        authMode: 'token',
        sessionEstablished: false,
        errorCategory: 'authentication',
        connectionStatus: 'error',
        connectionMessage: 'Missing API token',
      };
    }
    const headers: Record<string, string> = { Authorization: `Bearer ${apiToken}` };
    const statusUrl = `${baseUrl}/api/v2/monitor/system/status`;
    logger.debug(`Probing FortiGate API status: ${statusUrl}`, 2);
    const result = await serviceClient.apiTest(statusUrl, RequestMethod.GET, headers);
    const ok = UtilityFunctions.isSuccessStatusCode(result.statusCode);
    if (!ok) {
      const category = this.classifyHttp(result.statusCode);
      const message = `API authorization failed (${result.statusCode || 'no status'}): ${result.error || result.message || 'Unknown error'}`;
      logger.error(message);
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: message,
        authMode: 'token',
        sessionEstablished: false,
        errorCategory: category,
        connectionStatus: 'error',
        connectionMessage: message,
      };
    }
    const summary = `Token authentication OK to ${host}:${port}`;
    return {
      tcpSuccess: true,
      tcpMessage,
      authSuccess: true,
      authMessage: summary,
      authMode: 'token',
      authHeaders: { Authorization: `Bearer ${apiToken}` },
      tokenSummary: this.maskToken(apiToken),
      sessionEstablished: false,
      connectionStatus: 'ok',
      connectionMessage: 'Successfully authenticated to FortiGate (token mode)',
    };
  }

  // ------------- Session mode -------------

  private static async testSessionMode(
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
        authMessage: 'Username and password are required in session mode',
        authMode: 'session',
        sessionEstablished: false,
        errorCategory: 'authentication',
        connectionStatus: 'error',
        connectionMessage: 'Missing credentials',
      };
    }
    // Login
    const loginUrl = `${baseUrl}/logincheck`;
    const formBody =
      `username=${encodeURIComponent(username)}` +
      `&secretkey=${encodeURIComponent(password)}`;
    logger.debug(`Performing FortiGate session login at ${loginUrl}`, 2);
    const loginResp = await serviceClient.apiTest(
      loginUrl,
      RequestMethod.POST,
      { 'Content-Type': 'application/x-www-form-urlencoded' },
      formBody,
    );
    if (!UtilityFunctions.isSuccessStatusCode(loginResp.statusCode)) {
      const category = this.classifyHttp(loginResp.statusCode);
      const message = `Session login failed (${loginResp.statusCode || 'no status'}): ${loginResp.error || loginResp.message || 'Unknown error'}`;
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: message,
        authMode: 'session',
        sessionEstablished: false,
        errorCategory: category,
        connectionStatus: 'error',
        connectionMessage: message,
      };
    }
    // FortiGate `/logincheck` plaintext response semantics (FortiOS 7.x):
    //   ret=0 -> bad credentials
    //   ret=1 -> login OK
    //   ret=2 -> login OK but password must be changed (default factory pwd
    //            or expired). Cookies are issued, API works but user should
    //            rotate the password.
    //   ret=3 -> login OK but missing 2FA token (cookies are not yet usable)
    //   ret=4 -> login OK but disclaimer must be accepted
    // Anything else we treat as failure to be safe.
    const body = String(loginResp.message ?? '').trim();
    const retMatch = body.match(/ret\s*=\s*(\d+)/);
    const retCode = retMatch ? parseInt(retMatch[1], 10) : NaN;
    const isOk = retCode === 1 || retCode === 2;
    const needsPwdChange = retCode === 2;

    if (!isOk) {
      let reason: string;
      switch (retCode) {
        case 0:  reason = 'invalid username or password'; break;
        case 3:  reason = 'two-factor authentication is required (not supported in session mode)'; break;
        case 4:  reason = 'admin must accept disclaimer in WebUI before API can be used'; break;
        default: reason = `unexpected ret code (body: ${body.slice(0, 80)})`;
      }
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: `Session login rejected by FortiGate: ${reason}`,
        authMode: 'session',
        sessionEstablished: false,
        errorCategory: 'authentication',
        connectionStatus: 'error',
        connectionMessage: reason,
      };
    }
    if (needsPwdChange) {
      logger.error(
        'FortiGate session login OK but password change is required (ret=2). ' +
        'Login with the default factory password works for one session; rotate the admin password ASAP.',
      );
    }

    // Parse cookies from Set-Cookie. Server lib delivers either Map-like
    // headers or a string array; normalize to string[].
    const cookies = this.collectSetCookies(loginResp);
    const apsCookie = this.findCookie(cookies, /^APSCOOKIE_/);
    const csrfPair = this.findCookie(cookies, /^ccsrftoken_/);
    const csrfToken = csrfPair?.value;
    if (!apsCookie || !csrfToken) {
      const message = `Session login OK but missing APSCOOKIE / ccsrftoken (got ${cookies.length} Set-Cookie headers)`;
      logger.error(message);
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: message,
        authMode: 'session',
        sessionEstablished: false,
        errorCategory: 'authentication',
        connectionStatus: 'error',
        connectionMessage: message,
      };
    }
    const cookieHeader = [apsCookie, csrfPair].map(c => `${c!.name}=${c!.value}`).join('; ');
    const sessionHeaders: AuthHeaders = {
      Cookie: cookieHeader,
      'X-CSRFTOKEN': csrfToken,
    };

    // Probe status endpoint to confirm scope.
    const statusUrl = `${baseUrl}/api/v2/monitor/system/status`;
    const statusResp = await serviceClient.apiTest(statusUrl, RequestMethod.GET, {
      Cookie: sessionHeaders.Cookie!,
      'X-CSRFTOKEN': sessionHeaders['X-CSRFTOKEN']!,
    });
    if (!UtilityFunctions.isSuccessStatusCode(statusResp.statusCode)) {
      const category = this.classifyHttp(statusResp.statusCode);
      const message = `Status probe failed after session login (${statusResp.statusCode}): ${statusResp.error || statusResp.message || 'Unknown error'}`;
      return {
        tcpSuccess: true,
        tcpMessage,
        authSuccess: false,
        authMessage: message,
        authMode: 'session',
        // Session was actually opened; caller may still need to logout.
        sessionEstablished: true,
        authHeaders: sessionHeaders,
        errorCategory: category,
        connectionStatus: 'error',
        connectionMessage: message,
      };
    }
    return {
      tcpSuccess: true,
      tcpMessage,
      authSuccess: true,
      authMessage: `Session authentication OK to ${host}:${port}`,
      authMode: 'session',
      authHeaders: sessionHeaders,
      tokenSummary: `csrf:${this.maskToken(csrfToken)}`,
      sessionEstablished: true,
      connectionStatus: 'ok',
      connectionMessage: 'Successfully authenticated to FortiGate (session mode)',
    };
  }

  /**
   * POST /logout for session mode; idempotent. Used by FetchTask `finally`
   * block to release admin pool slots. Token mode never needs this.
   */
  static async logoutSession(
    serviceClient: ServiceClient,
    logger: ServiceLogger,
    baseUrl: string,
    headers: AuthHeaders,
  ): Promise<void> {
    if (!headers?.Cookie) return;
    try {
      logger.debug('Posting FortiGate /logout to release admin session', 2);
      await serviceClient.apiTest(`${baseUrl}/logout`, RequestMethod.POST, {
        Cookie: headers.Cookie,
        ...(headers['X-CSRFTOKEN'] ? { 'X-CSRFTOKEN': headers['X-CSRFTOKEN'] } : {}),
      });
    } catch (err) {
      logger.error(
        `FortiGate /logout failed (non-fatal): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  // ------------- Internal helpers -------------

  private static classifyHttp(
    statusCode: number | undefined,
  ): ConnectionTestResult['errorCategory'] {
    if (!statusCode) return 'network';
    if (statusCode === 401) return 'authentication';
    if (statusCode === 403) return 'permissions';
    if (statusCode === 404) return 'api_compatibility';
    if (statusCode === 503) return 'network';
    if (statusCode >= 500) return 'unknown';
    return 'unknown';
  }

  private static maskToken(token: string): string {
    if (!token) return '';
    if (token.length <= 12) return `${token.slice(0, 2)}***`;
    return `${token.slice(0, 6)}...${token.slice(-4)}`;
  }

  /**
   * Pull `Set-Cookie` headers out of the apiTest response. The
   * NetworkTestingService surface varies between revisions: it can return
   * `data.headers['set-cookie']`, `setCookie`, or fold them into
   * `result.message` for FortiGate redirects. Cover all three shapes.
   */
  private static collectSetCookies(result: unknown): string[] {
    const out: string[] = [];
    const r = result as { data?: Record<string, unknown>; headers?: Record<string, unknown>; setCookie?: unknown };
    const candidates: unknown[] = [];
    if (r?.data) {
      candidates.push((r.data as Record<string, unknown>)['set-cookie']);
      candidates.push((r.data as Record<string, unknown>)['setCookie']);
      candidates.push((r.data as Record<string, unknown>)['headers']);
    }
    if (r?.headers) candidates.push((r.headers as Record<string, unknown>)['set-cookie']);
    if (r?.setCookie) candidates.push(r.setCookie);

    for (const candidate of candidates) {
      if (!candidate) continue;
      if (Array.isArray(candidate)) {
        for (const c of candidate) {
          if (typeof c === 'string') out.push(c);
        }
      } else if (typeof candidate === 'string') {
        // Header foldings sometimes pack many cookies in one string.
        out.push(...candidate.split(/,(?=\s*\w+_?\w+=)/));
      } else if (typeof candidate === 'object') {
        const entry = (candidate as Record<string, unknown>)['set-cookie'];
        if (Array.isArray(entry)) {
          for (const c of entry) if (typeof c === 'string') out.push(c);
        }
      }
    }
    return out;
  }

  private static findCookie(
    cookies: string[],
    namePattern: RegExp,
  ): { name: string; value: string } | undefined {
    for (const raw of cookies) {
      const first = raw.split(';')[0]?.trim();
      if (!first) continue;
      const eq = first.indexOf('=');
      if (eq <= 0) continue;
      const name = first.slice(0, eq);
      const value = first.slice(eq + 1);
      if (namePattern.test(name)) {
        return { name, value };
      }
    }
    return undefined;
  }
}
