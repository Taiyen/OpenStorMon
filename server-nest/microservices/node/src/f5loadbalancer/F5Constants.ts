/** Fetch job interval (Microservice.ts jobs: f5loadbalancer fetch every 5 min); the MS does not get it from the job. */
export const F5_FETCH_INTERVAL_SECONDS = 300;

/** Log a warning when a fetch takes longer than this part of the fetch interval. */
export const F5_SLOW_FETCH_RATIO = 0.5;

/**
 * Max parallel iControl REST requests. BIG-IP's restjavad answers 503 when flooded
 * (the collector fires ~21 + 2 per pool + 1 per VLAN requests); same limit as Palo Alto.
 */
export const F5_API_CONCURRENCY = 4;

/** Device health: CPU / memory usage [%] for warning and error. */
export const F5_CPU_THRESHOLDS = { warning: 80, error: 90 };
export const F5_MEMORY_THRESHOLDS = { warning: 80, error: 90 };

/** Port health: error rate [% of packets] for warning and error. */
export const F5_PORT_ERROR_RATE_THRESHOLDS = { warning: 1, error: 5 };

/**
 * Virtual server connection duration (csMin/Max/MeanConnDur) -> milliseconds, the stored unit.
 * Assumes the stats are in seconds; NOT verified on a real BIG-IP (they may already be in ms
 * -> factor 1). Check the virtual server stats body in a debug=2 customer log.
 */
export const F5_CONN_DURATION_TO_MS = 1000;
