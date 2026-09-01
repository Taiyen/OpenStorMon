/**
 * Job Handler for VeeamBR
 * Handles jobs from /jobs, /jobs/states and /sessions endpoints
 */

import { VeeamBRCollectedData, ArchitectureNode, HealthStatusItem, VeeamBRJob, VeeamBRJobState } from '../Types';
import { JobEntity, getJobSubsystemFromType, getJobTypeLabel, isJobActive, getJobHealthStatus } from './entities/JobEntity';
import { getJobStatusCode, buildJobHealthMessage } from '../helpers/StatusMapper';
import { ByteParser } from '../helpers/ByteParser';

export class JobHandler {
  readonly entityType = 'job';

  /**
   * Check if data contains jobs
   */
  canHandle(apiData: VeeamBRCollectedData): boolean {
    return !!(apiData?.jobs && Array.isArray(apiData.jobs)) ||
      !!(apiData?.jobStates && Array.isArray(apiData.jobStates));
  }

  /**
   * Extract job entities from API response
   * Merges data from /jobs and /jobs/states (Swagger JobStateModel)
   */
  extractEntities(apiData: VeeamBRCollectedData): JobEntity[] {
    const entities: JobEntity[] = [];
    const jobs = apiData?.jobs || [];
    const jobStates = apiData?.jobStates || [];

    // Create a map of job states by ID for quick lookup
    const stateMap = new Map<string, VeeamBRJobState>();
    for (const state of jobStates) {
      if (state.id) {
        stateMap.set(state.id, state);
      }
    }

    // Process jobs
    for (const job of jobs) {
      if (!job.id) continue;

      const state = stateMap.get(job.id);

      const entity: JobEntity = {
        id: job.id,
        name: job.name || `Job ${job.id}`,
        type: job.type || 'Unknown',
        description: job.description || state?.description,
        isDisabled: job.isDisabled,

        // State info (Swagger JobStateModel)
        status: state?.status,
        lastResult: state?.lastResult,
        lastRun: state?.lastRun,
        nextRun: state?.nextRun,
        nextRunPolicy: state?.nextRunPolicy,
        progressPercent: state?.progressPercent,
        workload: state?.workload,
        objectsCount: state?.objectsCount,
        // /jobs uses isHighPriority, /jobs/states uses highPriority - prefer states
        highPriority: state?.highPriority ?? job.isHighPriority,
        repositoryId: state?.repositoryId,
        repositoryName: state?.repositoryName,
        sessionId: state?.sessionId,

        // Session progress data (duration, transfer, bottleneck)
        sessionProgress: state?.sessionProgress,

        // VM list (from /jobs - VSphere/HyperV backup jobs)
        virtualMachines: job.virtualMachines?.includes,

        // Storage configuration (from /jobs)
        storageId: job.storage?.backupRepositoryId || state?.repositoryId,
        retentionType: job.storage?.retentionPolicy?.type,
        retentionQuantity: job.storage?.retentionPolicy?.quantity,
        backupModeType: job.storage?.advancedSettings?.backupModeType,
        encryptionEnabled: job.storage?.advancedSettings?.storageData?.encryption?.isEnabled,

        // Guest processing (from /jobs)
        appAwareProcessingEnabled: job.guestProcessing?.appAwareProcessing?.isEnabled,
        guestFsIndexingEnabled: job.guestProcessing?.guestFSIndexing?.isEnabled,
        fsIndexingSettings: job.guestProcessing?.guestFSIndexing?.indexingSettings?.map(s => ({
          vmName: s.vmObject?.name ?? null,
          vmObjectId: s.vmObject?.objectId ?? null,
          windowsMode: s.WindowsIndexing?.guestFSIndexingMode ?? null,
          windowsPaths: s.WindowsIndexing?.indexingList ?? null,
          linuxMode: s.LinuxIndexing?.guestFSIndexingMode ?? null,
          linuxPaths: s.LinuxIndexing?.indexingList ?? null
        })),

        originalData: { job, state }
      };

      entities.push(entity);
    }

    // Add any states that don't have corresponding jobs
    for (const state of jobStates) {
      if (!state.id) continue;
      if (entities.find(e => e.id === state.id)) continue;

      const entity: JobEntity = {
        id: state.id,
        name: state.name || `Job ${state.id}`,
        type: state.type || 'Unknown',
        description: state.description,
        status: state.status,
        lastResult: state.lastResult,
        lastRun: state.lastRun,
        nextRun: state.nextRun,
        nextRunPolicy: state.nextRunPolicy,
        progressPercent: state.progressPercent,
        workload: state.workload,
        objectsCount: state.objectsCount,
        highPriority: state.highPriority,
        repositoryId: state.repositoryId,
        repositoryName: state.repositoryName,
        sessionId: state.sessionId,
        sessionProgress: state.sessionProgress,
        storageId: state.repositoryId,
        originalData: { state }
      };

      entities.push(entity);
    }

    return entities;
  }

