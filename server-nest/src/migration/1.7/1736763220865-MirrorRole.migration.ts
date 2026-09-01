import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class MirrorRole1736763220865 implements MigrationInterface {
  name = 'MirrorRole1736763220865'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn("public.health_status_mirror_rel", new TableColumn({
      name: "role",
      type: "varchar(255)",
      isNullable: true
    }))
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn("public.health_status_mirror_rel", "role");
  }
  
}