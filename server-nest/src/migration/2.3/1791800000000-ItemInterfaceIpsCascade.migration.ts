import { MigrationInterface, QueryRunner } from 'typeorm';


export class ItemInterfaceIpsCascade1791800000000 implements MigrationInterface {
  name = 'ItemInterfaceIpsCascade1791800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.item_interface_ips DROP CONSTRAINT IF EXISTS "FK_6562a51069e9e92c33f008fd9c0";
      ALTER TABLE public.item_interface_ips ADD CONSTRAINT "FK_6562a51069e9e92c33f008fd9c0" FOREIGN KEY (item_id_2,ip) REFERENCES public.item_ips(item_id,ip) ON DELETE CASCADE ON UPDATE CASCADE;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE public.item_interface_ips DROP CONSTRAINT IF EXISTS "FK_6562a51069e9e92c33f008fd9c0";
      ALTER TABLE public.item_interface_ips ADD CONSTRAINT "FK_6562a51069e9e92c33f008fd9c0" FOREIGN KEY (item_id_2,ip) REFERENCES public.item_ips(item_id,ip);
    `);
  }
}
