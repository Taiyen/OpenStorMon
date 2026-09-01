import { MigrationInterface, QueryRunner } from 'typeorm';

export class ItemInterface1761295816657 implements MigrationInterface {
  name = 'ItemInterface1761295816657';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.item_interfaces (
        item_id varchar NOT NULL,
        mac macaddr NOT NULL,
        interface_name varchar NULL,
        interface_item_id varchar NULL,
        CONSTRAINT "PK_68dc767c55d2008bfd1e02dc0cc" PRIMARY KEY (item_id, mac),
        CONSTRAINT "UQ_b3eccd4bc371f6ccfba51775226" UNIQUE (interface_item_id)
      );
      CREATE INDEX "IDX_5ac25fe434a580b437624b9728" ON public.item_interfaces USING btree (mac);
      CREATE INDEX "IDX_d0b5c21654f5542647cf61c6b3" ON public.item_interfaces USING btree (item_id);

      ALTER TABLE public.item_interfaces ADD CONSTRAINT "FK_b3eccd4bc371f6ccfba51775226" FOREIGN KEY (interface_item_id) REFERENCES public.object_items(item_id) ON DELETE SET NULL ON UPDATE CASCADE;
      ALTER TABLE public.item_interfaces ADD CONSTRAINT "FK_d0b5c21654f5542647cf61c6b3a" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE;
    `);

    await queryRunner.query(`
      CREATE TABLE public.item_ips (
        item_id varchar NOT NULL,
        ip inet NOT NULL,
        CONSTRAINT "PK_664f8073eb7fddeaab4feb9209c" PRIMARY KEY (item_id, ip)
      );
      CREATE INDEX "IDX_8be720771b8045d3defea5e862" ON public.item_ips USING btree (ip);
      CREATE INDEX "IDX_f031b6f836026253f5fb8ff6d0" ON public.item_ips USING btree (item_id);

      ALTER TABLE public.item_ips ADD CONSTRAINT "FK_f031b6f836026253f5fb8ff6d08" FOREIGN KEY (item_id) REFERENCES public.object_items(item_id) ON DELETE CASCADE ON UPDATE CASCADE;
    `);

    await queryRunner.query(`
      CREATE TABLE public.item_interface_ips (
        item_id_1 varchar NOT NULL,
        item_id_2 varchar NOT NULL,
        ip inet NOT NULL,
        mac macaddr NOT NULL,
        CONSTRAINT "PK_46f746f6673e4267c71b70c9d75" PRIMARY KEY (item_id_1, item_id_2, ip, mac)
      );
      CREATE INDEX "IDX_64365c64100bcfa4941c3c39b4" ON public.item_interface_ips USING btree (item_id_1, mac);
      CREATE INDEX "IDX_6562a51069e9e92c33f008fd9c" ON public.item_interface_ips USING btree (item_id_2, ip);

      ALTER TABLE public.item_interface_ips ADD CONSTRAINT "FK_64365c64100bcfa4941c3c39b4a" FOREIGN KEY (item_id_1,mac) REFERENCES public.item_interfaces(item_id,mac) ON DELETE CASCADE ON UPDATE CASCADE;
      ALTER TABLE public.item_interface_ips ADD CONSTRAINT "FK_6562a51069e9e92c33f008fd9c0" FOREIGN KEY (item_id_2,ip) REFERENCES public.item_ips(item_id,ip);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS public.item_interface_ips;
      DROP TABLE IF EXISTS public.item_ips;
      DROP TABLE IF EXISTS public.item_interfaces;
    `);
  }
}
