import { LoggerFactory } from '../service/log/WinstonLogger';

/**
 * Shared by the gateways
 *
 * * to change log level add to `.env`:
 * ```
 * LOG_WEBSOCKET=<error|warn|info|debug>
 * ```
 *
 * * to enable extra logging add to `.env`:
 * ```
 * DEBUG=socket.io:*,engine:*
 * ```
 */
export const WS_LOG = LoggerFactory('websocket');
