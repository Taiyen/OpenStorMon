import * as http from 'http';

import { WORKER_INDEX_HEADER } from '@const/workerPin.constants';

export { WORKER_INDEX_HEADER };

const myWorkerIndex = Number(process.env.XORMON_WORKER_INDEX ?? 0);

/** Highest index of the loopback port band reserved for workers, see internalPortFor(). */
const MAX_WORKER_INDEX = 99;

const MAX_PORT = 65535;

export function internalPortFor(workerIndex: number): number {
  const appPort = Number(process.env.APP_PORT) || 8443;
  return appPort + 1000 + workerIndex;
}

/**
 * Opt-in HTTP worker pinning via request header — nothing here knows about Socket.IO.
 * No header -> null (normal round-robin); valid header for another worker -> pin to it.
 * The header is unauthenticated, so an out-of-band index is refused, not turned into a port.
 */
export function decideRedirectTarget(req: http.IncomingMessage): number | null {
  const raw = req.headers[WORKER_INDEX_HEADER];
  if (raw === undefined) return null;
  const target = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isInteger(target) || target < 0 || target > MAX_WORKER_INDEX || target === myWorkerIndex)
    return null;
  const port = internalPortFor(target);
  return port <= MAX_PORT ? port : null;
}
