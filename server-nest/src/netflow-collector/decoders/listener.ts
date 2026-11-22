import { createSocket, RemoteInfo, Socket } from 'dgram';
import { decodeIpfix } from './ipfix';
import { decodeNetflow5 } from './netflow5';
import { decodeNetflow9 } from './netflow9';
import { decodeSflow } from './sflow';
import { TemplateCache } from './templates';
import { DecodedDatagram, FlowProtocol } from './types';

export type DatagramStats = Record<FlowProtocol | 'unknown' | 'errors', number>;

const emptyStats = (): DatagramStats => ({ netflow5: 0, netflow9: 0, ipfix: 0, sflow: 0, unknown: 0, errors: 0 });
let stats = emptyStats();

// Datagram counts since the previous call (for the flush log line).
export function takeDatagramStats(): DatagramStats {
  const taken = stats;
  stats = emptyStats();
  return taken;
}

type OnDatagram = (datagram: DecodedDatagram) => void;

// Resolves once the socket is bound; rejects when the port can't be bound.
function listen(port: number, label: string, decode: (msg: Buffer, rinfo: RemoteInfo) => DecodedDatagram | null, onDatagram: OnDatagram): Promise<Socket> {
  const socket = createSocket('udp4');
  socket.on('message', (msg, rinfo) => {
    try {
      const datagram = decode(msg, rinfo);
      if (!datagram) {
        stats.unknown++;
        return;
      }
      stats[datagram.protocol]++;
      onDatagram(datagram);
    } catch (err) {
      // a malformed/truncated datagram must not take the collector down
      stats.errors++;
      console.error(`[${label}] datagram from ${rinfo.address} skipped:`, (err as Error).message);
    }
  });
  return new Promise((resolve, reject) => {
    let bound = false;
    socket.on('error', (err: NodeJS.ErrnoException) => {
      if (!bound) {
        socket.close();
        reject(new Error(err.code === 'EADDRINUSE' ? `UDP port ${port} is already in use` : `UDP port ${port}: ${err.message}`));
        return;
      }
      // a bound socket failing: log and exit so the process manager restarts
      // us instead of an uncaught 'error' event crashing the process
      console.error(`[${label}] UDP socket error on :${port}:`, err.message);
      process.exit(1);
    });
    socket.bind(port, () => {
      bound = true;
      console.log(`listening for ${label} on UDP :${port}`);
      resolve(socket);
    });
  });
}

function close(sockets: Socket[]): Promise<void> {
  return Promise.all(sockets.map(socket => new Promise<void>(resolve => socket.close(() => resolve())))).then(() => undefined);
}

// NetFlow v5, v9 and IPFIX share `netflowPort` (told apart by the version field);
// sFlow v5 gets `sflowPort`, 0 = disabled. Returns a function closing the
// sockets; rejects (with nothing left open) when a port can't be bound.
export async function startListeners(netflowPort: number, sflowPort: number, onDatagram: OnDatagram): Promise<() => Promise<void>> {
  const templates = new TemplateCache();
  const sockets = [await listen(netflowPort, 'NetFlow v5/v9/IPFIX', (msg, rinfo) => {
    const from = { address: rinfo.address, port: rinfo.port };
    const version = msg.length >= 2 ? msg.readUInt16BE(0) : 0;
    if (version === 5) return decodeNetflow5(msg, from);
    if (version === 9) return decodeNetflow9(msg, from, templates);
    if (version === 10) return decodeIpfix(msg, from, templates);
    return null;
  }, onDatagram)];

  if (sflowPort > 0) {
    try {
      sockets.push(await listen(sflowPort, 'sFlow', msg => decodeSflow(msg), onDatagram));
    } catch (err) {
      await close(sockets);
      throw err;
    }
  }
  return () => close(sockets);
}
