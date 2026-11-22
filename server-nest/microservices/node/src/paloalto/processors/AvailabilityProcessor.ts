import type { Architecture } from '@dto/architecture.dto';
import type { PanOsCollectionDomain, PanOsFetchedData } from '../Types';
import { BaseProcessor } from './BaseProcessor';
import type { PaloAltoHealthRow } from './ProcessorTypes';

export class AvailabilityProcessor extends BaseProcessor {
  process(data: PanOsFetchedData, architecture: Architecture[]): PaloAltoHealthRow[] {
    const issues = new Map<PanOsCollectionDomain, string[]>();
    for (const issue of data.issues || []) {
      const messages = issues.get(issue.domain) || [];
      messages.push(issue.message);
      issues.set(issue.domain, messages);
    }
    return architecture.map(node => {
      const relevant = this.domains(node.subsystem as string).flatMap(domain =>
        (issues.get(domain) || []).map(message => `${domain}: ${message}`)
      );
      return {
        item_id: node.item_id,
        label: node.label,
        type: 'data',
        status: relevant.length ? 'warning' : 'ok',
        data: relevant.join('; '),
      };
    });
  }

  private domains(subsystem: string): PanOsCollectionDomain[] {
    if (subsystem === 'vsys') return ['inventory'];
    if (['physical', 'portchannel', 'vlan'].includes(subsystem)) return ['interfaces', 'interfaceCounters', 'inventory'];
    if (subsystem === 'tunnel') return ['interfaces', 'interfaceCounters', 'vpnIpsec', 'vpnTunnels', 'vpnFlow', 'inventory'];
    if (subsystem === 'vpntunnel' || subsystem === 'vpnpeer') return ['vpnIke', 'vpnIpsec', 'vpnTunnels', 'vpnFlow', 'inventory'];
    if (['zone', 'virtualrouter'].includes(subsystem)) return ['inventory'];
    if (subsystem === 'hamember') return ['ha', 'haTransitions', 'haFlaps', 'haControlLink', 'haLinks', 'haReadiness'];
    if (subsystem === 'routingpeer') return ['bgpPeers', 'ospfPeers', 'routingPeers'];
    if (subsystem === 'natpool') return ['nat'];
    if (subsystem === 'gpgateway') return ['globalProtect'];
    if (subsystem === 'sensor') return ['hardware'];
    if (subsystem === 'dataplane') return ['dataplane', 'trafficHealth'];
    if (subsystem === 'license') return ['licenses'];
    if (subsystem === 'certificate') return ['certificates'];
    if (subsystem === 'policy') return ['policyStatistics', 'policyLimit'];
    return [
      'management', 'dataplane', 'sessions', 'interfaces', 'interfaceCounters',
      'ha', 'haTransitions', 'haFlaps', 'haControlLink', 'vpnIke', 'vpnIpsec',
      'vpnTunnels', 'vpnFlow', 'licenses', 'certificates', 'hardware', 'routing', 'bgpPeers',
      'ospfPeers', 'routingPeers', 'trafficHealth', 'nat', 'logging', 'haLinks',
      'haReadiness', 'globalProtect', 'policyStatistics', 'policyLimit', 'inventory',
    ];
  }
}
