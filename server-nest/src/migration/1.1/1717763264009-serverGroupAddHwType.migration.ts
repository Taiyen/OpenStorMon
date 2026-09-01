import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class serverGroupAddHwType1717763264009 implements MigrationInterface {
  name = 'server_group_add_hw_type1717763264009'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn("server_group", new TableColumn({
        name: "hw_type",
        type: "varchar",
        default: "'linux'",
        isNullable: true
    }));
    await queryRunner.query("ALTER TABLE public.server_group ADD CONSTRAINT FK_f158ba7276802eac7773847dc72 FOREIGN KEY (hw_type) REFERENCES public.hw_types(hw_type) ON DELETE CASCADE");
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query("ALTER TABLE public.server_group DROP CONSTRAINT FK_f158ba7276802eac7773847dc72 FOREIGN KEY (hw_type) REFERENCES public.hw_types(hw_type) ON DELETE CASCADE");
    await queryRunner.dropColumn("server_group", "hw_type");
  }
  
}