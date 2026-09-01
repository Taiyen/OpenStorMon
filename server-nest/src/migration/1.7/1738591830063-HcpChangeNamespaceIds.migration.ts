import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "@xormon/config/DatabaseHelper";
import { createHash } from '@xormon/util/crypto';

type HcpDbObject = Record<'item_id' | 'label' | 'subsystem', string>;
type HcpRelation = { child: string };


export class HcpChangeNamespaceIds1738591830063 implements MigrationInterface {
  name = 'HcpChangeNamespaceIds1738591830063'

  private async getNamespaceIds(queryRunner: QueryRunner, migration: 'up' | 'down'): Promise<Record<string, string>> {
    const objects: HcpDbObject[] = await queryRunner.query(`
      SELECT item_id, label, subsystem FROM public.object_items WHERE hw_type = 'hcp' AND (subsystem = 'namespace' OR subsystem = 'device' OR subsystem = 'tenant')
    `);

    const sortedBySubsystem: Record<'device' | 'namespace' | 'tenant', HcpDbObject[]> = {
      device: [],
      namespace: [],
      tenant: []
    };

    objects.forEach(obj => {
      sortedBySubsystem[obj.subsystem].push(obj);
    });

    // ids for DatabaseHelper.changeIds
    const ids: Record<string, string> = {};

    for (const { item_id: deviceId } of sortedBySubsystem.device) {
      const relationOfDevice: HcpRelation[] = await queryRunner.query(`
        SELECT child FROM public.item_relations WHERE parent = '${deviceId}'
      `);

      const relatedDeviceIds = relationOfDevice.map(({ child }) => child);

      for (const tenant of sortedBySubsystem.tenant) {
        if (!relatedDeviceIds.includes(tenant.item_id))
          continue;

        const relationOfTenant: HcpRelation[] = await queryRunner.query(`
          SELECT child FROM public.item_relations WHERE parent = '${tenant.item_id}'
        `);

        const relatedIds = relationOfTenant.map(({ child }) => child);
        sortedBySubsystem.namespace.filter(({ item_id }) => relatedIds.includes(item_id)).forEach(namespace => {
          const idString = migration === 'up' ? `${deviceId}NAMESPACE${tenant.label}-${namespace.label}` : `${deviceId}NAMESPACE${namespace.label}`
          const newId = createHash('md5').update(idString).digest('hex').substring(0, 10);
          ids[namespace.item_id] = newId;
        });
      }
    }

    return ids;
  }

  public async up(queryRunner: QueryRunner): Promise<void> {
    const ids = await this.getNamespaceIds(queryRunner, 'up');
    await DatabaseHelper.changeIds("hcp", "namespace", ids, queryRunner, ["1d", "6h", "1h"]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const ids = await this.getNamespaceIds(queryRunner, 'down');
    await DatabaseHelper.changeIds("hcp", "namespace", ids, queryRunner, ["1d", "6h", "1h"]);
  }
}