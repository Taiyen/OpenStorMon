import { ParentRegex, ParentTag } from "@dto/customGroup.dto";
import { getDataSource } from "@xormon/config/dataSource";
import { ObjectItem } from '@entity/objectItem.entity';
import { TagValue } from "@entity/tagValue.entity";
import { TagValueItem } from "@entity/tagValueItem.entity";
import { Lan, San, Storage, Virtualization, Tape } from '@xormon/service/metrics/Classes';
import { Brackets, In, IsNull, Not } from "typeorm";

export class ItemRegexWrapper {
    /**
     * Returns items based on regex rules and parents regex rules
     * @param {string[]} parentTags array of parent tags (tag_id)
     * @param {string} hwTypeOrClass
     * @param {string} subsystem
     * @param {string[]} regex array of regex rules
     * @returns {Array<ObjectItems>}
     */
    static async getItemsByRegexParentsTag(parentTags: ParentTag[], hwTypeOrClass: string, subsystem: string, regex: string[], intersection: boolean = false, withDeleted: boolean = false): Promise<ObjectItem[]> {
        if (regex.length === 0) {
            return [];
        }
        if (!parentTags || parentTags.length === 0) {
            return await this.getItemsByRegex(hwTypeOrClass, subsystem, regex, withDeleted)
        }

        const regexFilter = await this.isAnyAlias(withDeleted)
            ? '((object_items.alias ~ ANY(array[:...regex]) AND object_items.alias is not null) OR (object_items.label ~ ANY(array[:...regex]) AND object_items.alias is null))'
            : 'object_items.label ~ ANY(array[:...regex])'

        if (intersection) {
            let queryBuilder = getDataSource().getRepository(ObjectItem)
                .createQueryBuilder('object_items')

            let c = 1;
            for (const parentTag of parentTags) {
                queryBuilder = queryBuilder.leftJoin("object_items.parents", `parents${c}`)
                    .leftJoin(`parents${c}._parent`, `parent${c}`)
                    .leftJoin(`parent${c}.tag_value_items`, `tag_value_items${c}`);
                c++;
            }

            if (['storage', 'san', 'virtualization', 'lan', 'tape'].includes(hwTypeOrClass)) {
                const hwTypes = this.getClassHwTypes(hwTypeOrClass);
                queryBuilder = queryBuilder.where('object_items.hw_type IN (:...hwTypes) AND object_items.subsystem = :subsystem AND ' + regexFilter, {
                    hwTypes: hwTypes,
                    subsystem: subsystem,
                    regex: regex
                })
            } else {
                queryBuilder = queryBuilder.where('object_items.hw_type = :hwType AND object_items.subsystem = :subsystem AND ' + regexFilter, {
                    hwType: hwTypeOrClass,
                    subsystem: subsystem,
                    regex: regex
                })
            }

            queryBuilder = queryBuilder.andWhere(
                new Brackets((qb) => {
                    let i = 1;
                    for (const parentTag of parentTags) {
                        if (i === 1) {
                            qb.where(`tag_value_items${i}.tag_value_id = :tag${i} AND parent${i}.subsystem = :subsystem${i}`, {
                                [`tag${i}`]: parentTag.tag_id,
                                [`subsystem${i}`]: parentTag.subsystem,
                            });
                        } else {
                            qb.andWhere(`tag_value_items${i}.tag_value_id = :tag${i} AND parent${i}.subsystem = :subsystem${i}`, {
                                [`tag${i}`]: parentTag.tag_id,
                                [`subsystem${i}`]: parentTag.subsystem,
                            });
                        }
                        i++;
                    }
                }),
            );

            if (withDeleted) {
                queryBuilder.withDeleted();
            }

            //console.log(queryBuilder.getSql());

            return await queryBuilder.orderBy('object_items.label', 'ASC')
                .getMany();

        } else {
            let parents: string[] = [];
            const tagValueItems = await getDataSource().getRepository(TagValueItem).find({
                relations: {
                    _item: true
                },
                where: parentTags.map(pTag => {
                    return {
                        tag_value_id: pTag.tag_id,
                        _item: {
                            subsystem: pTag.subsystem
                        }
                    }
                }),
                withDeleted: withDeleted
            });

            parents = tagValueItems.map(vItem => vItem.item_id);

            if (parents.length === 0) {
                return [];
            }

            return this.getItemsByRegexParents(parents, hwTypeOrClass, subsystem, regex, undefined, withDeleted);
        }
    }

