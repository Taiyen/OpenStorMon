/**
 * Server Entity for VeeamBR
 * Represents a managed server from Veeam B&R API
 * Updated to match Swagger ManagedServerModel
 */

import { ManagedServerType, ManagedServerStatus } from '../../Types';
import { mapServerStatusToHealth } from '../../helpers/StatusMapper';

export interface ServerEntity {
  id: string;
  name: string;
  type?: ManagedServerType;
  description?: string;
  status?: ManagedServerStatus;      // Online, Offline, Maintenance, Unknown
  credentialsId?: string;            // Credentials used for connection
  // Type-specific fields for ViHost
  port?: number;
  viHostType?: string;               // 'VC' or 'ESXi' for ViHost type
  originalData?: any;
}

/**
 * Get server type label (Swagger EManagedServerType)
 */
export function getServerTypeLabel(type: string, viHostType?: string): string {
  const typeMap: Record<string, string> = {
    'WindowsHost': 'Windows Host',
    'LinuxHost': 'Linux Host',
    'ViHost': viHostType === 'VC' ? 'VMware vCenter' : viHostType === 'ESXi' ? 'VMware ESXi' : 'VMware Host',
    'CloudDirectorHost': 'Cloud Director Host',
    'HvServer': 'Hyper-V Server',
    'HvCluster': 'Hyper-V Cluster',
    'SCVMM': 'System Center VMM',
    'SmbV3Cluster': 'SMB v3 Cluster',
    'SmbV3StandaloneHost': 'SMB v3 Standalone Host'
  };

  return typeMap[type] || type || 'Managed Server';
}

/**
 * Get health status from server status
 */
export function getServerHealthStatus(status: string): 'ok' | 'warning' | 'error' | 'unknown' {
  return mapServerStatusToHealth(status);
}
