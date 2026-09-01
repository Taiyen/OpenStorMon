import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class VsanClusterMetrics1780901593943 implements MigrationInterface {
  name = 'VsanClusterMetrics1780901593943'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'tmp0', 'vsan_iops_read', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'tmp1', 'vsan_iops_write', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'tmp2', 'vsan_congestion', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'tmp3', 'vsan_latency_avg_read', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'tmp4', 'vsan_latency_avg_write', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'tmp5', 'vsan_oio', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'tmp6', 'vsan_throughput_read', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'tmp7', 'vsan_throughput_write', queryRunner);    
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'vsan_iops_read', 'tmp0', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'vsan_iops_write', 'tmp1', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'vsan_congestion', 'tmp2', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'vsan_latency_avg_read', 'tmp3', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'vsan_latency_avg_write', 'tmp4', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'vsan_oio', 'tmp5', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'vsan_throughput_read', 'tmp6', queryRunner);    
    await DatabaseHelper.renamePerfColumn('metrics_vmware_cluster_1', 'vsan_throughput_write', 'tmp7', queryRunner);    
  }
  
}
