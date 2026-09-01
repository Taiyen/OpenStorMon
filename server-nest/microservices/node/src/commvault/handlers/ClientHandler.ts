/**
 * Client Handler
 * Handles Clients from GET /Client endpoint
 *
 * Note: Creates client nodes AND their sub-folders (jobs, agents, instances, alerts)
 * so that other handlers can reference them
 */

import { BaseEntityHandler } from '../base/BaseEntityHandler';
import { Entity, ArchitectureMetadata, ArchitectureNode, HealthStatusItem } from '../base/ArchitectureInterfaces';
import { PathBuilder } from '../builders/PathBuilder';

/**
 * Client Entity
 */
export interface ClientEntity extends Entity {
  id: number;                    // clientId
  guid?: string;                 // clientGUID
  clientName: string;
  hostName?: string;
  displayName?: string;
}

/**
 * Client Handler
 * Creates client nodes plus sub-folders for jobs, agents, instances, alerts
 */
export class ClientHandler extends BaseEntityHandler<ClientEntity> {
  readonly entityType = 'client';

  // Track additional nodes to create (sub-folders)
  private additionalNodes: ArchitectureNode[] = [];

  /**
   * Override buildItemId to use clientId instead of GUID
   * This ensures consistency with agents, instances, and other handlers
   * Format: {hostcfg_id}_client_{clientId}
   */
  buildItemId(entity: ClientEntity, hostcfgId: string): string {
    return `${hostcfgId}_client_${entity.id}`;
  }

  /**
   * Extract clients from GET /Client response
   */
  extractEntities(apiData: any): ClientEntity[] {
    const clients: ClientEntity[] = [];

    const clientsData = apiData?.clients?.clientProperties || [];

    for (const clientProp of clientsData) {
      const clientEntity = clientProp.client?.clientEntity;
      if (!clientEntity || !clientEntity.clientId) continue;

      const entity: ClientEntity = {
        id: clientEntity.clientId,
        guid: clientEntity.clientGUID,
        clientName: clientEntity.clientName || '',
        hostName: clientEntity.hostName,
        displayName: clientEntity.displayName
      };

      clients.push(entity);
    }

    return clients;
  }

  /**
   * Build parents - clients appear under Clients category
   */
  buildParents(client: ClientEntity, pathBuilder: PathBuilder): string[] {
    // Path: root → clients category
    // Items folder exists only in MENU, not in architecture
    return pathBuilder.buildPath(['clients']);
  }

  /**
   * Build label for client
   */
  buildLabel(client: ClientEntity): string {
    return client.displayName || client.clientName || `Client-${client.id}`;
  }

  /**
   * Build metadata
   */
  buildMetadata(client: ClientEntity): ArchitectureMetadata {
    return {
      role: 'primary',
      object_type: 'client',
      tabs: ['overview', 'agents', 'instances', 'system', 'network', 'backup', 'security_sla']
    };
  }

  /**
   * Check if data contains clients
   */
  canHandle(apiData: any): boolean {
    const clients = apiData?.clients?.clientProperties;
    return !!(clients && Array.isArray(clients) && clients.length > 0);
  }

  /**
   * Create supporting nodes
   * Note: Items folder is ONLY in menu, NOT in architecture
   * Agents and Instances are direct children of clients in architecture
   */
  createSupportingNodes(
    clients: ClientEntity[],
    pathBuilder: PathBuilder,
    hostcfgId: string,
    hwType: string
  ): ArchitectureNode[] {
    // No supporting nodes needed - Items folder is virtual (menu only)
    return [];
  }

