import { MigrationInterface, QueryRunner } from "typeorm";

export class GroupUserSequenceFix1716382919739 implements MigrationInterface {
  name = 'GroupUserSequenceFix1716382919739'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      select nextval('users_user_id_seq'::regclass)
    `);
    await queryRunner.query(`
      select nextval('groups_group_id_seq'::regclass)
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}