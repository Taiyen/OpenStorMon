import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class addDataInBitsLanSan1753863051897 implements MigrationInterface {
  name = 'addDataInBitsLanSan1753863051897'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_device', 'tmp1', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_device', 'tmp2', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_sanport', 'tmp0', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_sanport', 'tmp1', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'tmp3', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'tmp4', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sancisco_sanport', 'tmp0', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_sanport', 'tmp1', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sannav_device', 'tmp1', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sannav_device', 'tmp2', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sannav_sanport', 'tmp0', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sannav_sanport', 'tmp1', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lancisco_device', 'tmp2', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_device', 'tmp3', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'tmp2', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'tmp3', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lancisco_portchannel', 'tmp2', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_portchannel', 'tmp3', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lancisco_vlan', 'tmp2', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_vlan', 'tmp3', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_device', 'tmp2', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_device', 'tmp3', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_physical', 'tmp2', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_physical', 'tmp3', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_portchannel', 'tmp2', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_portchannel', 'tmp3', 'bits_data_in',  queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_vlan', 'tmp2', 'bits_data_out', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_vlan', 'tmp3', 'bits_data_in',  queryRunner);

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_device', 'bits_data_out', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_device', 'bits_data_in',  'tmp2', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_sanport', 'bits_data_out', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sanbrcd_sanport', 'bits_data_in',  'tmp1', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'bits_data_out', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_device', 'bits_data_in',  'tmp4', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sancisco_sanport', 'bits_data_out', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sancisco_sanport', 'bits_data_in',  'tmp1', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sannav_device', 'bits_data_out', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sannav_device', 'bits_data_in',  'tmp2', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_sannav_sanport', 'bits_data_out', 'tmp0', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_sannav_sanport', 'bits_data_in',  'tmp1', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lancisco_device', 'bits_data_out', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_device', 'bits_data_in',  'tmp3', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'bits_data_out', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_physical', 'bits_data_in',  'tmp3', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lancisco_portchannel', 'bits_data_out', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_portchannel', 'bits_data_in',  'tmp3', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lancisco_vlan', 'bits_data_out', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lancisco_vlan', 'bits_data_in',  'tmp3', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_device', 'bits_data_out', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_device', 'bits_data_in',  'tmp3', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_physical', 'bits_data_out', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_physical', 'bits_data_in',  'tmp3', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_portchannel', 'bits_data_out', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_portchannel', 'bits_data_in',  'tmp3', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_lanothers_vlan', 'bits_data_out', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_lanothers_vlan', 'bits_data_in',  'tmp3', queryRunner);

  }

}
