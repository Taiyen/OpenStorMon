import { MigrationInterface, QueryRunner } from "typeorm";

export class RevertDeletedAtLinuxJobs1748247053764 implements MigrationInterface {
  name = 'RevertDeletedAtLinuxJobs1748247053764'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
     await queryRunner.query(`update object_items oi set deleted_at = null where oi.subsystem = 'job' and oi.updated_at > now() - interval '30 day'`);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}