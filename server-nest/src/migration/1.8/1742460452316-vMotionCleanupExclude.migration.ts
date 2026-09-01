import { MigrationInterface, QueryRunner } from "typeorm";

export class vMotionCleanupExclude1742460452316 implements MigrationInterface {
  name = 'vMotionCleanupExclude1742460452316'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
        update object_items oi set deleted_at = null where subsystem in ('esxi_vm', 'node_vm', 'host_vm', 'server_vm')
    `);

  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}