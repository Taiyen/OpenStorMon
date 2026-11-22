import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { HealthStatusMirrorDTO } from "@dto/healthStatusMirror.dto";
import { HealthStatusMirrorRel } from "@entity/healthStatusMirrorRel.entity";
import { Repository } from "typeorm";
import { URL } from "../menu/menu/URL";
import { RelDirectionEnum } from "@const/healthStatusMirror.constants";
import { SnapshotEntity } from "@entity/snapshot.entity";
import { SnapshotDTO, SnapshotsDTO } from "@dto/snapshot.dto";

@Injectable()
export class HealthStatusMirrorService {
    constructor(
        @InjectRepository(HealthStatusMirrorRel) private healthStatusMirrorRelRepository: Repository<HealthStatusMirrorRel>,
        @InjectRepository(SnapshotEntity) private snapshotRepository: Repository<SnapshotEntity>,
    ) { };

    async getMirrors(): Promise<HealthStatusMirrorDTO[]> {
        const mirrors = await this.healthStatusMirrorRelRepository.find({
            relations: {
                _consistency_group: true,
                _sourceMirror: {
                    _item: true,
                    _storage: true,
                },
                _targetMirror: {
                    _item: true,
                    _storage: true,
                }
            }
        })

        return HealthStatusMirrorService.mapMirrors(mirrors);
    }

    public static mapMirrors(mirrors: HealthStatusMirrorRel[]): HealthStatusMirrorDTO[] {
        return mirrors.map(m => {
            return {
                source_vol_id: m.source_vol_id,
                target_vol_id: m.target_vol_id,
                source_item_id: m._sourceMirror ? m._sourceMirror.item_id : undefined,
                target_item_id: m._targetMirror ? m._targetMirror.item_id : undefined,
                source_item_label: m._sourceMirror && m._sourceMirror._item ? m._sourceMirror._item.label : m.source_vol_name,
                target_item_label: m._targetMirror && m._targetMirror._item ? m._targetMirror._item.label : m.target_vol_name ? m.target_vol_name : undefined,
                type_state: m.type_state,
                severity: m.severity,
                system_name: m._sourceMirror?._storage?.label ? m._sourceMirror._storage.label : m.system_name,
                remote_system_name: m._targetMirror?._storage?.label ? m._targetMirror._storage.label : m.remote_system_name,
                freeze_time: m.freeze_time,
                progress: m.progress,
                consistency_group_id: m.consistency_group_id,
                consistency_group_label: m.consistency_group_label,
                _consistency_group: m._consistency_group ? {
                    consistency_group_id: m._consistency_group.consistency_group_id,
                    label: m._consistency_group.label,
                    mode: m._consistency_group.mode,
                    status: m._consistency_group.status,
                    syncing_lvl: m._consistency_group.syncing_lvl,
                    role: m._consistency_group.role
                } : undefined,
                s_item_url: m._sourceMirror ? new URL().generateFromObject(m._sourceMirror._item) : undefined,
                t_item_url: m._targetMirror ? new URL().generateFromObject(m._targetMirror._item) : undefined,
                s_device_url: m._sourceMirror ? new URL().generateFromObject({ ...m._sourceMirror._item, item_id: m._sourceMirror.hostcfg_id, subsystem: "device" }) : undefined,
                t_device_url: m._targetMirror ? new URL().generateFromObject({ ...m._targetMirror._item, item_id: m._targetMirror.hostcfg_id, subsystem: "device" }) : undefined,
                direction: m.role === "primary" ? RelDirectionEnum.RIGHT : RelDirectionEnum.LEFT
            }
        })
    }

    async getSnapshots(): Promise<SnapshotsDTO> {
        const snapshots = await this.snapshotRepository.find({
            relations: {
                _source_item: true,
                _target_item: true,
                _source_hostcfg: true
            }
        });

        return HealthStatusMirrorService.mapSnapshots(snapshots.sort((a, b) => {
            const timeA = a.start_time ? a.start_time.getTime() : 0;
            const timeB = b.start_time ? b.start_time.getTime() : 0;

            return timeB - timeA;
        }));
    }

    public static mapSnapshots(snapshots: SnapshotEntity[]): SnapshotsDTO {
        return {
            snapshots: snapshots.map(s => {
                return {
                    storage_name: s._source_hostcfg?.label,
                    source_vol_name: s._source_item?.label,
                    target_vol_name: s._target_item?.label,
                    group: s.group,
                    name: s.name,
                    severity: s.severity,
                    progress: s.progress,
                    start_time: s.start_time,
                    created_at: s.created_at,
                    source_item_id: s.source_item_id,

                    s_item_url: HealthStatusMirrorService.snapshotItemUrl(s._source_item),
                    t_item_url: HealthStatusMirrorService.snapshotItemUrl(s._target_item),
                    s_device_url: s._source_hostcfg ? new URL().generateFromObject({ ...s._source_item, item_id: s._source_hostcfg.hostcfg_id, subsystem: "device" }) : undefined,
                }
            })
        }
    }

    private static snapshotItemUrl(item: SnapshotEntity["_source_item"]): string {
        if (!item || item.subsystem === "snapshot_volume") {
            return undefined;
        }
        return new URL().generateFromObject(item);
    }

}