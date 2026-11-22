import { ServiceLogger } from '../../ts-modules/ServiceLogger';
import { TruenasWsClient } from '../TruenasWsClient';
import { TruenasApiHandler } from '../handlers/TruenasApiHandler';
import { TruenasRestApi } from '../handlers/TruenasRestApi';
import type { ITruenasApi } from '../handlers/ITruenasApi';
import type { TruenasProps } from '../Types';

export interface TruenasApiConnection {
  api: ITruenasApi;
  method: 'rest' | 'websocket';
  close: () => void;
}

export type TruenasAuthMode = 'api_key' | 'credentials';

export interface TruenasCreds {
  mode: TruenasAuthMode;
  username?: string;
  apiKey?: string;
  password?: string;
  /** Set when the configured mode held no secret and the other one was used instead. */
  fallbackFrom?: TruenasAuthMode;
}

/**
 * Picks the credentials for the configured authentication mode.
 * In 'credentials' mode a stored API key is deliberately left out: both transports prefer
 * a key over a password, so passing it along would let a stale key keep overriding the
 * password the user just entered.
 * Configs written before authType existed have it unset — keep the historical precedence
 * (key wins when present) so those devices carry on authenticating the same way.
 * An empty secret is no credential at all, so the other mode is used instead when it has
 * one (reported via `fallbackFrom`). This cannot bring the stale-key problem back: it only
 * fires when the configured mode has nothing to send and the login would fail outright.
 * It covers a config whose apiKey was stored as an empty string before authType existed —
 * the form reads that as key mode, this resolver would not.
 */
export function resolveTruenasCreds(data: TruenasProps): TruenasCreds {
  const usable = (mode: TruenasAuthMode) => mode === 'api_key'
    ? !!data.apiKey
    : !!(data.apiUsername && data.apiPassword);

  const configured: TruenasAuthMode = data.authType || (data.apiKey ? 'api_key' : 'credentials');
  const other: TruenasAuthMode = configured === 'api_key' ? 'credentials' : 'api_key';
  const mode = (!usable(configured) && usable(other)) ? other : configured;

  // api_key mode is key-only — a username left over from an earlier password setup is
  // deliberately dropped so it cannot interfere (see TruenasWsClient.login).
  const creds: TruenasCreds = mode === 'api_key'
    ? { mode, apiKey: data.apiKey }
    : { mode, username: data.apiUsername, password: data.apiPassword };
  if (mode !== configured) {
    creds.fallbackFrom = configured;
  }
  return creds;
}

/** Human-readable mode name for test sections and log lines. */
export function truenasAuthModeLabel(mode: TruenasAuthMode): string {
  return mode === 'api_key' ? 'API key' : 'username/password';
}

/**
 * Opens a connected TrueNAS API per the device's apiType:
 *   'websocket' -> JSON-RPC over WebSocket (25.04+/26) — the default
 *   'rest'      -> REST v2.0 (old Core / < 25.04)
 *   'auto'      -> try WebSocket, fall back to REST (covers old Core)
 * `preferred` (the method that worked last fetch, cached in service_data) reorders
 * the auto attempt so e.g. an old Core box doesn't retry WebSocket every fetch. That
 * cache is also why 'auto' is not the default: once a box answers over REST it is
 * tried first on every later fetch, so one WebSocket hiccup pins the device to the
 * transport that cannot read /proc and /sys, and nothing flips it back while REST
 * keeps answering.
 * Throws if neither method can connect/authenticate.
 */
export async function createTruenasApi(
  data: TruenasProps,
  logger: ServiceLogger,
  preferred?: 'rest' | 'websocket'
): Promise<TruenasApiConnection> {
  // Unset in configs written before apiType existed — default to the safe transport.
  const apiType = data.apiType ?? 'websocket';
  // apiPort may be unset in legacy configs — default from proto, like the Perl MS.
  const port = data.apiPort || (data.proto === 'http' ? 80 : 443);
  const creds = resolveTruenasCreds(data);

  if (creds.fallbackFrom) {
    logger.error(`Configured ${truenasAuthModeLabel(creds.fallbackFrom)} authentication has no credential stored`
      + ` — falling back to ${truenasAuthModeLabel(creds.mode)}. Fix the device configuration.`);
  }
  // TrueNAS revokes an API key that reaches it over a plain connection, so sending one over
  // http/ws would both leak the key and burn it. Refuse instead, with a fixable message.
  if (creds.mode === 'api_key' && data.proto === 'http') {
    throw new Error('API key authentication requires https — TrueNAS revokes keys sent over plain http/ws.'
      + ' Switch the device to https, or use username/password.');
  }

  const openWs = async (): Promise<TruenasApiConnection> => {
    const ws = new TruenasWsClient({ host: data.apiHost, port, proto: data.proto, logger });
    await ws.connect();
    let ok: boolean;
    try {
      ok = await ws.login(creds);
    } catch (e) {
      // login rejects on a JSON-RPC error, a call timeout or missing credentials. Nothing
      // else closes the socket on that path — the 'close' handler only drains pending calls
      // — so without this the connection leaks a file descriptor on every failed fetch.
      ws.close();
      throw e;
    }
    if (!ok) {
      ws.close();
      throw new Error('WebSocket authentication failed');
    }
    return { api: new TruenasApiHandler(ws), method: 'websocket', close: () => ws.close() };
  };

  const openRest = async (): Promise<TruenasApiConnection> => {
    const rest = new TruenasRestApi({
      host: data.apiHost,
      port,
      proto: data.proto,
      apiKey: creds.apiKey,
      username: creds.username,
      password: creds.password,
      logger,
    });
    try {
      const ok = await rest.ping();
      if (!ok) throw new Error('REST connection failed');
    } catch (e) {
      rest.destroy();
      throw e;
    }
    return { api: rest, method: 'rest', close: () => rest.destroy() };
  };

  if (apiType === 'rest') return openRest();
  if (apiType === 'websocket') return openWs();

  // auto: try the previously successful method first, default WebSocket → REST
  const [first, second] = preferred === 'rest' ? [openRest, openWs] : [openWs, openRest];
  const [firstName, secondName] = preferred === 'rest' ? ['REST', 'WebSocket'] : ['WebSocket', 'REST'];
  try {
    return await first();
  } catch (e) {
    logger.debug(`${firstName} unavailable (${(e as Error).message}); trying ${secondName}`, 1);
    try {
      return await second();
    } catch (e2) {
      // Both transports failed — surface both reasons so the actual cause (unreachable
      // host, bad credentials, TLS, wrong port) is readable from a single log line.
      throw new Error(`both API methods failed — ${firstName}: ${(e as Error).message}; ${secondName}: ${(e2 as Error).message}`);
    }
  }
}