  /**
   * Build item ID for job
   */
  buildItemId(entity: JobEntity, hostcfgId: string): string {
    return `${hostcfgId}_job_${entity.id}`;
  }

  /**
   * Build parents array for architecture
   */
  buildParents(entity: JobEntity, hostcfgId: string): string[] {
    // Jobs are children of the jobs folder
    return [`${hostcfgId}`, `${hostcfgId}_jobs_id`];
  }

  /**
   * Build display label
   */
  buildLabel(entity: JobEntity): string {
    return entity.name;
  }

  /**
   * Get subsystem for job
   */
  getSubsystem(entity: JobEntity): string {
    return getJobSubsystemFromType(entity.type);
  }

  /**
   * Get architecture items for jobs
   */
  getArchitectureItems(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    hwType: string
  ): ArchitectureNode[] {
    const items: ArchitectureNode[] = [];
    const entities = this.extractEntities(apiData);

    for (const entity of entities) {
      items.push({
        item_id: this.buildItemId(entity, hostcfgId),
        label: this.buildLabel(entity),
        object_id: entity.id,
        hw_type: hwType,
        subsystem: this.getSubsystem(entity),
        parents: this.buildParents(entity, hostcfgId),
        metadata: {
          type: entity.type,
          status: entity.status
        }
      });
    }

    return items;
  }

  /**
   * Generate performance metrics for jobs
   * Returns structure: { subsystem: { item_id: { timestamp: { metrics } } } }
   *
   * Based on Swagger enums:
   * - EJobStatus: Running, Starting, Stopping, Stopped, Enabled, Disabled, Inactive (operational state)
   * - ESessionResult: None, Success, Warning, Failed (last run result)
   */
  generatePerformance(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};
    const entities = this.extractEntities(apiData);

    for (const entity of entities) {
      const itemId = this.buildItemId(entity, hostcfgId);
      const subsystem = this.getSubsystem(entity);
      const statusLower = (entity.status || '').toLowerCase();
      const lastResultLower = (entity.lastResult || '').toLowerCase();
      const active = isJobActive(entity.status || '');

      // Map status to numeric code for jobs_status
      const statusCode = getJobStatusCode(entity.status || '');

      // Calculate last run timestamp
      const lastRunTimestamp = entity.lastRun ? Math.floor(new Date(entity.lastRun).getTime() / 1000) : 0;

      // Initialize subsystem if not exists
      if (!result[subsystem]) {
        result[subsystem] = {};
      }

      // Parse session progress data (available when job has run at least once)
      const sp = entity.sessionProgress;
      // console.log(`[JobHandler] Session progress: ${JSON.stringify(sp)}`);
      // console.log(`[JobHandler] Last duration: ${ByteParser.parseDurationToSeconds(sp?.duration)}`);
      // console.log(`[JobHandler] Processing rate: ${ByteParser.parseProcessingRate(sp?.processingRate)}`);
      // console.log(`[JobHandler] Bottleneck code: ${ByteParser.bottleneckToCode(sp?.bottleneck)}`);
      const lastDuration = ByteParser.parseDurationToSeconds(sp?.duration);
      const processingRate = ByteParser.parseProcessingRate(sp?.processingRate);
      const bottleneckCode = ByteParser.bottleneckToCode(sp?.bottleneck);

      result[subsystem][itemId] = {
        [timestamp.toString()]: {
          // Job status (EJobStatus - operational state)
          jobs_status: statusCode,
          jobs_active: active ? 1 : 0,

          // Job result (ESessionResult - last run result)
          jobs_unknown: lastResultLower === '' || lastResultLower === 'unknown' ? 1 : 0,
          jobs_none: lastResultLower === 'none' ? 1 : 0,
          jobs_success: lastResultLower === 'success' ? 1 : 0,
          jobs_warning: lastResultLower === 'warning' ? 1 : 0,
          jobs_fail: lastResultLower === 'failed' ? 1 : 0,

          // Duration metrics (from sessionProgress)
          jobs_avg_duration: lastDuration,   // Use last duration as approximation until historical avg is available
          jobs_last_duration: lastDuration,  // Parsed from sessionProgress.duration "HH:MM:SS"
          jobs_last_run: lastRunTimestamp,

          // Transfer metrics (from sessionProgress)
          jobs_transferred: sp?.transferredSize || 0,

          // Extended metrics (from sessionProgress)
          jobs_processed: sp?.processedSize || 0,
          jobs_read: sp?.readSize || 0,
          jobs_processing_rate: processingRate,
          jobs_bottleneck: bottleneckCode,
          jobs_progress: sp?.progressPercent || entity.progressPercent || 0,
          jobs_objects_count: entity.objectsCount || 0
        }
      };
    }

