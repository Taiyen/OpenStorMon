import { MigrationInterface, QueryRunner } from "typeorm";

export class MappingCleanup1718716874724 implements MigrationInterface {
  name = 'MappingCleanup1718716874724'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DELETE FROM public.agent_mappings am WHERE am.item_id ILIKE 'linux%' OR am.item_id ILIKE 'power%'
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}