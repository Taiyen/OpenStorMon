import { BaseProcessor } from "./BaseProcessor";
import { IBackupJob, JobStatusEnum } from "../Types";
import { HealthCalculator, HealthState } from "./HealthCalculator";
import { ServiceLogger } from "ts-modules/ServiceLogger";

export class JobsProcessor extends BaseProcessor {
  // To track already created server activities
  private createdServerActivities: Set<string> = new Set<string>();

  constructor(hostcfgId: string, logger: ServiceLogger) {
    super(hostcfgId, logger);
    // Reset the activity list when creating a new instance
    this.createdServerActivities = new Set<string>();
  }

  getProcessorKey(): string {
    return "jobs";
  }

  supportsOperation(operationId: string): boolean {
    //return operationId.startsWith("VbrJobs_");
    return operationId ? operationId.startsWith("VbrJobs_") : false;
  }

  generateConf(jobs: any[]): Record<string, any> {
    return {
      [this.hostcfgId]: {
        conf: {
          jobs: jobs.map(job => {
            try {
              return {
                id: job.getJobId(),
                status: job.status,
                name: job.name,
                lastRunMS: job.lastRun,
              };
            } catch (error) {
              this.logger.error(`Error getting job ID for job ${job.name || 'Unknown'}: ${error.message}`);
              this.logger.debug(`Skipping invalid job in conf generation`);
              return null;
            }
          }).filter(job => job !== null), // Remove null entries (invalid jobs)
        },
      },
    };
  }

  // Method to reset the list of activities (can be called from MetricsAggregator between processing different datasets)
  public resetServerActivities(): void {
    this.logger.debug(`Reset server activities list for ${this.hostcfgId}. Previous contents: ${JSON.stringify(Array.from(this.createdServerActivities))}`, 2);
    this.createdServerActivities = new Set<string>();
  }

  // Method to add a serverId to the list of activities
  private registerServerActivity(serverId: string, modelName: string): string {
    const uniqueItemId = serverId === 'summary' ?
      `${this.hostcfgId}_job_activity` :
      `${this.hostcfgId}_${serverId}_job_activity`;
    this.createdServerActivities.add(uniqueItemId);
    this.logger.debug(`Registered new server activity: ${uniqueItemId}, current set: ${JSON.stringify(Array.from(this.createdServerActivities))}`, 2);
    return uniqueItemId;
  }

  // Method to check if serverId already has an activity
  private hasServerActivity(serverId: string, modelName: string): boolean {
    const uniqueItemId = serverId === 'summary' ?
      `${this.hostcfgId}_job_activity` :
      `${this.hostcfgId}_${serverId}_job_activity`;
    return this.createdServerActivities.has(uniqueItemId);
  }

