import { ObjectItem } from '@xormon/entity/objectItem.entity';
import { VeeamRepository } from './VeeamRepository';
import { Repository } from 'typeorm';

export class VeeamJobRepository extends VeeamRepository {
  constructor(objectItemsRepository: Repository<ObjectItem>) {
    super(objectItemsRepository);
  }

  /**
   * Finds VM backup jobs for a parent
   * @param parentId Parent ID
   * @returns Promise with VM backup jobs
   */
  async findVmBackupJobs(parentId: string): Promise<ObjectItem[]> {
    return this.findBySubsystem('vmbackupjob', parentId);
  }

  /**
   * Finds VM replication jobs for a parent
   * @param parentId Parent ID
   * @returns Promise with VM replication jobs
   */
  async findVmReplicationJobs(parentId: string): Promise<ObjectItem[]> {
    return this.findBySubsystem('vmreplicationjob', parentId);
  }

  /**
   * Finds object storage backup jobs for a parent
   * @param parentId Parent ID
   * @returns Promise with object storage backup jobs
   */
  async findObjectStorageBackupJobs(parentId: string): Promise<ObjectItem[]> {
    return this.findBySubsystem('objectstoragebackupjob', parentId);
  }

  /**
   * Finds all jobs for a parent
   * @param parentId Parent ID
   * @returns Promise with all jobs
   */
  async findAllJobs(parentId: string): Promise<ObjectItem[]> {
    return this.findBySubsystems([
      'vmbackupjob',
      'vmreplicationjob',
      'vmcopyjob',
      'objectstoragebackupjob',
      'clouddirectorbackupjob',
      'vmsnapshotonlyjob',
      'backuptotapejob',
      'filetotapejob',
      'surebackupjob',
      'agentbackupjob',
      'applicationbackupjob',
      'transactionlogbackupjob',
    ], parentId);
  }
}