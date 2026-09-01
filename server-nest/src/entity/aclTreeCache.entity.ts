import { Entity, Column, PrimaryColumn, UpdateDateColumn } from 'typeorm';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from './objectItem.entity';
import { Any } from 'typeorm';

@Entity({ name: 'acl_tree_cache', synchronize: false })
export class ACLTreeCache {
  @PrimaryColumn({ name: 'hw_type' })
  hwType: string;

  @UpdateDateColumn({ name: 'timestamp', type: 'timestamp with time zone' })
  timestamp: Date;

  @Column()
  treejson: string;

  static async invalidateHwType(hwType: string) {
    await getDataSource().getRepository(ACLTreeCache).delete({ hwType });
  }

  static async invalidateHwTypes(hwTypes: string[]) {
    if (hwTypes.length === 0) {
      return;
    }
    await getDataSource().getRepository(ACLTreeCache).delete({ hwType: Any(hwTypes) });
  }

  static async invalidateAll() {
    await getDataSource().getRepository(ACLTreeCache).clear();
  }

  static async invalidateForItems(itemIds: string[]) {
    if (itemIds.length === 0) {
      return;
    }
    const rows = await getDataSource()
      .getRepository(ObjectItem)
      .createQueryBuilder('oi')
      .select('DISTINCT oi.hw_type', 'hw_type')
      .where('oi.item_id = ANY(:itemIds)', { itemIds })
      .getRawMany();
    const hwTypes = rows.map(r => r.hw_type);
    await ACLTreeCache.invalidateHwTypes(hwTypes);
  }

  static async invalidate(hwType?: string) {
    if (hwType) {
      await ACLTreeCache.invalidateHwType(hwType);
    } else {
      await ACLTreeCache.invalidateAll();
    }
  }
}
