import { ItemRelation, RelationOrigin } from "@xormon/entity/itemRelation.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { ServerGroup } from "@xormon/entity/serverGroup.entity";
import { ServerGroupItems } from "@xormon/entity/serverGroupItems.entity";
import { MigrationInterface, QueryRunner } from "typeorm";

export class readdDeletedGroups1725015019962 implements MigrationInterface {
  name = 'readdDeletedGroups1725015019962'

  public async up(queryRunner: QueryRunner): Promise<void> {
    const server_groups = await queryRunner.manager.getRepository(ServerGroup).find({ select: ["server_group_id", "hw_type", "label"], relations: { server_group_items: {_item: true} } });

    for (const server_group of server_groups) {

      let hw_type = server_group.hw_type;

      if(!server_group.hw_type){
        if(server_group.server_group_items && server_group.server_group_items.length){
          hw_type = server_group.server_group_items[0]._item.hw_type;
        }else{
          continue;
        }
      }

      const parent = await queryRunner.manager.getRepository<ObjectItem>(ObjectItem).save({
        item_id: server_group.server_group_id,
        hw_type: hw_type,
        object_id: hw_type,
        subsystem: "group",
        label: server_group.label
      });

      await queryRunner.manager.getRepository<ItemRelation>(ItemRelation).save(server_group.server_group_items.map((item) => {
        return {
          parent: parent.item_id,
          child: item.item_id,
          origin: RelationOrigin.parent
        }
      }));
    }

  }

  public async down(queryRunner: QueryRunner): Promise<void> {

  }

}