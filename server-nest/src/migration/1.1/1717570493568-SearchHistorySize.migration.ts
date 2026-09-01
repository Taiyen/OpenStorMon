import { MigrationInterface, QueryRunner } from "typeorm";

export class SearchHistorySize1717570493568 implements MigrationInterface {
  name = 'SearchHistorySize1717570493568'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    // insert {"searchHistoryLimit": 40} in public.users, column configuration, for every user that does not have configuration.searchHistoryLimit
    await queryRunner.query(
      `UPDATE public.users SET configuration = jsonb_set(COALESCE(configuration, '{}')::jsonb, '{searchHistoryLimit}', '40'::jsonb, true) WHERE configuration IS NULL OR configuration::text NOT LIKE '%searchHistoryLimit%'`
    )
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    // remove the searchHistoryLimit from public.users.configuration, keep the rest of the jsonb
    await queryRunner.query(
      `UPDATE public.users SET configuration = configuration - 'searchHistoryLimit'`
    )
    
  }
  
}