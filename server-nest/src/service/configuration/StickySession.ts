import * as http from 'http';
import { corsOrigin } from '@xormon/middleware/origin.middleware';
import { Duplex } from 'stream';
import { INestApplication } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { GatewayMetadata, WebSocketGateway } from '@nestjs/websockets';
import { Namespace, Server as SocketIOServer, ServerOptions } from 'socket.io';
import httpProxy from 'http-proxy';
import { internalPortFor, decideRedirectTarget as decideWorkerPinRedirect } from './WorkerPin';
import { SOCKET_IO_PATH } from '@dto/websocketMessage.dto';
import { WS_LOG } from "@xormon/gateway/WsLog";

/** Gateway metadata reaching the adapter: server options plus the namespace Nest resolves it to. */
export type StickyGatewayOptions = Partial<ServerOptions> & { namespace?: string; };

/** The options every gateway must agree on; the rest of ServerOptions stays per-gateway. */
export type SharedSocketIoOptions = Pick<
  GatewayMetadata & Partial<ServerOptions>,
  'addTrailingSlash' | 'cors' | 'path'
>;

/** Gateway decorator accepting the Socket.IO server options alongside Nest's own metadata. */
export const SocketIoGateway = WebSocketGateway<GatewayMetadata & Partial<ServerOptions>>;

type RequestListener = (req: http.IncomingMessage, res: http.ServerResponse) => void;
type UpgradeListener = (req: http.IncomingMessage, socket: Duplex, head: Buffer) => void;

/**
 * Server options of the one shared Socket.IO server; gateways add only `namespace`.
 * StickyIoAdapter builds that server from whichever gateway is created first, so every
 * gateway must spread the same values or the winner would silently define them for all.
 */
export const SOCKET_IO_OPTIONS: SharedSocketIoOptions = {
  // must match socket.io-client options
  addTrailingSlash: false,
  cors: {
    credentials: true,
    methods: ['OPTIONS', 'GET', 'POST'],
    // only the UI dev server outside production; same-origin requests need no CORS
    origin: corsOrigin,
  },
  path: SOCKET_IO_PATH,
};

/** Never emitted by base64id, so it cannot collide with the id it is appended to. */
const SID_OWNER_SEPARATOR = '.';

/**
 * Default IoAdapter.create() builds a new Server per gateway — no shared-port reuse.
 * First call creates the real Server; later calls just get .of(namespace) on it.
 */
export class StickyIoAdapter extends IoAdapter {
  private static ioServer: SocketIOServer | undefined;

  // `any` return is the IoAdapter contract; a namespaced gateway really gets a Namespace
  create(port: number, options?: StickyGatewayOptions): any {
    const { namespace, ...opts } = options ?? {};
    if (!StickyIoAdapter.ioServer) {
      StickyIoAdapter.ioServer = this.createIOServer(port, opts) as SocketIOServer;
    }
    const server: SocketIOServer | Namespace = namespace
      ? StickyIoAdapter.ioServer.of(namespace)
      : StickyIoAdapter.ioServer;
    return server;
  }

  static getServer(): SocketIOServer | undefined {
    return StickyIoAdapter.ioServer;
  }
}

/**
 * Sticky Socket.IO routing across cluster workers — no central TLS proxy needed.
 * Wrong-worker requests get forwarded (HTTP/WS) to the owner's internal port; self-heals on crash.
 */
export class StickySession {
  private static myWorkerIndex = Number(process.env.XORMON_WORKER_INDEX ?? 0);
  private static proxy = httpProxy.createProxyServer({ ws: true });

  // Real engine.io/Express handlers captured before installRedirect() wraps them.
  // Server.attach() would spin up a NEW independent engine.io instance — reuse these instead.
  private static realRequestListeners: RequestListener[] = [];
  private static realUpgradeListeners: UpgradeListener[] = [];
  private static internalServer: http.Server | undefined;

  static setup(app: INestApplication): void {
    const io = StickyIoAdapter.getServer();
    if (!io) {
      WS_LOG.warn('[StickySession] no socket.io server registered, skipping sticky setup');
      return;
    }

    this.proxy.on('error', (err: Error) => WS_LOG.error('[StickySession] proxy error', err));

    this.stampOwnerIntoSids(io);
    this.installRedirect(app.getHttpServer());
    this.startInternalServer();
  }

  /**
   * Appends this worker's index to every sid it hands out, so any worker can route a
   * follow-up request from the sid alone — no shared registry to populate, and nothing
   * for a request racing ahead of its registration to miss.
   */
  private static stampOwnerIntoSids(io: SocketIOServer): void {
    const generateId = io.engine.generateId.bind(io.engine);
    io.engine.generateId = async (req: http.IncomingMessage) =>
      `${await generateId(req)}${SID_OWNER_SEPARATOR}${this.myWorkerIndex}`;
  }

