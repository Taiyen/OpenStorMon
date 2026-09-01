import { ItemRelation, RelationOrigin } from "@xormon/entity/itemRelation.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { ServerGroup } from "@xormon/entity/serverGroup.entity";
import { ServerGroupItems } from "@xormon/entity/serverGroupItems.entity";
import { In, MigrationInterface, QueryRunner, TableColumn } from "typeorm";

interface ObjectItemWithParentId extends ObjectItem {
  parent_id: string;
}

export class addServerGroupPrimaryColumn1718878382856 implements MigrationInterface {
  name = 'addServerGroupPrimaryColumn1718878382856'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn("server_group_items", new TableColumn({
      name: "is_primary",
      type: "boolean",
      default: true
    }))

    const items = await queryRunner.manager.getRepository(ServerGroupItems).find();

    let dbArray = '(\'\'';
    for (const [i, item] of items.entries()) {
      dbArray += ",'" + item.item_id + "'";
    }
    dbArray += ')';

    const itemsWithChildren:ObjectItemWithParentId[] = await queryRunner.manager.query(`
      SELECT ir.parent as parent_id, oi.* FROM object_items oi INNER JOIN item_relations ir ON oi.item_id = ir.child WHERE ir.parent IN ${dbArray}
    `);

    const map: Record<string, ObjectItem> = {};

    for(const item of itemsWithChildren){
      map[item.parent_id] = item;
    }

    for(const item of items){
      item._item = map[item.item_id];
    }

    const serverGroupAsOitToSave: ObjectItem[] = [];
    const serverGroups = await queryRunner.manager.getRepository(ServerGroup).find({
      select: ["server_group_id", "hw_type", "label"]
    });
    for(const serverGroup of serverGroups){
      if(serverGroup.hw_type === "linux"){
        serverGroupAsOitToSave.push({
          item_id: serverGroup.server_group_id,
          hw_type: "linux",
          subsystem: "group",
          object_id: "linux",
          label: serverGroup.label
        });
      }else{
        serverGroupAsOitToSave.push({
          item_id: serverGroup.server_group_id,
          hw_type: "lancisco",
          subsystem: "group",
          object_id: "lancisco",
          label: serverGroup.label
        });
      }
    }

    await queryRunner.manager.getRepository(ObjectItem).save(serverGroupAsOitToSave);

    const itemsToAdd: ServerGroupItems[] = [];
    const relationsToAdd: ItemRelation[] = [];

    for(const sgItem of items){
      for(const child of sgItem._item.children){
        itemsToAdd.push({
          item_id: child.child,
          server_group_id: sgItem.server_group_id,
          isPrimary: false
        });
        relationsToAdd.push({
          child: child.child,
          parent: sgItem.server_group_id,
          origin: RelationOrigin.parent
        })
      }
    }

    await queryRunner.manager.getRepository(ServerGroupItems).insert(itemsToAdd);
    await queryRunner.manager.getRepository(ItemRelation).save(relationsToAdd);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const itemsToDrop = await queryRunner.manager.getRepository(ServerGroupItems).findBy({isPrimary: false});
    await queryRunner.manager.getRepository(ServerGroupItems).delete({isPrimary: false});
    await queryRunner.manager.getRepository(ItemRelation).remove(itemsToDrop.map(it => {
      return {
        child: it.item_id,
        parent: it.server_group_id,
        origin: RelationOrigin.parent
      }
    }))
    await queryRunner.dropColumn("server_group_items", "is_primary");
  }

}