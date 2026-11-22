import { createHash } from 'crypto';
import type {
  PanOsConfigurationTrackingSnapshot,
  PanOsFetchedData,
  PanOsHaTrackingSnapshot,
} from '../Types';
import { BaseProcessor } from './BaseProcessor';

export class TrackingProcessor extends BaseProcessor {
  trackHa(data: PanOsFetchedData): PanOsHaTrackingSnapshot {
    if ((data.issues || []).some(issue => issue.domain === 'ha') && this.previousHaTracking) {
      return this.previousHaTracking;
    }
    const previous = this.previousHaTracking;
    const members: PanOsHaTrackingSnapshot['members'] = {};
    const currentMembers = (data.ha?.members || []).filter(member => Boolean(member.serial));
    const observedActiveSerial = currentMembers.find(member => this.haMemberActive(member.state))?.serial;
    const activeSerial = observedActiveSerial || previous?.activeSerial;
    const failover = Boolean(previous?.activeSerial && activeSerial && previous.activeSerial !== activeSerial);
    for (const member of currentMembers) {
      const old = previous?.members[member.serial];
      const oldActive = old ? this.haMemberActiveValue(old.state) : undefined;
      const currentActive = this.haMemberActiveValue(member.state);
      const activeChanged = oldActive !== undefined && currentActive !== undefined && oldActive !== currentActive;
      const reachable = this.haMemberReachable(member.state);
      members[member.serial] = {
        state: member.state,
        runningSync: member.runningSync,
        roleChanges: (old?.roleChanges || 0) + (activeChanged ? 1 : 0),
        activeTransitions: (old?.activeTransitions || 0) + (activeChanged && currentActive === 1 ? 1 : 0),
        unavailableSince: reachable === true
          ? undefined
          : reachable === false
            ? old?.unavailableSince ?? this.timestamp
            : old?.unavailableSince,
      };
    }
    return {
      timestamp: this.timestamp,
      activeSerial,
      failovers: (previous?.failovers || 0) + (failover ? 1 : 0),
      lastFailoverAt: failover ? this.timestamp : previous?.lastFailoverAt,
      members,
    };
  }

  trackConfiguration(data: PanOsFetchedData): PanOsConfigurationTrackingSnapshot {
    if (!data.inventory) {
      return this.previousConfigurationTracking || { timestamp: this.timestamp, changes: 0 };
    }
    const inventory = {
      restVersion: data.inventory.restVersion,
      vsys: data.inventory.vsys,
      interfaces: data.inventory.interfaces,
      zones: data.inventory.zones,
      virtualRouters: data.inventory.virtualRouters,
      ipsecTunnels: data.inventory.ipsecTunnels,
      ikeGateways: data.inventory.ikeGateways,
      monitorProfiles: data.inventory.monitorProfiles,
    };
    const fingerprint = createHash('sha256').update(this.canonicalJson(inventory)).digest('hex');
    const changed = Boolean(
      this.previousConfigurationTracking?.fingerprint
      && this.previousConfigurationTracking.fingerprint !== fingerprint
    );
    return {
      timestamp: this.timestamp,
      fingerprint,
      changes: (this.previousConfigurationTracking?.changes || 0) + (changed ? 1 : 0),
      lastChangeAt: changed ? this.timestamp : this.previousConfigurationTracking?.lastChangeAt,
    };
  }

  private canonicalJson(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(item => this.canonicalJson(item)).sort().join(',')}]`;
    if (value && typeof value === 'object') {
      return `{${Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => `${JSON.stringify(key)}:${this.canonicalJson(item)}`)
        .join(',')}}`;
    }
    return JSON.stringify(value);
  }
}
