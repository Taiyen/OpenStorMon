import { MigrationInterface, QueryRunner } from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class awsRemoveRdsApi1742200607561 implements MigrationInterface {
  name = 'awsRemoveRdsApi1742200607561'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable('metrics_aws_api', queryRunner);
    await DatabaseHelper.deletePerfTable('metrics_aws_rds', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}
