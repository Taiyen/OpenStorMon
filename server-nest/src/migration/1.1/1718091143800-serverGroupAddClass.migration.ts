import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class serverGroupAddClass1718091143800 implements MigrationInterface {
  name = 'serverGroupAddClass1718091143800'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE public.server_group ALTER COLUMN hw_type DROP NOT NULL;`);
    await queryRunner.query("ALTER TABLE public.server_group ALTER COLUMN hw_type SET DEFAULT NULL");
    await queryRunner.addColumn("server_group", new TableColumn({
        name: "class",
        type: "varchar",
        isNullable: true
    }));
    await queryRunner.query("ALTER TABLE public.server_group ADD CONSTRAINT FK_f158ba7276802eac7773847dc86 FOREIGN KEY (class) REFERENCES public.classes(class) ON DELETE CASCADE");

}
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("ALTER TABLE public.server_group DROP CONSTRAINT FK_f158ba7276802eac7773847dc86 FOREIGN KEY (class) REFERENCES public.classes(class) ON DELETE CASCADE");
    await queryRunner.dropColumn("server_group", "class");
    await queryRunner.query(`ALTER TABLE public.server_group ALTER COLUMN hw_type SET NOT NULL;`);
  }
  
}