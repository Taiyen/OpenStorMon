import { parseString } from 'xml2js';
import { RequestBuilder, RequestMethod } from "@xormon/request/request.builder";
import { PROTO } from "@dto/hostcfgs/hostcfgData.types";
import { ServiceLogger } from "../../ts-modules/ServiceLogger";
import { UtilityFunctions } from "../../ts-modules/UtilityFunctions";
import { DEBUG_BODIES, DEBUG_REQUESTS, bodyText, describeRequest, elapsed, formatBytes, formatDuration } from "./DebugLog";
import { extractText } from "./JunosXml";

/** Junos RPC arguments: `true` = flag without a value (e.g. extensive), string = name=value. */
export type RpcParams = Record<string, string | boolean>;

/** Connection settings of the device's hostcfg used for the Junos REST API. */
export interface JunosConnectionProps {
  apiHost: string;
  apiPort: number;
  apiUsername: string;
  apiPassword: string;
  proto: string;
}

export interface RpcResponse {
  statusCode?: number;
  body?: any;
}

/**
 * Junos REST API client shared by FetchTask and TestTask — one HTTP stack and
 * one reply check, so the connection test fails exactly where the fetch would.
 * GET <proto>://<host>:<port>/rpc/<procedure>[?params], HTTP Basic Auth, format
 * negotiated via the Accept header (see juniper/test/CLAUDE.md for the mock
 * server built against the same contract).
 */
export class JunosRpcClient {
  /** Requests made so far, for the fetch's collection summary. */
  readonly stats = { requests: 0, bytes: 0, skipped: [] as string[] };

  constructor(private readonly props: JunosConnectionProps, private readonly logger: ServiceLogger) { }

  /**
   * An RPC reply, parsed and checked: throws with the real cause (network
   * error, HTTP status, unparseable body, Junos <rpc-error>).
   */
  async fetch(procedure: string, format: 'xml' | 'json' = 'xml', params: RpcParams = {}): Promise<any> {
    let response: RpcResponse;
    try {
      response = await this.request(procedure, format, params);
    } catch (error) {
      throw new Error(`${procedure}: request failed: ${error?.error?.message ?? error?.message ?? error}`);
    }
    return this.parseReply(procedure, response, format);
  }

