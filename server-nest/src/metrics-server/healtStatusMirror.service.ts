import { Injectable, OnModuleInit } from "@nestjs/common";
import { InjectEntityManager, InjectRepository } from "@nestjs/typeorm";
import { ConsistencyGroupMirrorMapDTO, HealthStatusMirrorDTO, HealthStatusMirrorRelDTO } from "@xormon/common/healthStatusMirror.dto";
import { ConsistencyGroup } from "@xormon/entity/consistencyGroup.entity";
import { HealthStatusMirror } from "@xormon/entity/healthStatusMirror.entity";
import { HealthStatusMirrorRel } from "@xormon/entity/healthStatusMirrorRel.entity";
import { ObjectItem } from "@xormon/entity/objectItem.entity";
import { Any, EntityManager, In, IsNull, Not, Repository } from "typeorm";
import { getDataSource } from "./dataSource";
import { Cache, CacheKeys } from "@xormon/tasks-server/task-queue/taskServerCache";
import { Cron, CronExpression } from "@nestjs/schedule";
import { MirrorHwTypeMap } from "@xormon/common/constants/mirror.constants";
import { Severity } from "@xormon/common/constants/healthStatusMirror.constants";
import { SaveSnapshotDTO, SaveSnapshotsDTO, SnapshotsDTO } from "@dto/snapshot.dto";
import { SnapshotEntity } from "@xormon/entity/snapshot.entity";
import { group } from "console";

type RelMap = {
    [key: string]: Partial<HealthStatusMirrorRel>
}
@Injectable()
export class HealthStatusMirrorService implements OnModuleInit {

    private cache: Cache<string, any>;

    constructor(
        @InjectRepository(HealthStatusMirror) private healthStatusMirrorRepository: Repository<HealthStatusMirror>,
        @InjectRepository(HealthStatusMirrorRel) private healthStatusMirrorRelRepository: Repository<HealthStatusMirrorRel>,
        @InjectRepository(ConsistencyGroup) private consistencyGroupRepository: Repository<ConsistencyGroup>,
        @InjectRepository(ObjectItem) private objectItemRepository: Repository<ObjectItem>,
        @InjectRepository(SnapshotEntity) private snapshotRepository: Repository<SnapshotEntity>,
        @InjectEntityManager() private dataSource: EntityManager
    ) { };

    @Cron(CronExpression.EVERY_5_MINUTES)
    async reloadCache() {
        this.cache.set(CacheKeys.MIRROR, await this.loadCacheItems());
        this.cache.set(CacheKeys.SNAPSHOTS, await this.loadSnapshotsCache());
    }

    onModuleInit() {
        this.cache = new Cache<string, any>();
        this.loadCacheItems().then(value => {
            this.cache.set(CacheKeys.MIRROR, value);
        })
    }

    public getConsistencyGroup(id: string) {
        return this.consistencyGroupRepository.findOne({
            where: {
                consistency_group_id: id
            },
            relations: {
                mirrors: true
            }
        });
    }

    public async getMirrorsByConsistencyGroup(): Promise<ConsistencyGroupMirrorMapDTO> {
        const cgs = await this.consistencyGroupRepository.find({
            relations: {
                mirrors: {
                    _sourceMirror: true,
                    _targetMirror: true
                }
            },
        });

        const map: ConsistencyGroupMirrorMapDTO = {
            cgMirrors: {},
            noCgMirrors: []
        };

        for (const group of cgs) {
            if (group.mirrors && group.mirrors.length) {
                map.cgMirrors[group.consistency_group_id + group.label] = {
                    label: group.label,
                    id: group.consistency_group_id,
                    mirrors: group.mirrors.map(m => {
                        return {
                            source_vol_id: m.source_vol_id,
                            target_vol_id: m.target_vol_id,
                            source_item_id: m._sourceMirror.item_id,
                            target_item_id: m._targetMirror ? m._targetMirror.item_id : undefined,
                            type_state: m.type_state,
                            severity: m.severity,
                            system_name: m.system_name,
                            remote_system_name: m.remote_system_name,
                            freeze_time: m.freeze_time,
                            progress: m.progress,
                            role: m.role,
                        }
                    })
                }
            } else {

            }
        }

        return map;
    }

