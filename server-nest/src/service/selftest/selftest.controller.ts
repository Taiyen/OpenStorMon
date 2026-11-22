import { Controller, Get, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { randomFillSync } from 'crypto';
import { Request, Response } from 'express';
import { SELFTEST_ECHOED_HEADERS, SELFTEST_LIMITS, SelftestEcho, SelftestStreamChunk, SelftestUploadResult } from '@dto/selftest.dto';

/** Keeps a client-supplied size inside [1, max], falling back to the default when absent or unparsable. */
export function clampProbeSize(raw: string | undefined, fallback: number, max: number): number {
  const n = Number(raw);
  if (!raw || !Number.isFinite(n) || n < 1) return fallback;
  return Math.min(Math.floor(n), max);
}

/** Response headers that keep proxies and our compression middleware from altering probe bodies. */
const PROBE_HEADERS = { 'Cache-Control': 'no-store, no-transform' } as const;

/**
 * Probes for the connection self-test. They are deliberately as plain as the real endpoints
 * (same TLS, same middleware chain), so what they measure is what the UI experiences.
 */
@ApiTags('Selftest')
@ApiBearerAuth()
@Controller('api/selftest')
export class SelftestController {

  @Get('v1/echo')
  echo(@Req() request: Request): SelftestEcho {
    const receivedAt = Date.now();
    const headers: SelftestEcho['headers'] = {};
    for (const name of SELFTEST_ECHOED_HEADERS) {
      const value = request.headers[name];
      if (value !== undefined) headers[name] = Array.isArray(value) ? value.join(', ') : value;
    }
    const cookieNames = (request.headers.cookie ?? '')
      .split(';')
      .map(c => c.trim().split('=')[0])
      .filter(Boolean);
    return {
      receivedAt,
      processingMs: Date.now() - receivedAt,
      httpVersion: request.httpVersion,
      protocol: request.protocol,
      secure: request.secure,
      hostname: request.hostname,
      ip: request.ip,
      ips: request.ips,
      headers,
      cookieNames,
      workerIndex: Number(process.env.XORMON_WORKER_INDEX ?? 0),
    };
  }

  /** One JSON line per interval; a proxy that buffers delivers them all at once at the end. */
  @Get('v1/stream')
  stream(@Query('seconds') seconds: string | undefined, @Req() request: Request, @Res() response: Response): void {
    const total = clampProbeSize(seconds, SELFTEST_LIMITS.STREAM_DEFAULT_SECONDS, SELFTEST_LIMITS.STREAM_MAX_SECONDS);
    const chunks = Math.ceil(total * 1000 / SELFTEST_LIMITS.STREAM_CHUNK_INTERVAL_MS);
    response.set({ ...PROBE_HEADERS, 'Content-Type': 'application/x-ndjson' });
    response.flushHeaders();

    let seq = 0;
    const send = () => {
      const chunk: SelftestStreamChunk = { seq, sentAt: Date.now() };
      response.write(JSON.stringify(chunk) + '\n');
      if (++seq >= chunks) {
        clearInterval(timer);
        response.end();
      }
    };
    const timer = setInterval(send, SELFTEST_LIMITS.STREAM_CHUNK_INTERVAL_MS);
    request.on('close', () => clearInterval(timer));
    send();
  }

  /** Incompressible payload for a download throughput sample. */
  @Get('v1/blob')
  blob(@Query('bytes') bytes: string | undefined, @Res() response: Response): void {
    const size = clampProbeSize(bytes, SELFTEST_LIMITS.BLOB_DEFAULT_BYTES, SELFTEST_LIMITS.BLOB_MAX_BYTES);
    const body = randomFillSync(Buffer.allocUnsafe(size));
    response.set({ ...PROBE_HEADERS, 'Content-Type': 'application/octet-stream', 'Content-Length': String(size) });
    response.end(body);
  }

  /** Counts a raw body as it arrives; the JSON body parser ignores octet-stream, so the stream is still ours. */
  @Post('v1/upload')
  upload(@Req() request: Request): Promise<SelftestUploadResult> {
    const started = Date.now();
    let bytes = 0;
    return new Promise((resolve, reject) => {
      request.on('data', (chunk: Buffer) => { bytes += chunk.length; });
      request.on('end', () => resolve({ bytes, ms: Date.now() - started }));
      request.on('error', reject);
    });
  }
}
