import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class addLanDiscardsMetrics1750244482361 implements MigrationInterface {
  name = 'addLanDiscardsMetrics1750244482361'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_device', 'tmp0', 'discards_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_device', 'tmp1', 'discards_in', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'tmp0', 'discards_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'tmp1', 'discards_in', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_portchannel', 'tmp0', 'discards_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_portchannel', 'tmp1', 'discards_in', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_vlan', 'tmp0', 'discards_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_vlan', 'tmp1', 'discards_in', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_device', 'tmp0', 'discards_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_device', 'tmp1', 'discards_in', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_physical', 'tmp0', 'discards_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_physical', 'tmp1', 'discards_in', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_portchannel', 'tmp0', 'discards_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_portchannel', 'tmp1', 'discards_in', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_vlan', 'tmp0', 'discards_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_vlan', 'tmp1', 'discards_in', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_device', 'discards_out', 'tmp0',  queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_device', 'discards_in', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'discards_out', 'tmp0',  queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'discards_in', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_portchannel', 'discards_out', 'tmp0',  queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_portchannel', 'discards_in', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_vlan', 'discards_out', 'tmp0',  queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_vlan', 'discards_in', 'tmp1', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_device', 'discards_out', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_device', 'discards_in', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_physical', 'discards_out', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_physical', 'discards_in', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_portchannel', 'discards_out', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_portchannel', 'discards_in', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_vlan', 'discards_out', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_vlan', 'discards_in', 'tmp1', queryRunner);
  }

}
