/**
 * Instance Handler
 * Handles Instances from GET /v4/instances endpoint
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { Entity, ArchitectureMetadata, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';

export interface InstanceEntity extends Entity {
  id: number;                    // instanceId
  guid?: string;                 // instanceGUID (if available)
  instanceName: string;
  server?: string;

  // Client relationship
  clientId: number;
  clientName: string;

  // Cloud & Database
  vendor?: string;
  databaseEngine?: string;

  // Status
  status?: string;               // READY / NOT_READY
  notReadyReason?: string;

  // Last Backup
  lastBackupJobId?: number;
  lastBackupStatus?: string;
  lastBackupTime?: number;
  lastBackupFailureReason?: string;

  // SLA
  slaStatus?: string;

  // Size
  applicationSize?: number;      // in bytes

  // Plan
  planId?: number;
  planName?: string;

  // Multi-tenancy
  companyId?: number;
  companyName?: string;
  commcellName?: string;
}

export class InstanceHandler extends BaseEntityHandler<InstanceEntity> {
  readonly entityType = 'instance';

  extractEntities(apiData: any): InstanceEntity[] {
    const entities: InstanceEntity[] = [];
    const instances = apiData?.instancesV4?.instances || apiData?.instances || [];

    for (const inst of instances) {
      if (!inst || !inst.id) continue;

      entities.push({
        id: inst.id,
        instanceName: inst.name || '',
        server: inst.server,

        // Client
        clientId: inst.client?.id,
        clientName: inst.client?.name || '',

        // Cloud & Database
        vendor: inst.vendor,
        databaseEngine: inst.databaseEngine,

        // Status
        status: inst.status,
        notReadyReason: inst.notReadyReason,

        // Last Backup
        lastBackupJobId: inst.lastBackup?.jobId,
        lastBackupStatus: inst.lastBackup?.status,
        lastBackupTime: inst.lastBackup?.time,
        lastBackupFailureReason: inst.lastBackup?.failureReason,

        // SLA
        slaStatus: inst.SLAStatus,

        // Size
        applicationSize: inst.applicationSize,

        // Plan
        planId: inst.plan?.id,
        planName: inst.plan?.name,

        // Multi-tenancy
        companyId: inst.company?.id,
        companyName: inst.company?.name,
        commcellName: inst.commcell?.name
      });
    }

    return entities;
  }

  buildParents(instance: InstanceEntity, pathBuilder: PathBuilder): string[] {
    const parents: string[] = [];
    const hostcfgId = pathBuilder.getHostcfgId();

    // Instance parent is simply the client (no items folder in architecture)
    if (instance.clientId) {
      const clientItemId = this.buildClientItemId(instance.clientId, hostcfgId);
      // Path: root → clients category → client node
      parents.push(...pathBuilder.buildPath(['clients']), clientItemId);
    }

    return parents;
  }

  /**
   * Build client item_id (consistent with ClientHandler)
   */
  private buildClientItemId(clientId: number, hostcfgId: string): string {
    // Note: We don't have client GUID here, so use ID-based item_id
    return `${hostcfgId}_client_${clientId}`;
  }

  buildLabel(instance: InstanceEntity): string {
    const dbEngine = instance.databaseEngine || 'DB';
    return `${instance.instanceName} (${dbEngine})`;
  }

  buildMetadata(instance: InstanceEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'instance',
      tabs: ['overview', 'backup', 'details'],
      relationships: {
        clientId: instance.clientId?.toString(),
        lastBackupJobId: instance.lastBackupJobId?.toString(),
        planId: instance.planId?.toString()
      }
    };
  }

  canHandle(apiData: any): boolean {
    const instances = apiData?.instancesV4?.instances || apiData?.instances;
    return !!(instances && Array.isArray(instances) && instances.length > 0);
  }

  generateConfiguration(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const instances = apiData?.instancesV4?.instances || apiData?.instances || [];

    for (const inst of instances) {
      if (!inst || !inst.id) continue;

      const entity: InstanceEntity = {
        id: inst.id,
        instanceName: inst.name || '',
        server: inst.server,
        clientId: inst.client?.id,
        clientName: inst.client?.name || '',
        vendor: inst.vendor,
        databaseEngine: inst.databaseEngine,
        status: inst.status,
        notReadyReason: inst.notReadyReason,
        lastBackupJobId: inst.lastBackup?.jobId,
        lastBackupStatus: inst.lastBackup?.status,
        lastBackupTime: inst.lastBackup?.time,
        lastBackupFailureReason: inst.lastBackup?.failureReason,
        slaStatus: inst.SLAStatus,
        applicationSize: inst.applicationSize,
        planId: inst.plan?.id,
        planName: inst.plan?.name,
        companyId: inst.company?.id,
        companyName: inst.company?.name,
        commcellName: inst.commcell?.name
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      result[itemId] = {
        instance_id: entity.id,
        instance_name: entity.instanceName,
        server: entity.server || null,

        // Client
        client_id: entity.clientId || null,
        client_name: entity.clientName || null,

        // Cloud & Database
        vendor: entity.vendor || null,
        database_engine: entity.databaseEngine || null,

        // Status
        status: entity.status || null,
        not_ready_reason: entity.notReadyReason || null,

        // Last Backup
        last_backup_job_id: entity.lastBackupJobId || null,
        last_backup_status: entity.lastBackupStatus || null,
        last_backup_time: entity.lastBackupTime || null,
        last_backup_failure_reason: entity.lastBackupFailureReason || null,

        // SLA
        sla_status: entity.slaStatus || null,

        // Size
        application_size: entity.applicationSize || null,

        // Plan
        plan_id: entity.planId || null,
        plan_name: entity.planName || null,

        // Multi-tenancy
        company_id: entity.companyId || null,
        company_name: entity.companyName || null,
        commcell_name: entity.commcellName || null,

        timestamp: timestamp
      };
    }

    return result;
  }

  /**
   * Generate health status for instances
   */
  generateHealthStatus(apiData: any, hostcfgId: string): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];
    const instances = apiData?.instancesV4?.instances || apiData?.instances || [];

    for (const inst of instances) {
      if (!inst || !inst.id) continue;

      const entity: InstanceEntity = {
        id: inst.id,
        instanceName: inst.name || '',
        clientId: inst.client?.id,
        clientName: inst.client?.name || '',
        status: inst.status,
        lastBackupStatus: inst.lastBackup?.status,
        slaStatus: inst.SLAStatus
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      // Determine overall status
      let status: 'ok' | 'warning' | 'error' | 'unknown' = 'ok';
      let statusData = '';

      // Check instance status
      if (entity.status === 'NOT_READY') {
        status = 'error';
        statusData = `Instance not ready`;
      }
      // Check SLA status
      else if (entity.slaStatus === 'MISSED_SLA') {
        status = 'error';
        statusData = `SLA missed`;
      } else if (entity.slaStatus === 'MIGHT_MISS_SLA') {
        status = 'warning';
        statusData = `Might miss SLA`;
      }
      // Check last backup status
      else if (entity.lastBackupStatus === 'FAILED') {
        status = 'error';
        statusData = `Last backup failed`;
      } else if (entity.lastBackupStatus === 'COMPLETED_WITH_ERRORS') {
        status = 'warning';
        statusData = `Backup completed with errors`;
      } else if (entity.lastBackupStatus === 'COMPLETED_WITH_WARNINGS') {
        status = 'warning';
        statusData = `Backup completed with warnings`;
      } else if (entity.lastBackupStatus === 'NEVER_BACKED_UP') {
        status = 'error';
        statusData = `Never backed up`;
      } else if (entity.lastBackupStatus === 'COMPLETED') {
        statusData = `Backup OK`;
      }

      items.push({
        name: `${entity.instanceName} (${entity.clientName})`,
        item_id: itemId,
        status: status,
        data: statusData
      });
    }

    return items;
  }

  /**
   * Generate performance data for instances
   */
  generatePerformance(apiData: any, hostcfgId: string, timestamp: number): Record<string, any> {
    const result: Record<string, any> = {};
    const instances = apiData?.instancesV4?.instances || apiData?.instances || [];

    for (const inst of instances) {
      if (!inst || !inst.id) continue;

      const entity: InstanceEntity = {
        id: inst.id,
        instanceName: inst.name || '',
        clientId: inst.client?.id,
        clientName: inst.client?.name || '',
        applicationSize: inst.applicationSize
      };

      const itemId = this.buildItemId(entity, hostcfgId);

      result[itemId] = {
        time: timestamp,
        item_id: itemId,
        application_size: entity.applicationSize || 0
      };
    }

    return result;
  }
}

