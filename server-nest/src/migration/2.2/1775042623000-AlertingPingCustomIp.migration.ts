import { MigrationInterface, QueryRunner } from "typeorm";

export class AlertingPingCustomIp1775042623000 implements MigrationInterface {
  name = 'AlertingPingCustomIp1775042623000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table alerting_groups
      add column if not exists custom_ips jsonb not null default '[]'::jsonb;
      `
    );

    await queryRunner.query(`
      alter table ping_status
      add column if not exists label text;
      `
    );

    await queryRunner.query(`
      insert into classes
      ("class", "label", class_order)
      values('xormon', 'Internal monitoring', 100)
      on conflict ("class") do nothing;
      insert into hw_types
      (hw_type, "label", "class", hw_type_order)
      values('customip', 'Custom IPs', 'xormon'::character varying, null)
      on conflict (hw_type) do nothing;
      INSERT INTO public.subsystems
      (hw_type, subsystem, "label", properties)
      VALUES('customip', 'customip', '', '{}'::jsonb)
      on conflict (hw_type, subsystem) do nothing;
      `
    );
    //await queryRunner.query(`
    //  alter table public.alerting_groups drop constraint "fk_be50b71e3d513e76f0a0d12e492";`
    //);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      alter table alerting_groups
      drop column custom_ips;
      `
    );
    await queryRunner.query(`
      alter table ping_status
      drop column label;
      `
    );
    //await queryRunner.query(`
    //  alter table public.alerting_groups add constraint "fk_be50b71e3d513e76f0a0d12e492" foreign key (hw_type) references hw_types(hw_type) on delete cascade;`
    //);
  }

}
