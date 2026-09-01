import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { createHash } from "@xormon/util/crypto";

@Injectable()
export class FabricService {
    constructor(
        @InjectRepository(ObjectItem) private objectItemsRepository: Repository<ObjectItem>
    ) { }

    async getFabric(itemId: string): Promise<ObjectItem> {
        return this.objectItemsRepository.findOneBy({ hw_type: 'sanbrcd', subsystem: 'fabric', item_id: itemId });
    }

    async getFabrics(): Promise<ObjectItem[]> {
        return this.objectItemsRepository.findBy({ hw_type: 'sanbrcd', subsystem: 'fabric' });
    }

    async saveFabric(fabric: Partial<ObjectItem>): Promise<ObjectItem> {
        const check = await this.objectItemsRepository.findOneBy({
            hw_type: 'sanbrcd',
            subsystem: 'fabric',
            label: fabric.label
        });
        if (check) {
            return check;
        }
        return await this.objectItemsRepository.save({...fabric, item_id: createHash('md5').update(fabric.label).digest("hex")});
    }

    async updateFabric(itemId: string, fabric: Partial<ObjectItem>): Promise<ObjectItem> {
        const existingFabric = await this.objectItemsRepository.findOneBy({
            hw_type: 'sanbrcd',
            subsystem: 'fabric',
            item_id: itemId
        });

        const fabricWithSameLabel = await this.objectItemsRepository.findOneBy({
            hw_type: 'sanbrcd',
            subsystem: 'fabric',
            label: fabric.label
        });

        if (fabricWithSameLabel && fabricWithSameLabel.item_id !== itemId) {
            throw new Error(`Fabric with label ${fabric.label} already exists`);
        }
        if (!existingFabric) {
            throw new Error(`Fabric with itemId ${itemId} not found`);
        }
        const updatedFabric = Object.assign(existingFabric, fabric);
        return await this.objectItemsRepository.save(updatedFabric);
    }

    async deleteFabric(itemId: string) {
        const deleted = await this.objectItemsRepository.delete({
            item_id: itemId
        });
        return deleted.affected >= 1 ? true : false;
    }

}