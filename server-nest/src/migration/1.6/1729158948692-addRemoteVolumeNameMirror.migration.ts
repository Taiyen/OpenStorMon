import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class addRemoteVolumeNameMirror1729158948692 implements MigrationInterface {
  name = 'addRemoteVolumeNameMirror1729158948692'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn("public.health_status_mirror_rel", new TableColumn({
      name: "target_vol_name",
      type: "varchar(255)",
      isNullable: true
    }))
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn("public.health_status_mirror_rel", "target_vol_name");
  }

}