  /** @returns the worker that owns the session, null for a sid carrying no owner */
  private static ownerOf(sid: string): number | null {
    const at = sid.lastIndexOf(SID_OWNER_SEPARATOR);
    if (at < 0) return null;
    const owner = Number(sid.slice(at + 1));
    return Number.isInteger(owner) && owner >= 0 ? owner : null;
  }

  private static debug(msg: string): void {
    if (process.env.APP_DEBUG === '1') {
      WS_LOG.info(`[StickySession] ${msg}`);
    } else {
      WS_LOG.debug(`[StickySession] ${msg}`);
    }
  }

  /** Socket.IO-only: ownership comes off the sid. See WorkerPin.ts for the generic header-based case. */
  private static decideSocketIoRedirect(req: http.IncomingMessage): number | null {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith(SOCKET_IO_PATH)) return null; // not socket.io traffic — never touch it
    const sid = url.searchParams.get('sid');
    // no sid is a brand new session; an unstamped one predates setup() and re-handshakes on its own
    if (!sid) return null;
    const owner = this.ownerOf(sid);
    if (owner === null || owner === this.myWorkerIndex) return null;
    this.debug(`${req.url} -> sid=${sid} owned by worker=${owner}, redirecting to port ${internalPortFor(owner)}`);
    return internalPortFor(owner);
  }

  private static installRedirect(server: http.Server): void {
    const requestListeners = server.listeners('request').slice(0) as RequestListener[];
    this.realRequestListeners = requestListeners;
    server.removeAllListeners('request');
    server.on('request', (req: http.IncomingMessage, res: http.ServerResponse) => {
      const handleLocally = () => {
        for (const l of requestListeners) l.call(server, req, res);
      };
      const targetPort = decideWorkerPinRedirect(req) ?? this.decideSocketIoRedirect(req);
      if (!targetPort) return handleLocally();
      try {
        this.proxy.web(req, res, { target: `http://127.0.0.1:${targetPort}`, xfwd: true }, (err: Error) => {
          if (!err) return;
          // owner unreachable: its session state is gone too, so let the local engine.io
          // refuse the sid and the client handshake afresh
          handleLocally();
        });
      } catch (err) {
        // http-proxy calls http.request synchronously, an escaping throw would kill the worker
        WS_LOG.error(`[StickySession] cannot proxy ${req.url} to 127.0.0.1:${targetPort}`, err);
        res.writeHead(502).end();
      }
    });

    const upgradeListeners = server.listeners('upgrade').slice(0) as UpgradeListener[];
    this.realUpgradeListeners = upgradeListeners;
    server.removeAllListeners('upgrade');
    server.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
      const handleLocally = () => {
        for (const l of upgradeListeners) l.call(server, req, socket, head);
      };
      const targetPort = decideWorkerPinRedirect(req) ?? this.decideSocketIoRedirect(req);
      if (!targetPort) return handleLocally();
      try {
        this.proxy.ws(req, socket, head, { target: `http://127.0.0.1:${targetPort}`, xfwd: true }, (err: Error) => {
          if (!err) return;
          handleLocally();
        });
      } catch (err) {
        WS_LOG.error(`[StickySession] cannot proxy upgrade ${req.url} to 127.0.0.1:${targetPort}`, err);
        socket.destroy();
      }
    });
  }

  /**
   * Internal loopback target for sibling redirects — reuses the main server's real listeners.
   * NOT io.attach(): that would spin up a second engine.io instance with no session knowledge.
   */
  private static startInternalServer(): void {
    const port = internalPortFor(this.myWorkerIndex);
    const internalServer = this.internalServer = http.createServer();
    for (const l of this.realRequestListeners) internalServer.on('request', l);
    for (const l of this.realUpgradeListeners) internalServer.on('upgrade', l);
    // without a listener the EADDRINUSE of a leftover sibling would take the whole worker down
    internalServer.on('error', (err: Error) =>
      WS_LOG.error(`[StickySession] internal loopback listener on 127.0.0.1:${port} failed, sticky redirects to worker=${this.myWorkerIndex} will not arrive`, err));
    internalServer.listen(port, '127.0.0.1', () => {
      WS_LOG.info(`[StickySession] internal loopback listener on 127.0.0.1:${port} (workerIndex=${this.myWorkerIndex})`);
    });
  }

  /**
   * Releases the loopback port on shutdown; a restarting worker reuses it, and the open
   * listener would otherwise keep the event loop alive. Connections are dropped first
   * because close() alone waits out the proxied long-polls and websockets held on it.
   */
  static async teardown(): Promise<void> {
    const server = this.internalServer;
    if (!server) return;
    this.internalServer = undefined;
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}
