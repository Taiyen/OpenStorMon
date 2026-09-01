import { BaseProcessor } from "./BaseProcessor";
import { IRepository, VbrObjectType, BackupRepositoryType } from "../Types";
import { HealthCalculator, HealthState } from "./HealthCalculator";
import { BaseRepository } from "../api/v2.2/models/BaseRepository";
import { ServiceLogger } from "ts-modules/ServiceLogger";
import { normalizeCapacityMetrics } from "../../shared/helpers/CapacityMetricsHelper";

/**
 * Processor for handling Veeam backup repositories
 * Provides methods for processing repository data, generating architecture and performance metrics
 */
export class RepositoriesProcessor extends BaseProcessor {
  constructor(hostcfgId: string, logger: ServiceLogger) {
    super(hostcfgId, logger);
  }

  /**
   * Returns processor key for identification in MetricsAggregator
   */
  getProcessorKey(): string {
    return "repository";
  }

  /**
   * Checks if this processor supports the given API operation
   * @param operationId API operation ID
   */
  supportsOperation(operationId: string): boolean {
    return ["Vbr_GetBackupRepositories", "Vbr_GetScaleOutRepositories", "Vbr_GetObjectStorages"].includes(operationId);
  }

  /**
   * Generates configuration data for repositories
   * @param repositories Array of repository objects
   */
  generateConf(repositories: BaseRepository[]): Record<string, any> {
    return {
      [this.hostcfgId]: {
        conf: {
          repositories: repositories.map(repo => ({
            id: `${repo.getUId()}.repositories.${repo.name}`,
            name: repo.name,
            type: repo.type
          })),
        },
      },
    };
  }

  /**
   * Generates architecture data for repositories
   * @param repositories Array of repository objects
   * @param modelName Name of the model (e.g., "backuprepositoryinfo", "objectstorageinfo", "scaleoutrepositoryinfo")
   * @param globallyCreatedFolders A Set to track folder item_ids created across all repository types for a backup server.
   */
  generateArchitecture(repositories: IRepository[], modelName: string, globallyCreatedFolders: Set<string>): any[] {
    this.logger.debug(`RepositoriesProcessor generating architecture for ${repositories.length} repositories of model ${modelName}`, 1);
    if (repositories.length === 0) return [];

    const architecture: any[] = [];
    const createdIntermediateRepos = new Set<string>();

    repositories.forEach(repo => {
      if (!repo.backupServerId || !repo.getUId()) {
        this.logger.error(`Repository missing backupServerId or UId, skipping: ${JSON.stringify(repo)}`);
        return;
      }

      const backupServerId = repo.backupServerId;
      const repoUid = repo.getUId();
      const repoId = repo.getId(); // Original ID, might be useful for labels or if needed elsewhere

      const managerParent = this.hostcfgId;
      const backupServerParent = `${this.hostcfgId}_${backupServerId}`;

      let specificRepoParentFolderId = "";
      let specificRepoParentFolderSubsystem = "";
      let specificRepoParentFolderLabel = "";

      let intermediateRepoId = "";
      let intermediateRepoSubsystem = "";
      let intermediateRepoParents: string[] = [];

      const actualRepoItemId = `${this.hostcfgId}_${backupServerId}_${repoUid}`;
      const actualRepoSubsystem = modelName.toLowerCase(); // e.g., "backuprepositoryinfo"

      // Determine folder and intermediate repo type based on repo.type and modelName
      const isCloudRelated = modelName.toLowerCase() === "objectstorageinfo" ||
        modelName.toLowerCase() === "scaleoutrepositoryinfo" || // Added ScaleOut here
        BackupRepositoryType.Cloud === repo.type ||
        BackupRepositoryType.AmazonS3 === repo.type ||
        BackupRepositoryType.MicrosoftAzureBlobStorage === repo.type || // Common cloud types
        BackupRepositoryType.GoogleCloudStorage === repo.type ||
        BackupRepositoryType.S3Compatible === repo.type ||
        BackupRepositoryType.IBMCloudObjectStorage === repo.type ||
        BackupRepositoryType.AmazonS3Glacier === repo.type ||
        BackupRepositoryType.MicrosoftAzureArchiveStorage === repo.type ||
        BackupRepositoryType.GoogleCloudArchiveStorage === repo.type ||
        BackupRepositoryType.WasabiCloudStorage === repo.type ||
        BackupRepositoryType.VeeamDataCloudVault === repo.type ||
        BackupRepositoryType.S3Integrated === repo.type;

      if (isCloudRelated) { // Combined logic for all cloud-related repositories including ScaleOut
        specificRepoParentFolderId = `${this.hostcfgId}_${backupServerId}_tenantbackuprepositoryfolder`;
        specificRepoParentFolderSubsystem = VbrObjectType.TenantBackupRepositoryFolder.toLowerCase();
        specificRepoParentFolderLabel = "Cloud Repositories";

        // The intermediate repository for both ObjectStorage and ScaleOut

        let intermediatePrefix = "cloud";
        if (modelName.toLowerCase() === "scaleoutrepositoryinfo") {
          intermediatePrefix = "scaleout_as_cloud";  
        }
        intermediateRepoId = `${this.hostcfgId}_${backupServerId}_${intermediatePrefix}_${repoUid}`;
        intermediateRepoSubsystem = VbrObjectType.CloudRepository.toLowerCase();
        intermediateRepoParents = [managerParent, backupServerParent, specificRepoParentFolderId];

      } else { // Standard backup repositories (Windows, Linux, SMB etc.) an other non-cloud types
        specificRepoParentFolderId = `${this.hostcfgId}_${backupServerId}_backuprepositoryfolder`;
        specificRepoParentFolderSubsystem = VbrObjectType.BackupRepositoryFolder.toLowerCase();
        specificRepoParentFolderLabel = "Backup Repositories";

        intermediateRepoId = `${this.hostcfgId}_${backupServerId}_repo_${repoUid}`;
        intermediateRepoSubsystem = VbrObjectType.BackupRepository.toLowerCase();
        intermediateRepoParents = [managerParent, backupServerParent, specificRepoParentFolderId];
      }

      // Create the specific parent folder if not already created
      if (specificRepoParentFolderId && !globallyCreatedFolders.has(specificRepoParentFolderId)) {
        architecture.push({
          hostcfg_id: this.hostcfgId,
          hw_type: "veeam",
          item_id: specificRepoParentFolderId,
          label: specificRepoParentFolderLabel,
          parents: [managerParent, backupServerParent],
          subsystem: specificRepoParentFolderSubsystem,
        });
        globallyCreatedFolders.add(specificRepoParentFolderId);
        this.logger.debug(`Created folder: ${specificRepoParentFolderId} for backupServer ${backupServerId}`, 2);
      }

      // Create the intermediate repository object if not already created
      if (intermediateRepoId && !createdIntermediateRepos.has(intermediateRepoId)) {
        architecture.push({
          hostcfg_id: this.hostcfgId,
          hw_type: "veeam",
          item_id: intermediateRepoId,
          label: repo.name, // Label of intermediate is the name of the actual repo
          parents: intermediateRepoParents,
          subsystem: intermediateRepoSubsystem,
        });
        createdIntermediateRepos.add(intermediateRepoId);
        this.logger.debug(`Created intermediate repo: ${intermediateRepoId} for repo ${repoUid}`, 2);
      }

      // Create the actual repository item (info object)
      const actualRepoParents = [
        managerParent,
        backupServerParent,
        specificRepoParentFolderId, // Parent folder
        intermediateRepoId, // Intermediate repository object
      ].filter(p => p); // Filter out empty strings if any intermediate step is skipped

      architecture.push({
        hostcfg_id: this.hostcfgId,
        hw_type: "veeam",
        item_id: actualRepoItemId,
        label: repo.name,
        parents: actualRepoParents,
        subsystem: actualRepoSubsystem, // e.g., "backuprepositoryinfo"
      });
      this.logger.debug(`Created actual repo item: ${actualRepoItemId} for repo ${repoUid}`, 2);
    });

    this.logger.debug(`RepositoriesProcessor finished generating architecture. Total items: ${architecture.length}`, 1);
    return architecture;
  }