    /**
     * Returns items based on regex rules and parents regex rules
     * @param {ParentRegex[]} parentsRegex array of parent regex with subsystem
     * @param {string} hwTypeOrClass
     * @param {string} subsystem
     * @param {string[]} regex array of regex rules
     * @returns {Array<ObjectItems>}
     */
    static async getItemsByRegexParentsRegex(parentsRegex: ParentRegex[], hwTypeOrClass: string, subsystem: string, regex: string[], intersection: boolean = false, withDeleted: boolean = false): Promise<ObjectItem[]> {
        if (regex.length === 0) {
            return [];
        }
        if (!parentsRegex || parentsRegex.length === 0) {
            return await this.getItemsByRegex(hwTypeOrClass, subsystem, regex, withDeleted)
        }

        const regexFilter = await this.isAnyAlias(withDeleted)
            ? '((object_items.alias ~ ANY(array[:...regex]) AND object_items.alias is not null) OR (object_items.label ~ ANY(array[:...regex]) AND object_items.alias is null))'
            : 'object_items.label ~ ANY(array[:...regex])'

        if (intersection) {

            let queryBuilder = getDataSource().getRepository(ObjectItem)
                .createQueryBuilder('object_items')
                .leftJoin("object_items.parents", "parents");

            let c = 1;
            for (const parentRegex of parentsRegex) {
                queryBuilder = queryBuilder.leftJoin("object_items.parents", `parents${c}`)
                    .leftJoin(`parents${c}._parent`, `parent${c}`);
                c++;
            }

            if (['storage', 'san', 'virtualization', 'lan', 'tape'].includes(hwTypeOrClass)) {
                const hwTypes = this.getClassHwTypes(hwTypeOrClass);
                queryBuilder = queryBuilder.where('object_items.hw_type IN (:...hwTypes) AND object_items.subsystem = :subsystem AND ' + regexFilter, {
                    hwTypes: hwTypes,
                    subsystem: subsystem,
                    regex: regex
                })
            } else {
                queryBuilder = queryBuilder.where('object_items.hw_type = :hwType AND object_items.subsystem = :subsystem AND ' + regexFilter, {
                    hwType: hwTypeOrClass,
                    subsystem: subsystem,
                    regex: regex
                })
            }

            const useAlias = await this.isAnyAlias(withDeleted);

            queryBuilder = queryBuilder.andWhere(
                new Brackets((qb) => {
                    let i = 1;
                    for (const parentRegex of parentsRegex) {
                        const parentRegexFilter = useAlias
                            ? `((parent${i}.label ~ :regex${i} and parent${i}.alias is null) OR (parent${i}.alias ~ :regex${i} and parent${i}.alias is not null))`
                            : `parent${i}.label ~ :regex${i}`;
                        if (i === 1) {
                            qb.where(`parent${i}.subsystem = :subsystem${i} AND ${parentRegexFilter}`, {
                                [`subsystem${i}`]: parentRegex.subsystem,
                                [`regex${i}`]: parentRegex.regex,
                            });
                        } else {
                            qb.andWhere(`parent${i}.subsystem = :subsystem${i} AND ${parentRegexFilter}`, {
                                [`subsystem${i}`]: parentRegex.subsystem,
                                [`regex${i}`]: parentRegex.regex,
                            });
                        }
                        i++;
                    }
                }),
            );

            queryBuilder.orderBy('object_items.label', 'ASC')

            if (withDeleted) {
                queryBuilder.withDeleted();
            }

            return await queryBuilder.getMany();

        } else {
            let parents: string[] = [];
            for (const parentRegex of parentsRegex) {
                const items = await this.getItemsByRegex(hwTypeOrClass, parentRegex.subsystem, [parentRegex.regex], withDeleted);
                parents = parents.concat(items.map(item => item.item_id));
            }

            if (parents.length === 0) {
                return [];
            }

            return this.getItemsByRegexParents(parents, hwTypeOrClass, subsystem, regex, undefined, withDeleted);
        }
    }
    /**
     * Returns items based on regex rules and parents
     * @param {string[]} parents array of parents ids
     * @param {string} hwTypeOrClass
     * @param {string} subsystem
     * @param {string[]} regex array of regex rules
     * @returns {Array<ObjectItems>}
     */
    static async getItemsByRegexParents(parents: string[], hwTypeOrClass: string, subsystem: string, regex: string[], intersection: boolean = false, withDeleted: boolean = false): Promise<ObjectItem[]> {
        if (regex.length === 0) {
            return [];
        }
        if (!parents || parents.length === 0) {
            return await this.getItemsByRegex(hwTypeOrClass, subsystem, regex, withDeleted)
        }

        const regexFilter = await this.isAnyAlias(withDeleted)
            ? '((object_items.alias ~ ANY(array[:...regex]) AND object_items.alias is not null) OR (object_items.label ~ ANY(array[:...regex]) AND object_items.alias is null))'
            : 'object_items.label ~ ANY(array[:...regex])'

        let items: ObjectItem[] = [];

        if (['storage', 'san', 'virtualization', 'lan', 'tape'].includes(hwTypeOrClass)) {
            const hwTypes = this.getClassHwTypes(hwTypeOrClass);
            let queryBuilder = await getDataSource().getRepository(ObjectItem)
                .createQueryBuilder('object_items')
                .leftJoinAndSelect("object_items.parents", "parents")
                .where('parents.parent IN (:...parents) AND object_items.hw_type IN (:...hwTypes) AND object_items.subsystem = :subsystem AND ' + regexFilter, {
                    hwTypes: hwTypes,
                    subsystem: subsystem,
                    parents: parents,
                    regex: regex
                })
                .orderBy('object_items.label', 'ASC')

            if (withDeleted) {
                queryBuilder.withDeleted();
            }

            items = await queryBuilder.getMany();
        } else {
            let queryBuilder = getDataSource().getRepository(ObjectItem)
                .createQueryBuilder('object_items')
                .leftJoinAndSelect("object_items.parents", "parents")
                .where('parents.parent IN (:...parents) AND object_items.hw_type = :hwType AND object_items.subsystem = :subsystem AND ' + regexFilter, {
                    hwType: hwTypeOrClass,
                    subsystem: subsystem,
                    parents: parents,
                    regex: regex
                })
                .orderBy('object_items.label', 'ASC');

            if (withDeleted) {
                queryBuilder.withDeleted();
            }

            items = await queryBuilder.getMany();
        }

        if (intersection) {
            items = items.filter(item => item.parents.length === parents.length)
        }

        return items;
    }

