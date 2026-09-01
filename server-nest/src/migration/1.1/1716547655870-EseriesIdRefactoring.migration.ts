import { MigrationInterface, QueryRunner } from "typeorm";

export class EseriesIdRefactoring1716547655870 implements MigrationInterface {
  name = 'EseriesIdRefactoring1716547655870'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    // Delete relations
    await queryRunner.query(`
      DELETE FROM public.item_relations WHERE child IN (SELECT item_id FROM public.object_items WHERE hw_type = 'eseries' AND subsystem IN ('port', 'node'))
    `);
    // Delete items
    await queryRunner.query(`
      DELETE FROM public.object_items WHERE hw_type = 'eseries' AND subsystem IN ('port', 'node')
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}