  /**
   * Generates performance metrics for repositories
   * @param repositories Array of repository objects
   * @param timestamp Current timestamp
   * @param modelName Name of the model
   */
  generatePerf(repositories: any[], timestamp: number, modelName: string): Record<string, any> {
    this.logger.debug(`Generating repository perf for model: ${modelName}, total repositories: ${repositories.length}`, 1);

    const result = {};

    repositories.forEach(repo => {
      const repoKeyHash = `${this.hostcfgId}_${repo.backupServerId}_${repo.getUId()}`;

      // Calculate capacity metrics based on available properties.
      // The API can return inconsistent values (used > total, negative free),
      // so normalizeCapacityMetrics clamps them before storing.
      const capacityTotal = repo.capacityBytes || 0;
      const capacity = normalizeCapacityMetrics({
        total: capacityTotal,
        used: typeof repo.usedSpaceBytes === 'number' ? repo.usedSpaceBytes : undefined,
        free: typeof repo.freeSpaceBytes === 'number' ? repo.freeSpaceBytes : undefined
      });

      if (typeof repo.usedSpaceBytes !== 'number' && typeof repo.freeSpaceBytes !== 'number') {
        this.logger.debug(`No space metrics available for repository ${repoKeyHash}`, 1);
      }

      this.logger.debug(`Repository ${repoKeyHash} metrics: ${JSON.stringify(capacity, null, 2)}`, 2);

      result[repoKeyHash] = {
        [timestamp]: {
          capacity_total: capacity.capacity_total,
          capacity_used: capacity.capacity_used,
          capacity_used_percent: capacity.capacity_used_percent,
          capacity_free: capacity.capacity_free
        }
      };
    });

    const perfData = {
      [modelName]: result
    };

    return perfData;
  }

  /**
   * Generates health status for repositories
   * @param repositories Array of repository objects
   */
  generateHealthStatus(repositories: any[]): { state: HealthState } {
    return { state: HealthCalculator.calculateRepositoriesHealth(repositories) };
  }
}
