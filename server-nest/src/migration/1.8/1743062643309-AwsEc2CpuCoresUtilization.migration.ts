import { MigrationInterface, QueryRunner } from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class AwsEc2CpuCoresUtilization1743062643309 implements MigrationInterface {
  name = 'AwsEc2CpuCoresUtilization1743062643309'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_aws_ec2', 'tmp0', 'CpuCoresUtilization', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.renamePerfColumn('metrics_aws_ec2', 'CpuCoresUtilization', 'tmp0', queryRunner);
  }
  
}
