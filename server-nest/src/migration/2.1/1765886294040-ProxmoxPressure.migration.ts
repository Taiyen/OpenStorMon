import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class ProxmoxPressure1765886294040 implements MigrationInterface {
  name = 'ProxmoxPressure1765886294040'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "tmp0", "psi_cpu_full", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "tmp1", "psi_cpu_some", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "tmp2", "psi_io_full", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "tmp3", "psi_io_some", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "tmp4", "psi_memory_full", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "tmp5", "psi_memory_some", queryRunner);
    
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "tmp0", "psi_cpu_full", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "tmp1", "psi_cpu_some", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "tmp2", "psi_io_full", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "tmp3", "psi_io_some", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "tmp4", "psi_memory_full", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "tmp5", "psi_memory_some", queryRunner);

    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "tmp0", "psi_cpu_full", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "tmp1", "psi_cpu_some", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "tmp2", "psi_io_full", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "tmp3", "psi_io_some", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "tmp4", "psi_memory_full", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "tmp5", "psi_memory_some", queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "psi_cpu_full", "tmp0", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "psi_cpu_some", "tmp1", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "psi_io_full", "tmp2", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "psi_io_some", "tmp3", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "psi_memory_full", "tmp4", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_vm", "psi_memory_some", "tmp5", queryRunner);

    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "psi_cpu_full", "tmp0", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "psi_cpu_some", "tmp1", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "psi_io_full", "tmp2", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "psi_io_some", "tmp3", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "psi_memory_full", "tmp4", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_lxc", "psi_memory_some", "tmp5", queryRunner);

    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "psi_cpu_full", "tmp0", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "psi_cpu_some", "tmp1", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "psi_io_full", "tmp2", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "psi_io_some", "tmp3", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "psi_memory_full", "tmp4", queryRunner);
    await DatabaseHelper.renamePerfColumn("metrics_proxmox_node", "psi_memory_some", "tmp5", queryRunner);
  }
  
}