    public insertConsistencyGroup(consistencyGroup: ConsistencyGroup) {
        return this.consistencyGroupRepository.save(consistencyGroup);
    }

    public updateHealthStatusMirror(healthStatusMirror: HealthStatusMirror) {
        return this.healthStatusMirrorRepository.save(healthStatusMirror);
        /*return this.healthStatusMirrorRepository.createQueryBuilder()
            .update(HealthStatusMirror)
            .set({ ...healthStatusMirror })
            .where(
                "source_item = :source and target_item = :target",
                {
                    source: healthStatusMirror.source_item,
                    target: healthStatusMirror.target_item
                }
            ).execute();*/
    }

    public async getMirros(): Promise<HealthStatusMirrorDTO[]> {
        const mirrors = await this.healthStatusMirrorRelRepository.find({
            relations: {
                _sourceMirror: true,
                _targetMirror: true,
                _consistency_group: true
            }
        })

        return mirrors.map((m) => {
            return {
                source_vol_id: m.source_vol_id,
                target_vol_id: m.target_vol_id,
                source_item_id: m._sourceMirror.item_id,
                target_item_id: m._targetMirror ? m._targetMirror.item_id : undefined,
                type_state: m.type_state,
                severity: m.severity,
                system_name: m.system_name,
                remote_system_name: m.remote_system_name,
                freeze_time: m.freeze_time,
                progress: m.progress,
                _consistency_group: m._consistency_group ? {
                    consistency_group_id: m._consistency_group.consistency_group_id,
                    label: m._consistency_group.label,
                    mode: m._consistency_group.mode,
                    status: m._consistency_group.status,
                    syncing_lvl: m._consistency_group.syncing_lvl,
                    role: m._consistency_group.role
                } : undefined,
                role: m.role ? m.role : "primary"
            }
        });
    }

