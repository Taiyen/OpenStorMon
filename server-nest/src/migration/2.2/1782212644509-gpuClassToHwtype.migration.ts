import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "../../config/DatabaseHelper";

export class gpuClassToHwtype1782212644509 implements MigrationInterface {
  name = 'gpuClassToHwtype1782212644509';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await DatabaseHelper.deletePerfTable("metrics_nvidia_gpu", queryRunner);
    await queryRunner.query('DELETE from public.acl where hw_type = \'nvidia\' or _class = \'gpu\'');
    await queryRunner.query('DELETE from public.object_items where hw_type = \'nvidia\'');
    await queryRunner.query('DELETE from public.hw_types where hw_type = \'nvidia\'');
    await queryRunner.query('DELETE from public.classes where class = \'gpu\'');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}