import { OTEL_ENCODING } from '@xormon/common/constants/otel.constants';
import { ITestSection } from '@xormon/common/microserviceResponse.dto';
import { OtelPlatform } from '@xormon/common/otel.dto';
import { escapeHtml } from '@xormon/common/util/util';
import { PROTO } from '@xormon/common/hostcfgs/hostcfgData.types';
import { RequestBuilder, RequestMethod, RequestResponse } from '@xormon/request/request.builder';
import { lookup } from 'dns/promises';
import { isIP, Socket } from 'net';
import { connect as tlsConnect, PeerCertificate } from 'tls';
import { OtelPlatforms } from './OtelPlatforms';

/**
 * Checks a destination step by step the way the exporter reaches it: DNS, TCP, TLS, then an empty OTLP export.
 * Each step stops the test on failure, so the last section names the cause.
 */
export class OtelConnectionTest {
  private static readonly TIMEOUT_MS = 10000;
  private static readonly BODY_PREVIEW = 500;

  static async run(platform: OtelPlatform, endpoint: string, headers: Record<string, string>, hasToken: boolean): Promise<ITestSection[]> {
    const sections: ITestSection[] = [];

    let url: URL;
    try {
      url = new URL(OtelPlatforms.resolveEndpoint(platform, endpoint));
    } catch {
      url = undefined;
    }
    if (!url || !['http:', 'https:'].includes(url.protocol) || !url.hostname) {
      sections.push({ label: 'Endpoint', success: false, text: `'${escapeHtml(endpoint)}' is not a valid http:// or https:// URL` });
      return sections;
    }
    sections.push({ label: 'Endpoint', success: true, text: `Metrics are sent to ${escapeHtml(url.href)}` });

    // URL keeps IPv6 literals in brackets
    const host = url.hostname.replace(/^\[(.*)\]$/, '$1');
    const port = +url.port || (url.protocol === 'https:' ? 443 : 80);

    let address = host;
    if (!isIP(host)) {
      try {
        const addresses = await lookup(host, { all: true });
        address = addresses[0].address;
        sections.push({ label: 'DNS resolution', success: true, text: `${escapeHtml(host)} resolves to ${addresses.map(a => a.address).join(', ')}` });
      } catch (e) {
        sections.push({ label: 'DNS resolution', success: false, text: `Cannot resolve ${escapeHtml(host)}: ${escapeHtml(e.code ?? e.message)}` });
        return sections;
      }
    }

    try {
      await this.tcp(address, port);
      sections.push({ label: 'TCP connection', success: true, text: `Port ${port} on ${escapeHtml(address)} is reachable` });
    } catch (e) {
      sections.push({ label: 'TCP connection', success: false, text: `Cannot connect to ${escapeHtml(address)}:${port}: ${escapeHtml(e.code ?? e.message)}` });
      return sections;
    }

    if (url.protocol === 'https:') {
      try {
        const cert = await this.tls(host, address, port);
        sections.push({
          label: 'TLS certificate',
          success: true,
          text: `Issued to ${escapeHtml(cert.subject?.CN ?? '?')} by ${escapeHtml(cert.issuer?.CN ?? cert.issuer?.O ?? '?')}, valid until ${escapeHtml(cert.valid_to)}`,
        });
      } catch (e) {
        sections.push({ label: 'TLS certificate', success: false, text: `TLS handshake failed: ${escapeHtml(e.code ?? e.message)}` });
        return sections;
      }
    }

    sections.push(await this.export(platform, url, headers, hasToken));
    return sections;
  }

  private static tcp(host: string, port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const socket = new Socket();
      socket.setTimeout(this.TIMEOUT_MS, () => {
        socket.destroy();
        reject(new Error(`timed out after ${this.TIMEOUT_MS / 1000} s`));
      });
      socket.once('error', e => {
        socket.destroy();
        reject(e);
      });
      socket.connect(port, host, () => {
        socket.end();
        resolve();
      });
    });
  }

  private static tls(host: string, address: string, port: number): Promise<PeerCertificate> {
    return new Promise((resolve, reject) => {
      const socket = tlsConnect({ host: address, port, servername: isIP(host) ? undefined : host, timeout: this.TIMEOUT_MS }, () => {
        const cert = socket.getPeerCertificate();
        socket.end();
        resolve(cert);
      });
      socket.once('timeout', () => {
        socket.destroy();
        reject(new Error(`timed out after ${this.TIMEOUT_MS / 1000} s`));
      });
      socket.once('error', e => {
        socket.destroy();
        reject(e);
      });
    });
  }

  /** An empty ExportMetricsServiceRequest is valid OTLP, so the receiver checks auth and path without storing anything */
  private static async export(platform: OtelPlatform, url: URL, headers: Record<string, string>, hasToken: boolean): Promise<ITestSection> {
    const label = 'OTLP export';
    const { encoding, authHeader } = OtelPlatforms.quirks(platform);
    const protobuf = encoding === OTEL_ENCODING.protobuf;

    let response: RequestResponse;
    try {
      response = await RequestBuilder.simpleRequest({
        url: url.href,
        protocol: url.protocol === 'https:' ? PROTO.HTTPS : PROTO.HTTP,
        method: RequestMethod.POST,
        headers: { ...headers, 'Content-Type': protobuf ? 'application/x-protobuf' : 'application/json' },
        body: protobuf ? undefined : JSON.stringify({ resourceMetrics: [] }),
        timeout: this.TIMEOUT_MS,
      });
    } catch (e) {
      const error = (e as RequestResponse)?.error ?? e;
      return { label, success: false, text: `Request failed: ${escapeHtml(error?.code ?? error?.message ?? error)}` };
    }

    const status = response.statusCode;
    const body = response.body?.trim() ? `\nResponse: ${escapeHtml(response.body.trim().slice(0, this.BODY_PREVIEW))}` : '';

    if (status >= 200 && status < 300) {
      return { label, success: true, text: `The destination accepted a test export (HTTP ${status})` };
    }
    if (status === 401 || status === 403) {
      const hint = hasToken
        ? `Check the API token, ${escapeHtml(OtelPlatforms.get(platform)?.label ?? platform)} expects it in the '${escapeHtml(authHeader)}' header`
        : 'No API token is set';
      return { label, success: false, text: `Authentication rejected (HTTP ${status}). ${hint}${body}` };
    }
    if (status === 404 || status === 405) {
      return { label, success: false, text: `The URL is not an OTLP metrics endpoint (HTTP ${status}), check the path ${escapeHtml(url.pathname)}${body}` };
    }
    if (status === 415) {
      return { label, success: false, text: `The destination rejected the ${encoding} encoding (HTTP 415)${body}` };
    }
    if (status >= 300 && status < 400) {
      return { label, success: false, text: `Redirected (HTTP ${status}) to ${escapeHtml(response.headers?.location ?? '?')}, use the final URL as the endpoint${body}` };
    }
    // the receiver got past auth and routing; only the empty test payload or the rate limit stopped it
    if (status === 400 || status === 422 || status === 429) {
      return { label, success: false, acceptable: true, text: `The destination is reachable but refused the test export (HTTP ${status}), real exports may still succeed${body}` };
    }
    return { label, success: false, text: `Unexpected response (HTTP ${status})${body}` };
  }
}
