import { MigrationInterface, QueryRunner, TableColumn } from "typeorm";

export class AddNetworkTypeToMicroservices1728299820640 implements MigrationInterface {
  name = 'AddNetworkTypeToMicroservices1728299820640'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn('microservices', new TableColumn({
      name: 'network_type',
      type: 'enum',
      enum: ['TCP', 'WS', 'Socket.IO'],
      isNullable: true,
      default: `'TCP'`,
    }));
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('microservices', 'network_type');
  }

}