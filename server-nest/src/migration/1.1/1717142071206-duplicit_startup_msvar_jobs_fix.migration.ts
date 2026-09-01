import { MigrationInterface, QueryRunner } from "typeorm";

export class duplicit_startup_msvar_jobs_fix1717142071206 implements MigrationInterface {
  name = 'duplicit_startup_msvar_jobs_fix1717142071206'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
        `DELETE FROM
            public.microservice_variables  a
            USING public.microservice_variables b
        WHERE
            a.microservice_variables_id < b.microservice_variables_id
            AND a.key = b.key
            and a.hw_type = b.hw_type;`
    );
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    
  }
  
}