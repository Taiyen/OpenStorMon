import { createHash } from '@xormon/util/crypto';
import { MigrationInterface, QueryRunner } from "typeorm";
import { DatabaseHelper } from "../../config/DatabaseHelper";

export class StorageChangeId1763469894335 implements MigrationInterface {
  name = 'StorageChangeId1763469894335';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const hash = (itemId: string, hostcfgId: string) => {
      return createHash('md5').update(`${hostcfgId}volume${itemId}`).digest('hex');
    };

    let hwTypes = ['compellent', 'pure'];
    const items: { item_id: string, hostcfg_id: string; hw_type: string; subsystem: string; }[] = await queryRunner.query(`
      SELECT rel.child as item_id, rel.parent as hostcfg_id, parent.hw_type, child.subsystem
      FROM object_items parent
      INNER JOIN item_relations rel ON rel.parent = parent.item_id
      INNER JOIN object_items child ON rel.child = child.item_id
      WHERE parent.hw_type = ANY($1) AND parent.subsystem = 'device' AND child.subsystem = 'volume'`, [hwTypes]
    );

    const map: { [hwType: string]: { [subsystem: string]: { [oldId: string]: string; }; }; } = {};
    for (const item of items) {
      if (!map[item.hw_type]) {
        map[item.hw_type] = {};
      }
      if (!map[item.hw_type][item.subsystem]) {
        map[item.hw_type][item.subsystem] = {};
      }
      const newId = hash(item.item_id, item.hostcfg_id);
      map[item.hw_type][item.subsystem][item.item_id] = newId;
    }

    // stop tasks-server
    try {
      const pm2 = require('pm2');
      await new Promise((resolve, reject) => {
        pm2.stop('tasks-server', (err) => {
          if (err) {
            reject(err);
          } else {
            resolve(true);
          }
        });
      });

    } catch (error) {
      console.error('Failed to stop tasks-server via PM2:', error);
      console.error("This might fail if you are doing first app install or docker version upgrade.");
    }

    for (const hwType in map) {
      for (const subsystem in map[hwType]) {
        const updates = map[hwType][subsystem];

        await DatabaseHelper.changeIds(hwType, subsystem, updates, queryRunner);
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}