import { MigrationInterface, QueryRunner } from "typeorm";

export class MicroserviceVariablesCascade1749796244902 implements MigrationInterface {
  name = 'MicroserviceVariablesCascade1749796244902'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.microservice_variables
        DROP CONSTRAINT IF EXISTS "FK_MICROSERVICE_VARIALBES_ON_HOSTCFG",
        ADD CONSTRAINT "FK_MICROSERVICE_VARIALBES_ON_HOSTCFG"
          FOREIGN KEY (hostcfg_id)
          REFERENCES public.hostcfg(hostcfg_id)
          ON DELETE CASCADE,
        DROP CONSTRAINT IF EXISTS "FK_MICROSERVICE_VARIALBES_ON_HWTYPES",
        ADD CONSTRAINT "FK_MICROSERVICE_VARIALBES_ON_HWTYPES"
          FOREIGN KEY (hw_type)
          REFERENCES public.hw_types(hw_type)
          ON DELETE CASCADE;
    `)
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.microservice_variables
        DROP CONSTRAINT "FK_MICROSERVICE_VARIALBES_ON_HOSTCFG",
        ADD CONSTRAINT "FK_MICROSERVICE_VARIALBES_ON_HOSTCFG"
          FOREIGN KEY (hostcfg_id)
          REFERENCES public.hostcfg(hostcfg_id),
        DROP CONSTRAINT "FK_MICROSERVICE_VARIALBES_ON_HWTYPES",
        ADD CONSTRAINT "FK_MICROSERVICE_VARIALBES_ON_HWTYPES"
          FOREIGN KEY (hw_type)
          REFERENCES public.hw_types(hw_type);
    `)
  }
}