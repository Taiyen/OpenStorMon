import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { MigrationInterface, QueryRunner } from "typeorm";

export class VspgInitiatorMetrics1733129747771 implements MigrationInterface {
  name = 'VspgInitiatorMetrics1733129747771'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vspg_port', 'io_rate_initiator', 'initiator_io_rate', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vspg_port', 'data_rate_initiator', 'initiator_data_rate', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vspg_port', 'resp_t_initiator', 'initiator_resp_t', queryRunner);


  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vspg_port', 'initiator_io_rate', 'io_rate_initiator', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vspg_port', 'initiator_data_rate', 'data_rate_initiator', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_vspg_port', 'initiator_resp_t', 'resp_t_initiator', queryRunner);

  }
  
}