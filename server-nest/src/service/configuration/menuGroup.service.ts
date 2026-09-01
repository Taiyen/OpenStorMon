import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { MenuGroupSubsystems } from "@xormon/common/menuGroup.dto";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { createHash } from "@xormon/util/crypto";
import { Repository } from "typeorm";


@Injectable()
export class MenuGroupService {
    constructor(
        @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>
    ) { }

    hw_type = "oracledb";

    async getMenuGroup(itemId: string): Promise<ObjectItem> {
        return this.objectItemsRepository.findOneBy({ hw_type: this.hw_type, item_id: itemId });
    }

    async getMenugroups(type: MenuGroupSubsystems): Promise<ObjectItem[]> {
        return this.objectItemsRepository.findBy({ hw_type: this.hw_type, subsystem: type });
    }

    async saveMenuGroups(menuGroup: Partial<ObjectItem>): Promise<ObjectItem> {
        const check = await this.objectItemsRepository.findOneBy({
            hw_type: this.hw_type,
            label: menuGroup.label
        });
        if (check) {
            return check;
        }
        if(menuGroup.item_id){
            const deleted = await this.objectItemsRepository.delete({item_id: menuGroup.item_id});
            console.log("deleted", deleted.affected);
        }
        return await this.objectItemsRepository.save({...menuGroup, item_id: createHash('md5').update(menuGroup.label).digest("hex")});
    }

    async deleteMenuGroup(itemId: string) {
        const deleted = await this.objectItemsRepository.delete({
            item_id: itemId
        });
        return deleted.affected >= 1 ? true : false;
    }

}