    return result;
  }

  /**
   * Build human-readable retention label, e.g. "7 days" or "14 restore points"
   */
  private buildRetentionLabel(type?: string, quantity?: number): string | null {
    if (!type || quantity == null) return null;
    if (type === 'Days') return `${quantity} day${quantity !== 1 ? 's' : ''}`;
    if (type === 'RestorePoints') return `${quantity} restore point${quantity !== 1 ? 's' : ''}`;
    return `${quantity} ${type}`;
  }

  /**
   * Generate configuration for jobs (merged from /jobs and /jobs/states)
   */
  generateConfiguration(
    apiData: VeeamBRCollectedData,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};
    const entities = this.extractEntities(apiData);

    for (const entity of entities) {
      const itemId = this.buildItemId(entity, hostcfgId);
      const sp = entity.sessionProgress;

      result[itemId] = {
        // Identity
        job_id: entity.id,
        name: entity.name,
        type: entity.type,
        type_label: getJobTypeLabel(entity.type),
        description: entity.description ?? null,
        workload: entity.workload ?? null,
        high_priority: entity.highPriority ?? false,

        // Operational state (from /jobs/states)
        is_disabled: entity.isDisabled ?? false,
        status: entity.status ?? null,
        last_result: entity.lastResult ?? null,
        last_run: entity.lastRun ?? null,
        next_run: entity.nextRun ?? null,
        next_run_policy: entity.nextRunPolicy ?? null,
        progress_percent: entity.progressPercent ?? 0,
        objects_count: entity.objectsCount ?? 0,
        session_id: entity.sessionId ?? null,

        // Last session progress (from /jobs/states SessionProgress)
        last_session_duration: sp?.duration ?? null,
        last_session_processing_rate: sp?.processingRate ?? null,
        last_session_bottleneck: sp?.bottleneck ?? null,
        last_session_processed_bytes: sp?.processedSize ?? null,
        last_session_read_bytes: sp?.readSize ?? null,
        last_session_transferred_bytes: sp?.transferredSize ?? null,

        // Repository (from /jobs/states + /jobs)
        repository_id: entity.repositoryId ?? null,
        repository_name: entity.repositoryName ?? null,
        storage_id: entity.storageId ?? null,

        // Backup settings (from /jobs)
        retention_type: entity.retentionType ?? null,
        retention_quantity: entity.retentionQuantity ?? null,
        retention_label: this.buildRetentionLabel(entity.retentionType, entity.retentionQuantity),
        backup_mode_type: entity.backupModeType ?? null,
        encryption_enabled: entity.encryptionEnabled ?? null,
        app_aware_processing_enabled: entity.appAwareProcessingEnabled ?? null,
        guest_fs_indexing_enabled: entity.guestFsIndexingEnabled ?? null,
        fs_indexing_settings: this.serializeJsonProperty(entity.fsIndexingSettings),

        // Protected objects (from /jobs - VSphere/HyperV only)
        // v13 GET /jobs may return flat VM rows (name, hostName, ...) or nested inventoryObject (swagger example)
        vm_count: entity.virtualMachines?.length ?? null,
        virtual_machines: this.serializeJsonProperty(
          entity.virtualMachines?.map(vm => this.mapVmIncludeRow(vm))
        ),

        timestamp
      };
    }

    return result;
  }

  /**
   * Normalize VM entry from /jobs virtualMachines.includes (flat v13 response vs nested inventoryObject).
   */
  private mapVmIncludeRow(vm: any): {
    name: string | null;
    host: string | null;
    type: string | null;
    object_id: string | null;
    size: string | null;
  } {
    const inv = vm?.inventoryObject;
    return {
      name: inv?.name ?? vm?.name ?? null,
      host: inv?.hostName ?? vm?.hostName ?? null,
      type: inv?.type ?? vm?.type ?? null,
      object_id: inv?.objectId ?? vm?.objectId ?? null,
      size: vm?.size ?? null
    };
  }

  /**
   * Serialize object/array values for item_properties varchar storage.
   */
  private serializeJsonProperty(value: any): string | null {
    if (value === null || value === undefined) {
      return null;
    }

    try {
      return JSON.stringify(value);
    } catch {
      return null;
    }
  }

  /**
   * Generate health status for jobs
   * Note: Health is based on lastResult (SessionResultType), not status (JobStatus)
   * @deprecated - Jobs are not supported
   */
  generateHealthStatus(
    apiData: VeeamBRCollectedData,
    hostcfgId: string
  ): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];
    const entities = this.extractEntities(apiData);

    for (const entity of entities) {
      const itemId = this.buildItemId(entity, hostcfgId);
      // Use lastResult for health status (Success, Warning, Failed, None)
      const healthStatus = getJobHealthStatus(entity.lastResult || 'None');
      const message = buildJobHealthMessage(
        entity.name,
        entity.status || 'Unknown',
        entity.lastResult
      );

      items.push({
        name: entity.name,
        item_id: itemId,
        status: healthStatus,
        data: message
      });
    }

    return items;
  }
}
