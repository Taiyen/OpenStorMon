import WebSocket from 'ws';
import * as http from 'http';
import * as https from 'https';
import { ServiceLogger } from '../ts-modules/ServiceLogger';

/**
 * Minimal JSON-RPC 2.0 over WebSocket client for the TrueNAS API.
 *
 * Endpoint:  wss://<host>[:port]/api/current
 * Protocol:  { "jsonrpc": "2.0", "id": <n>, "method": "...", "params": [...] }
 *            responses are correlated back by `id`. Batch requests are NOT supported.
 * Auth:      auth.login_ex PASSWORD_PLAIN for username/password, auth.login_with_api_key
 *            for an API key (key only, no username), per device authType.
 *
 * Verified against a live TrueNAS 25.10.4 box.
 */

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface TruenasWsClientOptions {
  host: string;
  port?: number;
  proto?: 'http' | 'https';
  /** Ignore self-signed / untrusted certs (TrueNAS default). */
  insecure?: boolean;
  callTimeoutMs?: number;
  logger?: ServiceLogger;
}

export class TruenasWsClient {
  private ws?: WebSocket;
  private nextId = 0;
  private readonly pending = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: unknown) => void; timer: NodeJS.Timeout; method: string }
  >();
  private readonly opts: Required<Omit<TruenasWsClientOptions, 'logger'>>;
  private readonly logger?: ServiceLogger;
  /** Short-lived download auth token, reused across files within a fetch (regenerated near expiry). */
  private downloadToken?: { token: string; exp: number };

  constructor(o: TruenasWsClientOptions) {
    this.opts = {
      host: o.host,
      port: o.port ?? (o.proto === 'http' ? 80 : 443),
      proto: o.proto ?? 'https',
      insecure: o.insecure ?? true,
      callTimeoutMs: o.callTimeoutMs ?? 30000,
    };
    this.logger = o.logger;
  }

  get url(): string {
    const scheme = this.opts.proto === 'http' ? 'ws' : 'wss';
    return `${scheme}://${this.opts.host}:${this.opts.port}/api/current`;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url, {
        rejectUnauthorized: !this.opts.insecure,
        // Fail fast on unresponsive hosts instead of hanging the whole fetch.
        handshakeTimeout: 15000,
      });
      this.ws.on('open', () => {
        this.logger?.debug(`WS connected: ${this.url}`, 1);
        resolve();
      });
      this.ws.on('message', (buf: WebSocket.RawData) => this.onMessage(buf));
      this.ws.on('error', (err: Error) => {
        this.logger?.error(`WS error (${this.url}): ${err.message}`);
        reject(err);
      });
      this.ws.on('close', (code: number, reason: Buffer) => {
        const detail = `code ${code}${reason?.length ? ` ${reason.toString()}` : ''}`;
        if (this.pending.size) {
          this.logger?.error(`WS closed (${detail}) with ${this.pending.size} request(s) in flight: ${[...this.pending.values()].map(p => p.method).join(', ')}`);
        }
        for (const [, p] of this.pending) {
          clearTimeout(p.timer);
          p.reject(new Error(`WebSocket closed (${detail}) before response to ${p.method}`));
        }
        this.pending.clear();
      });
    });
  }

  private onMessage(buf: WebSocket.RawData): void {
    let msg: any;
    try {
      msg = JSON.parse(buf.toString());
    } catch {
      this.logger?.debug(`WS non-JSON frame: ${buf.toString().slice(0, 200)}`, 2);
      return;
    }
    if (msg && msg.id != null && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) {
        const e = msg.error as JsonRpcError;
        const detail = `${e?.message ?? 'unknown error'}${e?.code != null ? ` (code ${e.code})` : ''}`;
        this.logger?.debug(`JSON-RPC ${p.method} error: ${detail}`, 1);
        p.reject(Object.assign(new Error(`JSON-RPC ${p.method} failed: ${detail}`), { code: e?.code, data: e?.data, method: p.method }));
      } else p.resolve(msg.result);
    }
    // else: server notification/event — ignored for polling use case
  }

  /** Call a JSON-RPC method and resolve with its `result`. */
  call<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error(`WebSocket not connected (cannot call ${method})`));
    }
    const id = ++this.nextId;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.logger?.error(`JSON-RPC timeout for ${method} after ${this.opts.callTimeoutMs}ms`);
        reject(new Error(`JSON-RPC timeout for ${method} after ${this.opts.callTimeoutMs}ms`));
      }, this.opts.callTimeoutMs);
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer, method });
      try {
        this.ws!.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
      } catch (err) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(new Error(`JSON-RPC send failed for ${method}: ${(err as Error).message}`));
      }
    });
  }

  /**
   * Authenticate the session.
   * Uses the API key when one is passed, otherwise username/password. Which of the two the
   * caller hands over follows the device's authType — see resolveTruenasCreds().
   * A password goes through auth.login_ex, an API key through auth.login_with_api_key.
   */
  async login(creds: {
    apiKey?: string;
    username?: string;
    password?: string;
  }): Promise<boolean> {
    // API key auth is key-only: auth.login_with_api_key takes the key alone and resolves the
    // owner from it, so the device form does not ask for a username in that mode.
    // auth.login_ex / API_KEY_PLAIN is not used here on purpose — its model declares
    // `username: str` with no default and the name has to match the key's owner, which is a
    // second thing to get wrong for no benefit while both send the key in plaintext over TLS.
    // Still present with no deprecation marker as of v28_0_0. If TrueNAS ever drops it (or
    // makes SCRAM-SHA-512 mandatory, 26+), bring back API_KEY_PLAIN and a username field.
    // Returns a plain bool, not a response_type envelope.
    if (creds.apiKey) {
      const ok = await this.call<boolean>('auth.login_with_api_key', [creds.apiKey]);
      if (ok) {
        this.logger?.info('Authenticated via API key (auth.login_with_api_key)');
      } else {
        this.logger?.error('Authentication failed (auth.login_with_api_key): key rejected');
      }
      return !!ok;
    }

    let params: unknown[];
    if (creds.username && creds.password != null) {
      params = [{ mechanism: 'PASSWORD_PLAIN', username: creds.username, password: creds.password }];
    } else {
      throw new Error('No credentials provided (apiKey or username/password required)');
    }

    const res = await this.call<{ response_type?: string }>('auth.login_ex', params);
    const ok = !!res && res.response_type === 'SUCCESS';
    if (ok) {
      // Which credential actually got used is not otherwise visible anywhere: on success the
      // transport looks identical for both mechanisms, which makes "is the API key working?"
      // impossible to answer from the logs. The mechanism alone is enough — no account name.
      this.logger?.info('Authenticated via PASSWORD_PLAIN');
    } else {
      // OTP_REQUIRED / AUTH_ERR / EXPIRED etc. — surface the reason so a bad key/password
      // or 2FA-enabled account is obvious from the log.
      this.logger?.error(`Authentication failed (PASSWORD_PLAIN): response_type=${res?.response_type ?? 'none'}`);
    }
    return ok;
  }

  /**
   * Read a virtual file's content over the WebSocket transport.
   * `filesystem.get` is a download job (no inline result), so we kick it off via `core.download`
   * — which returns `[job_id, "/_download/<id>?auth_token=..."]` — and stream that URL over HTTPS
   * with a short-lived auth token cookie. Used for /proc & /sys stats (ZFS arcstats, SCST counters).
   */
  async downloadFile(path: string): Promise<string | null> {
    try {
      const dl = await this.call<[number, string]>('core.download', [
        'filesystem.get',
        [path],
        path.replace(/\W+/g, '_'),
      ]);
      if (!Array.isArray(dl) || !dl[1]) return null;
      const token = await this.getDownloadToken();
      const url = `${this.opts.proto}://${this.opts.host}:${this.opts.port}${dl[1]}`;
      return await this.httpGet(url, token);
    } catch (err) {
      this.logger?.debug(`downloadFile ${path} failed: ${(err as Error).message}`, 2);
      return null;
    }
  }

  /** Reuse a download token across files in one fetch; regenerate when within 10s of expiry. */
  private async getDownloadToken(): Promise<string> {
    const now = Date.now();
    if (this.downloadToken && this.downloadToken.exp - now > 10000) return this.downloadToken.token;
    const ttl = 120;
    const token = await this.call<string>('auth.generate_token', [ttl]);
    this.downloadToken = { token, exp: now + ttl * 1000 };
    return token;
  }

  private httpGet(url: string, token: string): Promise<string | null> {
    const lib = url.startsWith('https') ? https : http;
    return new Promise(resolve => {
      const req = lib.get(
        url,
        { rejectUnauthorized: !this.opts.insecure, headers: { Cookie: `token=${token}` }, timeout: this.opts.callTimeoutMs },
        res => {
          const chunks: Buffer[] = [];
          res.on('data', c => chunks.push(c as Buffer));
          res.on('end', () => {
            const code = res.statusCode ?? 0;
            resolve(code >= 200 && code < 300 ? Buffer.concat(chunks).toString('utf8') : null);
          });
        }
      );
      req.on('error', () => resolve(null));
      req.on('timeout', () => req.destroy());
    });
  }

  close(): void {
    try {
      this.ws?.close();
    } catch {
      /* ignore */
    }
  }
}