    public async insertHealthStatusMirror(healthStatusMirror: HealthStatusMirrorRelDTO[], cgs: ConsistencyGroup[]) {

        try {
            const mirrors: HealthStatusMirror[] = [];
            const mirrorRels: Partial<HealthStatusMirrorRel>[] = [];

            const allRels = await this.healthStatusMirrorRelRepository.find();
            const map: RelMap = {};
            const specialKeyMap: Record<string, string> = {};

            const [itemIdMap] = this.cache.get(CacheKeys.MIRROR);

            for (const rel of allRels) {
                const key = rel.source_vol_id + rel.target_vol_id + rel.remote_system_name;
                map[key] = rel;
                specialKeyMap[rel.target_vol_name + rel.target_vol_id + rel.system_name] = key;
            }

            let keyMap: { [key: string]: boolean } = {};
            for (const val of healthStatusMirror) {
                keyMap[val.item_id] = true;
            }

            //filter items that are not in object items
            for (const val of healthStatusMirror.filter(m => keyMap[m.item_id])) {
                if (!itemIdMap[val.item_id]) {
                    console.error(`Item ID ${val.item_id} not found in object items.`);
                    delete keyMap[val.item_id];
                    continue;
                }
                if (val.progress && typeof val.progress === "string") {
                    val.progress = Number(val.progress) || null;
                }
                const keyTarget = val.target_vol_id + val.source_vol_id + val.system_name;
                const keySource = val.source_vol_id + val.target_vol_id + val.remote_system_name;
                if (val.target_hostcfg_id) {
                    const special_source = val.target_vol_name + val.target_vol_id + val.system_name;
                    if (!specialKeyMap[special_source] || !map[specialKeyMap[special_source]]) {
                        map[keyTarget] = {
                            ...val,
                            updatedAt: new Date(),
                            freeze_time: val.freeze_time ? new Date(val.freeze_time * 1000) : null,
                        }

                        mirrors.push({
                            hostcfg_id: val.target_hostcfg_id,
                            vol_id: val.target_vol_id,
                            item_id: val.item_id
                        });

                        map[keyTarget].severity = val.severity;

                        mirrorRels.push(
                            map[keyTarget]
                        )
                    } else {
                        const key = specialKeyMap[special_source];
                        mirrors.push({
                            hostcfg_id: val.target_hostcfg_id,
                            vol_id: val.target_vol_id,
                            item_id: val.item_id
                        });
                        map[key].target_hostcfg_id = val.target_hostcfg_id;
                        map[key].target_vol_id = val.target_vol_id;
                        map[key].updatedAt = new Date();
                        map[key].freeze_time = val.freeze_time ? new Date(val.freeze_time * 1000) : null;
                        map[key].severity = val.severity;
                        mirrorRels.push(
                            map[key]
                        );
                        delete map[key];
                    }
                }
                else if (map[keyTarget]) {
                    if (!map[keyTarget].target_hostcfg_id) {
                        map[keyTarget].target_hostcfg_id = val.source_hostcfg_id;
                        mirrors.push({
                            hostcfg_id: val.source_hostcfg_id,
                            vol_id: val.source_vol_id,
                            item_id: val.item_id
                        });
                    }
                    map[keyTarget].consistency_group_id = val.consistency_group_id;
                    map[keyTarget].consistency_group_label = val.consistency_group_label;
                    map[keyTarget].updatedAt = new Date();
                    map[keyTarget].freeze_time = val.freeze_time ? new Date(val.freeze_time * 1000) : null;
                    map[keyTarget].severity = val.severity;
                    mirrorRels.push(
                        map[keyTarget]
                    )
                    delete map[keyTarget];
                } else if (map[keySource]) {
                    map[keySource] = {
                        ...val,
                        target_hostcfg_id: map[keySource].target_hostcfg_id ? map[keySource].target_hostcfg_id : val.selfLink ? val.source_hostcfg_id : undefined,
                        freeze_time: val.freeze_time ? new Date(val.freeze_time * 1000) : null,
                        updatedAt: new Date()
                    }
                    if (val.selfLink) {
                        mirrors.push({
                            hostcfg_id: val.source_hostcfg_id,
                            vol_id: val.target_vol_id,
                            item_id: val.selfLinkTargetVolId
                        });
                    }
                    mirrors.push({
                        hostcfg_id: val.source_hostcfg_id,
                        vol_id: val.source_vol_id,
                        item_id: val.item_id
                    });
                    mirrorRels.push(
                        {
                            ...map[keySource],
                            severity: val.severity,
                            freeze_time: val.freeze_time ? new Date(val.freeze_time * 1000) : null,
                        }
                    )
                    delete map[keySource];
                } else {
                    map[keySource] = {
                        ...val,
                        freeze_time: val.freeze_time ? new Date(val.freeze_time * 1000) : null,
                        updatedAt: new Date()
                    }
                    mirrors.push({
                        hostcfg_id: val.source_hostcfg_id,
                        vol_id: val.source_vol_id,
                        item_id: val.item_id
                    });
                    mirrorRels.push(
                        {
                            ...map[keySource],
                            severity: val.severity,
                        }
                    )
                    delete map[keySource];
                }
            }

            const allRelsMap = {};

            for (const rel of allRels) {
                allRelsMap[this.getHsMirrorRelKey(rel)] = rel;
            }

            cgs ? await this.consistencyGroupRepository.upsert(cgs, ["consistency_group_id", "label"]) : null;
            await this.healthStatusMirrorRepository.upsert(this.filterDuplicates(mirrors), ["vol_id", "hostcfg_id"]);
            await this.healthStatusMirrorRelRepository.upsert(mirrorRels.map(
                (rel) => {
                    const key = this.getHsMirrorRelKey(rel);
                    if (allRelsMap[key]) {
                        rel.state_before = allRelsMap[key].severity;
                    } else {
                        rel.state_before = Severity.OK;
                    }
                    return rel;
                }
            ), ["source_vol_id", "target_vol_id", "system_name", "remote_system_name", "target_vol_name", "source_vol_name"]);
        } catch (error) {
            console.error(error);
            throw error;
        }
    }

