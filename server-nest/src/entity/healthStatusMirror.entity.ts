import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, UpdateDateColumn } from "typeorm";
import { HealthStatusMirrorRel } from "./healthStatusMirrorRel.entity";
import { ObjectItem } from "./objectItem.entity";
import { HostCfg } from "./hostcfg.entity";

@Entity({ name: 'health_status_mirror', synchronize: false })
export class HealthStatusMirror {

    @PrimaryColumn()
    vol_id: string;

    @PrimaryColumn()
    hostcfg_id: string

    @Column()
    item_id: string;

    @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
    readonly createdAt?: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
    updatedAt?: Date;

    @OneToMany(() => HealthStatusMirrorRel, (hs_m_r) => hs_m_r._sourceMirror)
    _source_rels?: HealthStatusMirrorRel[];

    @OneToMany(() => HealthStatusMirrorRel, (hs_m_r) => hs_m_r._targetMirror)
    _target_rels?: HealthStatusMirrorRel[];

    @ManyToOne(() => ObjectItem, (i: ObjectItem) => i._mirrorItems)
    @JoinColumn({ name: "item_id", referencedColumnName: "item_id" })
    _item?: ObjectItem;

    @ManyToOne(() => HostCfg, (i: HostCfg) => i._health_status_mirrors)
    @JoinColumn({ name: "hostcfg_id", referencedColumnName: "hostcfg_id" })
    _storage?: HostCfg;

}