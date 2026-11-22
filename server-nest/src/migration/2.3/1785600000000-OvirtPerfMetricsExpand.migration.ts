import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

/**
 * Surface additional oVirt DWH perf metrics by renaming pre-allocated tmp
 * columns (no data rewrite, propagates through continuous aggregates):
 *   host      -> active_vms
 *   host NIC  -> receive/transmit utilization %, dropped packets/s
 *   VM NIC    -> receive/transmit utilization %, dropped packets/s
 */
export class OvirtPerfMetricsExpand1785600000000 implements MigrationInterface {
  name = 'OvirtPerfMetricsExpand1785600000000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host', 'tmp1', 'active_vms', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host_nic', 'tmp1', 'network_received_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host_nic', 'tmp2', 'network_transmitted_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host_nic', 'tmp3', 'network_received_dropped', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host_nic', 'tmp4', 'network_transmitted_dropped', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_ovirt_vm_nic', 'tmp1', 'network_received_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_vm_nic', 'tmp2', 'network_transmitted_percent', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_vm_nic', 'tmp3', 'network_received_dropped', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_vm_nic', 'tmp4', 'network_transmitted_dropped', queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host', 'active_vms', 'tmp1', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host_nic', 'network_received_percent', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host_nic', 'network_transmitted_percent', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host_nic', 'network_received_dropped', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_host_nic', 'network_transmitted_dropped', 'tmp4', queryRunner);

    await DatabaseHelper.renamePerfColumn('metrics_ovirt_vm_nic', 'network_received_percent', 'tmp1', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_vm_nic', 'network_transmitted_percent', 'tmp2', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_vm_nic', 'network_received_dropped', 'tmp3', queryRunner);
    await DatabaseHelper.renamePerfColumn('metrics_ovirt_vm_nic', 'network_transmitted_dropped', 'tmp4', queryRunner);
  }
}
