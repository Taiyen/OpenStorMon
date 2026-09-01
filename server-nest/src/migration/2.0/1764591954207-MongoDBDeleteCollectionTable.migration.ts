import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";



export class MongoDBDeleteCollectionTable1764591954207 implements MigrationInterface {
  name = 'MongoDBDeleteCollectionTable1764591954207';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable("metrics_mongodb_collection", queryRunner);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}