    /**
     * @see https://stackoverflow.com/questions/40002611/postgres-matching-against-an-array-of-regular-expressions
     * Returns items based on regex rules
     * @param {string} hwTypeOrClass
     * @param {string} subsystem
     * @param {string[]} regex array of regex rules
     * @returns {Array<ObjectItems>}
     */
    static async getItemsByRegex(hwTypeOrClass: string, subsystem: string, regex: string[], withDeleted: boolean = false): Promise<ObjectItem[]> {
        if (regex.length === 0) {
            return [];
        }

        const regexFilter = await this.isAnyAlias(withDeleted)
            ? '((object_items.alias ~ ANY(array[:...regex]) AND object_items.alias is not null) OR (object_items.label ~ ANY(array[:...regex]) AND object_items.alias is null))'
            : 'object_items.label ~ ANY(array[:...regex])'

        let hwTypes: string[];
        if (['storage', 'san', 'virtualization', 'lan', 'tape'].includes(hwTypeOrClass)) {
            hwTypes = this.getClassHwTypes(hwTypeOrClass);
        } else {
            hwTypes = [hwTypeOrClass];
        }
        let queryBuilder = getDataSource()
            .getRepository(ObjectItem)
            .createQueryBuilder('object_items')
            .where(
                'object_items.hw_type IN (:...hwTypes) AND object_items.subsystem = :subsystem AND ' + regexFilter,
                {
                    hwTypes: hwTypes,
                    subsystem: subsystem,
                    regex: regex,
                }
            )
            .orderBy('object_items.label', 'ASC');

        if (withDeleted) {
            queryBuilder.withDeleted();
        }

        return await queryBuilder.getMany();
    }

    /**
    * Returns items based on regex rules
    * @param {string} device_id
    * @param {string} subsystem
    * @param {string[]} regex array of regex rules
    * @returns {Array<ObjectItems>}
    */
    static async getItemsByRegexDevice(device_id: string, subsystem: string, regex: string[], withDeleted: boolean = false) {
        if (regex.length === 0) {
            return [];
        }

        const regexFilter = await this.isAnyAlias(withDeleted)
            ? '((object_items.alias ~ ANY(array[:...regex]) AND object_items.alias is not null) OR (object_items.label ~ ANY(array[:...regex]) AND object_items.alias is null))'
            : 'object_items.label ~ ANY(array[:...regex])'

        let queryBuilder = getDataSource()
            .getRepository(ObjectItem)
            .createQueryBuilder('object_items')
            .leftJoinAndSelect("item_relations", "item_relations", "item_relations.child = object_items.item_id")
            .where('item_relations.parent = :device_id AND object_items.subsystem = :subsystem AND ' + regexFilter, {
                regex: regex,
                device_id: device_id,
                subsystem: subsystem,
            })
            .orderBy('object_items.label', 'ASC');

        if (withDeleted) {
            queryBuilder.withDeleted();
        }

        return await queryBuilder.getMany();
    }

    static getClassHwTypes(_class: string): string[] {
        switch (_class) {
            case 'storage': {
                return Object.keys(Storage.technology);
            }
            case 'san': {
                return Object.keys(San.technology);
            }
            case 'virtualization': {
                return Object.keys(Virtualization.technology);
            }
            case 'lan': {
                return Object.keys(Lan.technology);
            }
            case 'tape': {
                return Object.keys(Tape.technology);
            }
            default: {
                return []
            }
        }
    }

    static async isAnyAlias(withDeleted: boolean = false): Promise<boolean> {
        return await getDataSource().getRepository(ObjectItem).findOne(
            { where: { alias: Not(IsNull()) }, withDeleted: withDeleted }) !== null
    }
}
