import { APPLICATION_CATALOG } from '@entity/metrics/netflow/netflowApplicationCatalog';
import { NetflowDimension } from '@dto/timeseriesRequest.dto';

// Graph table column headers (name column / GraphTableProperty labels)
export const NETFLOW_DIMENSION_LABELS: Record<NetflowDimension, string> = {
  exporter_ip: 'Exporter',
  src_ip: 'Source',
  dst_ip: 'Destination',
  protocol: 'Protocol',
  service_port: 'Port',
  host_ip: 'Host',
  role: 'Role',
  if_index: 'Interface',
  direction: 'Direction',
};

const PROTOCOL_NAMES: Record<number, string> = {
  1: 'ICMP', 6: 'TCP', 17: 'UDP', 47: 'GRE', 50: 'ESP', 51: 'AH', 58: 'ICMPv6', 132: 'SCTP',
};

export function protocolName(p: number): string {
  return PROTOCOL_NAMES[p] ?? (p ? `Proto ${p}` : 'Unknown');
}

// "443 (HTTPS)" for a port in the Application catalog, plain "54321" for
// any other TCP/UDP port, empty for protocols without ports (e.g. ICMP,
// where service_port is 0). Without a known protocol, the port is looked
// up as TCP first, then UDP.
const APPLICATION_LABELS: Record<string, string> =
  Object.fromEntries(APPLICATION_CATALOG.map(e => [`${e.port}/${e.protocol}`, e.label]));

export function portLabel(protocol: number | undefined, port: number): string {
  if (!port) return '';
  const protocols = protocol === 6 ? ['tcp'] : protocol === 17 ? ['udp'] : protocol === undefined ? ['tcp', 'udp'] : [];
  const app = protocols.map(proto => APPLICATION_LABELS[`${port}/${proto}`]).find(label => label);
  return app ? `${port} (${app})` : String(port);
}
