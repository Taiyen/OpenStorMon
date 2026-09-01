import { Severity } from "@xormon/common/constants/healthStatusMirror.constants";
import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class retypeSeverityColumn1724834829842 implements MigrationInterface {
  name = 'retypeSeverityColumn1724834829842'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn("health_status_mirror_rel", "severity");
    await queryRunner.addColumn("health_status_mirror_rel", new TableColumn({name: "severity", type: "varchar(10)", default: "'unknown'", isNullable: false}))
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn("health_status_mirror_rel", "severity");
    await queryRunner.addColumn("health_status_mirror_rel", new TableColumn({name: "severity", type: "int", default: 0, isNullable: false}))
  }
  
}