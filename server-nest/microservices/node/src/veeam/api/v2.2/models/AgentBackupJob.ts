import { BaseBackupJob } from "./BaseBackupJob";

export class AgentBackupJob extends BaseBackupJob {
  agentBackupJobUid: string | null = null;

  constructor(data: Partial<AgentBackupJob> = {}) {
    super(data);
    Object.assign(this, data);
  }

  getJobId(): string {
    return this.validateId(this.agentBackupJobUid, "agentBackupJobUid");
  }
}