  /**
   * Generate configuration data from GET /Client and GET /Client/{clientId}
   * Processes both basic client list and detailed client properties
   */
  generateConfiguration(
    apiData: any,
    hostcfgId: string,
    timestamp: number
  ): Record<string, any> {
    const result: Record<string, any> = {};

    // Process GET /Client response (basic client list)
    const clientsData = apiData?.clients?.clientProperties || [];

    for (const clientProp of clientsData) {
      const clientEntity = clientProp.client?.clientEntity || clientProp.clientEntity;
      const clientProps = clientProp.client?.clientProps || clientProp.clientProps || {};
      const client = clientProp.client || {};

      if (!clientEntity || !clientEntity.clientId) continue;

      // Filter deleted clients
      if (clientProps.IsDeletedClient === true) continue;

      // Build item_id using central method
      const entity: ClientEntity = {
        id: clientEntity.clientId,
        guid: clientEntity.clientGUID,
        clientName: clientEntity.clientName || ''
      };
      const itemId = this.buildItemId(entity, hostcfgId);

      // Basic configuration from GET /Client
      result[itemId] = {
        // Basic identification
        client_name: clientEntity.clientName,
        client_id: clientEntity.clientId,
        hostname: clientEntity.hostName,
        display_name: clientEntity.displayName,
        client_guid: clientEntity.clientGUID,
        commcell_name: clientEntity.commCellName,

        // Ports
        iscsi_port: clientProps.iSCSIPort,
        evmgrc_port: client.evmgrcPort || clientEntity.evmgrcPort,
        cvd_port: client.cvdPort || clientEntity.cvdPort,

        // Client properties
        cluster_type: clientProps.clusterType,
        is_deleted_client: clientProps.IsDeletedClient || false,

        // Client description
        client_description: client.clientDescription,
        install_directory: client.installDirectory,

        timestamp: timestamp
      };
    }

    // Process GET /Client/{clientId} response (detailed properties) - if present
    const clientDetails = apiData?.clientDetails || [];

    for (const clientDetail of clientDetails) {
      const clientEntity = clientDetail.client?.clientEntity || clientDetail.clientEntity;
      const clientProps = clientDetail.clientProps || clientDetail.client?.clientProps || {};
      const client = clientDetail.client || {};

      if (!clientEntity || !clientEntity.clientId) continue;

      // Filter deleted clients
      if (clientProps.IsDeletedClient === true) continue;

      // Build item_id using central method
      const entity: ClientEntity = {
        id: clientEntity.clientId,
        guid: clientEntity.clientGUID,
        clientName: clientEntity.clientName || ''
      };
      const itemId = this.buildItemId(entity, hostcfgId);

      // Merge or create detailed configuration
      if (!result[itemId]) {
        result[itemId] = {
          client_name: clientEntity.clientName,
          client_id: clientEntity.clientId,
          timestamp: timestamp
        };
      }

      // === CRITICAL: Version and patches ===
      const versionInfo = client.versionInfo || {};
      result[itemId] = {
        ...result[itemId],
        version: versionInfo.version,
        update_status: versionInfo.UpdateStatus,
        galaxy_release: versionInfo.GalaxyRelease?.ReleaseString,

        // === OS Information ===
        os_type: client.osInfo?.Type,
        os_subtype: client.osInfo?.SubType,
        os_id: client.osInfo?.osId,
        os_name: client.osInfo?.OsDisplayInfo?.OSName,
        processor_type: client.osInfo?.OsDisplayInfo?.ProcessorType,

        // === CRITICAL: Time synchronization ===
        clock_skew_seconds: client.ClockSkewInSeconds,
        timezone_id: client.TimeZone?.TimeZoneID,
        timezone_name: client.TimeZone?.TimeZoneName,
        timezone_set_by_user: client.timezoneSetByUser,

        // === CRITICAL: Network communication ===
        client_interface: clientProps.ClientInterface,
        byte_order: clientProps.byteOrder,

        // === Firewall configuration ===
        configure_firewall: clientProps.firewallConfiguration?.configureFirewallSettings,
        is_trivial_config: clientProps.firewallConfiguration?.isTrivialConfig,
        is_roaming_client: clientProps.firewallConfiguration?.firewallOptions?.isRoamingClient,
        is_dmz: clientProps.firewallConfiguration?.firewallOptions?.isDMZ,
        firewall_lockdown: clientProps.firewallConfiguration?.firewallOptions?.lockdown,
        force_ssl: clientProps.firewallConfiguration?.firewallOptions?.foreceSSL,
        tunnel_port: clientProps.firewallConfiguration?.firewallOptions?.tunnelconnectionPort,

        // === IMPORTANT: Client type ===
        is_commserver: clientProps.IsCommServer,
        is_media_agent: clientProps.isMA,
        is_virtual_client: clientProps.IsVirtualClient,
        is_personal_workstation: clientProps.isPersonalWorkstation,
        client_no_physical_machine: clientProps.ClientNoPhysicalMachine,
        is_1touch_client: clientProps.is1TouchClient,

        // === IMPORTANT: Deduplication ===
        perform_client_side_dedup: clientProps.deDuplicationProperties?.performClientSideDeduplication,
        client_side_dedup_type: clientProps.deDuplicationProperties?.clientSideDeduplication,
        enable_client_disk_cache: clientProps.deDuplicationProperties?.enableClientSideDiskCache,
        enable_high_latency_opt: clientProps.deDuplicationProperties?.enableHighLatencyOptimization,
        cache_buffer_size_mb: clientProps.deDuplicationProperties?.cacheBufferSize,
        max_cache_db: clientProps.deDuplicationProperties?.maxCacheDb,

        // === Cache settings ===
        cache_source: clientProps.cacheSource,
        is_remote_cache_enabled: clientProps.isRemoteCacheEnabled,
        dm2_cache_threshold_mb: clientProps.dm2CacheThresholdMB,
        dm2_cache_retention_days: clientProps.dm2CacheRetentionDays,
        dm2_cache_dir: clientProps.dm2CacheDir?.path,
        block_level_cache_dir: clientProps.BlockLevelCacheDir,

        // === IMPORTANT: Job configuration ===
        job_priority: clientProps.JobPriority,
        job_results_threshold_mb: clientProps.JobResultsThresholdMB,
        job_results_retention_days: clientProps.JobResultsRetentionDays,
        job_results_dir: client.jobResulsDir?.path,
        queue_jobs_if_conflicting: clientProps.queueJobsIfOtherConflictingJobsAreActive,

        // === Network throttling ===
        enable_network_throttle: clientProps.networkThrottle?.enableThrottle,

        // === Network error handling ===
        enable_retry_on_network_error: clientProps.EnableRetryOnNetworkError,
        retry_count_on_network_error: clientProps.RetryCountOnNetworkError,
        retry_frequency_seconds: clientProps.RetryFrequencyInSecOnNetworkError,

        // === Encryption ===
        encryption_settings: clientProps.encryptionSettings,
        cipher_type: clientProps.CipherType,
        encrypt_key_length: clientProps.EncryptKeyLength,

        // === Access control ===
        enable_access_control: clientProps.enableAccessControl,
        restore_access_flag: clientProps.RestoreAccessFlag,

        // === Backup-specific settings ===
        enable_snap_backups: clientProps.EnableSnapBackups,
        snap_backup_ma_installed: clientProps.SnapBackupMAInstalled,
        is_qsnap_installed: clientProps.isQsnapInstalled,

        // === Content indexing ===
        enable_content_indexing: clientProps.EnableContentIndexing,
        content_index_engine_installed: clientProps.ContentIndexEngineInstalled,
        is_indexing_v2: clientProps.isIndexingV2,
        optimize_data_for_search: clientProps.OptimizeDataForSearch,

        // === Web server ===
        is_web_server_installed: clientProps.isWebServerInstalled,
        is_web_search_server_installed: clientProps.iswebSearchServerInstalled,

        // === Data classification ===
        is_dc_installed: clientProps.IsDCInstalled,
        file_level_analytics_license: clientProps.fileLevelAnalyticsLicense,

        // === Updates ===
        auto_update_location: clientProps.AutoUpdateLocation,
        store_patch_locally: clientProps.StorePatchLocally,
        binary_set_id: clientProps.BinarySetID,

        // === RPO/RTO ===
        rpo_minutes: clientProps.advancedClientProperties?.rpoMinutes,
        rto_minutes: clientProps.advancedClientProperties?.rtoMinutes,
        exclude_from_sla: clientProps.advancedClientProperties?.excludeFromSLA,

        // === Activity control ===
        enable_data_recovery: clientProps.activityControl?.EnableDataRecovery,
        enable_data_management: clientProps.activityControl?.EnableDataManagement,
        enable_online_content_index: clientProps.activityControl?.EnableOnlineContentIndex
      };
    }

    return result;
  }

