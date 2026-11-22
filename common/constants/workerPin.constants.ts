/**
 * Opt-in worker pinning: a response carries the worker that served it, and sending the value back
 * on a follow-up request routes it to that same worker. See server WorkerPin.ts.
 */
export const WORKER_INDEX_HEADER = 'x-worker-index';
