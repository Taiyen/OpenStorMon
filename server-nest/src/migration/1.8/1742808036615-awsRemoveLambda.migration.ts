import { MigrationInterface, QueryRunner } from "typeorm";
import {DatabaseHelper} from "@xormon/config/DatabaseHelper";

export class awsRemoveLambda1742808036615 implements MigrationInterface {
  name = 'awsRemoveLambda1742808036615'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable('metrics_aws_lambda', queryRunner);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}
