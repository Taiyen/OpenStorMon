/**
 * Proxy Entity for VeeamBR
 * Represents a backup proxy from Veeam B&R API
 * Updated to match Swagger ProxyStateModel (v13)
 */

import { mapRepositoryOnlineToHealth } from '../../helpers/StatusMapper';

export interface ProxyEntity {
  id: string;
  name: string;
  type?: string;              // ProxyType: ViProxy, HvProxy, GeneralPurposeProxy
  description?: string;

  // Server info (from /proxies endpoint)
  serverId?: string;
  serverName?: string;
  serverType?: string;

  // Host info (from /proxies/states - ProxyStateModel)
  hostId?: string;
  hostName?: string;

  // Configuration (from /proxies endpoint)
  maxTasksCount?: number;
  transportMode?: string;
  failoverToNetwork?: boolean;
  hostToProxyEncryption?: boolean;

  // State (from /proxies/states - ProxyStateModel)
  // BREAKING: status/currentTasksCount removed, replaced by boolean flags
  isOnline?: boolean;         // Replaces old status field
  isDisabled?: boolean;
  isOutOfDate?: boolean;

  // Original API data
  originalData?: any;
}

/**
 * Get health status from proxy online flag
 * Uses isOnline boolean instead of old string-based status
 */
export function getProxyHealthStatus(isOnline: boolean | undefined): 'ok' | 'warning' | 'error' | 'unknown' {
  return mapRepositoryOnlineToHealth(isOnline);
}

/**
 * Get proxy type label (Swagger EProxyType)
 */
export function getProxyTypeLabel(type: string): string {
  const typeMap: Record<string, string> = {
    'ViProxy': 'VMware Proxy',
    'HvProxy': 'Hyper-V Proxy',
    'GeneralPurposeProxy': 'General Purpose Proxy'
  };

  return typeMap[type] || type || 'Backup Proxy';
}