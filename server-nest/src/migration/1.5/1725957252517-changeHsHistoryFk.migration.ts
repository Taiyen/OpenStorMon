import { MigrationInterface, QueryRunner, TableForeignKey } from "typeorm";

export class changeHsHistoryFk1725957252517 implements MigrationInterface {
  name = 'changeHsHistoryFk1725957252517'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropForeignKey("public.health_status_history", "FK_ba60236d9a64e0a200aa211583c");

  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE public.health_status_history ADD CONSTRAINT "FK_ba60236d9a64e0a200aa211583c" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE')
  }
  
}