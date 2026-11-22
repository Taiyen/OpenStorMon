import { HttpStatus, Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { ServerGroupDTO } from "@dto/serverGroup.dto";
import { XormonException } from "@xormon/exception/xormon.exception";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from "@entity/objectItem.entity";
import { ServerGroup } from "@entity/serverGroup.entity";
import { ServerGroupItems } from "@entity/serverGroupItems.entity";
import { DeleteResult, In, IsNull, Not, Raw, Repository } from "typeorm";
import { getLinuxExcludedIds } from "../menu/menu/Linux";
import { ItemRelation, RelationOrigin } from "@entity/itemRelation.entity";
import { GroupFolder } from "@entity/groupFolder.entity";
import { validate } from "uuid";
import { ACLCheck } from "@xormon/service/acl/ACLCheck";


@Injectable()
export class ServerGroupService {
    constructor(
        @InjectRepository(ObjectItem) private objectItemRepository: Repository<ObjectItem>,
        @InjectRepository(ServerGroup) private serverGroupRepository: Repository<ServerGroup>,
        @InjectRepository(ServerGroupItems) private serverGroupItemsRepository: Repository<ServerGroupItems>,
        @InjectRepository(GroupFolder) private folderGroupsRepository: Repository<GroupFolder>,
    ) { }

    async getServerGroups(user_id: number, hw_types?: string[], _class?: string, group_ids?: number[]): Promise<ServerGroup[]> {
        return (await this.serverGroupRepository.find({
            where: [
                {
                    user_id: user_id,
                    hw_type: _class ? undefined : In(hw_types),
                    class: _class ? _class : undefined,
                },
                {
                    group_id: In(group_ids),
                    hw_type: _class ? undefined : In(hw_types),
                    class: _class ? _class : undefined,
                }
            ],
            relations: {
                server_group_items: {
                    _item: true
                },
                _group: true
            }
        })).map((sg) => { sg.server_group_items = sg.server_group_items.filter((sgi) => sgi.isPrimary); return sg; });
    }

    async getServerGroupWithRelation(server_group_id: string): Promise<ServerGroup> {
        return await this.serverGroupRepository.findOne({
            where: {
                server_group_id: server_group_id,
                server_group_items: {
                    isPrimary: true,
                    _item: {
                        subsystem: In(['device', 'server', 'cluster', 'db', 'vcenter', 'host', 'container'])
                    }
                }
            },
            relations: {
                server_group_items: {
                    _item: true,
                },
                _group: true
            }
        });
    }

    async getServerGroupById(server_group_id: string): Promise<ServerGroup> {
        return await this.serverGroupRepository.findOne({
            where: {
                server_group_id: server_group_id,
            }
        });
    }

    private async assertUniqueLabel(label: string, hw_type: string, _class: string, group_folder_id: string, group_id: number, user_id: number, server_group_id?: string) {
        const location = group_folder_id
            ? { group_folder_id }
            : group_id
                ? { group_folder_id: IsNull(), group_id }
                : { group_folder_id: IsNull(), group_id: IsNull(), user_id };
        const duplicate = await this.serverGroupRepository.exists({
            where: {
                ...location,
                ...(_class ? { class: _class } : { hw_type }),
                label: Raw(alias => `LOWER(TRIM(${alias})) = LOWER(TRIM(:label))`, { label }),
                server_group_id: server_group_id ? Not(server_group_id) : undefined,
            }
        });
        if (duplicate) {
            throw new XormonException('Group with this name already exists in this folder', HttpStatus.CONFLICT);
        }
    }

    async saveServerGroup(server_group: ServerGroupDTO) {

        let sGroup: ServerGroup = null;
        let items: ServerGroupItems[];

        const folder = validate(server_group.group_folder_id) ? await this.folderGroupsRepository.findOne({ where: { group_folder_id: server_group.group_folder_id } }) : null;
        const group_id = server_group?.group_id ? server_group.group_id : folder?.group_id ? folder.group_id : null;
        await this.assertUniqueLabel(server_group.label, server_group.hw_type, server_group.class, folder?.group_folder_id, group_id, group_id ? null : server_group.user_id);

        const queryRunner = getDataSource().createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();

        try {
            sGroup = await queryRunner.manager.getRepository<ServerGroup>(ServerGroup).save({
                label: server_group.label,
                description: server_group.description,
                user_id: server_group?.group_id ? null : server_group.user_id,
                hw_type: server_group.class ? undefined : server_group.hw_type,
                class: server_group.class,
                group_folder_id: folder ? folder.group_folder_id : null,
                group_id: group_id,
            });

            /*const children = await queryRunner.manager.getRepository<ItemRelation>(ItemRelation).findBy({
                parent: In(server_group.items.map(i => i))
            });*/

            const ids = server_group.items;

            items = server_group.items.map((item) => {
                return {
                    server_group_id: sGroup.server_group_id,
                    item_id: item,
                    isPrimary: true
                }
            })

            await queryRunner.manager.getRepository<ServerGroupItems>(ServerGroupItems).save(items);

            const parent = await queryRunner.manager.getRepository<ObjectItem>(ObjectItem).save({
                item_id: sGroup.server_group_id,
                hw_type: server_group.hw_type,
                object_id: server_group.hw_type,
                subsystem: "group",
                label: sGroup.label
            });

            await queryRunner.manager.getRepository<ItemRelation>(ItemRelation).save(ids.map((id) => {
                return {
                    parent: parent.item_id,
                    child: id,
                    origin: RelationOrigin.parent
                }
            }));

            sGroup.server_group_items = items;

            await queryRunner.commitTransaction();
        } catch (err) {
            console.log(err);
            await queryRunner.rollbackTransaction();
            await queryRunner.release();
            throw err;
        } finally {
            await queryRunner.release();
        }

        return sGroup;
    }

    async getValidItems(hw_type?: string, _class?: string): Promise<ObjectItem[]> {
        if (_class) {
            return await this.objectItemRepository.find({
                where: {
                    hw_type_entity: {
                        class: _class
                    },
                    subsystem: In(['device', 'server', 'cluster', 'db', 'vcenter', 'host']),
                },
                relations: {
                    hw_type_entity: true
                }
            });
        }
        else if (hw_type && hw_type !== "linux") {
            return await this.objectItemRepository.findBy({
                hw_type: hw_type,
                subsystem: In(['device', 'server', 'cluster', 'db', 'vcenter', 'host']),
            });
        }
        return await this.objectItemRepository.findBy({
            hw_type: In(["linux"]),
            subsystem: "server",
            item_id: Not(In(await getLinuxExcludedIds()))
        });
    }

    async updateServerGroup(server_group_id: string, server_group: ServerGroupDTO, user_id: number, groupIds: number[]): Promise<ServerGroup> {
        const folder = validate(server_group.group_folder_id) ? await this.folderGroupsRepository.findOne({ where: { group_folder_id: server_group.group_folder_id } }) : null;
        const existing = await this.serverGroupRepository.findOneBy({ server_group_id });
        const group_id = server_group?.group_id ? server_group.group_id : folder?.group_id ? folder.group_id : null;
        await this.assertUniqueLabel(server_group.label || existing?.label, existing?.hw_type, existing?.class, folder?.group_folder_id, group_id, group_id ? null : user_id, server_group_id);

        const queryRunner = getDataSource().createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();
        let items: ServerGroupItems[] = [];
        try {
            await this.serverGroupRepository.update({
                server_group_id: server_group_id
            }, {
                user_id: server_group?.group_id || folder?.group_id ? null : user_id,
                label: server_group.label ? server_group.label : undefined,
                description: server_group.description ? server_group.description : undefined,
                group_folder_id: folder ? folder.group_folder_id : null,
                group_id: server_group?.group_id ? server_group.group_id : folder?.group_id ? folder.group_id : null,
            });

            const existingItems = await this.serverGroupItemsRepository.findBy({ server_group_id: server_group_id });

            const primaryIds = existingItems.filter(sgItem => sgItem.isPrimary).map(sgItem => sgItem.item_id);
            const visibleIds = new Set((await ACLCheck.filter(groupIds, primaryIds.map(item_id => ({ item_id })))).filter(Boolean).map(item => item.item_id));
            const hiddenIds = primaryIds.filter(item_id => !visibleIds.has(item_id));
            const ids = [...new Set([...server_group.items, ...hiddenIds])];

            const idsToDelete = existingItems.filter((sgItem => !ids.includes(sgItem.item_id)));

            await this.serverGroupItemsRepository.remove(
                idsToDelete.map(sgIt => {
                    return {
                        server_group_id: server_group_id,
                        item_id: sgIt.item_id,
                        isPrimary: sgIt.isPrimary
                    }
                })
            )

            /*const children = await queryRunner.manager.getRepository<ItemRelation>(ItemRelation).findBy({
                parent: In(server_group.items.map(i => i))
            });*/

            items = ids.map((item) => {
                return {
                    server_group_id: server_group_id,
                    item_id: item,
                    isPrimary: true
                }
            })

            await queryRunner.manager.getRepository<ServerGroupItems>(ServerGroupItems).save(items);

            await queryRunner.manager.getRepository<ItemRelation>(ItemRelation).delete({
                parent: server_group_id
            })

            await queryRunner.manager.getRepository<ItemRelation>(ItemRelation).save(ids.map((id) => {
                return {
                    parent: server_group_id,
                    child: id,
                    origin: RelationOrigin.parent
                }
            }));

            await queryRunner.commitTransaction()
        } catch (err) {
            console.log(err);
            await queryRunner.rollbackTransaction()
            await queryRunner.release()
            throw err;
        } finally {
            await queryRunner.release()
        }

        return await this.serverGroupRepository.findOne({
            where: {
                server_group_id: server_group_id
            },
            relations: {
                server_group_items: {
                    _item: true
                }
            }
        });
    }

    async deleteServerGroup(server_group_id: string) {
        const queryRunner = getDataSource().createQueryRunner();
        await queryRunner.connect();
        await queryRunner.startTransaction();
        let deleted: DeleteResult = null;
        try {

            await queryRunner.manager.getRepository<ObjectItem>(ObjectItem).delete({
                item_id: server_group_id
            })

            deleted = await this.serverGroupRepository.delete(server_group_id);
            await queryRunner.commitTransaction()
        } catch (err) {
            console.log(err);
            await queryRunner.rollbackTransaction()
            throw err;
        } finally {
            await queryRunner.release()
        }
        return deleted;
    }

    async checkOwnership(server_group_id: string, user_id: number, group_ids: number[]): Promise<boolean> {
        return await this.serverGroupRepository.findOneBy([
            {
                server_group_id: server_group_id,
                user_id: user_id,
            },
            {
                server_group_id: server_group_id,
                group_id: In(group_ids)
            }
        ]) ? true : false;
    }

    async getFoldersPaths(): Promise<Record<string, string>> {
        const folders = await this.folderGroupsRepository.manager.getTreeRepository(GroupFolder).findTrees({
            relations: ["_group"],
            depth: 999
        });

        const pathMap: { [parent_id: string]: string; } = {};
        const recursiveBuildPath = (folder: GroupFolder): void => {
            const splitGroups = folder.path.split('.').filter((v) => v !== '');
            if (splitGroups.length > 1) {
                const lastParentId = splitGroups[splitGroups.length - 2];
                if (pathMap[lastParentId]) {
                    pathMap[folder.group_folder_id] = pathMap[lastParentId] + '/' + folder.label;
                }
            } else {
                if (folder._group) {
                    pathMap[folder.group_folder_id] = "/" + folder._group.name + '/' + folder.label;
                } else {
                    pathMap[folder.group_folder_id] = "/" + folder.label;
                }
            }

            for (const child of folder.children) {
                recursiveBuildPath(child);
            }
        };

        for (const folder of folders) {
            recursiveBuildPath(folder);
        }

        return pathMap;
    }

}