    private getHsMirrorRelKey(rel: Partial<HealthStatusMirrorRel>) {
        return rel.source_vol_id + rel.target_vol_id + rel.system_name + rel.remote_system_name + (rel.source_vol_name ? rel.source_vol_name : "") + (rel.target_vol_name ? rel.target_vol_name : "");
    }

    private filterDuplicates(mirrors: HealthStatusMirror[]) {
        const map: { [key: string]: boolean } = {};
        const filtered: HealthStatusMirror[] = [];
        for (const mirror of mirrors) {
            if (!map[mirror.vol_id + mirror.item_id + mirror.hostcfg_id]) {
                map[mirror.vol_id + mirror.item_id + mirror.hostcfg_id] = true;
                filtered.push(mirror);
            }
        }
        return filtered;
    }

    public deleteHealthStatusMirror(mirror: HealthStatusMirror) {
        return this.healthStatusMirrorRepository.remove(mirror);
    }

    public async deleteConsistencyGroup(id: string): Promise<boolean> {
        const entityManager = this.dataSource;

        return await entityManager.transaction(async (transactionalEntityManager) => {

            //update health status mirrors that have this consistency group
            const updated = await transactionalEntityManager.getRepository(HealthStatusMirror)
                .createQueryBuilder()
                .update(HealthStatusMirrorRel)
                .set({
                    consistency_group_id: null
                })
                .where("consistency_group_id = :id", { id: id })
                .execute();

            //delete the group
            const deleted = await transactionalEntityManager.getRepository(ConsistencyGroup)
                .delete({ consistency_group_id: id });

            return deleted.affected ? true : false;
        })

    }

    private async loadCacheItems() {

        const itemIDs = await this.objectItemRepository.find({
            where: {
                subsystem: Any(["volume", "pod"]),
                hw_type: Any(Object.keys(MirrorHwTypeMap))
            },
            select: ["item_id"]
        });
        const itemMap: { [key: string]: boolean } = {};

        for (const item of itemIDs) {
            itemMap[item.item_id] = true;
        }

        return [itemMap];
    }

    private async loadSnapshotsCache() {
        const snapshots = await this.snapshotRepository.find({ select: ["source_item_id", "target_item_id", "severity"] });
        const snapshotMap: { [key: string]: string } = {};

        for (const snapshot of snapshots) {
            snapshotMap[`${snapshot.source_item_id}-${snapshot.target_item_id}`] = snapshot.severity;
        }

        return [snapshotMap];
    }


    public async saveSnapshots(snapshots: SaveSnapshotDTO[]): Promise<void> {
        try {
            const [snapshotMap] = await this.loadSnapshotsCache();
            await this.snapshotRepository.upsert(snapshots.map(s => {
                return {
                    source_item_id: s.source_item_id,
                    target_item_id: s.target_item_id,
                    source_hostcfg_id: s.source_hostcfg_id,
                    source_vol_id: s.source_vol_id,
                    target_vol_id: s.target_vol_id,
                    group: s.group,
                    name: s.name,
                    severity: s.severity,
                    progress: s.progress,
                    start_time: s.start_time ? new Date(s.start_time) : null,
                    state_before: snapshotMap[`${s.source_item_id}-${s.target_item_id}`] ? snapshotMap[`${s.source_item_id}-${s.target_item_id}`] : null,
                }
            }), ["source_item_id", "target_item_id"]);
        } catch (error) {
            console.error(error);
            throw error;
        }
    }
}