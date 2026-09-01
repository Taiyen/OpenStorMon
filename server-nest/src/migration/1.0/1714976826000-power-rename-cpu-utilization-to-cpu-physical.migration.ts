import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";

export class Power_cpu_utilization_to_cpu_physical1714976826000 implements MigrationInterface {
  name = 'Power-rename-cpu-utilization-to-cpu-physica.migration1714976826000'  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_power_server', 'cpu_utilization_cores', 'cpu_physical_cores', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_server', 'cpu_utilization_percent', 'cpu_physical_percent', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_vm', 'cpu_utilization_cores', 'cpu_physical_cores', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_vm', 'cpu_utilization_percent', 'cpu_physical_percent', queryRunner); 

    await DatabaseHelper.renamePerfColumn('metrics_power_server', 'utilizedProcUnitsDeductIdle', 'cpu_utilization_cores', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_server', 'utilizedProcUnitsDeductIdlePercent', 'cpu_utilization_percent', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_vm', 'utilizedProcUnitsDeductIdle', 'cpu_utilization_cores', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_vm', 'utilizedProcUnitsDeductIdlePercent', 'cpu_utilization_percent', queryRunner); 
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_power_vm', 'cpu_utilization_percent', 'utilizedProcUnitsDeductIdlePercent', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_vm', 'cpu_utilization_cores', 'utilizedProcUnitsDeductIdle', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_server',  'cpu_utilization_percent','utilizedProcUnitsDeductIdlePercent', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_server', 'cpu_utilization_cores',  'utilizedProcUnitsDeductIdle',queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_vm', 'cpu_physical_percent', 'cpu_utilization_percent', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_vm', 'cpu_physical_cores','cpu_utilization_cores', queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_server', 'cpu_physical_percent','cpu_utilization_percent',  queryRunner); 
    await DatabaseHelper.renamePerfColumn('metrics_power_server','cpu_physical_cores', 'cpu_utilization_cores',  queryRunner); 

  }
  
}
