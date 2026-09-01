import { MigrationInterface, QueryRunner } from "typeorm";

export class RemoveSelfmonMappings1762858372573 implements MigrationInterface {
  name = 'RemoveSelfmonMappings1762858372573';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const result = await queryRunner.query(`SELECT item_id FROM public.item_properties WHERE property_name = 'selfmonitoring' AND property_value = 'yes'`);
    if (result.length > 0) {
      for (const item of result) {
        console.log(result);
        await queryRunner.query(`DELETE FROM public.agent_mappings WHERE agent_id = '${item.item_id}'`);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}