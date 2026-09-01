import { MigrationInterface, QueryRunner } from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class PowerSharedPoolMetrics1757497185106 implements MigrationInterface {
  name = 'PowerSharedPoolMetrics1757497185106'
  
    public async up(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_power_pool', 'tmp6', 'reservedProcessingUnits', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_power_pool', 'tmp7', 'maximumProcessingUnits', queryRunner);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await DatabaseHelper.renamePerfColumn('metrics_power_pool', 'reservedProcessingUnits', 'tmp6', queryRunner);
        await DatabaseHelper.renamePerfColumn('metrics_power_pool', 'maximumProcessingUnits', 'tmp7', queryRunner);
    }
  
}