  public generateArchitecture(jobs: IBackupJob[], modelName: string): any[] {
    this.logger.debug(`Generating architecture for model: ${modelName}, found ${jobs.length} jobs.`, 1);

    if (jobs.length === 0) {
      this.logger.debug(`No jobs found for model: ${modelName}`, 1);
      return [];
    }

    const architecture: any[] = [];
    const modelHash = `${this.hostcfgId}.jobs.${modelName}`;

    // Get all server IDs first
    const getAllServersIdFromJobs = () => {
      const serverIds = new Set<string>();
      let serverCount = 0;

      jobs.forEach(job => {
        serverCount++;
        if (job.backupServerId) {
          const sid = String(job.backupServerId);
          serverIds.add(sid);
          this.logger.debug(`Server ID ${sid} found in job ${job.name || 'unknown'}`, 1);
        } else {
          this.logger.debug(`No server ID found in job ${job.name || 'unknown'}`, 1);
        }
      });

      this.logger.debug(`Checked ${serverCount} jobs, found ${serverIds.size} unique server IDs`, 1);
      return Array.from(serverIds);
    };

    const serverIds = getAllServersIdFromJobs();
    this.logger.debug(`Found server IDs: ${JSON.stringify(serverIds)}`, 2);

    // Add summary architecture for all servers only if it hasn't been created yet
    const summaryItemId = `${this.hostcfgId}_job_activity`;
    if (!this.hasServerActivity('summary', modelName)) {
      this.registerServerActivity('summary', modelName);
      architecture.push({
        hostcfg_id: this.hostcfgId,
        hw_type: "veeam",
        item_id: summaryItemId,
        label: "Total Job Activity",
        parents: [this.hostcfgId],
        subsystem: "jobactivity",
      });
      this.logger.debug(`Created summary architecture for all servers`, 1);
    } else {
      this.logger.debug(`Summary architecture already exists`, 1);
    }

    // Create job activity entries for each server
    serverIds.forEach(serverId => {
      if (!this.hasServerActivity(serverId, modelName)) {
        const itemId = this.registerServerActivity(serverId, modelName);
        architecture.push({
          hostcfg_id: this.hostcfgId,
          hw_type: "veeam",
          item_id: itemId,
          label: "Job Activity",
          parents: [this.hostcfgId, `${this.hostcfgId}_${serverId}`],
          subsystem: "jobactivity",
        });
      }
    });

    // Add job entries
    jobs.forEach(job => {
      try {
        const jobId = job.getJobId();
        if (!jobId) {
          this.logger.debug(`Error: Job missing ID: ${job.name}`, 1);
          return; // Skip this job
        }

        const jobServerParent = job.backupServerId
          ? `${this.hostcfgId}_${job.backupServerId}`
          : null;

        architecture.push({
          hostcfg_id: this.hostcfgId,
          hw_type: "veeam",
          item_id: `${jobId}`,
          label: job.name,
          parents: jobServerParent ? [this.hostcfgId, jobServerParent] : [this.hostcfgId],
          subsystem: modelName.toLocaleLowerCase()
        });
      } catch (error) {
        this.logger.error(`Error processing job ${job.name || 'Unknown'} in architecture: ${error.message}`);
        this.logger.debug(`Skipping invalid job in architecture generation`);
        // Continue with next job
      }
    });

    return architecture;
  }

  generatePerf(jobs: IBackupJob[], timestamp: number, modelName: string): Record<string, any> {
    this.logger.debug(`Generating job perf for model: ${modelName}, total jobs: ${jobs.length}`, 1);

    return jobs.reduce((acc, job) => {
      try {
        const jobKey = `${job.getJobId()}`;
        const isNone = job.jobStatusNumeric === JobStatusEnum.None;
        this.logger.debug(`Processing job ${job.getJobId()} with status numeric (${job.jobStatusNumeric}) and status ${job.status} is (${job.jobStatusNumeric === JobStatusEnum.Running ? 'running' : ' ... '}) -> Hashed ID: ${jobKey}`, 1);

        acc[jobKey] = {
          [timestamp]: {
            jobs_unknown: isNone ? 0 : (job.jobStatusNumeric === JobStatusEnum.Unknown ? 1 : 0),
            jobs_none: 0,
            jobs_success: isNone ? 0 : (job.jobStatusNumeric === JobStatusEnum.Success ? 1 : 0),
            jobs_warning: isNone ? 0 : (job.jobStatusNumeric === JobStatusEnum.Warning ? 1 : 0),
            jobs_fail: isNone ? 0 : (job.jobStatusNumeric === JobStatusEnum.Failed ? 1 : 0),
            jobs_active: isNone ? 0 : (job.jobStatusNumeric === JobStatusEnum.Running ? 1 : 0),
            jobs_status: job.jobStatusNumeric,
            jobs_transferred: job.lastTransferredDataBytes || 0,
            jobs_avg_duration: job.avgDurationSec || 0,
            jobs_last_duration: job.lastRunDurationMs || 0,
            jobs_last_run: job.lastRunTimestamp || 0
          }
        };
      } catch (error) {
        this.logger.error(`Error processing job ${job.name || 'Unknown'} in perf generation: ${error.message}`);
        this.logger.debug(`Skipping invalid job in perf generation`);
        // Continue with next job
      }

      return acc;
    }, {});
  }

  generateHealthStatus(jobs: any[]): { state: HealthState } {
    return { state: HealthCalculator.calculateJobsHealth(jobs) };
  }
}