  /**
   * Generate health status
   * Note: Client status is NOT directly available from API
   * Heuristic: If client has active/running jobs, assume it's online
   */
  generateHealthStatus(
    apiData: any,
    hostcfgId: string
  ): HealthStatusItem[] {
    const items: HealthStatusItem[] = [];

    const clients = apiData?.clients?.clientProperties || [];

    // Build map of clientId -> hasActiveJobs
    const clientActiveJobsMap = new Map<number, boolean>();
    const jobs = apiData?.jobs?.jobs || [];
    for (const jobWrapper of jobs) {
      const jobSummary = jobWrapper.jobSummary;
      if (!jobSummary) continue;

      const jobStatus = (jobSummary.status || '').toLowerCase();
      const isRunning = jobStatus === 'running' || jobStatus === 'pending';

      // Check clientId from various possible locations
      const clientId = jobSummary.subclient?.clientId ||
        jobSummary.destinationClient?.clientId ||
        jobSummary.clientId;

      if (clientId && isRunning) {
        clientActiveJobsMap.set(clientId, true);
      }
    }

    for (const clientProp of clients) {
      const clientEntity = clientProp.client?.clientEntity || clientProp.clientEntity;
      const clientProps = clientProp.client?.clientProps || clientProp.clientProps || {};

      if (!clientEntity || !clientEntity.clientId) continue;

      // Filter deleted clients
      if (clientProps.IsDeletedClient === true) continue;

      // Build item_id using central method
      const entity: ClientEntity = {
        id: clientEntity.clientId,
        guid: clientEntity.clientGUID,
        clientName: clientEntity.clientName || ''
      };
      const itemId = this.buildItemId(entity, hostcfgId);

      // Heuristic: If client has active jobs, assume it's online
      const hasActiveJobs = clientActiveJobsMap.get(clientEntity.clientId) || false;
      const status: 'ok' | 'warning' | 'error' | 'unknown' = hasActiveJobs ? 'ok' : 'unknown';
      const statusMessage = hasActiveJobs
        ? 'Client has active jobs (assumed online)'
        : 'Client status not available from API (no active jobs detected)';

      items.push({
        name: clientEntity.clientName || clientEntity.displayName || `Client ${clientEntity.clientId}`,
        item_id: itemId,
        status: status,
        data: statusMessage
      });
    }

    return items;
  }
}