  /**
   * Parses and checks a reply returned by request(): throws on an unparseable
   * body, a Junos <rpc-error> or a non-2xx HTTP status.
   */
  async parseReply(procedure: string, response: RpcResponse, format: 'xml' | 'json' = 'xml'): Promise<any> {
    let data;
    try {
      data = format === 'json' ? JSON.parse(response.body) : await this.parseXml(response.body);
    } catch (error) {
      data = undefined;
      if (UtilityFunctions.isSuccessStatusCode(response.statusCode ?? 0)) {
        const reason = String(error?.message ?? error).replace(/\s+/g, ' ').trim();
        throw new Error(`${procedure}: invalid ${format.toUpperCase()} reply: ${reason}`);
      }
    }

    const rpcError = format === 'xml' ? this.rpcErrorMessage(data) : undefined;
    if (rpcError) {
      throw new Error(`${procedure}: ${rpcError}${response.statusCode ? ` (HTTP ${response.statusCode})` : ''}`);
    }
    if (!UtilityFunctions.isSuccessStatusCode(response.statusCode ?? 0)) {
      const body = String(response.body ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
      throw new Error(`${procedure}: HTTP ${response.statusCode ?? 'unknown'}${body ? `: ${body}` : ''}`);
    }
    return data;
  }

  /**
   * Raw GET /rpc/<procedure>[?params]; rejects only on network-level failures (HTTP error codes resolve).
   * RPC arguments go in the query string as `name[=value]` (Junos REST API
   * "Submitting a GET Request"), e.g. ?interface-name=ge-0/0/0; a flag
   * argument (`true`) is sent bare, e.g. ?extensive.
   */
  async request(procedure: string, format: 'xml' | 'json' = 'xml', params: RpcParams = {}): Promise<RpcResponse> {
    const props = this.props;
    const proto = props.proto === 'https' ? PROTO.HTTPS : PROTO.HTTP;
    // '/' is legal in a query string; keep it literal for interface names like ge-0/0/0.
    const encode = (part: string) => encodeURIComponent(part).replace(/%2F/gi, '/');
    const query = Object.entries(params)
      .filter(([, value]) => value !== false)
      .map(([name, value]) => value === true ? encode(name) : `${encode(name)}=${encode(String(value))}`)
      .join('&');
    const url = `${props.proto}://${props.apiHost}:${props.apiPort}/rpc/${procedure}${query ? `?${query}` : ''}`;
    const basicAuth = Buffer.from(`${props.apiUsername}:${props.apiPassword}`).toString('base64');
    const headers = {
      Authorization: `Basic ${basicAuth}`,
      Accept: format === 'json' ? 'application/json' : 'application/xml',
    };

    // debug=1: one line per request (Authorization masked); debug=2: + the raw response body.
    const request = describeRequest('GET', url, headers);
    const started = Date.now();
    this.stats.requests++;
    try {
      const response = await RequestBuilder.simpleRequest({
        protocol: proto,
        url,
        method: RequestMethod.GET,
        timeout: 30000,
        headers,
      });
      const body = bodyText(response.body);
      this.stats.bytes += Buffer.byteLength(body);
      this.logger.debug(`Junos REST request ${request} -> HTTP ${response.statusCode ?? '-'}, `
        + `${formatBytes(Buffer.byteLength(body))}, ${formatDuration(elapsed(started))}`, DEBUG_REQUESTS);
      this.logger.debug(`Junos REST ${procedure} response: ${body}`, DEBUG_BODIES);
      return response;
    } catch (error) {
      this.logger.debug(`Junos REST request ${request} -> no response (${error?.error?.message ?? error?.message ?? error}), `
        + `${formatDuration(elapsed(started))}`, DEBUG_REQUESTS);
      throw error;
    }
  }

  /**
   * Connection probe: one cheap RPC that must come back with HTTP 2xx
   * (401/403 = bad credentials). The reply is returned for reuse, so callers
   * don't request get-software-information a second time.
   */
  async testConnection(): Promise<{ ok: boolean; message: string; response?: RpcResponse; }> {
    const target = `${this.props.apiHost}:${this.props.apiPort}`;
    try {
      const response = await this.request('get-software-information');
      const code = response.statusCode ?? 0;
      if (code >= 200 && code < 300) {
        return { ok: true, message: `Connected to Junos REST API at ${target}`, response };
      }
      if (code === 401 || code === 403) {
        return { ok: false, message: `Authentication to Junos REST API at ${target} failed (HTTP ${code})`, response };
      }
      return { ok: false, message: `Junos REST API at ${target} returned HTTP ${code}`, response };
    } catch (error) {
      const reason = error?.error?.message ?? error?.message ?? String(error);
      return { ok: false, message: `Failed to connect to Junos REST API at ${target}: ${reason}` };
    }
  }

  /**
   * Error text of a Junos <rpc-error> (root element, as the REST API returns
   * it with an HTTP error status, or inside <rpc-reply>), or undefined when
   * there is none. error-severity "warning" doesn't count as a failure.
   */
  private rpcErrorMessage(data: any): string | undefined {
    const errors: any[] = [
      ...(data?.['rpc-error'] ? [data['rpc-error']] : []),
      ...(data?.['rpc-reply']?.['rpc-error'] ?? []),
    ];
    const messages = errors
      .filter(e => String(extractText(e?.['error-severity']?.[0]) ?? 'error').toLowerCase() !== 'warning')
      .map(e => {
        const message = extractText(e?.['error-message']?.[0]) ?? 'unknown error';
        const badElement = extractText(e?.['error-info']?.[0]?.['bad-element']?.[0]);
        return `rpc-error: ${message}${badElement ? ` (bad element: ${badElement})` : ''}`;
      });
    return messages.length ? messages.join('; ') : undefined;
  }

  private async parseXml(xmlString: string) {
    return await new Promise((resolve, reject) => parseString(xmlString, (err, jsonData) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(jsonData);
    }));
  }
}
