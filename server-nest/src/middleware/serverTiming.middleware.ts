import { NextFunction, Request, Response } from 'express';
import { SERVER_TIMING_METRIC } from '@dto/selftest.dto';

/**
 * Stamps every response with how long this process held the request before sending headers.
 * The browser exposes it per resource (PerformanceServerTiming), so the Support Log export can
 * split client-side wait from server-side work for each real request, not just for the probes.
 */
export function serverTiming(req: Request, res: Response, next: NextFunction): void {
  const started = process.hrtime.bigint();
  const writeHead = res.writeHead;
  // Node's implicit header path also goes through writeHead, so this catches res.end() and res.write()
  res.writeHead = function (this: Response, ...args: Parameters<Response['writeHead']>) {
    if (!this.headersSent) {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      this.setHeader('Server-Timing', `${SERVER_TIMING_METRIC};dur=${ms.toFixed(1)}`);
    }
    return writeHead.apply(this, args);
  } as Response['writeHead'];
  next();
}
